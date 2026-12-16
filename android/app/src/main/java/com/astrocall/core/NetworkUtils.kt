package com.astrocall.core

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.wifi.WifiManager
import android.util.Log
import java.net.Inet4Address
import java.net.NetworkInterface
import java.security.SecureRandom
import java.util.Collections

object NetworkUtils {
    private const val TAG = "NetworkUtils"
    private const val ROOM_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
    private val random = SecureRandom()
    private val ipv4Regex = Regex(
        "^((25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)$"
    )

    fun generateRoomId(): String {
        val code = buildString(4) {
            repeat(4) {
                append(ROOM_ALPHABET[random.nextInt(ROOM_ALPHABET.length)])
            }
        }
        return "AK-$code"
    }

    fun isValidIpv4(ip: String): Boolean = ipv4Regex.matches(ip.trim())

    fun isLocalNetworkIpv4(ip: String): Boolean {
        val clean = ip.trim()
        if (!isValidIpv4(clean)) return false
        val parts = clean.split('.')
        val a = parts.getOrNull(0)?.toIntOrNull() ?: return false
        val b = parts.getOrNull(1)?.toIntOrNull() ?: return false
        return a == 10 ||
            (a == 172 && b in 16..31) ||
            (a == 192 && b == 168) ||
            (a == 100 && b in 64..127) ||
            (a == 169 && b == 254)
    }

    fun normalizeRoomId(raw: String): String = raw.trim().uppercase()

    fun getLocalNetworkStatus(context: Context): NetworkStatus {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        var hasWifiTransport = false
        var hasEthernetTransport = false
        var hasCellularTransport = false
        var hasVpn = false

        if (cm != null) {
            val activeNetwork = cm.activeNetwork
            val activeCaps = activeNetwork?.let { cm.getNetworkCapabilities(it) }
            if (activeCaps != null) {
                hasWifiTransport = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                hasEthernetTransport = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)
                hasCellularTransport = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)
                hasVpn = activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)
            }
            @Suppress("DEPRECATION")
            for (network in cm.allNetworks) {
                val caps = cm.getNetworkCapabilities(network) ?: continue
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) hasWifiTransport = true
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) hasEthernetTransport = true
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) hasVpn = true
            }
        }

        val candidates = collectLocalIpv4Candidates()
        val hotspotDetected = isWifiApEnabled(context) ||
            candidates.any { isHotspotInterface(it.interfaceName) }

        val bestIp = candidates.firstOrNull()?.ip ?: ""
        val allIps = candidates.map { it.ip }.distinct()

        val transport = when {
            hotspotDetected -> "HOTSPOT"
            hasWifiTransport -> "WIFI"
            hasEthernetTransport -> "ETHERNET"
            bestIp.isNotEmpty() && isLanPrivateIp(bestIp) -> "WIFI"
            hasCellularTransport -> "CELLULAR"
            else -> "NONE"
        }

        val isLocalReady = bestIp.isNotEmpty() &&
            (transport == "WIFI" || transport == "HOTSPOT" || transport == "ETHERNET")

        val subnetPrefix = if (bestIp.count { it == '.' } == 3) {
            bestIp.substringBeforeLast('.') + "."
        } else {
            ""
        }

        return NetworkStatus(
            transport = transport,
            localIp = bestIp,
            subnetPrefix = subnetPrefix,
            isLocalReady = isLocalReady,
            hasActiveVpn = hasVpn,
            allLocalIps = allIps,
        )
    }

    private data class InterfaceCandidate(
        val interfaceName: String,
        val ip: String,
        val score: Int,
    )

    private fun collectLocalIpv4Candidates(): List<InterfaceCandidate> {
        val result = mutableListOf<InterfaceCandidate>()
        try {
            val interfaces = NetworkInterface.getNetworkInterfaces() ?: return emptyList()
            for (iface in Collections.list(interfaces)) {
                if (!iface.isUp || iface.isLoopback || iface.isVirtual) continue
                val name = iface.name.lowercase()
                if (isIgnoredInterface(name)) continue

                for (addr in Collections.list(iface.inetAddresses)) {
                    if (addr !is Inet4Address) continue
                    if (addr.isLoopbackAddress || addr.isLinkLocalAddress || addr.isMulticastAddress) continue
                    val ip = addr.hostAddress ?: continue
                    if (ip.startsWith("169.254.") || ip.startsWith("127.")) continue

                    val score = scoreInterface(name, ip)
                    if (score > 0) {
                        result.add(InterfaceCandidate(name, ip, score))
                    }
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed enumerating network interfaces: ${e.message}")
        }
        return result.sortedByDescending { it.score }
    }

    private fun isIgnoredInterface(name: String): Boolean {
        return name.startsWith("tun") ||
            name.startsWith("tap") ||
            name.startsWith("ppp") ||
            name.startsWith("rmnet") ||
            name.startsWith("ccmni") ||
            name.startsWith("pdp") ||
            name.startsWith("v4-") ||
            name.startsWith("dummy")
    }

    private fun isHotspotInterface(name: String): Boolean {
        return name.startsWith("ap") ||
            name.startsWith("swlan") ||
            name.startsWith("softap") ||
            name.contains("tether")
    }

    private fun scoreInterface(name: String, ip: String): Int {
        var score = 0
        when {
            isHotspotInterface(name) -> score += 100
            name.startsWith("wlan") || name.startsWith("wifi") -> score += 90
            name.startsWith("eth") -> score += 80
            else -> score += 20
        }
        if (isLanPrivateIp(ip)) score += 30
        if (ip.startsWith("192.168.")) score += 10
        return score
    }

    private fun isLanPrivateIp(ip: String): Boolean {
        return ip.startsWith("192.168.") ||
            ip.startsWith("10.") ||
            is172Private(ip)
    }

    private fun is172Private(ip: String): Boolean {
        if (!ip.startsWith("172.")) return false
        val parts = ip.split('.')
        val second = parts.getOrNull(1)?.toIntOrNull() ?: return false
        return second in 16..31
    }

    private fun isWifiApEnabled(context: Context): Boolean {
        return try {
            val wifiManager = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
                ?: return false
            val method = wifiManager.javaClass.getDeclaredMethod("isWifiApEnabled")
            method.isAccessible = true
            (method.invoke(wifiManager) as? Boolean) == true
        } catch (_: Exception) {
            false
        }
    }
}

class NetworkMonitor(
    private val context: Context,
    private val onChanged: (NetworkStatus) -> Unit,
) {
    private val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
    private var registered = false

    private val callback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = notifyCurrent()
        override fun onLost(network: Network) = notifyCurrent()
        override fun onCapabilitiesChanged(network: Network, networkCapabilities: NetworkCapabilities) = notifyCurrent()
        override fun onLinkPropertiesChanged(network: Network, linkProperties: android.net.LinkProperties) = notifyCurrent()
    }

    fun start() {
        if (registered || cm == null) return
        try {
            val request = NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .addTransportType(NetworkCapabilities.TRANSPORT_ETHERNET)
                .addTransportType(NetworkCapabilities.TRANSPORT_VPN)
                .addTransportType(NetworkCapabilities.TRANSPORT_CELLULAR)
                .build()
            cm.registerNetworkCallback(request, callback)
            registered = true
        } catch (e: Exception) {
            Log.w("NetworkMonitor", "Could not register network callback: ${e.message}")
        }
    }

    fun stop() {
        if (!registered || cm == null) return
        try {
            cm.unregisterNetworkCallback(callback)
        } catch (_: Exception) {
        } finally {
            registered = false
        }
    }

    fun notifyCurrent() {
        onChanged(NetworkUtils.getLocalNetworkStatus(context))
    }
}
