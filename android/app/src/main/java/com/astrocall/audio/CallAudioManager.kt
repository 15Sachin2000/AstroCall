package com.astrocall.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import com.astrocall.core.AudioRoute
import com.astrocall.core.AudioRouteState

class CallAudioManager(
    private val context: Context,
    private val listener: Listener,
) {
    interface Listener {
        fun onAudioRouteStateChanged(state: AudioRouteState)
        fun onAudioFocusInterruption(interrupted: Boolean)
    }

    private val appContext = context.applicationContext
    private val audioManager = appContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private val mainHandler = Handler(Looper.getMainLooper())

    private var savedMode: Int? = null
    private var savedSpeakerphone: Boolean? = null
    private var focusRequest: AudioFocusRequest? = null
    private var isCallAudioActive = false
    private var currentRoute = AudioRoute.SPEAKER
    private var interrupted = false

    private var ringPlayer: MediaPlayer? = null
    private var isRinging = false
    private var ringbackGenerator: ToneGenerator? = null
    private var isRingbackActive = false
    private val ringbackRunnable = object : Runnable {
        override fun run() {
            if (!isRingbackActive) return
            try {
                ringbackGenerator?.startTone(ToneGenerator.TONE_SUP_RINGTONE, 1_100)
            } catch (e: Exception) {
                Log.w(TAG, "Ringback tone warning: ${e.message}")
            }
            if (isRingbackActive) {
                mainHandler.postDelayed(this, 3_200L)
            }
        }
    }

    private val audioDeviceCallback = object : AudioDeviceCallback() {
        override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>?) {
            if (isCallAudioActive) emitState()
        }

        override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) {
            if (!isCallAudioActive) return
            val available = computeAvailableRoutes()
            if (!available.contains(currentRoute)) {
                currentRoute = if (available.contains(AudioRoute.WIRED)) {
                    AudioRoute.WIRED
                } else {
                    AudioRoute.SPEAKER
                }
                applyAudioRoute(currentRoute)
            }
            emitState()
        }
    }

    private val focusChangeListener = AudioManager.OnAudioFocusChangeListener { focusChange ->
        when (focusChange) {
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,
            AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK,
            AudioManager.AUDIOFOCUS_LOSS -> {
                interrupted = true
                listener.onAudioFocusInterruption(true)
                emitState()
            }
            AudioManager.AUDIOFOCUS_GAIN -> {
                if (interrupted) {
                    interrupted = false
                    listener.onAudioFocusInterruption(false)
                    emitState()
                }
            }
        }
    }

    fun startIncomingRing() {
        stopIncomingRing()
        isRinging = true
        val ringerMode = audioManager.ringerMode
        if (ringerMode == AudioManager.RINGER_MODE_SILENT) return

        try {
            val vibrator = getVibrator()
            val pattern = longArrayOf(0, 600, 900)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createWaveform(pattern, 0))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(pattern, 0)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Vibration error: ${e.message}")
        }

        if (ringerMode == AudioManager.RINGER_MODE_NORMAL) {
            try {
                val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                ringPlayer = MediaPlayer().apply {
                    setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    setDataSource(appContext, uri)
                    isLooping = true
                    prepare()
                    start()
                }
            } catch (e: Exception) {
                Log.w(TAG, "Ringtone playback warning: ${e.message}")
            }
        }
    }

    fun stopIncomingRing() {
        if (!isRinging && ringPlayer == null) return
        isRinging = false
        try {
            getVibrator()?.cancel()
        } catch (_: Exception) {
        }
        try {
            ringPlayer?.let { player ->
                if (player.isPlaying) player.stop()
                player.release()
            }
        } catch (_: Exception) {
        } finally {
            ringPlayer = null
        }
    }

    fun startOutgoingRingback() {
        stopOutgoingRingback()
        if (audioManager.ringerMode == AudioManager.RINGER_MODE_SILENT) return
        try {
            ringbackGenerator = ToneGenerator(AudioManager.STREAM_VOICE_CALL, 55)
            isRingbackActive = true
            mainHandler.post(ringbackRunnable)
        } catch (e: Exception) {
            Log.w(TAG, "Unable to initialize ringback tone: ${e.message}")
            stopOutgoingRingback()
        }
    }

    fun stopOutgoingRingback() {
        if (!isRingbackActive && ringbackGenerator == null) return
        isRingbackActive = false
        mainHandler.removeCallbacks(ringbackRunnable)
        try {
            ringbackGenerator?.stopTone()
            ringbackGenerator?.release()
        } catch (_: Exception) {
        } finally {
            ringbackGenerator = null
        }
    }

    fun startCallAudio() {
        stopIncomingRing()
        stopOutgoingRingback()
        if (isCallAudioActive) return
        isCallAudioActive = true
        interrupted = false

        savedMode = audioManager.mode
        @Suppress("DEPRECATION")
        savedSpeakerphone = audioManager.isSpeakerphoneOn

        requestVoiceFocus()
        audioManager.mode = AudioManager.MODE_IN_COMMUNICATION
        audioManager.registerAudioDeviceCallback(audioDeviceCallback, mainHandler)

        val available = computeAvailableRoutes()
        currentRoute = when {
            available.contains(AudioRoute.BLUETOOTH) -> AudioRoute.BLUETOOTH
            available.contains(AudioRoute.WIRED) -> AudioRoute.WIRED
            else -> AudioRoute.SPEAKER
        }
        applyAudioRoute(currentRoute)
        emitState()
    }

    fun setAudioRoute(route: AudioRoute): AudioRoute {
        val available = computeAvailableRoutes()
        val target = if (available.contains(route)) route else AudioRoute.SPEAKER
        currentRoute = target
        if (isCallAudioActive) {
            applyAudioRoute(target)
        }
        emitState()
        return target
    }

    fun getCurrentState(): AudioRouteState = AudioRouteState(
        currentRoute = currentRoute,
        availableRoutes = computeAvailableRoutes(),
        interruptedBySystem = interrupted,
    )

    fun stopCallAudio() {
        stopIncomingRing()
        stopOutgoingRingback()
        if (!isCallAudioActive) return
        isCallAudioActive = false
        interrupted = false

        try {
            audioManager.unregisterAudioDeviceCallback(audioDeviceCallback)
        } catch (_: Exception) {
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                audioManager.clearCommunicationDevice()
            } catch (_: Exception) {
            }
        } else {
            @Suppress("DEPRECATION")
            try {
                audioManager.stopBluetoothSco()
                audioManager.isBluetoothScoOn = false
            } catch (_: Exception) {
            }
        }

        @Suppress("DEPRECATION")
        savedSpeakerphone?.let { audioManager.isSpeakerphoneOn = it }
        savedMode?.let { audioManager.mode = it }
        savedSpeakerphone = null
        savedMode = null

        abandonVoiceFocus()
        currentRoute = AudioRoute.SPEAKER
        emitState()
    }

    private fun applyAudioRoute(route: AudioRoute) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val devices = audioManager.availableCommunicationDevices
            val match = when (route) {
                AudioRoute.SPEAKER -> devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_SPEAKER }
                AudioRoute.EARPIECE -> devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BUILTIN_EARPIECE }
                AudioRoute.BLUETOOTH -> devices.firstOrNull {
                    it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                        it.type == AudioDeviceInfo.TYPE_BLE_HEADSET ||
                        it.type == AudioDeviceInfo.TYPE_BLE_SPEAKER
                }
                AudioRoute.WIRED -> devices.firstOrNull {
                    it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                        it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                        it.type == AudioDeviceInfo.TYPE_USB_HEADSET
                }
            }
            if (match != null) {
                audioManager.setCommunicationDevice(match)
            }
        } else {
            @Suppress("DEPRECATION")
            when (route) {
                AudioRoute.SPEAKER -> {
                    audioManager.stopBluetoothSco()
                    audioManager.isBluetoothScoOn = false
                    audioManager.isSpeakerphoneOn = true
                }
                AudioRoute.EARPIECE, AudioRoute.WIRED -> {
                    audioManager.stopBluetoothSco()
                    audioManager.isBluetoothScoOn = false
                    audioManager.isSpeakerphoneOn = false
                }
                AudioRoute.BLUETOOTH -> {
                    audioManager.isSpeakerphoneOn = false
                    audioManager.startBluetoothSco()
                    audioManager.isBluetoothScoOn = true
                }
            }
        }
    }

    private fun computeAvailableRoutes(): List<AudioRoute> {
        val routes = mutableListOf(AudioRoute.SPEAKER, AudioRoute.EARPIECE)
        val outputs = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
        if (outputs.any {
                it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                    it.type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                    it.type == AudioDeviceInfo.TYPE_USB_HEADSET
            }
        ) {
            routes.add(AudioRoute.WIRED)
        }
        if (outputs.any {
                it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO ||
                    it.type == AudioDeviceInfo.TYPE_BLE_HEADSET
            }
        ) {
            routes.add(AudioRoute.BLUETOOTH)
        }
        return routes
    }

    private fun requestVoiceFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val req = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                .setOnAudioFocusChangeListener(focusChangeListener, mainHandler)
                .build()
            focusRequest = req
            audioManager.requestAudioFocus(req)
        } else {
            @Suppress("DEPRECATION")
            audioManager.requestAudioFocus(
                focusChangeListener,
                AudioManager.STREAM_VOICE_CALL,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT,
            )
        }
    }

    private fun abandonVoiceFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
            focusRequest = null
        } else {
            @Suppress("DEPRECATION")
            audioManager.abandonAudioFocus(focusChangeListener)
        }
    }

    private fun getVibrator(): Vibrator? {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val mgr = appContext.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
            mgr?.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            appContext.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
        }
    }

    private fun emitState() {
        listener.onAudioRouteStateChanged(getCurrentState())
    }

    companion object {
        private const val TAG = "CallAudioManager"
    }
}
