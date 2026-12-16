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
import org.webrtc.Logging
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
import java.util.concurrent.Executors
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
        fun onWebRtcError(message: String, fatal: Boolean = false)
    }

    private val appContext = context.applicationContext
    private val lock = Any()
    private val mediaLifecycleLock = Any()
    private val rtcExecutor = Executors.newSingleThreadExecutor()
    private val factoryInitialized = AtomicBoolean(false)

    @Volatile private var factory: PeerConnectionFactory? = null
    @Volatile private var audioDeviceModule: JavaAudioDeviceModule? = null
    @Volatile private var peerConnection: PeerConnection? = null
    @Volatile private var hasRemoteDescription = false

    @Volatile private var surfaceTextureHelper: SurfaceTextureHelper? = null
    @Volatile private var videoCapturer: CameraVideoCapturer? = null
    @Volatile private var videoSource: VideoSource? = null
    @Volatile private var audioSource: AudioSource? = null
    @Volatile private var localVideoTrack: VideoTrack? = null
    @Volatile private var localAudioTrack: AudioTrack? = null

    private val pendingRemoteIce = mutableListOf<IceCandidate>()
    @Volatile private var isFrontCamera = true
    @Volatile private var isCapturing = false
    @Volatile private var isMicEnabled = true
    @Volatile private var isSystemInterrupted = false
    @Volatile private var isCameraEnabled = true
    @Volatile private var sessionGeneration = 0L

    fun startLocalPreviewOnly(): Boolean = synchronized(mediaLifecycleLock) {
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

    fun stopLocalPreviewIfNotInCall() = synchronized(mediaLifecycleLock) {
        if (peerConnection != null) return@synchronized
        disposeMediaAndFactoryInternal()
    }

    fun prepareCallSession(micEnabled: Boolean, cameraEnabled: Boolean): Boolean = synchronized(mediaLifecycleLock) {
        isMicEnabled = micEnabled
        isCameraEnabled = cameraEnabled
        return try {
            sessionGeneration += 1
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
            listener.onWebRtcError("Failed initializing call media: ${e.message}", fatal = true)
            false
        }
    }

    fun createOffer(isIceRestart: Boolean) {
        val pc = peerConnection ?: run {
            listener.onWebRtcError("PeerConnection unavailable for offer", fatal = true)
            return
        }
        val gen = sessionGeneration
        val constraints = MediaConstraints().apply {
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
            mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
            if (isIceRestart) {
                mandatory.add(MediaConstraints.KeyValuePair("IceRestart", "true"))
            }
        }
        Log.i(TAG, "Creating SDP offer (iceRestart=$isIceRestart, gen=$gen)")
        pc.createOffer(object : SimpleSdpObserver("createOffer") {
            override fun onCreateSuccess(desc: SessionDescription?) {
                val offer = desc ?: return
                Log.i(TAG, "createOffer success (gen=$gen current=$sessionGeneration)")
                rtcExecutor.execute {
                    if (gen != sessionGeneration) return@execute
                    val activePc = peerConnection ?: return@execute
                    activePc.setLocalDescription(object : SimpleSdpObserver("setLocalOffer") {
                        override fun onSetSuccess() {
                            if (gen == sessionGeneration) {
                                Log.i(TAG, "Local SDP offer set; dispatching to peer")
                                listener.onLocalOfferCreated(offer.description, isIceRestart)
                            }
                        }

                        override fun onSetFailure(error: String?) {
                            Log.e(TAG, "Failed setting local offer: $error")
                            if (gen == sessionGeneration) {
                                listener.onWebRtcError("Failed setting local offer: $error", fatal = true)
                            }
                        }
                    }, offer)
                }
            }

            override fun onCreateFailure(error: String?) {
                Log.e(TAG, "Failed creating offer: $error")
                if (gen == sessionGeneration) {
                    listener.onWebRtcError("Failed creating offer: $error", fatal = true)
                }
            }
        }, constraints)
    }

    fun handleRemoteOfferAndCreateAnswer(sdp: String) {
        val pc = peerConnection ?: run {
            listener.onWebRtcError("PeerConnection unavailable for remote offer", fatal = true)
            return
        }
        val gen = sessionGeneration
        val remoteDesc = SessionDescription(SessionDescription.Type.OFFER, sdp)
        Log.i(TAG, "Applying remote SDP offer (gen=$gen)")
        pc.setRemoteDescription(object : SimpleSdpObserver("setRemoteOffer") {
            override fun onSetSuccess() {
                Log.i(TAG, "setRemoteOffer success (gen=$gen current=$sessionGeneration)")
                rtcExecutor.execute {
                    if (gen != sessionGeneration) return@execute
                    hasRemoteDescription = true
                    drainPendingIceCandidates()
                    val answerConstraints = MediaConstraints().apply {
                        mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveAudio", "true"))
                        mandatory.add(MediaConstraints.KeyValuePair("OfferToReceiveVideo", "true"))
                    }
                    val activePc = peerConnection ?: return@execute
                    Log.i(TAG, "Calling createAnswer on activePc (gen=$gen)...")
                    activePc.createAnswer(object : SimpleSdpObserver("createAnswer") {
                        override fun onCreateSuccess(desc: SessionDescription?) {
                            val answer = desc ?: return
                            Log.i(TAG, "createAnswer success (gen=$gen current=$sessionGeneration)")
                            rtcExecutor.execute {
                                if (gen != sessionGeneration) return@execute
                                val currentPc = peerConnection ?: return@execute
                                currentPc.setLocalDescription(object : SimpleSdpObserver("setLocalAnswer") {
                                    override fun onSetSuccess() {
                                        if (gen == sessionGeneration) {
                                            Log.i(TAG, "Local SDP answer set; dispatching to peer")
                                            listener.onLocalAnswerCreated(answer.description)
                                        }
                                    }

                                    override fun onSetFailure(error: String?) {
                                        Log.e(TAG, "Failed setting local answer: $error")
                                        if (gen == sessionGeneration) {
                                            listener.onWebRtcError("Failed setting local answer: $error", fatal = true)
                                        }
                                    }
                                }, answer)
                            }
                        }

                        override fun onCreateFailure(error: String?) {
                            Log.e(TAG, "Failed creating answer: $error")
                            if (gen == sessionGeneration) {
                                listener.onWebRtcError("Failed creating answer: $error", fatal = true)
                            }
                        }
                    }, answerConstraints)
                }
            }

            override fun onSetFailure(error: String?) {
                Log.e(TAG, "Failed applying remote offer: $error")
                if (gen == sessionGeneration) {
                    listener.onWebRtcError("Failed applying remote offer: $error", fatal = true)
                }
            }
        }, remoteDesc)
    }

    fun handleRemoteAnswer(sdp: String) {
        val pc = peerConnection ?: return
        val gen = sessionGeneration
        val remoteDesc = SessionDescription(SessionDescription.Type.ANSWER, sdp)
        Log.i(TAG, "Applying remote SDP answer (gen=$gen)")
        pc.setRemoteDescription(object : SimpleSdpObserver("setRemoteAnswer") {
            override fun onSetSuccess() {
                Log.i(TAG, "setRemoteAnswer success (gen=$gen current=$sessionGeneration)")
                rtcExecutor.execute {
                    if (gen == sessionGeneration) {
                        hasRemoteDescription = true
                        drainPendingIceCandidates()
                    }
                }
            }

            override fun onSetFailure(error: String?) {
                Log.e(TAG, "Failed applying remote answer: $error")
                if (gen == sessionGeneration) {
                    listener.onWebRtcError("Failed applying remote answer: $error", fatal = true)
                }
            }
        }, remoteDesc)
    }

    fun addRemoteIceCandidate(sdpMid: String, sdpMLineIndex: Int, candidateStr: String) {
        val candidate = IceCandidate(sdpMid, sdpMLineIndex, candidateStr)
        val shouldAddNow: Boolean
        val pc: PeerConnection?
        synchronized(lock) {
            pc = peerConnection
            shouldAddNow = pc != null && hasRemoteDescription
            if (!shouldAddNow) {
                pendingRemoteIce.add(candidate)
            }
        }
        if (shouldAddNow) {
            pc?.addIceCandidate(candidate)
        }
    }

    fun toggleMicrophone(): Boolean {
        val next = !isMicEnabled
        isMicEnabled = next
        localAudioTrack?.setEnabled(next && !isSystemInterrupted)
        return next
    }

    fun setMicrophoneMutedBySystem(muted: Boolean) {
        isSystemInterrupted = muted
        localAudioTrack?.setEnabled(!muted && isMicEnabled)
    }

    fun toggleCamera(): Boolean = synchronized(mediaLifecycleLock) {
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

    fun switchCamera(onDone: (String?, String?) -> Unit) {
        val capturer = videoCapturer ?: run {
            onDone(null, "Camera capturer is not active")
            return
        }
        capturer.switchCamera(object : CameraVideoCapturer.CameraSwitchHandler {
            override fun onCameraSwitchDone(isFrontNow: Boolean) {
                isFrontCamera = isFrontNow
                onDone(if (isFrontNow) "front" else "back", null)
            }

            override fun onCameraSwitchError(errorDescription: String?) {
                onDone(null, errorDescription ?: "Unable to switch camera")
            }
        })
    }

    fun invalidateSession() {
        sessionGeneration += 1
        hasRemoteDescription = false
        SurfaceRendererRegistry.clearAllTracks()
        synchronized(lock) {
            pendingRemoteIce.clear()
        }
    }

    fun disposeCallSession() = synchronized(mediaLifecycleLock) {
        sessionGeneration += 1
        hasRemoteDescription = false
        SurfaceRendererRegistry.clearAllTracks()
        synchronized(lock) {
            pendingRemoteIce.clear()
        }
        val pcToDispose = peerConnection
        peerConnection = null
        try {
            pcToDispose?.close()
            pcToDispose?.dispose()
        } catch (e: Exception) {
            Log.w(TAG, "PeerConnection dispose warning: ${e.message}")
        }
        disposeMediaAndFactoryInternal()
        isMicEnabled = true
        isSystemInterrupted = false
        isCameraEnabled = true
        isFrontCamera = true
    }

    private fun drainPendingIceCandidates() {
        val pc = peerConnection ?: return
        if (!hasRemoteDescription) return
        val copy = synchronized(lock) {
            val items = pendingRemoteIce.toList()
            pendingRemoteIce.clear()
            items
        }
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
            Logging.enableLogToDebugOutput(Logging.Severity.LS_WARNING)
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
        hasRemoteDescription = false
        try {
            peerConnection?.close()
            peerConnection?.dispose()
        } catch (_: Exception) {
        }
        synchronized(lock) {
            pendingRemoteIce.clear()
        }

        // Strictly empty iceServers: local-only host ICE candidates (zero STUN/TURN servers)
        val rtcConfig = PeerConnection.RTCConfiguration(emptyList()).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
            rtcpMuxPolicy = PeerConnection.RtcpMuxPolicy.REQUIRE
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
            iceTransportsType = PeerConnection.IceTransportsType.ALL
            keyType = PeerConnection.KeyType.ECDSA
        }

        val pc = factory!!.createPeerConnection(rtcConfig, object : PeerConnection.Observer {
            override fun onSignalingChange(newState: PeerConnection.SignalingState?) {
                Log.i(TAG, "Signaling state -> $newState")
            }

            override fun onIceConnectionChange(newState: PeerConnection.IceConnectionState?) {
                Log.i(TAG, "ICE connection state -> $newState")
                if (newState != null) {
                    listener.onIceConnectionStateChanged(newState)
                }
            }

            override fun onIceConnectionReceivingChange(receiving: Boolean) {
                Log.d(TAG, "ICE receiving -> $receiving")
            }

            override fun onIceGatheringChange(newState: PeerConnection.IceGatheringState?) {
                Log.i(TAG, "ICE gathering state -> $newState")
            }

            override fun onIceCandidate(candidate: IceCandidate?) {
                if (candidate != null) {
                    Log.i(TAG, "Local ICE candidate: ${candidate.sdp}")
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
                Log.i(TAG, "onAddTrack: kind=${track?.kind()} id=${track?.id()}")
                if (track is VideoTrack) {
                    SurfaceRendererRegistry.setTrack("remote", track)
                }
            }

            override fun onTrack(transceiver: RtpTransceiver?) {
                val track = transceiver?.receiver?.track()
                Log.i(TAG, "onTrack: kind=${track?.kind()} id=${track?.id()}")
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
