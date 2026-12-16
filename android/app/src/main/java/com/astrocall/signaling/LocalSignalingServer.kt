package com.astrocall.signaling

import android.util.Log
import com.astrocall.core.NetworkUtils
import org.java_websocket.WebSocket
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import java.net.BindException
import java.net.InetSocketAddress
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class LocalSignalingServer(
    private val hostName: String,
    private val roomId: String,
    private val listener: Listener,
) {
    interface Listener {
        fun onServerStarted(boundPort: Int)
        fun onServerFailed(error: String)
        fun onClientJoined(clientName: String, clientIp: String, reconnected: Boolean)
        fun onClientDisconnected(reason: String)
        fun onSignalMessage(message: SignalMessage)
    }

    private var wsServer: InternalServer? = null
    private val lock = Any()
    private var activeClient: WebSocket? = null
    private var activeClientId: String? = null
    private val stopped = AtomicBoolean(false)

    fun start(preferredPort: Int): Int? {
        stopped.set(false)
        return try {
            startInternal(preferredPort)
        } catch (e: BindException) {
            Log.w(TAG, "Port $preferredPort busy, falling back to ephemeral port", e)
            try {
                startInternal(0)
            } catch (fallbackEx: Exception) {
                listener.onServerFailed(fallbackEx.message ?: "Unable to bind signaling port")
                null
            }
        } catch (e: Exception) {
            listener.onServerFailed(e.message ?: "Unable to start signaling server")
            null
        }
    }

    private fun startInternal(portToBind: Int): Int {
        val readyLatch = CountDownLatch(1)
        var startError: Exception? = null

        val server = InternalServer(InetSocketAddress("0.0.0.0", portToBind), readyLatch) { err ->
            startError = err
        }
        server.isReuseAddr = true
        server.connectionLostTimeout = 30
        server.start()

        val awaited = readyLatch.await(3, TimeUnit.SECONDS)
        if (!awaited || startError != null || server.port <= 0) {
            try {
                server.stop(500)
            } catch (_: Exception) {
            }
            val ex = startError ?: BindException("Signaling server failed to bind port $portToBind")
            throw ex
        }

        wsServer = server
        val boundPort = server.port
        listener.onServerStarted(boundPort)
        return boundPort
    }

    fun hasConnectedClient(): Boolean = synchronized(lock) {
        activeClient?.isOpen == true
    }

    fun send(message: SignalMessage): Boolean {
        val encoded = SignalingSerializer.encode(message)
        synchronized(lock) {
            val client = activeClient ?: return false
            if (!client.isOpen) return false
            return try {
                client.send(encoded)
                true
            } catch (e: Exception) {
                Log.w(TAG, "Failed sending signal ${message.type}: ${e.message}")
                false
            }
        }
    }

    fun stop() {
        if (!stopped.compareAndSet(false, true)) return
        synchronized(lock) {
            try {
                activeClient?.close(1000, "Host stopped server")
            } catch (_: Exception) {
            }
            activeClient = null
            activeClientId = null
        }
        try {
            wsServer?.stop(1000)
        } catch (_: Exception) {
        } finally {
            wsServer = null
        }
    }

    private inner class InternalServer(
        address: InetSocketAddress,
        private val readyLatch: CountDownLatch,
        private val onBindError: (Exception) -> Unit,
    ) : WebSocketServer(address) {

        override fun onStart() {
            readyLatch.countDown()
        }

        override fun onOpen(conn: WebSocket, handshake: ClientHandshake) {
            Log.d(TAG, "Incoming socket from ${conn.remoteSocketAddress?.address?.hostAddress}")
        }

        override fun onMessage(conn: WebSocket, message: String) {
            val signal = SignalingSerializer.decode(message) ?: return
            when (signal) {
                is SignalMessage.JoinRoom -> handleJoinRoom(conn, signal)
                is SignalMessage.Ping -> {
                    if (isActiveSocket(conn)) {
                        try {
                            conn.send(SignalingSerializer.encode(SignalMessage.Pong(signal.ts)))
                        } catch (_: Exception) {
                        }
                    }
                }
                else -> {
                    if (isActiveSocket(conn)) {
                        listener.onSignalMessage(signal)
                    }
                }
            }
        }

        override fun onClose(conn: WebSocket, code: Int, reason: String, remote: Boolean) {
            var wasActive = false
            synchronized(lock) {
                if (activeClient === conn) {
                    activeClient = null
                    wasActive = true
                }
            }
            if (wasActive && !stopped.get()) {
                listener.onClientDisconnected(reason.ifBlank { "Client disconnected" })
            }
        }

        override fun onError(conn: WebSocket?, ex: Exception) {
            if (conn == null && readyLatch.count > 0) {
                onBindError(ex)
                readyLatch.countDown()
                return
            }
            Log.w(TAG, "WebSocket server error: ${ex.message}")
        }

        private fun isActiveSocket(conn: WebSocket): Boolean = synchronized(lock) {
            activeClient === conn
        }

        private fun handleJoinRoom(conn: WebSocket, join: SignalMessage.JoinRoom) {
            if (NetworkUtils.normalizeRoomId(join.roomId) != NetworkUtils.normalizeRoomId(roomId)) {
                sendReject(conn, "INVALID_ROOM_ID", "Room code does not match the Host room.")
                return
            }

            var reconnected = false
            synchronized(lock) {
                val existing = activeClient
                if (existing != null && existing !== conn && existing.isOpen) {
                    if (activeClientId != null && activeClientId == join.clientId) {
                        // Same client reconnecting over a stale ghost socket
                        reconnected = true
                        try {
                            existing.close(4001, "Replaced by reconnecting session")
                        } catch (_: Exception) {
                        }
                    } else {
                        sendReject(conn, "ROOM_BUSY", "Host already has an active peer in this room.")
                        return
                    }
                }
                activeClient = conn
                activeClientId = join.clientId
            }

            val accepted = SignalMessage.JoinAccepted(
                hostName = hostName,
                roomId = roomId,
                sessionToken = UUID.randomUUID().toString(),
            )
            try {
                conn.send(SignalingSerializer.encode(accepted))
                val clientIp = conn.remoteSocketAddress?.address?.hostAddress ?: ""
                listener.onClientJoined(join.deviceName, clientIp, reconnected)
            } catch (e: Exception) {
                Log.w(TAG, "Failed sending JOIN_ACCEPTED: ${e.message}")
            }
        }

        private fun sendReject(conn: WebSocket, reason: String, message: String) {
            try {
                conn.send(SignalingSerializer.encode(SignalMessage.JoinRejected(reason, message)))
                conn.close(1008, reason)
            } catch (_: Exception) {
            }
        }
    }

    companion object {
        private const val TAG = "LocalSignalingServer"
    }
}
