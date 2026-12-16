package com.astrocall.signaling

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

class LocalSignalingIntegrationTest {

    private var server: LocalSignalingServer? = null
    private var client: LocalSignalingClient? = null
    private var secondClient: LocalSignalingClient? = null

    @After
    fun tearDown() {
        try {
            client?.disconnect(intentional = true)
        } catch (_: Exception) {
        }
        try {
            secondClient?.disconnect(intentional = true)
        } catch (_: Exception) {
        }
        try {
            server?.stop()
        } catch (_: Exception) {
        }
    }

    @Test
    fun joinAcceptedAndHostStopTriggersUnexpectedDisconnect() {
        val serverJoined = CountDownLatch(1)
        val clientConnected = CountDownLatch(1)
        val clientDisconnected = CountDownLatch(1)
        val disconnectUnexpected = AtomicBoolean(false)
        val disconnectReason = AtomicReference("")
        val reconnectedFlag = AtomicBoolean(true)

        val srv = LocalSignalingServer(
            hostName = "Pixel Host",
            roomId = "AK-7K9M",
            listener = object : LocalSignalingServer.Listener {
                override fun onServerStarted(boundPort: Int) {}
                override fun onServerFailed(error: String) {}
                override fun onClientJoined(clientName: String, clientIp: String, reconnected: Boolean) {
                    reconnectedFlag.set(reconnected)
                    serverJoined.countDown()
                }
                override fun onClientDisconnected(reason: String) {}
                override fun onSignalMessage(message: SignalMessage) {}
            },
        )
        server = srv
        val boundPort = srv.start(0)
        requireNotNull(boundPort) { "Expected LocalSignalingServer to bind ephemeral port" }

        val cli = LocalSignalingClient(object : LocalSignalingClient.Listener {
            override fun onConnectedToRoom(hostName: String, roomId: String) {
                clientConnected.countDown()
            }
            override fun onJoinRejected(reason: String, message: String) {}
            override fun onDisconnected(reason: String, unexpected: Boolean) {
                disconnectReason.set(reason)
                disconnectUnexpected.set(unexpected)
                clientDisconnected.countDown()
            }
            override fun onSignalMessage(message: SignalMessage) {}
        })
        client = cli

        cli.connect(
            ip = "127.0.0.1",
            port = boundPort,
            roomId = "AK-7K9M",
            clientId = "client-1",
            clientName = "Galaxy Client",
        )

        assertTrue("Host should receive JOIN_ROOM", serverJoined.await(5, TimeUnit.SECONDS))
        assertTrue("Client should receive JOIN_ACCEPTED", clientConnected.await(5, TimeUnit.SECONDS))
        assertFalse(reconnectedFlag.get())
        assertTrue(srv.hasConnectedClient())
        assertTrue(cli.isConnected())

        // D2 regression check: Host closes client socket with code 1000 when server stops
        srv.stop()
        assertFalse(srv.hasConnectedClient())
        assertTrue("Client should be notified when Host stops", clientDisconnected.await(5, TimeUnit.SECONDS))
        assertTrue("Host-initiated stop must be treated as unexpected disconnect on Client", disconnectUnexpected.get())
        assertFalse(cli.isConnected())
    }

    @Test
    fun invalidRoomCodeIsRejectedWithoutJoining() {
        val rejectedLatch = CountDownLatch(1)
        val rejectionReason = AtomicReference("")

        val srv = LocalSignalingServer(
            hostName = "Pixel Host",
            roomId = "AK-7K9M",
            listener = object : LocalSignalingServer.Listener {
                override fun onServerStarted(boundPort: Int) {}
                override fun onServerFailed(error: String) {}
                override fun onClientJoined(clientName: String, clientIp: String, reconnected: Boolean) {}
                override fun onClientDisconnected(reason: String) {}
                override fun onSignalMessage(message: SignalMessage) {}
            },
        )
        server = srv
        val boundPort = requireNotNull(srv.start(0))

        val cli = LocalSignalingClient(object : LocalSignalingClient.Listener {
            override fun onConnectedToRoom(hostName: String, roomId: String) {}
            override fun onJoinRejected(reason: String, message: String) {
                rejectionReason.set(reason)
                rejectedLatch.countDown()
            }
            override fun onDisconnected(reason: String, unexpected: Boolean) {}
            override fun onSignalMessage(message: SignalMessage) {}
        })
        client = cli

        cli.connect(
            ip = "127.0.0.1",
            port = boundPort,
            roomId = "AK-WRONG",
            clientId = "client-2",
            clientName = "Rogue Client",
        )

        assertTrue(rejectedLatch.await(5, TimeUnit.SECONDS))
        assertEquals("INVALID_ROOM_ID", rejectionReason.get())
        assertFalse(srv.hasConnectedClient())
        assertFalse(cli.isConnected())
    }

    @Test
    fun reconnectingWithSameClientIdReplacesGhostSocket() {
        val secondJoin = CountDownLatch(2)
        val secondJoinReconnected = AtomicBoolean(false)

        val srv = LocalSignalingServer(
            hostName = "Pixel Host",
            roomId = "AK-7K9M",
            listener = object : LocalSignalingServer.Listener {
                override fun onServerStarted(boundPort: Int) {}
                override fun onServerFailed(error: String) {}
                override fun onClientJoined(clientName: String, clientIp: String, reconnected: Boolean) {
                    if (reconnected) {
                        secondJoinReconnected.set(true)
                    }
                    secondJoin.countDown()
                }
                override fun onClientDisconnected(reason: String) {}
                override fun onSignalMessage(message: SignalMessage) {}
            },
        )
        server = srv
        val boundPort = requireNotNull(srv.start(0))

        val firstConnected = CountDownLatch(1)
        val c1 = LocalSignalingClient(object : LocalSignalingClient.Listener {
            override fun onConnectedToRoom(hostName: String, roomId: String) {
                firstConnected.countDown()
            }
            override fun onJoinRejected(reason: String, message: String) {}
            override fun onDisconnected(reason: String, unexpected: Boolean) {}
            override fun onSignalMessage(message: SignalMessage) {}
        })
        client = c1
        c1.connect("127.0.0.1", boundPort, "AK-7K9M", "same-client-id", "Client Phone")
        assertTrue(firstConnected.await(5, TimeUnit.SECONDS))

        val secondConnected = CountDownLatch(1)
        val c2 = LocalSignalingClient(object : LocalSignalingClient.Listener {
            override fun onConnectedToRoom(hostName: String, roomId: String) {
                secondConnected.countDown()
            }
            override fun onJoinRejected(reason: String, message: String) {}
            override fun onDisconnected(reason: String, unexpected: Boolean) {}
            override fun onSignalMessage(message: SignalMessage) {}
        })
        secondClient = c2
        c2.connect("127.0.0.1", boundPort, "AK-7K9M", "same-client-id", "Client Phone")

        assertTrue(secondConnected.await(5, TimeUnit.SECONDS))
        assertTrue(secondJoin.await(5, TimeUnit.SECONDS))
        assertTrue(secondJoinReconnected.get())
        assertTrue(srv.hasConnectedClient())
        assertTrue(c2.isConnected())
    }

    @Test
    fun roomClosedSignalDeliveredAndSendFailsAfterStop() {
        val connected = CountDownLatch(1)
        val roomClosedReceived = CountDownLatch(1)
        val receivedReason = AtomicReference("")

        val srv = LocalSignalingServer(
            hostName = "Pixel Host",
            roomId = "AK-7K9M",
            listener = object : LocalSignalingServer.Listener {
                override fun onServerStarted(boundPort: Int) {}
                override fun onServerFailed(error: String) {}
                override fun onClientJoined(clientName: String, clientIp: String, reconnected: Boolean) {}
                override fun onClientDisconnected(reason: String) {}
                override fun onSignalMessage(message: SignalMessage) {}
            },
        )
        server = srv
        val boundPort = requireNotNull(srv.start(0))

        val cli = LocalSignalingClient(object : LocalSignalingClient.Listener {
            override fun onConnectedToRoom(hostName: String, roomId: String) {
                connected.countDown()
            }
            override fun onJoinRejected(reason: String, message: String) {}
            override fun onDisconnected(reason: String, unexpected: Boolean) {}
            override fun onSignalMessage(message: SignalMessage) {
                if (message is SignalMessage.RoomClosed) {
                    receivedReason.set(message.reason)
                    roomClosedReceived.countDown()
                }
            }
        })
        client = cli
        cli.connect("127.0.0.1", boundPort, "AK-7K9M", "client-room-close", "Client Phone")
        assertTrue(connected.await(5, TimeUnit.SECONDS))

        assertTrue(srv.send(SignalMessage.RoomClosed("The host closed the room.")))
        assertTrue(roomClosedReceived.await(5, TimeUnit.SECONDS))
        assertEquals("The host closed the room.", receivedReason.get())

        srv.stop()
        assertFalse(srv.send(SignalMessage.SdpOffer("c1", "v=0", false)))
    }
}
