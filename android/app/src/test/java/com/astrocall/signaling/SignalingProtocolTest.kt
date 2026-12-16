package com.astrocall.signaling

import com.astrocall.core.NetworkUtils
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SignalingProtocolTest {

    @Test
    fun encodeAndDecodeJoinRoomRoundTrip() {
        val original = SignalMessage.JoinRoom(
            roomId = "AK-7K9M",
            clientId = "client-123",
            deviceName = "Pixel 8",
        )
        val raw = SignalingSerializer.encode(original)
        val decoded = SignalingSerializer.decode(raw) as? SignalMessage.JoinRoom
        assertNotNull(decoded)
        assertEquals("AK-7K9M", decoded?.roomId)
        assertEquals("client-123", decoded?.clientId)
        assertEquals("Pixel 8", decoded?.deviceName)
    }

    @Test
    fun encodeAndDecodeSdpOfferWithIceRestart() {
        val offer = SignalMessage.SdpOffer(
            callId = "call-42",
            sdp = "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\n",
            isIceRestart = true,
        )
        val decoded = SignalingSerializer.decode(SignalingSerializer.encode(offer)) as? SignalMessage.SdpOffer
        assertNotNull(decoded)
        assertEquals("call-42", decoded?.callId)
        assertTrue(decoded?.isIceRestart == true)
    }

    @Test
    fun encodeAndDecodeIceCandidate() {
        val ice = SignalMessage.IceCandidateMsg(
            callId = "call-99",
            sdpMid = "0",
            sdpMLineIndex = 1,
            candidate = "candidate:1 1 udp 2122260223 192.168.1.42 50000 typ host",
        )
        val decoded = SignalingSerializer.decode(SignalingSerializer.encode(ice)) as? SignalMessage.IceCandidateMsg
        assertNotNull(decoded)
        assertEquals(1, decoded?.sdpMLineIndex)
        assertTrue(decoded?.candidate?.contains("192.168.1.42") == true)
    }

    @Test
    fun malformedJsonReturnsNullSafely() {
        assertNull(SignalingSerializer.decode("not-json"))
        assertNull(SignalingSerializer.decode("{\"type\":\"UNKNOWN\"}"))
    }

    @Test
    fun ipv4ValidationAndRoomIdGeneration() {
        assertTrue(NetworkUtils.isValidIpv4("192.168.1.42"))
        assertTrue(NetworkUtils.isValidIpv4("127.0.0.1"))
        assertFalse(NetworkUtils.isValidIpv4("256.1.1.1"))
        assertFalse(NetworkUtils.isValidIpv4("10.0.127.0.0.1"))
        assertFalse(NetworkUtils.isValidIpv4(""))

        assertTrue(NetworkUtils.isLocalNetworkIpv4("192.168.1.42"))
        assertTrue(NetworkUtils.isLocalNetworkIpv4("10.0.2.16"))
        assertTrue(NetworkUtils.isLocalNetworkIpv4("172.16.5.10"))
        assertFalse(NetworkUtils.isLocalNetworkIpv4("127.0.0.1"))
        assertFalse(NetworkUtils.isLocalNetworkIpv4("0.0.0.0"))
        assertFalse(NetworkUtils.isLocalNetworkIpv4("224.0.0.1"))
        assertFalse(NetworkUtils.isLocalNetworkIpv4("255.255.255.255"))
        assertFalse(NetworkUtils.isLocalNetworkIpv4("8.8.8.8"))

        val roomId = NetworkUtils.generateRoomId()
        assertTrue(roomId.startsWith("AK-"))
        assertEquals(7, roomId.length)
        assertEquals("AK-7K9M", NetworkUtils.normalizeRoomId(" ak-7k9m "))
    }

    @Test
    fun encodeAndDecodeRoomClosedRoundTrip() {
        val original = SignalMessage.RoomClosed("The host closed the room.")
        val decoded = SignalingSerializer.decode(SignalingSerializer.encode(original)) as? SignalMessage.RoomClosed
        assertNotNull(decoded)
        assertEquals("The host closed the room.", decoded?.reason)
    }
}
