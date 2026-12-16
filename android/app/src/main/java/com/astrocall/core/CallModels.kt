package com.astrocall.core

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap

enum class Role {
    NONE,
    HOST,
    CLIENT,
}

enum class ServerStatus {
    STOPPED,
    STARTING,
    LISTENING,
    ERROR,
}

enum class ConnectionStatus {
    DISCONNECTED,
    CONNECTING,
    ROOM_JOINED,
    RECONNECTING,
    FAILED,
}

enum class CallState {
    IDLE,
    OUTGOING_RINGING,
    INCOMING_RINGING,
    CONNECTING_MEDIA,
    IN_CALL,
    RECONNECTING,
    ENDED,
}

enum class AudioRoute {
    SPEAKER,
    EARPIECE,
    BLUETOOTH,
    WIRED,
}

data class ServerState(
    val status: ServerStatus = ServerStatus.STOPPED,
    val ip: String = "",
    val port: Int = 0,
    val roomId: String = "",
    val hostName: String = "",
    val nsdRegistered: Boolean = false,
    val error: String? = null,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("status", status.name)
        putString("ip", ip)
        putInt("port", port)
        putString("roomId", roomId)
        putString("hostName", hostName)
        putBoolean("nsdRegistered", nsdRegistered)
        if (error != null) putString("error", error)
    }

    fun toServerInfoMap(): WritableMap = Arguments.createMap().apply {
        putString("ip", ip)
        putInt("port", port)
        putString("roomId", roomId)
        putString("hostName", hostName)
        putBoolean("nsdRegistered", nsdRegistered)
    }
}

data class DiscoveredHost(
    val serviceName: String,
    val hostName: String,
    val ip: String,
    val port: Int,
    val roomId: String,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("serviceName", serviceName)
        putString("hostName", hostName)
        putString("ip", ip)
        putInt("port", port)
        putString("roomId", roomId)
    }
}

data class ConnectionState(
    val role: Role = Role.NONE,
    val status: ConnectionStatus = ConnectionStatus.DISCONNECTED,
    val peerName: String = "",
    val peerIp: String = "",
    val roomId: String = "",
    val reason: String? = null,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("role", role.name)
        putString("status", status.name)
        putString("peerName", peerName)
        putString("peerIp", peerIp)
        putString("roomId", roomId)
        if (reason != null) putString("reason", reason)
    }
}

data class IncomingCallInfo(
    val callId: String,
    val callerName: String,
    val callerIp: String,
    val roomId: String,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("callId", callId)
        putString("callerName", callerName)
        putString("callerIp", callerIp)
        putString("roomId", roomId)
    }
}

data class CallStateSnapshot(
    val state: CallState = CallState.IDLE,
    val callId: String = "",
    val peerName: String = "",
    val isMicEnabled: Boolean = true,
    val isCameraEnabled: Boolean = true,
    val cameraFacing: String = "front",
    val endReason: String? = null,
    val reconnectDeadlineMs: Long? = null,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("state", state.name)
        putString("callId", callId)
        putString("peerName", peerName)
        putBoolean("isMicEnabled", isMicEnabled)
        putBoolean("isCameraEnabled", isCameraEnabled)
        putString("cameraFacing", cameraFacing)
        if (endReason != null) putString("endReason", endReason)
        if (reconnectDeadlineMs != null) putDouble("reconnectDeadlineMs", reconnectDeadlineMs.toDouble())
    }
}

data class RemoteMediaState(
    val micEnabled: Boolean = true,
    val cameraEnabled: Boolean = true,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putBoolean("micEnabled", micEnabled)
        putBoolean("cameraEnabled", cameraEnabled)
    }
}

data class AudioRouteState(
    val currentRoute: AudioRoute = AudioRoute.SPEAKER,
    val availableRoutes: List<AudioRoute> = listOf(AudioRoute.SPEAKER, AudioRoute.EARPIECE),
    val interruptedBySystem: Boolean = false,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("currentRoute", currentRoute.name)
        putArray("availableRoutes", availableRoutes.map { it.name }.toWritableArray())
        putBoolean("interruptedBySystem", interruptedBySystem)
    }
}

data class NetworkStatus(
    val transport: String = "NONE",
    val localIp: String = "",
    val subnetPrefix: String = "",
    val isLocalReady: Boolean = false,
    val hasActiveVpn: Boolean = false,
    val allLocalIps: List<String> = emptyList(),
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("transport", transport)
        putString("localIp", localIp)
        putString("subnetPrefix", subnetPrefix)
        putBoolean("isLocalReady", isLocalReady)
        putBoolean("hasActiveVpn", hasActiveVpn)
        putArray("allLocalIps", allLocalIps.toWritableArray())
    }
}

data class PermissionStatus(
    val camera: String,
    val microphone: String,
    val notifications: String,
    val bluetooth: String,
    val allCoreGranted: Boolean,
) {
    fun toWritableMap(): WritableMap = Arguments.createMap().apply {
        putString("camera", camera)
        putString("microphone", microphone)
        putString("notifications", notifications)
        putString("bluetooth", bluetooth)
        putBoolean("allCoreGranted", allCoreGranted)
    }
}

fun List<String>.toWritableArray(): WritableArray = Arguments.createArray().apply {
    forEach { pushString(it) }
}
