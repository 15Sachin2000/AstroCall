package com.astrocall.signaling

import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

class LocalSignalingClient(
    private val listener: Listener,
) {
    interface Listener {
        fun onConnectedToRoom(hostName: String, roomId: String)
        fun onJoinRejected(reason: String, message: String)
        fun onDisconnected(reason: String, unexpected: Boolean)
        fun onSignalMessage(message: SignalMessage)
    }

    private val okHttp = OkHttpClient.Builder()
        .connectTimeout(5, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .pingInterval(5, TimeUnit.SECONDS)
        .build()

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var webSocket: WebSocket? = null
    private var heartbeatJob: Job? = null
    private val lastPongMs = AtomicLong(0L)
    private val intentionalClose = AtomicBoolean(false)
    private val joinedRoom = AtomicBoolean(false)
    private val socketOpen = AtomicBoolean(false)

    fun isConnected(): Boolean = socketOpen.get() && joinedRoom.get() && webSocket != null

    fun connect(
        ip: String,
        port: Int,
        roomId: String,
        clientId: String,
        clientName: String,
    ) {
        disconnect(intentional = true)
        intentionalClose.set(false)
        joinedRoom.set(false)

        val request = Request.Builder()
            .url("ws://$ip:$port")
            .build()

        webSocket = okHttp.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(ws: WebSocket, response: Response) {
                socketOpen.set(true)
                lastPongMs.set(System.currentTimeMillis())
                val join = SignalMessage.JoinRoom(
                    roomId = roomId,
                    clientId = clientId,
                    deviceName = clientName,
                )
                ws.send(SignalingSerializer.encode(join))
                startHeartbeatWatchdog(ws)
            }

            override fun onMessage(ws: WebSocket, text: String) {
                lastPongMs.set(System.currentTimeMillis())
                val signal = SignalingSerializer.decode(text) ?: return
                when (signal) {
                    is SignalMessage.Pong -> Unit
                    is SignalMessage.Ping -> {
                        ws.send(SignalingSerializer.encode(SignalMessage.Pong(signal.ts)))
                    }
                    is SignalMessage.JoinAccepted -> {
                        joinedRoom.set(true)
                        listener.onConnectedToRoom(signal.hostName, signal.roomId)
                    }
                    is SignalMessage.JoinRejected -> {
                        intentionalClose.set(true)
                        stopHeartbeat()
                        listener.onJoinRejected(signal.reason, signal.message)
                    }
                    else -> listener.onSignalMessage(signal)
                }
            }

            override fun onClosing(ws: WebSocket, code: Int, reason: String) {
                socketOpen.set(false)
                ws.close(code, reason)
            }

            override fun onClosed(ws: WebSocket, code: Int, reason: String) {
                if (webSocket !== ws) return
                socketOpen.set(false)
                joinedRoom.set(false)
                stopHeartbeat()
                val unexpected = !intentionalClose.get()
                listener.onDisconnected(reason.ifBlank { "Connection closed" }, unexpected)
            }

            override fun onFailure(ws: WebSocket, t: Throwable, response: Response?) {
                if (webSocket !== ws) return
                socketOpen.set(false)
                joinedRoom.set(false)
                stopHeartbeat()
                if (!intentionalClose.get()) {
                    Log.w(TAG, "WebSocket client failure: ${eMessageOrDefault(t)}")
                    listener.onDisconnected(t.message ?: "Unable to reach Host", unexpected = true)
                }
            }
        })
    }

    fun send(message: SignalMessage): Boolean {
        val ws = webSocket ?: return false
        return try {
            ws.send(SignalingSerializer.encode(message))
        } catch (e: Exception) {
            Log.w(TAG, "Failed sending ${message.type}: ${e.message}")
            false
        }
    }

    fun disconnect(intentional: Boolean = true) {
        intentionalClose.set(intentional)
        stopHeartbeat()
        val ws = webSocket
        webSocket = null
        socketOpen.set(false)
        joinedRoom.set(false)
        try {
            ws?.close(1000, "Client disconnected")
        } catch (_: Exception) {
        }
    }

    private fun eMessageOrDefault(t: Throwable): String = t.message ?: t.javaClass.simpleName

    private fun startHeartbeatWatchdog(ws: WebSocket) {
        stopHeartbeat()
        heartbeatJob = scope.launch {
            while (isActive && webSocket === ws) {
                delay(3_000L)
                if (webSocket !== ws) break
                val now = System.currentTimeMillis()
                if (joinedRoom.get() && now - lastPongMs.get() > 10_000L) {
                    Log.w(TAG, "Heartbeat timeout detected; closing stale socket for reconnect")
                    ws.cancel()
                    break
                }
                try {
                    ws.send(SignalingSerializer.encode(SignalMessage.Ping(now)))
                } catch (_: Exception) {
                }
            }
        }
    }

    private fun stopHeartbeat() {
        heartbeatJob?.cancel()
        heartbeatJob = null
    }

    companion object {
        private const val TAG = "LocalSignalingClient"
    }
}
