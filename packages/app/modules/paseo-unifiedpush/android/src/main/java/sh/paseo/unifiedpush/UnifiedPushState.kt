package sh.paseo.unifiedpush

import kotlinx.coroutines.CompletableDeferred

/** Shared state between the expo module and the manifest-registered receiver. */
object UnifiedPushState {
    // UnifiedPush AND_3 spec (https://unifiedpush.org/spec/android/): the connector
    // sends REGISTER with a connector `token`; the distributor replies with
    // NEW_ENDPOINT (token + endpoint) or REGISTRATION_FAILED (token + reason) and
    // later pushes messages as MESSAGE (bytesMessage).
    const val ACTION_REGISTER = "org.unifiedpush.android.distributor.REGISTER"
    const val ACTION_NEW_ENDPOINT = "org.unifiedpush.android.connector.NEW_ENDPOINT"
    const val ACTION_REGISTRATION_FAILED = "org.unifiedpush.android.connector.REGISTRATION_FAILED"
    const val ACTION_MESSAGE = "org.unifiedpush.android.connector.MESSAGE"
    const val EXTRA_APPLICATION = "application"
    const val EXTRA_TOKEN = "token"
    const val EXTRA_ENDPOINT = "endpoint"
    const val EXTRA_FAILED_REASON = "reason"
    const val EXTRA_BYTES_MESSAGE = "bytesMessage"
    const val PREFS_NAME = "paseo_unifiedpush"
    const val KEY_ENDPOINT = "endpoint"

    /** Pending registration: connector token plus the waiter for the endpoint. */
    class RegisterWaiter(val token: String) {
        val deferred = CompletableDeferred<String?>()
    }

    @Volatile
    var registerWaiter: RegisterWaiter? = null

    @Volatile
    var messageListener: ((title: String, body: String) -> Unit)? = null
}
