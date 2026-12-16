package com.astrocall.service

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.net.wifi.WifiManager
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.astrocall.MainActivity
import com.astrocall.core.CallCoordinator

class CallForegroundService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null
    private var wifiLock: WifiManager.WifiLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_END_CALL -> {
                CallCoordinator.getInstance(applicationContext).endCallFromNotification()
                return START_NOT_STICKY
            }
            ACTION_DECLINE_CALL -> {
                CallCoordinator.getInstance(applicationContext).rejectCall("USER_DECLINED")
                return START_NOT_STICKY
            }
            ACTION_STOP -> {
                stopSelfSafely()
                return START_NOT_STICKY
            }
            else -> {
                val mode = intent?.getStringExtra(EXTRA_MODE) ?: MODE_CALL
                val title = intent?.getStringExtra(EXTRA_TITLE) ?: "AstroCall"
                val text = intent?.getStringExtra(EXTRA_TEXT) ?: "Local P2P session active"
                ensureNotificationChannels()
                val notification = buildNotification(mode, title, text)
                val fgsType = computeAllowedForegroundServiceType(mode)
                try {
                    ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgsType)
                } catch (e: Exception) {
                    Log.w(TAG, "ForegroundService fallback start warning: ${e.message}")
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        ServiceCompat.startForeground(
                            this,
                            NOTIFICATION_ID,
                            notification,
                            ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE,
                        )
                    } else {
                        startForeground(NOTIFICATION_ID, notification)
                    }
                }
                if (mode == MODE_CALL) {
                    acquireLocks()
                } else {
                    releaseLocks()
                }
                return START_NOT_STICKY
            }
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        CallCoordinator.getInstance(applicationContext).onAppTaskRemoved()
        stopSelfSafely()
    }

    override fun onDestroy() {
        releaseLocks()
        super.onDestroy()
    }

    private fun computeAllowedForegroundServiceType(mode: String): Int {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return 0
        var mask = ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE
        if (mode == MODE_CALL) {
            val hasCam = ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
            val hasMic = ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO) ==
                PackageManager.PERMISSION_GRANTED
            if (hasCam && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                mask = mask or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
            }
            if (hasMic && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                mask = mask or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            }
        }
        return mask
    }

    private fun ensureNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CHANNEL_CALL) == null) {
                val callChannel = NotificationChannel(
                    CHANNEL_CALL,
                    "Active Video Calls",
                    NotificationManager.IMPORTANCE_LOW,
                ).apply {
                    description = "Keeps local peer-to-peer audio & video alive"
                    setShowBadge(false)
                }
                nm.createNotificationChannel(callChannel)
            }
            if (nm.getNotificationChannel(CHANNEL_INCOMING) == null) {
                val incomingChannel = NotificationChannel(
                    CHANNEL_INCOMING,
                    "Incoming Video Calls",
                    NotificationManager.IMPORTANCE_HIGH,
                ).apply {
                    description = "Alerts when a nearby peer initiates a video call"
                    setShowBadge(true)
                }
                nm.createNotificationChannel(incomingChannel)
            }
        }
    }

    private fun buildNotification(mode: String, title: String, text: String): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val openPending = PendingIntent.getActivity(
            this,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        return when (mode) {
            MODE_INCOMING -> {
                val declineIntent = Intent(this, CallForegroundService::class.java).apply {
                    action = ACTION_DECLINE_CALL
                }
                val declinePending = PendingIntent.getService(
                    this,
                    102,
                    declineIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                NotificationCompat.Builder(this, CHANNEL_INCOMING)
                    .setSmallIcon(android.R.drawable.stat_sys_phone_call)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setOngoing(true)
                    .setCategory(NotificationCompat.CATEGORY_CALL)
                    .setPriority(NotificationCompat.PRIORITY_HIGH)
                    .setContentIntent(openPending)
                    .setFullScreenIntent(openPending, true)
                    .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Decline", declinePending)
                    .addAction(android.R.drawable.ic_menu_call, "Answer", openPending)
                    .build()
            }
            MODE_HOST_IDLE -> {
                NotificationCompat.Builder(this, CHANNEL_CALL)
                    .setSmallIcon(android.R.drawable.stat_sys_phone_call)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setOngoing(true)
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .setContentIntent(openPending)
                    .build()
            }
            else -> {
                val endIntent = Intent(this, CallForegroundService::class.java).apply {
                    action = ACTION_END_CALL
                }
                val endPending = PendingIntent.getService(
                    this,
                    101,
                    endIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                NotificationCompat.Builder(this, CHANNEL_CALL)
                    .setSmallIcon(android.R.drawable.stat_sys_phone_call)
                    .setContentTitle(title)
                    .setContentText(text)
                    .setOngoing(true)
                    .setCategory(NotificationCompat.CATEGORY_CALL)
                    .setPriority(NotificationCompat.PRIORITY_LOW)
                    .setContentIntent(openPending)
                    .addAction(android.R.drawable.ic_menu_close_clear_cancel, "End Call", endPending)
                    .build()
            }
        }
    }

    private fun acquireLocks() {
        try {
            if (wakeLock == null) {
                val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "AstroCall::CallWakeLock").apply {
                    setReferenceCounted(false)
                }
            }
            if (wakeLock?.isHeld == false) {
                wakeLock?.acquire(60 * 60 * 1000L)
            }
        } catch (e: Exception) {
            Log.w(TAG, "WakeLock error: ${e.message}")
        }

        try {
            if (wifiLock == null) {
                val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
                val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    WifiManager.WIFI_MODE_FULL_LOW_LATENCY
                } else {
                    @Suppress("DEPRECATION")
                    WifiManager.WIFI_MODE_FULL_HIGH_PERF
                }
                wifiLock = wm.createWifiLock(mode, "AstroCall::CallWifiLock").apply {
                    setReferenceCounted(false)
                }
            }
            if (wifiLock?.isHeld == false) {
                wifiLock?.acquire()
            }
        } catch (e: Exception) {
            Log.w(TAG, "WifiLock error: ${e.message}")
        }
    }

    private fun releaseLocks() {
        try {
            if (wakeLock?.isHeld == true) wakeLock?.release()
        } catch (_: Exception) {
        }
        try {
            if (wifiLock?.isHeld == true) wifiLock?.release()
        } catch (_: Exception) {
        }
    }

    private fun stopSelfSafely() {
        releaseLocks()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    companion object {
        private const val TAG = "CallForegroundService"
        private const val CHANNEL_CALL = "astrocall_active_call"
        private const val CHANNEL_INCOMING = "astrocall_incoming_call"
        private const val NOTIFICATION_ID = 4201
        private const val EXTRA_MODE = "extra_mode"
        private const val EXTRA_TITLE = "extra_title"
        private const val EXTRA_TEXT = "extra_text"
        private const val MODE_CALL = "CALL"
        private const val MODE_HOST_IDLE = "HOST_IDLE"
        private const val MODE_INCOMING = "INCOMING"
        private const val ACTION_STOP = "com.astrocall.action.STOP_SERVICE"
        private const val ACTION_END_CALL = "com.astrocall.action.END_CALL"
        private const val ACTION_DECLINE_CALL = "com.astrocall.action.DECLINE_CALL"

        fun start(context: Context, title: String, text: String) {
            startWithMode(context, MODE_CALL, title, text)
        }

        fun startHostIdle(context: Context, roomId: String, address: String) {
            startWithMode(
                context,
                MODE_HOST_IDLE,
                "AstroCall Host Active · $roomId",
                "Listening at $address — tap to open",
            )
        }

        fun showIncomingCall(context: Context, callerName: String, roomId: String) {
            startWithMode(
                context,
                MODE_INCOMING,
                "Incoming Video Call · $callerName",
                "Room $roomId — Tap to answer",
            )
        }

        private fun startWithMode(context: Context, mode: String, title: String, text: String) {
            val intent = Intent(context, CallForegroundService::class.java).apply {
                putExtra(EXTRA_MODE, mode)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_TEXT, text)
            }
            try {
                ContextCompat.startForegroundService(context, intent)
            } catch (e: Exception) {
                Log.w(TAG, "Failed starting CallForegroundService ($mode): ${e.message}")
            }
        }

        fun stop(context: Context) {
            val intent = Intent(context, CallForegroundService::class.java).apply {
                action = ACTION_STOP
            }
            try {
                context.stopService(intent)
            } catch (_: Exception) {
            }
        }
    }
}
