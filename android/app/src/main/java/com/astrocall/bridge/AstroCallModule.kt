package com.astrocall.bridge

import android.view.WindowManager
import com.astrocall.core.AudioRouteState
import com.astrocall.core.CallCoordinator
import com.astrocall.core.CallState
import com.astrocall.core.CallStateSnapshot
import com.astrocall.core.ConnectionState
import com.astrocall.core.DiscoveredHost
import com.astrocall.core.IncomingCallInfo
import com.astrocall.core.NetworkStatus
import com.astrocall.core.RemoteMediaState
import com.astrocall.core.ServerState
import com.astrocall.specs.NativeAstroCallSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.annotations.ReactModule
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

@ReactModule(name = NativeAstroCallSpec.NAME)
class AstroCallModule(reactContext: ReactApplicationContext) :
    NativeAstroCallSpec(reactContext),
    CallCoordinator.EventSink {

    private val coordinator = CallCoordinator.getInstance(reactContext.applicationContext)
    private val ioScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    @Volatile private var isModuleActive = false

    override fun initialize() {
        super.initialize()
        isModuleActive = true
        coordinator.registerSink(this)
    }

    override fun invalidate() {
        isModuleActive = false
        coordinator.unregisterSink(this)
        updateKeepScreenOn(false)
        ioScope.cancel()
        super.invalidate()
    }

    // ---- HOST SERVER ----

    override fun startLocalServer(hostName: String, preferredPort: Double, promise: Promise) {
        ioScope.launch {
            try {
                val state = coordinator.startLocalServer(hostName, preferredPort.toInt())
                promise.resolve(state.toServerInfoMap())
            } catch (e: Exception) {
                promise.reject("E_SERVER_START", e.message, e)
            }
        }
    }

    override fun stopLocalServer(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.stopLocalServer()
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_SERVER_STOP", e.message, e)
            }
        }
    }

    // ---- DISCOVERY & CONNECTION ----

    override fun startDiscovery(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.startDiscovery()
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_DISCOVERY", e.message, e)
            }
        }
    }

    override fun stopDiscovery(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.stopDiscovery()
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_DISCOVERY", e.message, e)
            }
        }
    }

    override fun connectToHost(
        ip: String,
        port: Double,
        roomId: String,
        clientName: String,
        promise: Promise,
    ) {
        ioScope.launch {
            try {
                coordinator.connectToHost(ip, port.toInt(), roomId, clientName)
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_CONNECT", e.message, e)
            }
        }
    }

    override fun disconnectFromHost(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.disconnectFromHost()
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_DISCONNECT", e.message, e)
            }
        }
    }

    // ---- CALL CONTROL ----

    override fun startVideoCall(promise: Promise) {
        ioScope.launch {
            try {
                val callId = coordinator.startVideoCall()
                promise.resolve(callId)
            } catch (e: SecurityException) {
                promise.reject("E_PERMISSION_DENIED", e.message, e)
            } catch (e: Exception) {
                promise.reject("E_START_CALL", e.message, e)
            }
        }
    }

    override fun acceptCall(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.acceptCall()
                promise.resolve(null)
            } catch (e: SecurityException) {
                promise.reject("E_PERMISSION_DENIED", e.message, e)
            } catch (e: Exception) {
                promise.reject("E_ACCEPT_CALL", e.message, e)
            }
        }
    }

    override fun rejectCall(reason: String, promise: Promise) {
        ioScope.launch {
            try {
                coordinator.rejectCall(reason)
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_REJECT_CALL", e.message, e)
            }
        }
    }

    override fun cancelCall(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.cancelCall()
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_CANCEL_CALL", e.message, e)
            }
        }
    }

    override fun endCall(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.endCall()
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_END_CALL", e.message, e)
            }
        }
    }

    // ---- MEDIA & AUDIO ----

    override fun switchCamera(promise: Promise) {
        coordinator.switchCamera { facing, err ->
            if (facing != null) {
                promise.resolve(facing)
            } else {
                promise.reject("E_SWITCH_CAMERA", err ?: "Unable to switch camera")
            }
        }
    }

    override fun toggleMicrophone(promise: Promise) {
        try {
            promise.resolve(coordinator.toggleMicrophone())
        } catch (e: Exception) {
            promise.reject("E_TOGGLE_MIC", e.message, e)
        }
    }

    override fun toggleCamera(promise: Promise) {
        try {
            promise.resolve(coordinator.toggleCamera())
        } catch (e: Exception) {
            promise.reject("E_TOGGLE_CAM", e.message, e)
        }
    }

    override fun setAudioRoute(route: String, promise: Promise) {
        try {
            promise.resolve(coordinator.setAudioRoute(route))
        } catch (e: Exception) {
            promise.reject("E_AUDIO_ROUTE", e.message, e)
        }
    }

    override fun startLocalPreview(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.startLocalPreview()
                promise.resolve(null)
            } catch (e: SecurityException) {
                promise.reject("E_PERMISSION_DENIED", e.message, e)
            } catch (e: Exception) {
                promise.reject("E_PREVIEW", e.message, e)
            }
        }
    }

    override fun stopLocalPreview(promise: Promise) {
        ioScope.launch {
            try {
                coordinator.stopLocalPreview()
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("E_PREVIEW", e.message, e)
            }
        }
    }

    // ---- DIAGNOSTICS & SYSTEM ----

    override fun getNetworkStatus(promise: Promise) {
        try {
            promise.resolve(coordinator.getNetworkStatus().toWritableMap())
        } catch (e: Exception) {
            promise.reject("E_NETWORK", e.message, e)
        }
    }

    override fun getSystemSnapshot(promise: Promise) {
        try {
            promise.resolve(coordinator.getSystemSnapshotMap())
        } catch (e: Exception) {
            promise.reject("E_SNAPSHOT", e.message, e)
        }
    }

    override fun checkPermissions(promise: Promise) {
        try {
            promise.resolve(coordinator.checkPermissions().toWritableMap())
        } catch (e: Exception) {
            promise.reject("E_PERMISSIONS", e.message, e)
        }
    }

    override fun openAppSettings(promise: Promise) {
        try {
            coordinator.openAppSettings()
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("E_SETTINGS", e.message, e)
        }
    }

    override fun openWifiSettings(promise: Promise) {
        try {
            coordinator.openWifiSettings()
            promise.resolve(null)
        } catch (e: Exception) {
            promise.reject("E_SETTINGS", e.message, e)
        }
    }

    // ---- CallCoordinator.EventSink -> Typed TurboModule EventEmitters ----

    override fun onServerStateChanged(state: ServerState) {
        safeEmit { emitOnServerStateChanged(state.toWritableMap()) }
    }

    override fun onHostDiscovered(host: DiscoveredHost) {
        safeEmit { emitOnHostDiscovered(host.toWritableMap()) }
    }

    override fun onHostLost(serviceName: String) {
        safeEmit {
            emitOnHostLost(
                Arguments.createMap().apply { putString("serviceName", serviceName) }
            )
        }
    }

    override fun onConnectionStateChanged(state: ConnectionState) {
        safeEmit { emitOnConnectionStateChanged(state.toWritableMap()) }
    }

    override fun onIncomingCall(info: IncomingCallInfo) {
        safeEmit { emitOnIncomingCall(info.toWritableMap()) }
    }

    override fun onCallStateChanged(snapshot: CallStateSnapshot) {
        val keepAwake = snapshot.state in listOf(
            CallState.OUTGOING_RINGING,
            CallState.INCOMING_RINGING,
            CallState.CONNECTING_MEDIA,
            CallState.IN_CALL,
            CallState.RECONNECTING,
        )
        updateKeepScreenOn(keepAwake)
        safeEmit { emitOnCallStateChanged(snapshot.toWritableMap()) }
    }

    override fun onRemoteMediaStateChanged(state: RemoteMediaState) {
        safeEmit { emitOnRemoteMediaStateChanged(state.toWritableMap()) }
    }

    override fun onAudioRouteChanged(state: AudioRouteState) {
        safeEmit { emitOnAudioRouteChanged(state.toWritableMap()) }
    }

    override fun onNetworkStatusChanged(status: NetworkStatus) {
        safeEmit { emitOnNetworkStatusChanged(status.toWritableMap()) }
    }

    override fun onCallError(code: String, message: String, recoverable: Boolean) {
        safeEmit {
            emitOnCallError(
                Arguments.createMap().apply {
                    putString("code", code)
                    putString("message", message)
                    putBoolean("recoverable", recoverable)
                }
            )
        }
    }

    private fun safeEmit(block: () -> Unit) {
        if (!isModuleActive) return
        try {
            if (reactApplicationContext.hasActiveReactInstance()) {
                block()
            }
        } catch (_: Exception) {
        }
    }

    private fun updateKeepScreenOn(enabled: Boolean) {
        val activity = reactApplicationContext.currentActivity ?: return
        activity.runOnUiThread {
            try {
                if (enabled) {
                    activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                } else {
                    activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                }
            } catch (_: Exception) {
            }
        }
    }
}
