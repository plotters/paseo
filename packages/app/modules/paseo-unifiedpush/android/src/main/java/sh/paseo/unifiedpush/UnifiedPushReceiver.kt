package sh.paseo.unifiedpush

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * Receives UnifiedPush broadcasts from the on-device distributor (e.g. ntfy).
 * NEW_ENDPOINT carries the endpoint for a pending registration; MESSAGE carries the
 * push payload, which is posted as a local notification immediately (works even if
 * the JS thread is down).
 */
class UnifiedPushReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent) {
        Log.d(TAG, "onReceive: ${intent.action}")
        when (intent.action) {
            UnifiedPushState.ACTION_NEW_ENDPOINT -> {
                val endpoint = intent.getStringExtra(UnifiedPushState.EXTRA_ENDPOINT)
                val token = intent.getStringExtra(UnifiedPushState.EXTRA_TOKEN)
                Log.d(TAG, "NEW_ENDPOINT endpoint=$endpoint token=$token")
                if (!endpoint.isNullOrEmpty()) {
                    context.getSharedPreferences(UnifiedPushState.PREFS_NAME, Context.MODE_PRIVATE)
                        .edit()
                        .putString(UnifiedPushState.KEY_ENDPOINT, endpoint)
                        .apply()
                }
                val waiter = UnifiedPushState.registerWaiter
                if (waiter != null && (token == null || token == waiter.token)) {
                    waiter.deferred.complete(endpoint)
                    UnifiedPushState.registerWaiter = null
                }
            }
            UnifiedPushState.ACTION_REGISTRATION_FAILED -> {
                val reason = intent.getStringExtra(UnifiedPushState.EXTRA_FAILED_REASON)
                Log.d(TAG, "REGISTRATION_FAILED reason=$reason")
                val waiter = UnifiedPushState.registerWaiter
                if (waiter != null) {
                    waiter.deferred.complete(null)
                    UnifiedPushState.registerWaiter = null
                }
            }
            UnifiedPushState.ACTION_MESSAGE -> {
                val raw = intent.getByteArrayExtra(UnifiedPushState.EXTRA_BYTES_MESSAGE)
                if (raw == null) {
                    Log.d(TAG, "MESSAGE without bytesMessage extra")
                    return
                }
                val text = raw.toString(Charsets.UTF_8)
                Log.d(TAG, "MESSAGE payload=${text.take(200)}")
                var title = "Paseo"
                var body = text
                try {
                    val json = JSONObject(text)
                    title = json.optString("title").ifEmpty { title }
                    body = json.optString("body").ifEmpty { text }
                } catch (_: Exception) {
                    // plain-text message: use as body
                }
                UnifiedPushState.messageListener?.invoke(title, body)
                postNotification(context, title, body)
            }
        }
    }

    companion object {
        private const val TAG = "PaseoUnifiedPush"
        const val CHANNEL_ID = "paseo"

        fun postNotification(context: Context, title: String, body: String) {
            if (Build.VERSION.SDK_INT >= 33 &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                Log.d(TAG, "postNotification skipped: POST_NOTIFICATIONS not granted")
                return
            }
            val nm = NotificationManagerCompat.from(context)
            if (Build.VERSION.SDK_INT >= 26) {
                nm.createNotificationChannel(
                    NotificationChannel(CHANNEL_ID, "Paseo", NotificationManager.IMPORTANCE_HIGH)
                )
            }
            val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
            val pi = PendingIntent.getActivity(
                context, 0, launch,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(context.applicationInfo.icon)
                .setContentTitle(title)
                .setContentText(body)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .build()
            nm.notify((System.currentTimeMillis() % Int.MAX_VALUE).toInt(), notification)
        }
    }
}
