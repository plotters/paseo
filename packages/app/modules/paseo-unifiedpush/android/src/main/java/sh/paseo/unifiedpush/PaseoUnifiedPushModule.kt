package sh.paseo.unifiedpush

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Expo module bridging UnifiedPush registration to JS.
 * The daemon receives the endpoint as a `unifiedpush:<url>` push token.
 */
class PaseoUnifiedPushModule : Module() {

    override fun definition() = ModuleDefinition {
        Name("PaseoUnifiedPush")
        Events("onUnifiedPushMessage")

        AsyncFunction("register") {
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")
            readEndpoint(context)?.let { return@AsyncFunction it }

            val waiter = CompletableDeferred<String?>()
            UnifiedPushState.registerWaiter = waiter
            val intent = Intent(UnifiedPushState.ACTION_REGISTER)
                .putExtra(UnifiedPushState.EXTRA_APPLICATION, context.packageName)
            context.sendBroadcast(intent)
            val endpoint = runBlocking { withTimeoutOrNull(REGISTER_TIMEOUT_MS) { waiter.await() } }
            UnifiedPushState.registerWaiter = null
            if (!endpoint.isNullOrEmpty()) {
                context.getSharedPreferences(UnifiedPushState.PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putString(UnifiedPushState.KEY_ENDPOINT, endpoint)
                    .apply()
            }
            endpoint
        }

        Function("getEndpoint") {
            val context = appContext.reactContext ?: return@Function null
            readEndpoint(context)
        }

        AsyncFunction("requestNotificationPermission") {
            val activity = appContext.activityProvider?.currentActivity
                ?: return@AsyncFunction false
            if (Build.VERSION.SDK_INT < 33) return@AsyncFunction true
            if (ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS) ==
                PackageManager.PERMISSION_GRANTED
            ) {
                return@AsyncFunction true
            }
            val result = CompletableDeferred<Boolean>()
            permissionWaiter = result
            ActivityCompat.requestPermissions(
                activity,
                arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                REQUEST_CODE_NOTIFICATIONS
            )
            runBlocking { withTimeoutOrNull(30_000) { result.await() } } ?: false
        }

        Function("postNotification") { title: String, body: String ->
            val context = appContext.reactContext
                ?: throw IllegalStateException("React context is not available")
            UnifiedPushReceiver.postNotification(context, title, body)
        }

        OnCreate {
            UnifiedPushState.messageListener = { title, body ->
                sendEvent("onUnifiedPushMessage", android.os.Bundle().apply { putString("title", title); putString("body", body) })
            }
        }

        OnDestroy {
            UnifiedPushState.messageListener = null
            UnifiedPushState.registerWaiter = null
        }

        OnActivityResult { _, payload ->
            if (payload?.requestCode == REQUEST_CODE_NOTIFICATIONS) {
                val granted = payload.resultCode == Activity.RESULT_OK
                permissionWaiter?.complete(granted)
                permissionWaiter = null
            }
        }
    }

    private fun readEndpoint(context: Context): String? =
        context.getSharedPreferences(UnifiedPushState.PREFS_NAME, Context.MODE_PRIVATE)
            .getString(UnifiedPushState.KEY_ENDPOINT, null)

    companion object {
        private const val REGISTER_TIMEOUT_MS = 10_000L
        private const val REQUEST_CODE_NOTIFICATIONS = 4101

        @Volatile
        private var permissionWaiter: CompletableDeferred<Boolean>? = null
    }
}
