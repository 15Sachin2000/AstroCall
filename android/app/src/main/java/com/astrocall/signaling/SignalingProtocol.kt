package com.astrocall.signaling

import org.json.JSONObject
import java.util.concurrent.atomic.AtomicInteger

sealed class SignalMessage {
    abstract val type: String
    abstract val callId: String?

    data class JoinRoom(
        val roomId: String,
        val clientId: String,
        val deviceName: String,
    ) : SignalMessage() {
        override val type = TYPE
        override val callId: String? = null
        companion object { const val TYPE = "JOIN_ROOM" }
    }

    data class JoinAccepted(
        val hostName: String,
        val roomId: String,
        val sessionToken: String,
    ) : SignalMessage() {
        override val type = TYPE
        override val callId: String? = null
        companion object { const val TYPE = "JOIN_ACCEPTED" }
    }

    data class JoinRejected(
        val reason: String,
        val message: String,
    ) : SignalMessage() {
        override val type = TYPE
        override val callId: String? = null
        companion object { const val TYPE = "JOIN_REJECTED" }
    }

    data class CallRequest(
        override val callId: String,
        val callerName: String,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "CALL_REQUEST" }
    }

    data class CallAccept(
        override val callId: String,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "CALL_ACCEPT" }
    }

    data class CallReject(
        override val callId: String,
        val reason: String,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "CALL_REJECT" }
    }

    data class CallCancel(
        override val callId: String,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "CALL_CANCEL" }
    }

    data class SdpOffer(
        override val callId: String,
        val sdp: String,
        val isIceRestart: Boolean = false,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "SDP_OFFER" }
    }

    data class SdpAnswer(
        override val callId: String,
        val sdp: String,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "SDP_ANSWER" }
    }

    data class IceCandidateMsg(
        override val callId: String,
        val sdpMid: String,
        val sdpMLineIndex: Int,
        val candidate: String,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "ICE_CANDIDATE" }
    }

    data class MediaStateUpdate(
        override val callId: String,
        val micEnabled: Boolean,
        val cameraEnabled: Boolean,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "MEDIA_STATE_UPDATE" }
    }

    data class CallEnd(
        override val callId: String,
        val reason: String,
    ) : SignalMessage() {
        override val type = TYPE
        companion object { const val TYPE = "CALL_END" }
    }

    data class RoomClosed(
        val reason: String = "The host closed the room.",
    ) : SignalMessage() {
        override val type = TYPE
        override val callId: String? = null
        companion object { const val TYPE = "ROOM_CLOSED" }
    }

    data class Ping(val ts: Long) : SignalMessage() {
        override val type = TYPE
        override val callId: String? = null
        companion object { const val TYPE = "PING" }
    }

    data class Pong(val ts: Long) : SignalMessage() {
        override val type = TYPE
        override val callId: String? = null
        companion object { const val TYPE = "PONG" }
    }
}

object SignalingSerializer {
    private val seqCounter = AtomicInteger(0)

    fun encode(msg: SignalMessage): String {
        val payload = JSONObject()
        when (msg) {
            is SignalMessage.JoinRoom -> {
                payload.put("roomId", msg.roomId)
                payload.put("clientId", msg.clientId)
                payload.put("deviceName", msg.deviceName)
            }
            is SignalMessage.JoinAccepted -> {
                payload.put("hostName", msg.hostName)
                payload.put("roomId", msg.roomId)
                payload.put("sessionToken", msg.sessionToken)
            }
            is SignalMessage.JoinRejected -> {
                payload.put("reason", msg.reason)
                payload.put("message", msg.message)
            }
            is SignalMessage.CallRequest -> {
                payload.put("callerName", msg.callerName)
            }
            is SignalMessage.CallAccept -> Unit
            is SignalMessage.CallReject -> {
                payload.put("reason", msg.reason)
            }
            is SignalMessage.CallCancel -> Unit
            is SignalMessage.SdpOffer -> {
                payload.put("sdp", msg.sdp)
                payload.put("isIceRestart", msg.isIceRestart)
            }
            is SignalMessage.SdpAnswer -> {
                payload.put("sdp", msg.sdp)
            }
            is SignalMessage.IceCandidateMsg -> {
                payload.put("sdpMid", msg.sdpMid)
                payload.put("sdpMLineIndex", msg.sdpMLineIndex)
                payload.put("candidate", msg.candidate)
            }
            is SignalMessage.MediaStateUpdate -> {
                payload.put("micEnabled", msg.micEnabled)
                payload.put("cameraEnabled", msg.cameraEnabled)
            }
            is SignalMessage.CallEnd -> {
                payload.put("reason", msg.reason)
            }
            is SignalMessage.RoomClosed -> {
                payload.put("reason", msg.reason)
            }
            is SignalMessage.Ping -> payload.put("ts", msg.ts)
            is SignalMessage.Pong -> payload.put("ts", msg.ts)
        }

        val root = JSONObject()
        root.put("v", 1)
        root.put("type", msg.type)
        if (msg.callId != null) root.put("callId", msg.callId)
        root.put("seq", seqCounter.incrementAndGet())
        root.put("payload", payload)
        return root.toString()
    }

    fun decode(raw: String): SignalMessage? {
        return try {
            val root = JSONObject(raw)
            val type = root.optString("type", "")
            val callId = root.optString("callId", "")
            val payload = root.optJSONObject("payload") ?: JSONObject()

            when (type) {
                SignalMessage.JoinRoom.TYPE -> SignalMessage.JoinRoom(
                    roomId = payload.optString("roomId", ""),
                    clientId = payload.optString("clientId", ""),
                    deviceName = payload.optString("deviceName", "Client"),
                )
                SignalMessage.JoinAccepted.TYPE -> SignalMessage.JoinAccepted(
                    hostName = payload.optString("hostName", "Host"),
                    roomId = payload.optString("roomId", ""),
                    sessionToken = payload.optString("sessionToken", ""),
                )
                SignalMessage.JoinRejected.TYPE -> SignalMessage.JoinRejected(
                    reason = payload.optString("reason", "UNKNOWN"),
                    message = payload.optString("message", "Connection rejected by Host"),
                )
                SignalMessage.CallRequest.TYPE -> SignalMessage.CallRequest(
                    callId = callId,
                    callerName = payload.optString("callerName", "Caller"),
                )
                SignalMessage.CallAccept.TYPE -> SignalMessage.CallAccept(callId = callId)
                SignalMessage.CallReject.TYPE -> SignalMessage.CallReject(
                    callId = callId,
                    reason = payload.optString("reason", "USER_DECLINED"),
                )
                SignalMessage.CallCancel.TYPE -> SignalMessage.CallCancel(callId = callId)
                SignalMessage.SdpOffer.TYPE -> SignalMessage.SdpOffer(
                    callId = callId,
                    sdp = payload.optString("sdp", ""),
                    isIceRestart = payload.optBoolean("isIceRestart", false),
                )
                SignalMessage.SdpAnswer.TYPE -> SignalMessage.SdpAnswer(
                    callId = callId,
                    sdp = payload.optString("sdp", ""),
                )
                SignalMessage.IceCandidateMsg.TYPE -> SignalMessage.IceCandidateMsg(
                    callId = callId,
                    sdpMid = payload.optString("sdpMid", "0"),
                    sdpMLineIndex = payload.optInt("sdpMLineIndex", 0),
                    candidate = payload.optString("candidate", ""),
                )
                SignalMessage.MediaStateUpdate.TYPE -> SignalMessage.MediaStateUpdate(
                    callId = callId,
                    micEnabled = payload.optBoolean("micEnabled", true),
                    cameraEnabled = payload.optBoolean("cameraEnabled", true),
                )
                SignalMessage.CallEnd.TYPE -> SignalMessage.CallEnd(
                    callId = callId,
                    reason = payload.optString("reason", "HANGUP"),
                )
                SignalMessage.RoomClosed.TYPE -> SignalMessage.RoomClosed(
                    reason = payload.optString("reason", "The host closed the room."),
                )
                SignalMessage.Ping.TYPE -> SignalMessage.Ping(ts = payload.optLong("ts", 0L))
                SignalMessage.Pong.TYPE -> SignalMessage.Pong(ts = payload.optLong("ts", 0L))
                else -> null
            }
        } catch (_: Exception) {
            null
        }
    }
}
