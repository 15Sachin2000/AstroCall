package com.astrocall.discovery

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.net.wifi.WifiManager
import android.util.Log
import com.astrocall.core.DiscoveredHost
import com.astrocall.core.NetworkUtils
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.net.Inet4Address
import java.util.concurrent.atomic.AtomicBoolean

class NsdDiscoveryManager(
    private val context: Context,
    private val listener: Listener,
) {
    interface Listener {
        fun onRegistrationChanged(registered: Boolean)
        fun onHostDiscovered(host: DiscoveredHost)
        fun onHostLost(serviceName: String)
        fun onDiscoveryError(message: String)
    }

    private val nsdManager = context.getSystemService(Context.NSD_SERVICE) as? NsdManager
    private val wifiManager = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private var registrationListener: NsdManager.RegistrationListener? = null
    private val isRegistered = AtomicBoolean(false)

    private var discoveryListener: NsdManager.DiscoveryListener? = null
    private val isDiscovering = AtomicBoolean(false)
    private var multicastLock: WifiManager.MulticastLock? = null

    private var resolveQueueChannel: Channel<NsdServiceInfo>? = null
    private var resolveWorkerJob: Job? = null

    fun registerHostService(
        hostName: String,
        ip: String,
        port: Int,
        roomId: String,
    ) {
        unregisterHostService()
        val mgr = nsdManager ?: run {
            listener.onRegistrationChanged(false)
            return
        }

        val safeServiceName = "AstroCall-$roomId"
        val serviceInfo = NsdServiceInfo().apply {
            serviceName = safeServiceName
            serviceType = SERVICE_TYPE
            setPort(port)
            setAttribute("ip", ip)
            setAttribute("roomId", roomId)
            setAttribute("hostName", hostName.take(40))
            setAttribute("v", "1")
        }

        val regListener = object : NsdManager.RegistrationListener {
            override fun onServiceRegistered(info: NsdServiceInfo) {
                isRegistered.set(true)
                listener.onRegistrationChanged(true)
            }

            override fun onRegistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                Log.w(TAG, "NSD registration failed: $errorCode")
                isRegistered.set(false)
                listener.onRegistrationChanged(false)
            }

            override fun onServiceUnregistered(arg0: NsdServiceInfo) {
                isRegistered.set(false)
                listener.onRegistrationChanged(false)
            }

            override fun onUnregistrationFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                isRegistered.set(false)
            }
        }

        registrationListener = regListener
        try {
            mgr.registerService(serviceInfo, NsdManager.PROTOCOL_DNS_SD, regListener)
        } catch (e: Exception) {
            Log.w(TAG, "Failed calling registerService: ${e.message}")
            registrationListener = null
            listener.onRegistrationChanged(false)
        }
    }

    fun unregisterHostService() {
        val reg = registrationListener ?: return
        registrationListener = null
        try {
            nsdManager?.unregisterService(reg)
        } catch (_: Exception) {
        } finally {
            isRegistered.set(false)
        }
    }

    fun startDiscovery() {
        stopDiscovery()
        val mgr = nsdManager ?: run {
            listener.onDiscoveryError("Android NSD service is unavailable on this device.")
            return
        }

        acquireMulticastLock()
        val channel = Channel<NsdServiceInfo>(Channel.UNLIMITED)
        resolveQueueChannel = channel
        resolveWorkerJob = scope.launch {
            for (candidate in channel) {
                if (!isDiscovering.get()) break
                resolveSequentially(mgr, candidate)
            }
        }

        val discListener = object : NsdManager.DiscoveryListener {
            override fun onDiscoveryStarted(regType: String) {
                isDiscovering.set(true)
            }

            override fun onServiceFound(service: NsdServiceInfo) {
                if (service.serviceType != SERVICE_TYPE && !service.serviceType.contains("_astrocall")) return
                resolveQueueChannel?.trySend(service)
            }

            override fun onServiceLost(service: NsdServiceInfo) {
                listener.onHostLost(service.serviceName)
            }

            override fun onDiscoveryStopped(serviceType: String) {
                isDiscovering.set(false)
            }

            override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                Log.w(TAG, "startDiscovery failed: $errorCode")
                isDiscovering.set(false)
                stopDiscovery()
                listener.onDiscoveryError("Local discovery could not start (code $errorCode). Use Manual IP connect.")
            }

            override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {
                isDiscovering.set(false)
            }
        }

        discoveryListener = discListener
        try {
            isDiscovering.set(true)
            mgr.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discListener)
        } catch (e: Exception) {
            isDiscovering.set(false)
            stopDiscovery()
            listener.onDiscoveryError(e.message ?: "Failed to start local NSD discovery.")
        }
    }

    fun stopDiscovery() {
        isDiscovering.set(false)
        val disc = discoveryListener
        discoveryListener = null
        if (disc != null) {
            try {
                nsdManager?.stopServiceDiscovery(disc)
            } catch (_: Exception) {
            }
        }
        resolveQueueChannel?.close()
        resolveQueueChannel = null
        resolveWorkerJob?.cancel()
        resolveWorkerJob = null
        releaseMulticastLock()
    }

    private suspend fun resolveSequentially(mgr: NsdManager, info: NsdServiceInfo) {
        val deferred = CompletableDeferred<DiscoveredHost?>()
        @Suppress("DEPRECATION")
        try {
            mgr.resolveService(info, object : NsdManager.ResolveListener {
                override fun onResolveFailed(serviceInfo: NsdServiceInfo, errorCode: Int) {
                    Log.d(TAG, "Resolve failed for ${serviceInfo.serviceName}: $errorCode")
                    if (!deferred.isCompleted) deferred.complete(null)
                }

                override fun onServiceResolved(resolved: NsdServiceInfo) {
                    val parsed = extractHostFromResolved(resolved)
                    if (!deferred.isCompleted) deferred.complete(parsed)
                }
            })
        } catch (e: Exception) {
            if (!deferred.isCompleted) deferred.complete(null)
        }

        val result = withTimeoutOrNull(4_000L) { deferred.await() }
        if (result != null && isDiscovering.get()) {
            listener.onHostDiscovered(result)
        }
    }

    private fun extractHostFromResolved(resolved: NsdServiceInfo): DiscoveredHost? {
        val attrs = resolved.attributes
        val txtIp = attrs["ip"]?.decodeToString()?.trim().orEmpty()
        val txtRoomId = attrs["roomId"]?.decodeToString()?.trim().orEmpty()
        val txtHostName = attrs["hostName"]?.decodeToString()?.trim().orEmpty()

        @Suppress("DEPRECATION")
        val resolvedHostAddr = (resolved.host as? Inet4Address)?.hostAddress.orEmpty()
        val finalIp = when {
            NetworkUtils.isValidIpv4(txtIp) -> txtIp
            NetworkUtils.isValidIpv4(resolvedHostAddr) -> resolvedHostAddr
            else -> ""
        }
        if (finalIp.isEmpty() || resolved.port <= 0) return null

        val roomId = txtRoomId.ifBlank {
            resolved.serviceName.removePrefix("AstroCall-").ifBlank { "UNKNOWN" }
        }
        val hostName = txtHostName.ifBlank { resolved.serviceName }

        return DiscoveredHost(
            serviceName = resolved.serviceName,
            hostName = hostName,
            ip = finalIp,
            port = resolved.port,
            roomId = roomId,
        )
    }

    private fun acquireMulticastLock() {
        try {
            if (multicastLock == null) {
                multicastLock = wifiManager?.createMulticastLock("AstroCallNsdLock")?.apply {
                    setReferenceCounted(false)
                }
            }
            if (multicastLock?.isHeld == false) {
                multicastLock?.acquire()
            }
        } catch (e: Exception) {
            Log.w(TAG, "Unable to acquire MulticastLock: ${e.message}")
        }
    }

    private fun releaseMulticastLock() {
        try {
            if (multicastLock?.isHeld == true) {
                multicastLock?.release()
            }
        } catch (_: Exception) {
        }
    }

    companion object {
        private const val TAG = "NsdDiscoveryManager"
        const val SERVICE_TYPE = "_astrocall._tcp."
    }
}
