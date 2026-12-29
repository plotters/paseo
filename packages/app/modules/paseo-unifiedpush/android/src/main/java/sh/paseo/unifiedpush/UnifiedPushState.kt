package sh.paseo.unifiedpush

import kotlinx.coroutines.CompletableDeferred

/** Shared state between the expo module and the manifest-registered receiver. */
object UnifiedPushState {
    const val ACTION_REGISTER = "org.unifiedpush.android.distributor.REGISTER"
    const val ACTION_REGISTERED = "org.unifiedpush.distributor.REGISTERED"
    const val ACTION_RECEIVE = "org.unifiedpush.distributor.RECEIVE"
    const val EXTRA_APPLICATION = "application"
    const val EXTRA_ENDPOINT = "endpoint"
    const val EXTRA_MESSAGE = "message"
    const val PREFS_NAME = "paseo_unifiedpush"
    const val KEY_ENDPOINT = "endpoint"

    @Volatile
    var registerWaiter: CompletableDeferred<String?>? = null

    @Volatile
    var messageListener: ((title: String, body: String) -> Unit)? = null
}
