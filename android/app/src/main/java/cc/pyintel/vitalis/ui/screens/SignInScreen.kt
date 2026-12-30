package cc.pyintel.vitalis.ui.screens

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.OpenInNew
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.WifiOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat

@SuppressLint("SetJavaScriptEnabled")
@Composable
fun SignInScreen(
    loginUrl: String,
    isSyncingCloud: Boolean,
    statusMessage: String?,
    emblemContent: @Composable () -> Unit,
    onOAuthExchangeCode: (String) -> Unit,
    onOAuthError: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var currentUrl by remember { mutableStateOf(loginUrl) }
    var currentHost by remember {
        mutableStateOf(runCatching { Uri.parse(loginUrl).host }.getOrNull().orEmpty().ifBlank { "auth.pyintel.cc" })
    }
    var loadProgress by remember { mutableIntStateOf(0) }
    var isPageLoading by remember { mutableStateOf(true) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var webViewRef by remember { mutableStateOf<WebView?>(null) }
    var canGoBack by remember { mutableStateOf(false) }
    var codeDispatched by remember { mutableStateOf(false) }

    val isTrustedHttps = remember(currentUrl) {
        val parsed = runCatching { Uri.parse(currentUrl) }.getOrNull()
        val scheme = parsed?.scheme?.lowercase().orEmpty()
        val host = parsed?.host?.lowercase().orEmpty()
        scheme == "https" && (
            host == "auth.pyintel.cc" ||
                host == "vitalis.pyintel.cc" ||
                host.endsWith(".pyintel.cc")
            )
    }

    LaunchedEffect(isSyncingCloud, statusMessage) {
        if (!isSyncingCloud && !statusMessage.isNullOrBlank()) {
            codeDispatched = false
        }
    }

    BackHandler(enabled = canGoBack) {
        webViewRef?.goBack()
    }

    val context = LocalContext.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    var pendingPermissionRequest by remember { mutableStateOf<PermissionRequest?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            pendingPermissionRequest?.deny()
            pendingPermissionRequest = null
            webViewRef?.stopLoading()
            webViewRef?.destroy()
            webViewRef = null
        }
    }

    val cameraPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        val req = pendingPermissionRequest
        pendingPermissionRequest = null
        if (req != null) {
            if (granted) {
                val videoOnly = req.resources.filter { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }.toTypedArray()
                req.grant(if (videoOnly.isNotEmpty()) videoOnly else req.resources)
            } else {
                req.deny()
            }
        }
    }

    val bgArgb = MaterialTheme.colorScheme.background.toArgb()

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .navigationBarsPadding(),
    ) {
        // Meridian-style top bar with auth.pyintel.cc lock indicator & reload
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.weight(1f),
            ) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(30.dp),
                ) {
                    emblemContent()
                }
                Spacer(modifier = Modifier.width(10.dp))
                Column {
                    Text(
                        text = "Pyintel Vitalis",
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                        color = MaterialTheme.colorScheme.onBackground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(
                            imageVector = if (isTrustedHttps) Icons.Rounded.Lock else Icons.Rounded.LockOpen,
                            contentDescription = if (isTrustedHttps) {
                                "Verified HTTPS connection to PyIntel"
                            } else {
                                "Unverified or non-HTTPS connection"
                            },
                            tint = if (isTrustedHttps) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                            modifier = Modifier.size(11.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = currentHost,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (isTrustedHttps) {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            } else {
                                MaterialTheme.colorScheme.error
                            },
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
                    modifier = Modifier
                        .semantics {
                            contentDescription = "Open sign-in in external browser for Passkeys or WebAuthn"
                        }
                        .clickable {
                            runCatching {
                                context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(loginUrl)))
                            }
                        },
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    ) {
                        Icon(
                            imageVector = Icons.AutoMirrored.Rounded.OpenInNew,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(
                            text = "Browser",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
                IconButton(
                    onClick = {
                        loadError = null
                        codeDispatched = false
                        webViewRef?.loadUrl(loginUrl)
                    },
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Refresh,
                        contentDescription = "Reload PyIntel sign-in",
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp),
                    )
                }
            }
        }

        if (isPageLoading && loadProgress in 1..99) {
            LinearProgressIndicator(
                progress = { loadProgress / 100f },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(2.dp),
                color = MaterialTheme.colorScheme.primary,
                trackColor = Color.Transparent,
            )
        } else {
            HorizontalDivider(
                thickness = 0.5.dp,
                color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f),
            )
        }

        if (!statusMessage.isNullOrBlank() && !isSyncingCloud) {
            Surface(
                color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.65f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = statusMessage,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
                )
            }
        }

        Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        setBackgroundColor(bgArgb)
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        settings.useWideViewPort = true
                        settings.loadWithOverviewMode = true
                        settings.setSupportMultipleWindows(false)
                        settings.mediaPlaybackRequiresUserGesture = false

                        CookieManager.getInstance().setAcceptCookie(true)
                        CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

                        webChromeClient = object : WebChromeClient() {
                            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                                loadProgress = newProgress
                                isPageLoading = newProgress < 100
                            }

                            override fun onPermissionRequest(request: PermissionRequest?) {
                                if (request == null) return
                                val host = request.origin?.host?.lowercase().orEmpty()
                                val isTrustedOrigin =
                                    host == "auth.pyintel.cc" ||
                                        host == "vitalis.pyintel.cc" ||
                                        host.endsWith(".pyintel.cc")
                                if (!isTrustedOrigin || PermissionRequest.RESOURCE_VIDEO_CAPTURE !in request.resources) {
                                    mainHandler.post { request.deny() }
                                    return
                                }
                                mainHandler.post {
                                    if (
                                        ContextCompat.checkSelfPermission(
                                            context,
                                            Manifest.permission.CAMERA,
                                        ) == PackageManager.PERMISSION_GRANTED
                                    ) {
                                        request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                                    } else {
                                        pendingPermissionRequest?.deny()
                                        pendingPermissionRequest = request
                                        cameraPermissionLauncher.launch(Manifest.permission.CAMERA)
                                    }
                                }
                            }

                            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                                mainHandler.post {
                                    if (pendingPermissionRequest === request) {
                                        pendingPermissionRequest = null
                                    }
                                }
                            }
                        }

                        webViewClient = object : WebViewClient() {
                            private fun interceptCallback(uri: Uri?): Boolean {
                                if (uri == null) return false
                                if (uri.scheme == "vitalis" && uri.host == "oauth") {
                                    if (codeDispatched) return true
                                    val error = uri.getQueryParameter("error")
                                    if (!error.isNullOrBlank()) {
                                        onOAuthError("Sign-in error: $error")
                                        return true
                                    }
                                    val code = uri.getQueryParameter("code")
                                        ?: uri.getQueryParameter("exchange_code")
                                    if (!code.isNullOrBlank()) {
                                        codeDispatched = true
                                        onOAuthExchangeCode(code)
                                    }
                                    return true
                                }
                                return false
                            }

                            override fun shouldOverrideUrlLoading(
                                view: WebView?,
                                request: WebResourceRequest?,
                            ): Boolean = interceptCallback(request?.url)

                            @Suppress("DEPRECATION")
                            override fun shouldOverrideUrlLoading(view: WebView?, url: String?): Boolean =
                                interceptCallback(url?.let(Uri::parse))

                            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                                isPageLoading = true
                                canGoBack = view?.canGoBack() == true
                                if (!url.isNullOrBlank()) currentUrl = url
                                val host = runCatching { Uri.parse(url).host }.getOrNull()
                                if (!host.isNullOrBlank()) currentHost = host
                            }

                            override fun onPageFinished(view: WebView?, url: String?) {
                                isPageLoading = false
                                canGoBack = view?.canGoBack() == true
                                if (!url.isNullOrBlank()) currentUrl = url
                                val host = runCatching { Uri.parse(url).host }.getOrNull()
                                if (!host.isNullOrBlank()) currentHost = host
                            }

                            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                                canGoBack = view?.canGoBack() == true
                            }

                            override fun onReceivedError(
                                view: WebView?,
                                request: WebResourceRequest?,
                                error: WebResourceError?,
                            ) {
                                if (request?.isForMainFrame == true) {
                                    val desc = error?.description?.toString() ?: "Unable to connect"
                                    if (!desc.contains("ERR_UNKNOWN_URL_SCHEME", ignoreCase = true)) {
                                        loadError = desc
                                        isPageLoading = false
                                    }
                                }
                            }
                        }

                        webViewRef = this
                        loadUrl(loginUrl)
                    }
                },
                update = { view -> webViewRef = view },
            )

            // Network error overlay with retry
            if (loadError != null && !isSyncingCloud) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background)
                        .padding(32.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Icon(
                            imageVector = Icons.Rounded.WifiOff,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(44.dp),
                        )
                        Spacer(modifier = Modifier.height(14.dp))
                        Text(
                            text = "Unable to reach $currentHost",
                            style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
                            color = MaterialTheme.colorScheme.onBackground,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "${loadError ?: "Connection failed"}\nCheck your internet connection or allowlist *.pyintel.cc.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                        )
                        Spacer(modifier = Modifier.height(20.dp))
                        Button(
                            onClick = {
                                loadError = null
                                codeDispatched = false
                                webViewRef?.loadUrl(loginUrl)
                            },
                            shape = RoundedCornerShape(999.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                            ),
                        ) {
                            Text("Retry", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }

            // Signing in & syncing overlay
            if (isSyncingCloud) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(MaterialTheme.colorScheme.background.copy(alpha = 0.94f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        CircularProgressIndicator(
                            color = MaterialTheme.colorScheme.primary,
                            strokeWidth = 3.dp,
                            modifier = Modifier.size(36.dp),
                        )
                        Spacer(modifier = Modifier.height(16.dp))
                        Text(
                            text = "Signing in & syncing your vitals…",
                            style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                            color = MaterialTheme.colorScheme.onBackground,
                        )
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(
                            text = "Body scan photos remain private on this device",
                            style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp),
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}
