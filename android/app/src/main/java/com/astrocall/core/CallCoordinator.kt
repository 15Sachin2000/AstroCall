package com.astrocall.core

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.ProcessLifecycleOwner
import com.astrocall.audio.CallAudioManager
import com.astrocall.discovery.NsdDiscoveryManager
import com.astrocall.service.CallForegroundService
import com.astrocall.signaling.LocalSignalingClient
import com.astrocall.signaling.LocalSignalingServer
import com.astrocall.signaling.SignalMessage
import com.astrocall.webrtc.WebRtcEngine
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import org.webrtc.IceCandidate
import org.webrtc.PeerConnection
import java.util.UUID
import java.util.concurrent.CopyOnWriteArraySet
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.asCoroutineDispatcher

class CallCoordinator private constructor(private val appContext: Context) {

    interface EventSink {
        fun onServerStateChanged(state: ServerState)
        fun onHostDiscovered(host: DiscoveredHost)
        fun onHostLost(serviceName: String)
        fun onConnectionStateChanged(state: ConnectionState)
        fun onIncomingCall(info: IncomingCallInfo)
        fun onCallStateChanged(snapshot: CallStateSnapshot)
        fun onRemoteMediaStateChanged(state: RemoteMediaState)
        fun onAudioRouteChanged(state: AudioRouteState)
        fun onNetworkStatusChanged(status: NetworkStatus)
        fun onCallError(code: String, message: String, recoverable: Boolean)
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val teardownDispatcher = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val teardownScope = CoroutineScope(SupervisorJob() + teardownDispatcher)
    private val mainHandler = Handler(Looper.getMainLooper())
    private val stateLock = Any()
    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val sinks = CopyOnWriteArraySet<EventSink>()
    private val clientId = UUID.randomUUID().toString()
    private val cleaningUpCall = AtomicBoolean(false)

    // Current snapshot state
    @Volatile private var role: Role = Role.NONE
    @Volatile private var serverState: ServerState = ServerState()
    @Volatile private var connectionState: ConnectionState = ConnectionState()
    @Volatile private var callSnapshot: CallStateSnapshot = CallStateSnapshot()
    @Volatile private var remoteMediaState: RemoteMediaState = RemoteMediaState()
    @Volatile private var networkStatus: NetworkStatus = NetworkUtils.getLocalNetworkStatus(appContext)

    // Client target remembered for auto-reconnect
    private var targetHostIp: String = ""
    private var targetHostPort: Int = 8888
    private var targetRoomId: String = ""
    private var localDisplayName: String = Build.MODEL ?: "Android Device"

    // Subsystems
    private var signalingServer: LocalSignalingServer? = null
    private val signalingClient = LocalSignalingClient(ClientListener())
    private val nsdManager = NsdDiscoveryManager(appContext, NsdListener())
    private val webRtcEngine = WebRtcEngine(appContext, RtcListener())
    private val audioManager = CallAudioManager(appContext, AudioListener())
    private val networkMonitor = NetworkMonitor(appContext) { status ->
        handleNetworkChanged(status)
    }

    private var ringTimeoutJob: Job? = null
    private var reconnectJob: Job? = null
    private var reconnectDeadlineJob: Job? = null
    private var idleReconnectDeadlineJob: Job? = null
    private var lastEmittedNetworkStatus: NetworkStatus? = null
    private var awaitingIceRestartOffer = false
    private var reconnectingFromInitialConnect = false
    private var isAppInForeground = true

    init {
        networkMonitor.start()
        mainHandler.post {
            try {
                ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
                    override fun onStart(owner: LifecycleOwner) {
                        isAppInForeground = true
                        networkMonitor.notifyCurrent()
                    }

                    override fun onStop(owner: LifecycleOwner) {
                        isAppInForeground = false
                    }
                })
            } catch (e: Exception) {
                Log.w(TAG, "Lifecycle observer warning: ${e.message}")
            }
        }
    }

    fun registerSink(sink: EventSink) {
        sinks.add(sink)
    }

    fun unregisterSink(sink: EventSink) {
        sinks.remove(sink)
    }

    fun getNetworkStatus(): NetworkStatus {
        networkStatus = NetworkUtils.getLocalNetworkStatus(appContext)
        return networkStatus
    }

    fun checkPermissions(): PermissionStatus {
        val cam = hasPermission(Manifest.permission.CAMERA)
        val mic = hasPermission(Manifest.permission.RECORD_AUDIO)
        val notif = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            hasPermission(Manifest.permission.POST_NOTIFICATIONS)
        } else {
            true
        }
        val bt = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            hasPermission(Manifest.permission.BLUETOOTH_CONNECT)
        } else {
            true
        }
        return PermissionStatus(
            camera = if (cam) "GRANTED" else "DENIED",
            microphone = if (mic) "GRANTED" else "DENIED",
            notifications = if (notif) "GRANTED" else "DENIED",
            bluetooth = if (bt) "GRANTED" else "DENIED",
            allCoreGranted = cam && mic,
        )
    }

    fun openAppSettings() {
        val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
            data = Uri.fromParts("package", appContext.packageName, null)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        appContext.startActivity(intent)
    }

    fun openWifiSettings() {
        val intent = Intent(Settings.ACTION_WIFI_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        appContext.startActivity(intent)
    }

    fun getSystemSnapshotMap(): WritableMap = Arguments.createMap().apply {
        val audio = audioManager.getCurrentState()
        putString("role", role.name)
        putString("serverStatus", serverState.status.name)
        putString("serverIp", serverState.ip)
        putInt("serverPort", serverState.port)
        putString("roomId", serverState.roomId.ifBlank { connectionState.roomId })
        putString("hostName", serverState.hostName.ifBlank { localDisplayName })
        putBoolean("nsdRegistered", serverState.nsdRegistered)
        putString("connectionStatus", connectionState.status.name)
        putString("peerName", connectionState.peerName)
        putString("peerIp", connectionState.peerIp)
        putString("callState", callSnapshot.state.name)
        putString("callId", callSnapshot.callId)
        putBoolean("isMicEnabled", callSnapshot.isMicEnabled)
        putBoolean("isCameraEnabled", callSnapshot.isCameraEnabled)
        putString("cameraFacing", callSnapshot.cameraFacing)
        putString("currentAudioRoute", audio.currentRoute.name)
        putArray("availableAudioRoutes", audio.availableRoutes.map { it.name }.toWritableArray())
        putBoolean("remoteMicEnabled", remoteMediaState.micEnabled)
        putBoolean("remoteCameraEnabled", remoteMediaState.cameraEnabled)
        putString("deviceModel", Build.MODEL ?: "Android Device")
        putString("recentHostsJson", loadRecentHostsJson())
    }

    // ---- HOST SERVER ----

    fun startLocalServer(hostName: String, preferredPort: Int): ServerState {
        val status = getNetworkStatus()
        if (!status.isLocalReady) {
            throw IllegalStateException("Connect to a Wi-Fi network or enable Mobile Hotspot first.")
        }

        stopLocalServerInternal()
        disconnectFromHostInternal()

        val safeName = hostName.trim().ifBlank { Build.MODEL ?: "Host" }
        val roomId = NetworkUtils.generateRoomId()
        val port = if (preferredPort in 1024..65535) preferredPort else 8888

        synchronized(stateLock) {
            role = Role.HOST
            localDisplayName = safeName
            updateServerState(
                ServerState(
                    status = ServerStatus.STARTING,
                    ip = status.localIp,
                    port = port,
                    roomId = roomId,
                    hostName = safeName,
                )
            )
            updateConnectionState(
                ConnectionState(role = Role.HOST, status = ConnectionStatus.DISCONNECTED, roomId = roomId)
            )
        }

        val server = LocalSignalingServer(safeName, roomId, ServerListener())
        signalingServer = server
        val boundPort = server.start(port)
            ?: throw IllegalStateException(serverState.error ?: "Unable to start local signaling server")

        synchronized(stateLock) {
            updateServerState(
                serverState.copy(
                    status = ServerStatus.LISTENING,
                    ip = status.localIp,
                    port = boundPort,
                    roomId = roomId,
                    hostName = safeName,
                    error = null,
                )
            )
        }

        nsdManager.registerHostService(safeName, status.localIp, boundPort, roomId)
        CallForegroundService.startHostIdle(appContext, roomId, "${status.localIp}:$boundPort")
        return serverState
    }

    fun stopLocalServer() {
        stopLocalServerInternal()
    }

    private fun stopLocalServerInternal() {
        val hadClient = signalingServer?.hasConnectedClient() == true
        if (hadClient) {
            signalingServer?.send(SignalMessage.RoomClosed("The host closed the room."))
            try {
                Thread.sleep(60)
            } catch (_: Exception) {
            }
        }
        cleanupCallInternal(sendSignalReason = "SERVER_STOPPED", endReason = "The host closed the room", keepConnection = false)
        nsdManager.unregisterHostService()
        signalingServer?.stop()
        signalingServer = null
        synchronized(stateLock) {
            if (role == Role.HOST) role = Role.NONE
            updateServerState(ServerState(status = ServerStatus.STOPPED))
            updateConnectionState(ConnectionState())
            updateCallState(CallStateSnapshot())
        }
        CallForegroundService.stop(appContext)
    }

    // ---- CLIENT DISCOVERY & CONNECTION ----

    fun startDiscovery() {
        nsdManager.startDiscovery()
    }

    fun stopDiscovery() {
        nsdManager.stopDiscovery()
    }

    fun connectToHost(ip: String, port: Int, roomId: String, clientName: String) {
        val cleanIp = ip.trim()
        val cleanRoom = NetworkUtils.normalizeRoomId(roomId)
        val cleanName = clientName.trim().ifBlank { Build.MODEL ?: "Client" }

        if (!NetworkUtils.isValidIpv4(cleanIp)) {
            throw IllegalArgumentException("Enter a valid IPv4 address (e.g., 192.168.1.42).")
        }
        if (!NetworkUtils.isLocalNetworkIpv4(cleanIp)) {
            throw IllegalArgumentException("Enter a local Wi-Fi or Hotspot IP address (e.g., 192.168.x.x or 10.x.x.x).")
        }
        if (port !in 1024..65535) {
            throw IllegalArgumentException("Port must be between 1024 and 65535.")
        }
        if (cleanRoom.isBlank()) {
            throw IllegalArgumentException("Enter the Host's Room Code.")
        }

        stopLocalServerInternal()
        nsdManager.stopDiscovery()

        synchronized(stateLock) {
            role = Role.CLIENT
            targetHostIp = cleanIp
            targetHostPort = port
            targetRoomId = cleanRoom
            localDisplayName = cleanName
            updateConnectionState(
                ConnectionState(
                    role = Role.CLIENT,
                    status = ConnectionStatus.CONNECTING,
                    peerIp = cleanIp,
                    roomId = cleanRoom,
                )
            )
        }

        signalingClient.connect(cleanIp, port, cleanRoom, clientId, cleanName)
    }

    fun disconnectFromHost() {
        disconnectFromHostInternal()
    }

    private fun disconnectFromHostInternal() {
        cancelReconnectJobs()
        cleanupCallInternal(sendSignalReason = "DISCONNECTED", endReason = "Disconnected from Host", keepConnection = false)
        signalingClient.disconnect(intentional = true)
        webRtcEngine.stopLocalPreviewIfNotInCall()
        synchronized(stateLock) {
            if (role == Role.CLIENT) role = Role.NONE
            targetHostIp = ""
            targetRoomId = ""
            updateConnectionState(ConnectionState())
            updateCallState(CallStateSnapshot())
        }
    }

    // ---- CALL LIFECYCLE ----

    fun startLocalPreview() {
        if (!checkPermissions().allCoreGranted) {
            throw SecurityException("Camera and microphone permissions are required.")
        }
        webRtcEngine.startLocalPreviewOnly()
    }

    fun stopLocalPreview() {
        synchronized(stateLock) {
            if (callSnapshot.state != CallState.IDLE && callSnapshot.state != CallState.ENDED) {
                return
            }
        }
        webRtcEngine.stopLocalPreviewIfNotInCall()
    }

    fun startVideoCall(): String {
        if (!checkPermissions().allCoreGranted) {
            throw SecurityException("Grant Camera and Microphone permissions before placing a call.")
        }
        synchronized(stateLock) {
            if (role != Role.CLIENT || connectionState.status != ConnectionStatus.ROOM_JOINED) {
                throw IllegalStateException("Connect to a Host room before starting a video call.")
            }
            if (callSnapshot.state != CallState.IDLE && callSnapshot.state != CallState.ENDED) {
                throw IllegalStateException("A call is already in progress.")
            }
        }

        val callId = UUID.randomUUID().toString()
        synchronized(stateLock) {
            remoteMediaState = RemoteMediaState(micEnabled = true, cameraEnabled = true)
            updateCallState(
                CallStateSnapshot(
                    state = CallState.OUTGOING_RINGING,
                    callId = callId,
                    peerName = connectionState.peerName,
                    isMicEnabled = true,
                    isCameraEnabled = true,
                    cameraFacing = "front",
                )
            )
        }
        emitRemoteMediaState()
        webRtcEngine.startLocalPreviewOnly()

        val sent = signalingClient.send(SignalMessage.CallRequest(callId, localDisplayName))
        if (!sent) {
            cleanupCallInternal(sendSignalReason = null, endReason = "Unable to reach Host", keepConnection = true)
            throw IllegalStateException("Lost connection to Host while placing call.")
        }

        audioManager.startOutgoingRingback()
        CallForegroundService.start(
            appContext,
            "AstroCall Outgoing Call",
            "Calling ${connectionState.peerName.ifBlank { "other phone" }}...",
        )
        startRingTimeout(callId)
        return callId
    }

    fun acceptCall() {
        if (!checkPermissions().allCoreGranted) {
            rejectCall("PERMISSION_DENIED")
            throw SecurityException("Grant Camera and Microphone permissions to answer video calls.")
        }

        val currentCallId: String
        val peerName: String
        synchronized(stateLock) {
            if (role != Role.HOST || callSnapshot.state != CallState.INCOMING_RINGING) {
                throw IllegalStateException("No incoming call to accept.")
            }
            currentCallId = callSnapshot.callId
            peerName = callSnapshot.peerName
        }

        ringTimeoutJob?.cancel()
        audioManager.stopIncomingRing()

        synchronized(stateLock) {
            updateCallState(callSnapshot.copy(state = CallState.CONNECTING_MEDIA, endReason = null))
        }

        audioManager.startCallAudio()
        CallForegroundService.start(appContext, "AstroCall Video Call", "In call with $peerName")

        val prepared = webRtcEngine.prepareCallSession(
            micEnabled = callSnapshot.isMicEnabled,
            cameraEnabled = callSnapshot.isCameraEnabled,
        )
        if (!prepared) {
            sendActiveSignal(SignalMessage.CallEnd(currentCallId, "MEDIA_INIT_FAILED"))
            cleanupCallInternal(
                sendSignalReason = null,
                endReason = "Failed initializing camera/audio",
                keepConnection = true,
            )
            throw IllegalStateException("Failed initializing camera/audio for call.")
        }

        sendActiveSignal(SignalMessage.CallAccept(currentCallId))
    }

    fun rejectCall(reason: String = "USER_DECLINED") {
        val currentCallId: String
        synchronized(stateLock) {
            if (callSnapshot.state != CallState.INCOMING_RINGING) return
            currentCallId = callSnapshot.callId
        }
        ringTimeoutJob?.cancel()
        audioManager.stopIncomingRing()
        sendActiveSignal(SignalMessage.CallReject(currentCallId, reason))
        synchronized(stateLock) {
            updateCallState(CallStateSnapshot(state = CallState.IDLE))
        }
        restoreHostIdleNotificationIfNeeded()
    }

    fun cancelCall() {
        val currentCallId: String
        synchronized(stateLock) {
            if (callSnapshot.state != CallState.OUTGOING_RINGING) return
            currentCallId = callSnapshot.callId
        }
        ringTimeoutJob?.cancel()
        audioManager.stopOutgoingRingback()
        sendActiveSignal(SignalMessage.CallCancel(currentCallId))
        webRtcEngine.stopLocalPreviewIfNotInCall()
        if (role == Role.CLIENT) {
            CallForegroundService.stop(appContext)
        }
        synchronized(stateLock) {
            updateCallState(CallStateSnapshot(state = CallState.IDLE))
        }
    }

    fun endCall() {
        val cleaned = cleanupCallInternal(sendSignalReason = "HANGUP", endReason = "Call ended", keepConnection = true)
        if (!cleaned) {
            // Even if a prior teardown was still draining WebRTC resources, never leave the user stuck on VideoCallScreen.
            ringTimeoutJob?.cancel()
            cancelReconnectJobs()
            webRtcEngine.invalidateSession()
            synchronized(stateLock) {
                val activeCallId = callSnapshot.callId
                if (callSnapshot.state != CallState.IDLE && callSnapshot.state != CallState.ENDED) {
                    updateCallState(
                        CallStateSnapshot(
                            state = CallState.ENDED,
                            callId = activeCallId,
                            peerName = connectionState.peerName,
                            endReason = "Call ended",
                        )
                    )
                }
            }
        }
    }

    fun endCallFromNotification() {
        endCall()
    }

    fun onAppTaskRemoved() {
        cleanupCallInternal(sendSignalReason = "APP_TERMINATED", endReason = "App closed", keepConnection = false)
        nsdManager.unregisterHostService()
        nsdManager.stopDiscovery()
        signalingServer?.stop()
        signalingClient.disconnect(intentional = true)
    }

    // ---- MEDIA CONTROLS ----

    fun switchCamera(onComplete: (String?, String?) -> Unit) {
        webRtcEngine.switchCamera { facing, err ->
            if (facing != null) {
                synchronized(stateLock) {
                    updateCallState(callSnapshot.copy(cameraFacing = facing))
                }
            }
            onComplete(facing, err)
        }
    }

    fun toggleMicrophone(): Boolean {
        val enabled = webRtcEngine.toggleMicrophone()
        synchronized(stateLock) {
            updateCallState(callSnapshot.copy(isMicEnabled = enabled))
        }
        val callId = callSnapshot.callId
        if (callId.isNotEmpty()) {
            sendActiveSignal(
                SignalMessage.MediaStateUpdate(callId, enabled, callSnapshot.isCameraEnabled)
            )
        }
        return enabled
    }

    fun toggleCamera(): Boolean {
        val enabled = webRtcEngine.toggleCamera()
        synchronized(stateLock) {
            updateCallState(callSnapshot.copy(isCameraEnabled = enabled))
        }
        val callId = callSnapshot.callId
        if (callId.isNotEmpty()) {
            sendActiveSignal(
                SignalMessage.MediaStateUpdate(callId, callSnapshot.isMicEnabled, enabled)
            )
        }
        return enabled
    }

    fun setAudioRoute(routeStr: String): String {
        val route = try {
            AudioRoute.valueOf(routeStr.uppercase())
        } catch (_: Exception) {
            AudioRoute.SPEAKER
        }
        return audioManager.setAudioRoute(route).name
    }

    // ---- INTERNAL EVENT HANDLERS ----

    private inner class ServerListener : LocalSignalingServer.Listener {
        override fun onServerStarted(boundPort: Int) = Unit

        override fun onServerFailed(error: String) {
            synchronized(stateLock) {
                updateServerState(serverState.copy(status = ServerStatus.ERROR, error = error))
            }
            emitError("E_SERVER_START", error, recoverable = true)
        }

        override fun onClientJoined(clientName: String, clientIp: String, reconnected: Boolean) {
            cancelWsReconnectJob()
            synchronized(stateLock) {
                updateConnectionState(
                    ConnectionState(
                        role = Role.HOST,
                        status = ConnectionStatus.ROOM_JOINED,
                        peerName = clientName,
                        peerIp = clientIp,
                        roomId = serverState.roomId,
                    )
                )
            }
            if (reconnected) {
                Log.i(TAG, "Client $clientName reconnected over signaling")
            }
        }

        override fun onClientDisconnected(reason: String) {
            Log.i(TAG, "ServerListener onClientDisconnected: $reason (callState=${callSnapshot.state})")
            synchronized(stateLock) {
                if (callSnapshot.state in listOf(CallState.IN_CALL, CallState.CONNECTING_MEDIA, CallState.RECONNECTING)) {
                    enterReconnectingState("Peer connection interrupted")
                } else {
                    if (callSnapshot.state == CallState.INCOMING_RINGING) {
                        ringTimeoutJob?.cancel()
                        audioManager.stopIncomingRing()
                        updateCallState(CallStateSnapshot(state = CallState.IDLE))
                    }
                    updateConnectionState(
                        connectionState.copy(
                            status = ConnectionStatus.DISCONNECTED,
                            peerName = "",
                            peerIp = "",
                            reason = reason,
                        )
                    )
                }
            }
        }

        override fun onSignalMessage(message: SignalMessage) {
            handleIncomingSignal(message)
        }
    }

    private inner class ClientListener : LocalSignalingClient.Listener {
        override fun onConnectedToRoom(hostName: String, roomId: String) {
            val wasCallReconnecting = callSnapshot.state == CallState.RECONNECTING
            cancelWsReconnectJob()
            idleReconnectDeadlineJob?.cancel()
            idleReconnectDeadlineJob = null
            synchronized(stateLock) {
                updateConnectionState(
                    ConnectionState(
                        role = Role.CLIENT,
                        status = ConnectionStatus.ROOM_JOINED,
                        peerName = hostName,
                        peerIp = targetHostIp,
                        roomId = roomId,
                    )
                )
            }
            if (targetHostIp.isNotBlank()) {
                saveRecentHost(hostName, targetHostIp, targetHostPort, roomId)
            }
            if (wasCallReconnecting && callSnapshot.callId.isNotEmpty()) {
                Log.i(TAG, "Client signaling restored mid-call; triggering ICE restart")
                awaitingIceRestartOffer = true
                webRtcEngine.createOffer(isIceRestart = true)
            }
        }

        override fun onJoinRejected(reason: String, message: String) {
            cancelReconnectJobs()
            synchronized(stateLock) {
                updateConnectionState(
                    ConnectionState(
                        role = Role.CLIENT,
                        status = ConnectionStatus.FAILED,
                        peerIp = targetHostIp,
                        roomId = targetRoomId,
                        reason = message,
                    )
                )
            }
            emitError("E_JOIN_$reason", message, recoverable = true)
        }

        override fun onDisconnected(reason: String, unexpected: Boolean) {
            if (!unexpected) return
            val hostStopped = reason.contains("Host stopped", ignoreCase = true)
            val activeCall = callSnapshot.state in listOf(
                CallState.IN_CALL,
                CallState.CONNECTING_MEDIA,
                CallState.RECONNECTING,
            )
            if (activeCall) {
                if (hostStopped) {
                    cleanupCallInternal(sendSignalReason = null, endReason = "The host closed the room", keepConnection = false)
                    emitError("E_HOST_STOPPED", "The host closed the room.", recoverable = true)
                } else {
                    enterReconnectingState("Connection lost — trying to reconnect...")
                    scheduleClientAutoReconnect()
                }
            } else if (callSnapshot.state == CallState.OUTGOING_RINGING) {
                cleanupCallInternal(sendSignalReason = null, endReason = "The other phone disconnected", keepConnection = false)
                synchronized(stateLock) {
                    updateConnectionState(
                        connectionState.copy(status = ConnectionStatus.FAILED, reason = reason)
                    )
                }
            } else if (hostStopped) {
                cancelReconnectJobs()
                webRtcEngine.stopLocalPreviewIfNotInCall()
                synchronized(stateLock) {
                    updateConnectionState(
                        ConnectionState(
                            role = Role.CLIENT,
                            status = ConnectionStatus.DISCONNECTED,
                            reason = "The host closed the room.",
                        )
                    )
                }
                emitError("E_HOST_STOPPED", "The host closed the room.", recoverable = true)
            } else if (connectionState.status == ConnectionStatus.ROOM_JOINED ||
                connectionState.status == ConnectionStatus.RECONNECTING
            ) {
                enterIdleReconnectingState(reason)
                scheduleClientAutoReconnect()
            } else {
                synchronized(stateLock) {
                    updateConnectionState(
                        connectionState.copy(status = ConnectionStatus.FAILED, reason = reason)
                    )
                }
                emitError("E_WS_DISCONNECTED", reason, recoverable = true)
            }
        }

        override fun onSignalMessage(message: SignalMessage) {
            handleIncomingSignal(message)
        }
    }

    private inner class NsdListener : NsdDiscoveryManager.Listener {
        override fun onRegistrationChanged(registered: Boolean) {
            synchronized(stateLock) {
                updateServerState(serverState.copy(nsdRegistered = registered))
            }
        }

        override fun onHostDiscovered(host: DiscoveredHost) {
            sinks.forEach { it.onHostDiscovered(host) }
        }

        override fun onHostLost(serviceName: String) {
            sinks.forEach { it.onHostLost(serviceName) }
        }

        override fun onDiscoveryError(message: String) {
            emitError("E_NSD_DISCOVERY", message, recoverable = true)
        }
    }

    private inner class RtcListener : WebRtcEngine.Listener {
        override fun onLocalIceCandidate(candidate: IceCandidate) {
            val callId = callSnapshot.callId
            if (callId.isEmpty()) return
            sendActiveSignal(
                SignalMessage.IceCandidateMsg(
                    callId = callId,
                    sdpMid = candidate.sdpMid ?: "0",
                    sdpMLineIndex = candidate.sdpMLineIndex,
                    candidate = candidate.sdp,
                )
            )
        }

        override fun onIceConnectionStateChanged(state: PeerConnection.IceConnectionState) {
            when (state) {
                PeerConnection.IceConnectionState.CONNECTED,
                PeerConnection.IceConnectionState.COMPLETED -> {
                    reconnectingFromInitialConnect = false
                    cancelReconnectJobs()
                    val sigConnected = isSignalingSocketHealthy()
                    synchronized(stateLock) {
                        if (callSnapshot.state == CallState.CONNECTING_MEDIA ||
                            callSnapshot.state == CallState.RECONNECTING
                        ) {
                            updateCallState(
                                callSnapshot.copy(
                                    state = CallState.IN_CALL,
                                    reconnectDeadlineMs = null,
                                    endReason = null,
                                )
                            )
                        }
                        if (sigConnected && connectionState.status == ConnectionStatus.RECONNECTING) {
                            updateConnectionState(
                                connectionState.copy(
                                    status = ConnectionStatus.ROOM_JOINED,
                                    reason = null,
                                )
                            )
                        }
                    }
                }
                PeerConnection.IceConnectionState.DISCONNECTED -> {
                    if (callSnapshot.state == CallState.IN_CALL) {
                        val wsOpen = signalingClient.isConnected()
                        enterReconnectingState("Network unstable — restoring video...")
                        if (role == Role.CLIENT) {
                            if (wsOpen) {
                                webRtcEngine.createOffer(isIceRestart = true)
                            } else {
                                scheduleClientAutoReconnect()
                            }
                        }
                    }
                }
                PeerConnection.IceConnectionState.FAILED -> {
                    if (callSnapshot.state in listOf(
                            CallState.IN_CALL,
                            CallState.CONNECTING_MEDIA,
                            CallState.RECONNECTING,
                        )
                    ) {
                        val fromInitial = callSnapshot.state == CallState.CONNECTING_MEDIA || reconnectingFromInitialConnect
                        val wsOpen = signalingClient.isConnected()
                        val msg = if (fromInitial) {
                            "Having trouble connecting video — retrying..."
                        } else {
                            "Connection dropped — trying to reconnect..."
                        }
                        enterReconnectingState(msg, initialConnectFailed = fromInitial)
                        if (role == Role.CLIENT) {
                            if (wsOpen) {
                                webRtcEngine.createOffer(isIceRestart = true)
                            } else {
                                scheduleClientAutoReconnect()
                            }
                        }
                    }
                }
                else -> Unit
            }
        }

        override fun onLocalOfferCreated(sdp: String, isIceRestart: Boolean) {
            val callId = callSnapshot.callId
            if (callId.isEmpty()) return
            awaitingIceRestartOffer = false
            val sent = sendActiveSignal(SignalMessage.SdpOffer(callId, sdp, isIceRestart))
            if (!sent && callSnapshot.state == CallState.CONNECTING_MEDIA) {
                cleanupCallInternal(sendSignalReason = null, endReason = "Connection lost while starting video", keepConnection = true)
                emitError("E_WEBRTC_SIGNAL", "Lost connection while starting video.", recoverable = true)
            }
        }

        override fun onLocalAnswerCreated(sdp: String) {
            val callId = callSnapshot.callId
            if (callId.isEmpty()) return
            val sent = sendActiveSignal(SignalMessage.SdpAnswer(callId, sdp))
            if (!sent && callSnapshot.state == CallState.CONNECTING_MEDIA) {
                cleanupCallInternal(sendSignalReason = null, endReason = "Connection lost while starting video", keepConnection = true)
                emitError("E_WEBRTC_SIGNAL", "Lost connection while starting video.", recoverable = true)
            }
        }

        override fun onWebRtcError(message: String, fatal: Boolean) {
            Log.e(TAG, "WebRTC error (fatal=$fatal): $message")
            val activeSetup = callSnapshot.state in listOf(
                CallState.CONNECTING_MEDIA,
                CallState.OUTGOING_RINGING,
                CallState.INCOMING_RINGING,
            )
            if (fatal && activeSetup) {
                cleanupCallInternal(
                    sendSignalReason = "MEDIA_INIT_FAILED",
                    endReason = "Could not start video — $message",
                    keepConnection = true,
                )
                emitError("E_WEBRTC", message, recoverable = false)
            } else {
                emitError("E_WEBRTC", message, recoverable = true)
            }
        }
    }

    private inner class AudioListener : CallAudioManager.Listener {
        override fun onAudioRouteStateChanged(state: AudioRouteState) {
            sinks.forEach { it.onAudioRouteChanged(state) }
        }

        override fun onAudioFocusInterruption(interrupted: Boolean) {
            webRtcEngine.setMicrophoneMutedBySystem(interrupted)
        }
    }

    private fun handleIncomingSignal(msg: SignalMessage) {
        when (msg) {
            is SignalMessage.CallRequest -> {
                synchronized(stateLock) {
                    if (role != Role.HOST) return
                    if (callSnapshot.state != CallState.IDLE && callSnapshot.state != CallState.ENDED) {
                        sendActiveSignal(SignalMessage.CallReject(msg.callId, "BUSY"))
                        return
                    }
                    remoteMediaState = RemoteMediaState(micEnabled = true, cameraEnabled = true)
                    updateCallState(
                        CallStateSnapshot(
                            state = CallState.INCOMING_RINGING,
                            callId = msg.callId,
                            peerName = msg.callerName,
                            isMicEnabled = true,
                            isCameraEnabled = true,
                            cameraFacing = "front",
                        )
                    )
                }
                emitRemoteMediaState()
                audioManager.startIncomingRing()
                startRingTimeout(msg.callId)
                if (!isAppInForeground) {
                    CallForegroundService.showIncomingCall(appContext, msg.callerName, serverState.roomId)
                }
                val incoming = IncomingCallInfo(
                    callId = msg.callId,
                    callerName = msg.callerName,
                    callerIp = connectionState.peerIp,
                    roomId = serverState.roomId,
                )
                sinks.forEach { it.onIncomingCall(incoming) }
            }

            is SignalMessage.CallAccept -> {
                synchronized(stateLock) {
                    if (role != Role.CLIENT ||
                        callSnapshot.state != CallState.OUTGOING_RINGING ||
                        callSnapshot.callId != msg.callId
                    ) {
                        return
                    }
                    updateCallState(callSnapshot.copy(state = CallState.CONNECTING_MEDIA, endReason = null))
                }
                ringTimeoutJob?.cancel()
                audioManager.startCallAudio()
                CallForegroundService.start(
                    appContext,
                    "AstroCall Video Call",
                    "In call with ${connectionState.peerName}",
                )
                val prepared = webRtcEngine.prepareCallSession(
                    micEnabled = callSnapshot.isMicEnabled,
                    cameraEnabled = callSnapshot.isCameraEnabled,
                )
                if (prepared) {
                    webRtcEngine.createOffer(isIceRestart = false)
                } else {
                    cleanupCallInternal("MEDIA_INIT_FAILED", "Unable to initialize media", keepConnection = true)
                }
            }

            is SignalMessage.CallReject -> {
                synchronized(stateLock) {
                    if (callSnapshot.callId != msg.callId || callSnapshot.state != CallState.OUTGOING_RINGING) {
                        return
                    }
                }
                ringTimeoutJob?.cancel()
                audioManager.stopOutgoingRingback()
                webRtcEngine.stopLocalPreviewIfNotInCall()
                if (role == Role.CLIENT) {
                    CallForegroundService.stop(appContext)
                }
                val text = if (msg.reason == "BUSY") "Host is busy on another call" else "Host declined the call"
                synchronized(stateLock) {
                    updateCallState(CallStateSnapshot(state = CallState.ENDED, callId = msg.callId, peerName = connectionState.peerName, endReason = text))
                }
            }

            is SignalMessage.CallCancel -> {
                synchronized(stateLock) {
                    if (callSnapshot.callId != msg.callId || callSnapshot.state != CallState.INCOMING_RINGING) {
                        return
                    }
                    ringTimeoutJob?.cancel()
                    audioManager.stopIncomingRing()
                    updateCallState(CallStateSnapshot(state = CallState.IDLE))
                }
                restoreHostIdleNotificationIfNeeded()
            }

            is SignalMessage.SdpOffer -> {
                if (callSnapshot.callId != msg.callId) return
                webRtcEngine.handleRemoteOfferAndCreateAnswer(msg.sdp)
            }

            is SignalMessage.SdpAnswer -> {
                if (callSnapshot.callId != msg.callId) return
                webRtcEngine.handleRemoteAnswer(msg.sdp)
            }

            is SignalMessage.IceCandidateMsg -> {
                if (callSnapshot.callId != msg.callId) return
                webRtcEngine.addRemoteIceCandidate(msg.sdpMid, msg.sdpMLineIndex, msg.candidate)
            }

            is SignalMessage.MediaStateUpdate -> {
                if (callSnapshot.callId != msg.callId) return
                remoteMediaState = RemoteMediaState(
                    micEnabled = msg.micEnabled,
                    cameraEnabled = msg.cameraEnabled,
                )
                emitRemoteMediaState()
            }

            is SignalMessage.CallEnd -> {
                if (callSnapshot.callId.isNotEmpty() && callSnapshot.callId != msg.callId) return
                val readable = when (msg.reason) {
                    "TIMEOUT" -> "No answer"
                    "SERVER_STOPPED" -> "The host closed the room"
                    "APP_TERMINATED" -> "The other person closed the app"
                    "NETWORK_LOST" -> "Connection lost"
                    else -> "${connectionState.peerName.ifBlank { "The other person" }} ended the call"
                }
                cleanupCallInternal(sendSignalReason = null, endReason = readable, keepConnection = true)
            }

            is SignalMessage.RoomClosed -> {
                cancelReconnectJobs()
                val active = callSnapshot.state != CallState.IDLE && callSnapshot.state != CallState.ENDED
                if (active) {
                    cleanupCallInternal(sendSignalReason = null, endReason = msg.reason, keepConnection = false)
                } else {
                    webRtcEngine.stopLocalPreviewIfNotInCall()
                    synchronized(stateLock) {
                        updateConnectionState(
                            ConnectionState(
                                role = Role.CLIENT,
                                status = ConnectionStatus.DISCONNECTED,
                                reason = msg.reason,
                            )
                        )
                    }
                }
                emitError("E_HOST_STOPPED", msg.reason, recoverable = true)
            }

            else -> Unit
        }
    }

    private fun handleNetworkChanged(status: NetworkStatus) {
        networkStatus = status
        if (status != lastEmittedNetworkStatus) {
            lastEmittedNetworkStatus = status
            sinks.forEach { it.onNetworkStatusChanged(status) }
        }

        if (role == Role.HOST &&
            serverState.status == ServerStatus.LISTENING &&
            status.isLocalReady &&
            status.localIp != serverState.ip
        ) {
            val updated = serverState.copy(ip = status.localIp)
            synchronized(stateLock) {
                updateServerState(updated)
            }
            nsdManager.registerHostService(updated.hostName, status.localIp, updated.port, updated.roomId)
            if (callSnapshot.state == CallState.IDLE || callSnapshot.state == CallState.ENDED) {
                CallForegroundService.startHostIdle(appContext, updated.roomId, "${status.localIp}:${updated.port}")
            }
        }

        if (role == Role.CLIENT &&
            (callSnapshot.state == CallState.RECONNECTING || connectionState.status == ConnectionStatus.RECONNECTING) &&
            status.isLocalReady &&
            !signalingClient.isConnected()
        ) {
            scheduleClientAutoReconnect(immediate = true)
        }
    }

    private fun startRingTimeout(callId: String) {
        ringTimeoutJob?.cancel()
        ringTimeoutJob = scope.launch {
            delay(45_000L)
            synchronized(stateLock) {
                if (callSnapshot.callId != callId) return@launch
                if (callSnapshot.state != CallState.OUTGOING_RINGING &&
                    callSnapshot.state != CallState.INCOMING_RINGING
                ) {
                    return@launch
                }
            }
            audioManager.stopIncomingRing()
            audioManager.stopOutgoingRingback()
            if (role == Role.CLIENT) {
                sendActiveSignal(SignalMessage.CallCancel(callId))
            } else {
                sendActiveSignal(SignalMessage.CallReject(callId, "TIMEOUT"))
            }
            webRtcEngine.stopLocalPreviewIfNotInCall()
            if (role == Role.CLIENT) {
                CallForegroundService.stop(appContext)
            }
            synchronized(stateLock) {
                updateCallState(
                    CallStateSnapshot(
                        state = CallState.ENDED,
                        callId = callId,
                        peerName = connectionState.peerName,
                        endReason = "No answer",
                    )
                )
            }
            restoreHostIdleNotificationIfNeeded()
        }
    }

    private fun enterReconnectingState(reason: String, initialConnectFailed: Boolean = false) {
        Log.i(TAG, "enterReconnectingState: $reason (initial=$initialConnectFailed, prev=${callSnapshot.state})")
        val deadline = System.currentTimeMillis() + RECONNECT_GRACE_MS
        synchronized(stateLock) {
            if (callSnapshot.state == CallState.RECONNECTING) return
            reconnectingFromInitialConnect = initialConnectFailed
            updateCallState(
                callSnapshot.copy(
                    state = CallState.RECONNECTING,
                    reconnectDeadlineMs = deadline,
                    endReason = reason,
                )
            )
            updateConnectionState(
                connectionState.copy(status = ConnectionStatus.RECONNECTING, reason = reason)
            )
        }
        reconnectDeadlineJob?.cancel()
        reconnectDeadlineJob = scope.launch {
            delay(RECONNECT_GRACE_MS)
            if (callSnapshot.state == CallState.RECONNECTING) {
                val timeoutMsg = if (reconnectingFromInitialConnect) {
                    "Could not connect video on this Wi-Fi — try Mobile Hotspot"
                } else {
                    "Connection lost — could not reconnect"
                }
                cleanupCallInternal(
                    sendSignalReason = "NETWORK_LOST",
                    endReason = timeoutMsg,
                    keepConnection = (role == Role.HOST),
                )
            }
        }
    }

    private fun enterIdleReconnectingState(reason: String) {
        synchronized(stateLock) {
            if (connectionState.status == ConnectionStatus.RECONNECTING) return
            updateConnectionState(
                connectionState.copy(status = ConnectionStatus.RECONNECTING, reason = reason)
            )
        }
        idleReconnectDeadlineJob?.cancel()
        idleReconnectDeadlineJob = scope.launch {
            delay(RECONNECT_GRACE_MS)
            if (connectionState.status == ConnectionStatus.RECONNECTING && !signalingClient.isConnected()) {
                cancelWsReconnectJob()
                webRtcEngine.stopLocalPreviewIfNotInCall()
                synchronized(stateLock) {
                    updateConnectionState(
                        connectionState.copy(
                            status = ConnectionStatus.FAILED,
                            reason = "Lost connection to Host — reconnect timed out",
                        )
                    )
                }
                emitError("E_WS_DISCONNECTED", "Lost connection to Host.", recoverable = true)
            }
        }
    }

    private fun scheduleClientAutoReconnect(immediate: Boolean = false) {
        if (role != Role.CLIENT || targetHostIp.isBlank()) return
        if (reconnectJob?.isActive == true && !immediate) return
        reconnectJob?.cancel()
        reconnectJob = scope.launch {
            var backoffMs = if (immediate) 250L else 600L
            while (isActive &&
                (callSnapshot.state == CallState.RECONNECTING ||
                    connectionState.status == ConnectionStatus.RECONNECTING) &&
                !signalingClient.isConnected()
            ) {
                delay(backoffMs)
                val stillNeedsReconnect = callSnapshot.state == CallState.RECONNECTING ||
                    connectionState.status == ConnectionStatus.RECONNECTING
                if (!stillNeedsReconnect || signalingClient.isConnected()) break
                if (getNetworkStatus().isLocalReady) {
                    signalingClient.connect(
                        targetHostIp,
                        targetHostPort,
                        targetRoomId,
                        clientId,
                        localDisplayName,
                    )
                }
                backoffMs = (backoffMs * 2).coerceAtMost(4_000L)
            }
        }
    }

    private fun cancelWsReconnectJob() {
        reconnectJob?.cancel()
        reconnectJob = null
    }

    private fun cancelReconnectJobs() {
        cancelWsReconnectJob()
        reconnectDeadlineJob?.cancel()
        reconnectDeadlineJob = null
        idleReconnectDeadlineJob?.cancel()
        idleReconnectDeadlineJob = null
    }

    private fun isSignalingSocketHealthy(): Boolean {
        return when (role) {
            Role.HOST -> signalingServer?.hasConnectedClient() == true
            Role.CLIENT -> signalingClient.isConnected()
            Role.NONE -> false
        }
    }

    private fun restoreHostIdleNotificationIfNeeded() {
        if (role == Role.HOST &&
            serverState.status == ServerStatus.LISTENING &&
            (callSnapshot.state == CallState.IDLE || callSnapshot.state == CallState.ENDED)
        ) {
            CallForegroundService.startHostIdle(
                appContext,
                serverState.roomId,
                "${serverState.ip}:${serverState.port}",
            )
        }
    }

    private fun cleanupCallInternal(
        sendSignalReason: String?,
        endReason: String,
        keepConnection: Boolean,
    ): Boolean {
        if (!cleaningUpCall.compareAndSet(false, true)) return false
        try {
            reconnectingFromInitialConnect = false
            ringTimeoutJob?.cancel()
            ringTimeoutJob = null
            cancelReconnectJobs()

            val activeCallId: String
            synchronized(stateLock) {
                activeCallId = callSnapshot.callId
                val peer = connectionState.peerName
                val hadCall = callSnapshot.state != CallState.IDLE && callSnapshot.state != CallState.ENDED
                if (hadCall) {
                    updateCallState(
                        CallStateSnapshot(
                            state = CallState.ENDED,
                            callId = activeCallId,
                            peerName = peer,
                            endReason = endReason,
                        )
                    )
                } else {
                    updateCallState(CallStateSnapshot(state = CallState.IDLE))
                }
                if (!keepConnection && role == Role.CLIENT) {
                    updateConnectionState(ConnectionState(role = Role.CLIENT, status = ConnectionStatus.DISCONNECTED))
                }
            }

            webRtcEngine.invalidateSession()
            audioManager.stopIncomingRing()
            audioManager.stopOutgoingRingback()
            audioManager.stopCallAudio()

            if (role == Role.HOST && serverState.status == ServerStatus.LISTENING) {
                CallForegroundService.startHostIdle(
                    appContext,
                    serverState.roomId,
                    "${serverState.ip}:${serverState.port}",
                )
            } else {
                CallForegroundService.stop(appContext)
            }

            teardownScope.launch {
                try {
                    if (sendSignalReason != null && activeCallId.isNotEmpty()) {
                        sendActiveSignal(SignalMessage.CallEnd(activeCallId, sendSignalReason))
                    }
                } catch (_: Exception) {
                }
                try {
                    webRtcEngine.disposeCallSession()
                } catch (_: Exception) {
                }
            }
            return true
        } finally {
            cleaningUpCall.set(false)
        }
    }

    private fun sendActiveSignal(message: SignalMessage): Boolean {
        return when (role) {
            Role.HOST -> signalingServer?.send(message) ?: false
            Role.CLIENT -> signalingClient.send(message)
            Role.NONE -> false
        }
    }

    private fun updateServerState(next: ServerState) {
        serverState = next
        sinks.forEach { it.onServerStateChanged(next) }
    }

    private fun updateConnectionState(next: ConnectionState) {
        connectionState = next
        sinks.forEach { it.onConnectionStateChanged(next) }
    }

    private fun updateCallState(next: CallStateSnapshot) {
        callSnapshot = next
        sinks.forEach { it.onCallStateChanged(next) }
    }

    private fun emitRemoteMediaState() {
        val current = remoteMediaState
        sinks.forEach { it.onRemoteMediaStateChanged(current) }
    }

    private fun emitError(code: String, message: String, recoverable: Boolean) {
        sinks.forEach { it.onCallError(code, message, recoverable) }
    }

    private fun hasPermission(perm: String): Boolean {
        return ContextCompat.checkSelfPermission(appContext, perm) == PackageManager.PERMISSION_GRANTED
    }

    private fun saveRecentHost(hostName: String, ip: String, port: Int, roomId: String) {
        try {
            val existing = JSONArray(loadRecentHostsJson())
            val updated = JSONArray()
            updated.put(
                JSONObject().apply {
                    put("hostName", hostName.ifBlank { ip })
                    put("ip", ip)
                    put("port", port)
                    put("roomId", roomId)
                    put("lastConnectedAt", System.currentTimeMillis())
                }
            )
            for (i in 0 until existing.length()) {
                val item = existing.optJSONObject(i) ?: continue
                if (item.optString("ip") == ip && item.optInt("port") == port) continue
                updated.put(item)
                if (updated.length() >= 3) break
            }
            prefs.edit().putString(KEY_RECENT_HOSTS, updated.toString()).apply()
        } catch (e: Exception) {
            Log.w(TAG, "Failed saving recent host: ${e.message}")
        }
    }

    private fun loadRecentHostsJson(): String =
        prefs.getString(KEY_RECENT_HOSTS, "[]") ?: "[]"

    companion object {
        private const val TAG = "CallCoordinator"
        private const val RECONNECT_GRACE_MS = 25_000L
        private const val PREFS_NAME = "astrocall_prefs"
        private const val KEY_RECENT_HOSTS = "recent_hosts"

        @Volatile
        private var instance: CallCoordinator? = null

        fun getInstance(context: Context): CallCoordinator {
            return instance ?: synchronized(this) {
                instance ?: CallCoordinator(context.applicationContext).also { instance = it }
            }
        }
    }
}
