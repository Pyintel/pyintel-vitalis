package cc.pyintel.vitalis

import android.content.Intent
import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.fragment.app.FragmentActivity
import cc.pyintel.vitalis.ui.VitalisApp
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.theme.VitalisTheme

class MainActivity : FragmentActivity() {
    private val viewModel: VitalisViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (savedInstanceState == null) {
            handleIncomingIntent(intent)
        }
        setContent {
            val profile by viewModel.profile.collectAsState()
            VitalisTheme(themeMode = profile.themeMode) {
                VitalisApp(activity = this, viewModel = viewModel)
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIncomingIntent(intent)
    }

    override fun onStop() {
        super.onStop()
        viewModel.onAppBackgrounded()
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return

        val action = intent.action
        val isHealthRationale =
            action == "androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" ||
                (action == Intent.ACTION_VIEW_PERMISSION_USAGE &&
                    intent.hasCategory("android.intent.category.HEALTH_PERMISSIONS"))
        if (isHealthRationale) {
            viewModel.setShowPermissionsRationale(true)
            return
        }

        val data = intent.data ?: return
        val isOAuthCallback =
            data.scheme.equals("vitalis", ignoreCase = true) &&
                data.host.equals("oauth", ignoreCase = true) &&
                (data.path?.startsWith("/callback") == true)
        if (!isOAuthCallback) return

        val error = data.getQueryParameter("error")?.takeIf { it.isNotBlank() }
        val errorDesc = data.getQueryParameter("error_description")?.takeIf { it.isNotBlank() }
        if (error != null) {
            intent.data = null
            viewModel.reportOAuthError(errorDesc ?: "Sign-in was cancelled or denied ($error).")
            return
        }

        val code = data.getQueryParameter("code")?.takeIf { it.isNotBlank() } ?: return
        intent.data = null
        viewModel.handleOAuthCallback(code)
    }
}
