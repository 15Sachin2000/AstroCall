package com.astrocall.webrtc

import android.content.Context
import android.media.AudioAttributes
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.util.Log
import org.webrtc.AudioSource
import org.webrtc.AudioTrack
import org.webrtc.Camera1Enumerator
import org.webrtc.Camera2Enumerator
import org.webrtc.CameraEnumerator
import org.webrtc.CameraVideoCapturer
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpReceiver
import org.webrtc.RtpTransceiver
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import org.webrtc.audio.JavaAudioDeviceModule
import java.util.concurrent.atomic.AtomicBoolean

class WebRtcEngine(
    private val context: Context,
    private val listener: Listener,
) {
    interface Listener {
        fun onLocalIceCandidate(candidate: IceCandidate)
        fun onIceConnectionStateChanged(state: PeerConnection.IceConnectionState)
        fun onLocalOfferCreated(sdp: String, isIceRestart: Boolean)
        fun onLocalAnswerCreated(sdp: String)
        fun onWebRtcError(message: String)
    }

    private val appContext = context.applicationContext
    private val lock = Any()
    private val factoryInitialized = AtomicBoolean(false)

    private var factory: PeerConnectionFactory? = null
    private var audioDeviceModule: JavaAudioDeviceModule? = null
    private var peerConnection: PeerConnection? = null

    private var surfaceTextureHelper: SurfaceTextureHelper? = null
    private var videoCapturer: CameraVideoCapturer? = null
    private var videoSource: VideoSource? = null
    private var audioSource: AudioSource? = null
    private var localVideoTrack: VideoTrack? = null
    private var localAudioTrack: AudioTrack? = null

    private val pendingRemoteIce = mutableListOf<IceCandidate>()
    private var isFrontCamera = true
    private var isCapturing = false
    private var isMicEnabled = true
    private var isSystemInterrupted = false
    private var isCameraEnabled = true

    fun startLocalPreviewOnly(): Boolean = synchronized(lock) {
        return try {
            ensureFactoryAndSources()
            startCameraCaptureInternal()
            SurfaceRendererRegistry.setTrack("local", localVideoTrack)
            true
        } catch (e: Exception) {
            Log.e(TAG, "Failed starting local preview", e)
            listener.onWebRtcError("Unable to start camera preview: ${e.message}")
            false
        }
    }

    fun stopLocalPreviewIfNotInCall() = synchronized(lock) {
        if (peerConnection != null) return@synchronized
        disposeMediaAndFactoryInternal()
    }

    fun prepareCallSession(micEnabled: Boolean, cameraEnabled: Boolean): Boolean = synchronized(lock) {
        isMicEnabled = micEnabled
        isCameraEnabled = cameraEnabled
        return try {
            ensureFactoryAndSources()
            localAudioTrack?.setEnabled(isMicEnabled && !isSystemInterrupted)
            localVideoTrack?.setEnabled(isCameraEnabled)
            if (isCameraEnabled) {
                startCameraCaptureInternal()
            } else {
                stopCameraCaptureInternal()
            }
            SurfaceRendererRegistry.setTrack("local", if (isCameraEnabled) localVideoTrack else null)
            createPeerConnectionInternal()
            true
        } catch (e: Exception) {
            Log.e(TAG, "Failed preparing WebRTC call session", e)
            listener.onWebRtcError("Failed initializing call media: ${e.message}")
            false
        }
    }

    fun createOffer(isIceRestart: Boolean) = synchronized(lock) {
        val pc = peerConnection ?: run {
            listener.onWebRtcError("PeerConnection unavailable for offer")
            return@synchronized
        }
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
            if (isIceRestart) {
                mandatory.add(MediaConstraints.KeyValuePair("IceRestart", "true"))
            }
        }
        pc.createOffer(object : SimpleSdpObserver("createOffer") {
            override fun onCreateSuccess(desc: SessionDescription?) {
                val offer = desc ?: return
                synchronized(lock) {
                    peerConnection?.setLocalDescription(object : SimpleSdpObserver("setLocalOffer") {
                        override fun onSetSuccess() {
                            listener.onLocalOfferCreated(offer.description, isIceRestart)
                        }

                        override fun onSetFailure(error: String?) {
                            listener.onWebRtcError("Failed setting local offer: $error")
                        }
                    }, offer)
                }
            }

            override fun onCreateFailure(error: String?) {
                listener.onWebRtcError("Failed creating offer: $error")
            }
        }, constraints)
    }

    fun handleRemoteOfferAndCreateAnswer(sdp: String) = synchronized(lock) {
        val pc = peerConnection ?: run {
            listener.onWebRtcError("PeerConnection unavailable for remote offer")
            return@synchronized
        }
        val remoteDesc = SessionDescription(SessionDescription.Type.OFFER, sdp)
        pc.setRemoteDescription(object : SimpleSdpObserver("setRemoteOffer") {
            override fun onSetSuccess() {
                drainPendingIceCandidates()
                val answerConstraints = MediaConstraints().apply {
                    mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
                    mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
                }
                synchronized(lock) {
                    peerConnection?.createAnswer(object : SimpleSdpObserver("createAnswer") {
                        override fun onCreateSuccess(desc: SessionDescription?) {
                            val answer = desc ?: return
                            synchronized(lock) {
                                peerConnection?.setLocalDescription(object : SimpleSdpObserver("setLocalAnswer") {
                                    override fun onSetSuccess() {
                                        listener.onLocalAnswerCreated(answer.description)
                                    }

                                    override fun onSetFailure(error: String?) {
                                        listener.onWebRtcError("Failed setting local answer: $error")
                                    }
                                }, answer)
                            }
                        }

                        override fun onCreateFailure(error: String?) {
                            listener.onWebRtcError("Failed creating answer: $error")
                        }
                    }, answerConstraints)
                }
            }

            override fun onSetFailure(error: String?) {
                listener.onWebRtcError("Failed applying remote offer: $error")
            }
        }, remoteDesc)
    }

    fun handleRemoteAnswer(sdp: String) = synchronized(lock) {
        val pc = peerConnection ?: return@synchronized
        val remoteDesc = SessionDescription(SessionDescription.Type.ANSWER, sdp)
        pc.setRemoteDescription(object : SimpleSdpObserver("setRemoteAnswer") {
            override fun onSetSuccess() {
                drainPendingIceCandidates()
            }

            override fun onSetFailure(error: String?) {
                listener.onWebRtcError("Failed applying remote answer: $error")
            }
        }, remoteDesc)
    }

    fun addRemoteIceCandidate(sdpMid: String, sdpMLineIndex: Int, candidateStr: String) = synchronized(lock) {
        val candidate = IceCandidate(sdpMid, sdpMLineIndex, candidateStr)
        val pc = peerConnection
        if (pc == null || pc.remoteDescription == null) {
            pendingRemoteIce.add(candidate)
        } else {
            pc.addIceCandidate(candidate)
        }
    }

    fun toggleMicrophone(): Boolean = synchronized(lock) {
        isMicEnabled = !isMicEnabled
        localAudioTrack?.setEnabled(isMicEnabled && !isSystemInterrupted)
        isMicEnabled
    }

    fun setMicrophoneMutedBySystem(muted: Boolean) = synchronized(lock) {
        isSystemInterrupted = muted
        localAudioTrack?.setEnabled(!muted && isMicEnabled)
    }

    fun toggleCamera(): Boolean = synchronized(lock) {
        isCameraEnabled = !isCameraEnabled
        localVideoTrack?.setEnabled(isCameraEnabled)
        if (isCameraEnabled) {
            startCameraCaptureInternal()
            SurfaceRendererRegistry.setTrack("local", localVideoTrack)
        } else {
            stopCameraCaptureInternal()
            SurfaceRendererRegistry.setTrack("local", null)
        }
        isCameraEnabled
    }

    fun switchCamera(onDone: (String?, String?) -> Unit) = synchronized(lock) {
        val capturer = videoCapturer ?: run {
            onDone(null, "Camera capturer is not active")
            return@synchronized
        }
        capturer.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
            override fun onCameraSwitchDone(isFrontNow: Boolean) {
                synchronized(lock) {
                    isFrontCamera = isFrontNow
                }
                onDone(if (isFrontNow) "front" else "back", null)
            }

            override fun onCameraSwitchError(errorDescription: String?) {
                onDone(null, errorDescription ?: "Unable to switch camera")
            }
        })
    }

    fun disposeCallSession() = synchronized(lock) {
        SurfaceRendererRegistry.clearAllTracks()
        pendingRemoteIce.clear()
        try {
            peerConnection?.close()
            peerConnection?.dispose()
        } catch (e: Exception) {
            Log.w(TAG, "PeerConnection dispose warning: ${e.message}")
        } finally {
            peerConnection = null
        }
        disposeMediaAndFactoryInternal()
        isMicEnabled = true
        isSystemInterrupted = false
        isCameraEnabled = true
        isFrontCamera = true
    }

    private fun drainPendingIceCandidates() = synchronized(lock) {
        val pc = peerConnection ?: return@synchronized
        if (pc.remoteDescription == null) return@synchronized
        val copy = pendingRemoteIce.toList()
        pendingRemoteIce.clear()
        for (ice in copy) {
            pc.addIceCandidate(ice)
        }
    }

    private fun ensureFactoryAndSources() {
        if (factoryInitialized.compareAndSet(false, true)) {
            PeerConnectionFactory.initialize(
                PeerConnectionFactory.InitializationOptions.builder(appContext)
                    .setEnableInternalTracer(false)
                    .createInitializationOptions()
            )
        }

        if (factory == null) {
            val eglContext = SurfaceRendererRegistry.getEglContext()
            val adm = JavaAudioDeviceModule.builder(appContext)
                .setUseHardwareAcousticEchoCanceler(AcousticEchoCanceler.isAvailable())
                .setUseHardwareNoiseSuppressor(NoiseSuppressor.isAvailable())
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .setAudioRecordErrorCallback(object : JavaAudioDeviceModule.AudioRecordErrorCallback {
                    override fun onWebRtcAudioRecordInitError(err: String?) {
                        Log.w(TAG, "AudioRecordInitError: $err")
                    }

                    override fun onWebRtcAudioRecordStartError(
                        code: JavaAudioDeviceModule.AudioRecordStartErrorCode?,
                        err: String?,
                    ) {
                        Log.w(TAG, "AudioRecordStartError $code: $err")
                    }

                    override fun onWebRtcAudioRecordError(err: String?) {
                        Log.w(TAG, "AudioRecordError: $err")
                    }
                })
                .setAudioTrackErrorCallback(object : JavaAudioDeviceModule.AudioTrackErrorCallback {
                    override fun onWebRtcAudioTrackInitError(err: String?) {
                        Log.w(TAG, "AudioTrackInitError: $err")
                    }

                    override fun onWebRtcAudioTrackStartError(
                        code: JavaAudioDeviceModule.AudioTrackStartErrorCode?,
                        err: String?,
                    ) {
                        Log.w(TAG, "AudioTrackStartError $code: $err")
                    }

                    override fun onWebRtcAudioTrackError(err: String?) {
                        Log.w(TAG, "AudioTrackError: $err")
                    }
                })
                .createAudioDeviceModule()

            audioDeviceModule = adm
            val encoderFactory = DefaultVideoEncoderFactory(eglContext, true, true)
            val decoderFactory = DefaultVideoDecoderFactory(eglContext)

            factory = PeerConnectionFactory.builder()
                .setAudioDeviceModule(adm)
                .setVideoEncoderFactory(encoderFactory)
                .setVideoDecoderFactory(decoderFactory)
                .createPeerConnectionFactory()
        }

        val currentFactory = factory!!
        if (videoCapturer == null) {
            val (capturer, front) = createCameraCapturer()
            isFrontCamera = front
            videoCapturer = capturer
            surfaceTextureHelper = SurfaceTextureHelper.create(
                "AstroCaptureThread",
                SurfaceRendererRegistry.getEglContext(),
            )
            videoSource = currentFactory.createVideoSource(capturer.isScreencast)
            capturer.initialize(surfaceTextureHelper, appContext, videoSource!!.capturerObserver)
            localVideoTrack = currentFactory.createVideoTrack("astro_video_0", videoSource)
            localVideoTrack?.setEnabled(isCameraEnabled)
        }

        if (audioSource == null) {
            val audioConstraints = MediaConstraints().apply {
                mandatory.add(MediaConstraints.KeyValuePair("googEchoCancellation", "true"))
                mandatory.add(MediaConstraints.KeyValuePair("googNoiseSuppression", "true"))
                mandatory.add(MediaConstraints.KeyValuePair("googAutoGainControl", "true"))
                mandatory.add(MediaConstraints.KeyValuePair("googHighpassFilter", "true"))
            }
            audioSource = currentFactory.createAudioSource(audioConstraints)
            localAudioTrack = currentFactory.createAudioTrack("astro_audio_0", audioSource)
            localAudioTrack?.setEnabled(isMicEnabled && !isSystemInterrupted)
        }
    }

    private fun createPeerConnectionInternal() {
        try {
            peerConnection?.close()
            peerConnection?.dispose()
        } catch (_: Exception) {
        }
        pendingRemoteIce.clear()

        // Strictly empty iceServers: local-only host ICE candidates (zero STUN/TURN servers)
        val rtcConfig = PeerConnection.RTCConfiguration(emptyList()).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            iceTransportsType = PeerConnection.IceTransportsType.ALL
            keyType = PeerConnection.KeyType.ECDSA
        }

        val pc = factory!!.createPeerConnection(rtcConfig, object : PeerConnection.Observer {
            override fun onSignalingChange(newState: PeerConnection.SignalingState?) = Unit

            override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState?) {
                if (newState != null) {
                    listener.onIceConnectionStateChanged(newState)
                }
            }

            override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
            override fun onIceGatheringChange(newState: PeerConnection.IceGatheringState?) = Unit

            override fun onIceCandidate(candidate: IceCandidate?) {
                if (candidate != null) {
                    listener.onLocalIceCandidate(candidate)
                }
            }

            override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>?) = Unit
            override fun onAddStream(stream: MediaStream?) = Unit
            override fun onRemoveStream(stream: MediaStream?) = Unit
            override fun onDataChannel(dataChannel: DataChannel?) = Unit
            override fun onRenegotiationNeeded() = Unit

            override fun onAddTrack(receiver: RtpReceiver?, streams: Array<out MediaStream>?) {
                val track = receiver?.track()
                if (track is VideoTrack) {
                    SurfaceRendererRegistry.setTrack("remote", track)
                }
            }

            override fun onTrack(transceiver: RtpTransceiver?) {
                val track = transceiver?.receiver?.track()
                if (track is VideoTrack) {
                    SurfaceRendererRegistry.setTrack("remote", track)
                }
            }
        }) ?: throw IllegalStateException("PeerConnectionFactory.createPeerConnection returned null")

        localAudioTrack?.let { pc.addTrack(it, listOf("astro_stream")) }
        localVideoTrack?.let { pc.addTrack(it, listOf("astro_stream")) }
        peerConnection = pc
    }

    private fun createCameraCapturer(): Pair<CameraVideoCapturer, Boolean> {
        val enumerator: CameraEnumerator = if (Camera2Enumerator.isSupported(appContext)) {
            Camera2Enumerator(appContext)
        } else {
            Camera1Enumerator(true)
        }
        val devices = enumerator.deviceNames
        val frontName = devices.firstOrNull { enumerator.isFrontFacing(it) }
        if (frontName != null) {
            val capturer = enumerator.createCapturer(frontName, null)
            if (capturer != null) return capturer to true
        }
        val anyName = devices.firstOrNull()
            ?: throw IllegalStateException("No camera hardware available on this device")
        val capturer = enumerator.createCapturer(anyName, null)
            ?: throw IllegalStateException("Could not create camera capturer for $anyName")
        return capturer to enumerator.isFrontFacing(anyName)
    }

    private fun startCameraCaptureInternal() {
        val capturer = videoCapturer ?: return
        if (isCapturing) return
        try {
            capturer.startCapture(1280, 720, 24)
            isCapturing = true
        } catch (e: Exception) {
            Log.w(TAG, "1280x720 startCapture failed, falling back to 640x480: ${e.message}")
            capturer.startCapture(640, 480, 24)
            isCapturing = true
        }
    }

    private fun stopCameraCaptureInternal() {
        val capturer = videoCapturer ?: return
        if (!isCapturing) return
        try {
            capturer.stopCapture()
        } catch (e: Exception) {
            Log.w(TAG, "stopCapture warning: ${e.message}")
        } finally {
            isCapturing = false
        }
    }

    private fun disposeMediaAndFactoryInternal() {
        stopCameraCaptureInternal()
        try {
            videoCapturer?.dispose()
        } catch (_: Exception) {
        } finally {
            videoCapturer = null
        }

        try {
            surfaceTextureHelper?.dispose()
        } catch (_: Exception) {
        } finally {
            surfaceTextureHelper = null
        }

        try {
            localVideoTrack?.dispose()
            localAudioTrack?.dispose()
            videoSource?.dispose()
            audioSource?.dispose()
        } catch (_: Exception) {
        } finally {
            localVideoTrack = null
            localAudioTrack = null
            videoSource = null
            audioSource = null
        }

        try {
            audioDeviceModule?.release()
        } catch (_: Exception) {
        } finally {
            audioDeviceModule = null
        }

        try {
            factory?.dispose()
        } catch (_: Exception) {
        } finally {
            factory = null
        }
    }

    private open class SimpleSdpObserver(private val tagOp: String) : SdpObserver {
        override fun onCreateSuccess(desc: SessionDescription?) = Unit
        override fun onSetSuccess() = Unit
        override fun onCreateFailure(error: String?) {
            Log.w(TAG, "$tagOp create failure: $error")
        }

        override fun onSetFailure(error: String?) {
            Log.w(TAG, "$tagOp set failure: $error")
        }
    }

    companion object {
        private const val TAG = "WebRtcEngine"
    }
}
