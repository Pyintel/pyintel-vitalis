package cc.pyintel.vitalis.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ShowChart
import androidx.compose.material.icons.rounded.AccessibilityNew
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.rounded.DarkMode
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.LightMode
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.Restaurant
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.SettingsBrightness
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import cc.pyintel.vitalis.BuildConfig
import cc.pyintel.vitalis.data.remote.AppUpdateChecker
import cc.pyintel.vitalis.data.remote.AppUpdateInfo
import cc.pyintel.vitalis.domain.ThemeMode
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.ui.components.LogCheckInSheet
import cc.pyintel.vitalis.ui.components.isAnimatorScaleEnabled
import cc.pyintel.vitalis.ui.screens.BodyScreen
import cc.pyintel.vitalis.ui.screens.GymScreen
import cc.pyintel.vitalis.ui.screens.NutritionScreen
import cc.pyintel.vitalis.ui.screens.ScanScreen
import cc.pyintel.vitalis.ui.screens.SignInScreen
import cc.pyintel.vitalis.ui.screens.ToolsScreen
import cc.pyintel.vitalis.ui.screens.TrendsScreen

private enum class VitalisTab(val route: String, val label: String, val icon: ImageVector) {
    BODY("body", "Body", Icons.Rounded.AccessibilityNew),
    SCAN("scan", "Scan", Icons.Rounded.CenterFocusStrong),
    GYM("gym", "Gym", Icons.Rounded.FitnessCenter),
    FOOD("food", "Food", Icons.Rounded.Restaurant),
    TRENDS("trends", "Trends", Icons.AutoMirrored.Rounded.ShowChart),
    TOOLS("tools", "Tools", Icons.Rounded.Tune),
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun VitalisApp(
    activity: FragmentActivity,
    viewModel: VitalisViewModel,
) {
    val profile by viewModel.profile.collectAsState()
    val authSession by viewModel.authSession.collectAsState()
    val authInitializing by viewModel.authInitializing.collectAsState()
    val authLoading by viewModel.authLoading.collectAsState()
    val authError by viewModel.authError.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val showPermissionsRationale by viewModel.showPermissionsRationale.collectAsState()
    val toast by viewModel.toast.collectAsState()
    val navController = rememberNavController()
    val backStack by navController.currentBackStackEntryAsState()
    val currentRoute = backStack?.destination?.route ?: VitalisTab.BODY.route
    val isDark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val context = LocalContext.current
    val motionEnabled = remember(context) { isAnimatorScaleEnabled(context) }

    val snackbarHostState = remember { SnackbarHostState() }
    var showLogSheet by remember { mutableStateOf(false) }
    var showProfileMenu by remember { mutableStateOf(false) }
    var availableUpdate by remember { mutableStateOf<AppUpdateInfo?>(null) }
    var dismissedUpdateTag by remember { mutableStateOf<String?>(null) }
    var openLabsToken by remember { mutableIntStateOf(0) }
    var openSettingsToken by remember { mutableIntStateOf(0) }

    LaunchedEffect(Unit) {
        val update = AppUpdateChecker.checkForUpdate(BuildConfig.VERSION_NAME)
        if (update != null && update.tagName != dismissedUpdateTag) {
            availableUpdate = update
        }
    }

    fun navigateTab(route: String) {
        navController.navigate(route) {
            popUpTo(VitalisTab.BODY.route) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        viewModel.syncFromLifecycleResume()
    }

    LaunchedEffect(toast) {
        val msg = toast ?: return@LaunchedEffect
        snackbarHostState.showSnackbar(msg)
        viewModel.dismissToast()
    }

    if (showPermissionsRationale) {
        AlertDialog(
            onDismissRequest = { viewModel.setShowPermissionsRationale(false) },
            title = { Text("Health Connect Privacy") },
            text = {
                Text(
                    "PyIntel Vitalis uses Health Connect to read and write weight, height, resting heart rate, " +
                        "heart rate, body fat percentage, blood pressure, sleep duration, and daily steps so your vitals stay in sync " +
                        "with your wearables and smart scale. Your health records are never sold or shared with advertisers.",
                )
            },
            confirmButton = {
                TextButton(onClick = { viewModel.setShowPermissionsRationale(false) }) {
                    Text("Got it", fontWeight = FontWeight.Bold)
                }
            },
        )
    }

    if (authInitializing) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.background),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(color = MaterialTheme.colorScheme.primary)
        }
        return
    }

    if (authSession == null) {
        SignInScreen(
            loginUrl = viewModel.buildOAuthLoginUrl(),
            isSyncingCloud = authLoading || syncStatus == "syncing",
            statusMessage = authError,
            emblemContent = {
                VitalisEcgEmblem(
                    color = MaterialTheme.colorScheme.onPrimary,
                    modifier = Modifier.padding(5.dp),
                )
            },
            onOAuthExchangeCode = { code -> viewModel.handleOAuthCallback(code) },
            onOAuthError = { msg -> viewModel.reportOAuthError(msg) },
        )
        return
    }

    val themeIcon = when (profile.themeMode) {
        ThemeMode.LIGHT -> Icons.Rounded.LightMode
        ThemeMode.DARK -> Icons.Rounded.DarkMode
        ThemeMode.AUTO -> Icons.Rounded.SettingsBrightness
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        snackbarHost = { SnackbarHost(snackbarHostState) },
        bottomBar = {
            FloatingBottomPillNav(
                currentRoute = currentRoute,
                isDark = isDark,
                onNavigate = ::navigateTab,
            )
        },
    ) { padding ->
        val topHeaderPadding = WindowInsets.statusBars.asPaddingValues().calculateTopPadding() + 64.dp
        val screenContentPadding = PaddingValues(
            top = topHeaderPadding,
            bottom = padding.calculateBottomPadding(),
        )

        Box(modifier = Modifier.fillMaxSize()) {
            NavHost(
                navController = navController,
                startDestination = VitalisTab.BODY.route,
                modifier = Modifier.fillMaxSize(),
                enterTransition = {
                    fadeIn(tween(220)) + scaleIn(initialScale = 0.97f, animationSpec = tween(220))
                },
                exitTransition = {
                    fadeOut(tween(150))
                },
                popEnterTransition = {
                    fadeIn(tween(220)) + scaleIn(initialScale = 0.97f, animationSpec = tween(220))
                },
                popExitTransition = {
                    fadeOut(tween(150))
                },
            ) {
                composable(VitalisTab.BODY.route) {
                    BodyScreen(
                        viewModel = viewModel,
                        onOpenLog = { showLogSheet = true },
                        onOpenScan = { navigateTab(VitalisTab.SCAN.route) },
                        onOpenTrends = { navigateTab(VitalisTab.TRENDS.route) },
                        onOpenLabs = {
                            openLabsToken += 1
                            navigateTab(VitalisTab.TOOLS.route)
                        },
                        onOpenSettings = {
                            openSettingsToken += 1
                            navigateTab(VitalisTab.TOOLS.route)
                        },
                        contentPadding = screenContentPadding,
                    )
                }
                composable(VitalisTab.SCAN.route) {
                    ScanScreen(
                        activity = activity,
                        viewModel = viewModel,
                        contentPadding = screenContentPadding,
                    )
                }
                composable(VitalisTab.GYM.route) {
                    GymScreen(
                        viewModel = viewModel,
                        contentPadding = screenContentPadding,
                    )
                }
                composable(VitalisTab.FOOD.route) {
                    NutritionScreen(
                        viewModel = viewModel,
                        contentPadding = screenContentPadding,
                    )
                }
                composable(VitalisTab.TRENDS.route) {
                    TrendsScreen(
                        viewModel = viewModel,
                        contentPadding = screenContentPadding,
                    )
                }
                composable(VitalisTab.TOOLS.route) {
                    ToolsScreen(
                        activity = activity,
                        viewModel = viewModel,
                        openLabsToken = openLabsToken,
                        openSettingsToken = openSettingsToken,
                        contentPadding = screenContentPadding,
                    )
                }
            }

            Box(
                modifier = Modifier
                    .align(Alignment.TopCenter)
                    .fillMaxWidth()
                    .background(
                        Brush.verticalGradient(
                            colorStops = arrayOf(
                                0.0f to MaterialTheme.colorScheme.background.copy(alpha = 0.92f),
                                0.56f to MaterialTheme.colorScheme.background.copy(alpha = 0.68f),
                                0.82f to MaterialTheme.colorScheme.background.copy(alpha = 0.24f),
                                1.0f to Color.Transparent,
                            ),
                        ),
                    )
                    .padding(bottom = 28.dp),
            ) {
                TopAppBar(
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = Color.Transparent,
                        scrolledContainerColor = Color.Transparent,
                    ),
                    title = {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            val orbPulse = if (motionEnabled) {
                                val orbTransition = rememberInfiniteTransition(label = "orbPulse")
                                orbTransition.animateFloat(
                                    initialValue = 0f,
                                    targetValue = 1f,
                                    animationSpec = infiniteRepeatable(
                                        animation = tween(durationMillis = 2800, easing = FastOutSlowInEasing),
                                        repeatMode = RepeatMode.Restart,
                                    ),
                                    label = "orbPulseProgress",
                                ).value
                            } else {
                                0f
                            }
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.size(44.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(38.dp)
                                        .graphicsLayer {
                                            val sc = 1.0f + orbPulse * 0.28f
                                            scaleX = sc
                                            scaleY = sc
                                            alpha = (1f - orbPulse) * 0.35f
                                        }
                                        .clip(CircleShape)
                                        .border(1.5.dp, MaterialTheme.colorScheme.primary, CircleShape),
                                )
                                Surface(
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.primary,
                                    shadowElevation = if (isDark) 0.dp else 4.dp,
                                    modifier = Modifier.size(38.dp),
                                ) {
                                    VitalisEcgEmblem(
                                        color = MaterialTheme.colorScheme.onPrimary,
                                        modifier = Modifier.padding(7.dp),
                                    )
                                }
                            }
                            Text(
                                text = "Vitalis",
                                style = MaterialTheme.typography.titleLarge,
                                color = MaterialTheme.colorScheme.onBackground,
                            )
                        }
                    },
                    actions = {
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surface.copy(alpha = if (isDark) 0.78f else 0.85f),
                            shadowElevation = if (isDark) 0.dp else 2.dp,
                            border = BorderStroke(
                                1.dp,
                                MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (isDark) 0.35f else 0.22f),
                            ),
                            modifier = Modifier
                                .padding(end = 4.dp)
                                .size(36.dp),
                        ) {
                            val isSyncing = syncStatus == "syncing"
                            val syncRotation = if (isSyncing && motionEnabled) {
                                val spin = rememberInfiniteTransition(label = "topSyncSpin")
                                spin.animateFloat(
                                    initialValue = 0f,
                                    targetValue = 360f,
                                    animationSpec = infiniteRepeatable(
                                        animation = tween(durationMillis = 900, easing = FastOutSlowInEasing),
                                        repeatMode = RepeatMode.Restart,
                                    ),
                                    label = "topSyncAngle",
                                ).value
                            } else {
                                0f
                            }
                            IconButton(
                                enabled = !isSyncing,
                                onClick = { viewModel.syncNow() },
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.Sync,
                                    contentDescription = if (isSyncing) "Syncing cloud data" else "Sync cloud data",
                                    tint = when (syncStatus) {
                                        "error" -> MaterialTheme.colorScheme.error
                                        "syncing" -> MaterialTheme.colorScheme.primary
                                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                                    },
                                    modifier = Modifier
                                        .size(18.dp)
                                        .graphicsLayer { rotationZ = syncRotation },
                                )
                            }
                        }
                        val headerInitials = remember(authSession?.name, authSession?.email) {
                            val raw = authSession?.name?.trim().orEmpty()
                            when {
                                raw.isNotEmpty() -> raw.split(Regex("\\s+"))
                                    .take(2)
                                    .mapNotNull { it.firstOrNull()?.uppercaseChar() }
                                    .joinToString("")
                                !authSession?.email.isNullOrBlank() -> authSession!!.email!!.first().uppercaseChar().toString()
                                else -> ""
                            }
                        }
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.primaryContainer,
                            shadowElevation = if (isDark) 0.dp else 2.dp,
                            border = BorderStroke(
                                1.5.dp,
                                MaterialTheme.colorScheme.primary.copy(alpha = 0.65f),
                            ),
                            modifier = Modifier
                                .padding(end = 4.dp)
                                .size(36.dp)
                                .clip(CircleShape)
                                .clickable { showProfileMenu = true },
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                if (headerInitials.isNotEmpty()) {
                                    Text(
                                        text = headerInitials,
                                        fontSize = 12.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                    )
                                } else {
                                    Icon(
                                        imageVector = Icons.Rounded.Person,
                                        contentDescription = "Account & units",
                                        tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.size(18.dp),
                                    )
                                }
                            }
                        }
                        Surface(
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surface.copy(alpha = if (isDark) 0.78f else 0.85f),
                            shadowElevation = if (isDark) 0.dp else 2.dp,
                            border = BorderStroke(
                                1.dp,
                                MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (isDark) 0.35f else 0.22f),
                            ),
                            modifier = Modifier.size(36.dp),
                        ) {
                            IconButton(onClick = { viewModel.cycleTheme() }) {
                                Icon(
                                    imageVector = themeIcon,
                                    contentDescription = "Cycle theme",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                        }
                        Button(
                            onClick = { showLogSheet = true },
                            shape = RoundedCornerShape(50),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.primary,
                                contentColor = MaterialTheme.colorScheme.onPrimary,
                            ),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            modifier = Modifier.padding(start = 6.dp, end = 10.dp),
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                            Text(
                                "Log",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.padding(start = 2.dp),
                            )
                        }
                    },
                )
            }
        }
    }

    if (showLogSheet) {
        LogCheckInSheet(
            unitSystem = profile.unitSystem,
            defaultHeightCm = profile.heightCm,
            defaultSystolicBp = profile.regional.systolicBp,
            defaultDiastolicBp = profile.regional.diastolicBp,
            existingRegional = profile.regional,
            onDismiss = { showLogSheet = false },
            onSave = { date, wKg, hCm, hr, waistCm, bf, sys, dia, notes ->
                viewModel.addMeasurement(date, wKg, hCm, hr, waistCm, bf, sys, dia, notes)
            },
            onSaveBloodPressure = { date, sys, dia ->
                viewModel.logBloodPressure(date, sys, dia)
            },
            onSaveRegional = { recordedAt, patch ->
                viewModel.updateRegional(patch = patch, recordedAt = recordedAt)
            },
        )
    }

    if (showProfileMenu) {
        val displayName = authSession?.name?.takeIf { it.isNotBlank() }
            ?: authSession?.email?.substringBefore("@")?.replaceFirstChar { it.uppercase() }
            ?: "Local Profile"
        val emailLine = authSession?.email?.takeIf { it.isNotBlank() }
            ?: if (authSession != null) authSession!!.sub else "Not signed in · Local only"
        val initials = remember(authSession?.name, authSession?.email) {
            val raw = authSession?.name?.trim().orEmpty()
            when {
                raw.isNotEmpty() -> raw.split(Regex("\\s+"))
                    .take(2)
                    .mapNotNull { it.firstOrNull()?.uppercaseChar() }
                    .joinToString("")
                !authSession?.email.isNullOrBlank() -> authSession!!.email!!.first().uppercaseChar().toString()
                else -> ""
            }
        }
        Dialog(onDismissRequest = { showProfileMenu = false }) {
            Surface(
                shape = RoundedCornerShape(28.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(
                    1.dp,
                    MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f),
                ),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Box(
                        modifier = Modifier
                            .size(64.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.primaryContainer)
                            .border(
                                width = 1.5.dp,
                                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.6f),
                                shape = CircleShape,
                            ),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (initials.isNotEmpty()) {
                            Text(
                                text = initials,
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                        } else {
                            Icon(
                                imageVector = Icons.Rounded.Person,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onPrimaryContainer,
                                modifier = Modifier.size(32.dp),
                            )
                        }
                    }

                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = displayName,
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                            textAlign = TextAlign.Center,
                        )
                        Text(
                            text = emailLine,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            textAlign = TextAlign.Center,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }

                    OutlinedButton(
                        onClick = {
                            showProfileMenu = false
                            openSettingsToken += 1
                            navigateTab(VitalisTab.TOOLS.route)
                        },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Settings,
                            contentDescription = null,
                            modifier = Modifier
                                .padding(end = 6.dp)
                                .size(16.dp),
                        )
                        Text("Manage account")
                    }

                    HorizontalDivider(
                        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Units",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = profile.unitSystem == UnitSystem.IMPERIAL,
                                onClick = { viewModel.setUnitSystem(UnitSystem.IMPERIAL) },
                                label = { Text("lb · ft") },
                            )
                            FilterChip(
                                selected = profile.unitSystem == UnitSystem.METRIC,
                                onClick = { viewModel.setUnitSystem(UnitSystem.METRIC) },
                                label = { Text("kg · cm") },
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = "Theme",
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        OutlinedButton(
                            onClick = { viewModel.cycleTheme() },
                            shape = RoundedCornerShape(50),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                        ) {
                            Icon(
                                imageVector = themeIcon,
                                contentDescription = null,
                                modifier = Modifier
                                    .padding(end = 6.dp)
                                    .size(16.dp),
                            )
                            Text(
                                when (profile.themeMode) {
                                    ThemeMode.LIGHT -> "Light"
                                    ThemeMode.DARK -> "Dark"
                                    ThemeMode.AUTO -> "Auto"
                                },
                            )
                        }
                    }

                    TextButton(
                        onClick = { showProfileMenu = false },
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Close")
                    }
                }
            }
        }
    }

    val pendingUpdate = availableUpdate
    if (pendingUpdate != null) {
        AlertDialog(
            onDismissRequest = {
                dismissedUpdateTag = pendingUpdate.tagName
                availableUpdate = null
            },
            title = { Text("Update available") },
            text = {
                Text(
                    "Vitalis v${pendingUpdate.version} is available (you have v${BuildConfig.VERSION_NAME}). " +
                        "Would you like to download and upgrade now?",
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        availableUpdate = null
                        runCatching {
                            val intent = Intent(Intent.ACTION_VIEW, Uri.parse(pendingUpdate.apkUrl))
                            context.startActivity(intent)
                        }.onFailure {
                            viewModel.showToast("Could not open download link")
                        }
                    },
                ) {
                    Text("Upgrade")
                }
            },
            dismissButton = {
                TextButton(
                    onClick = {
                        dismissedUpdateTag = pendingUpdate.tagName
                        availableUpdate = null
                    },
                ) {
                    Text("Later")
                }
            },
        )
    }
}

@Composable
private fun FloatingBottomPillNav(
    currentRoute: String,
    isDark: Boolean,
    onNavigate: (String) -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(start = 14.dp, end = 14.dp, bottom = 12.dp, top = 4.dp),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(50),
            color = MaterialTheme.colorScheme.surface.copy(alpha = if (isDark) 0.92f else 0.95f),
            shadowElevation = if (isDark) 4.dp else 10.dp,
            border = BorderStroke(
                1.dp,
                MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (isDark) 0.38f else 0.25f),
            ),
            modifier = Modifier.fillMaxWidth(),
        ) {
            val activeIndex = VitalisTab.entries.indexOfFirst { it.route == currentRoute }.coerceAtLeast(0)
            BoxWithConstraints(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 6.dp, vertical = 6.dp),
            ) {
                val tabGap = 4.dp
                val tabCount = VitalisTab.entries.size
                val slotWidth = (maxWidth - tabGap * (tabCount - 1)) / tabCount
                val indicatorOffset by animateDpAsState(
                    targetValue = (slotWidth + tabGap) * activeIndex,
                    animationSpec = spring(
                        dampingRatio = 0.72f,
                        stiffness = Spring.StiffnessMediumLow,
                    ),
                    label = "bottomNavIndicator",
                )

                // Sliding spring pill indicator
                Box(
                    modifier = Modifier
                        .offset(x = indicatorOffset)
                        .width(slotWidth)
                        .height(50.dp)
                        .clip(RoundedCornerShape(50))
                        .background(MaterialTheme.colorScheme.primary),
                )

                Row(
                    modifier = Modifier.fillMaxWidth().height(50.dp),
                    horizontalArrangement = Arrangement.spacedBy(tabGap),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    VitalisTab.entries.forEach { tab ->
                        val active = currentRoute == tab.route
                        val tint by animateColorAsState(
                            targetValue = if (active) {
                                MaterialTheme.colorScheme.onPrimary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            animationSpec = tween(180),
                            label = "bottomNavTint_${tab.route}",
                        )
                        val iconScale by animateFloatAsState(
                            targetValue = if (active) 1.14f else 1f,
                            animationSpec = spring(
                                dampingRatio = 0.55f,
                                stiffness = Spring.StiffnessMedium,
                            ),
                            label = "bottomNavIconScale_${tab.route}",
                        )
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .fillMaxHeight()
                                .clip(RoundedCornerShape(50))
                                .clickable(
                                    role = Role.Tab,
                                    onClick = { onNavigate(tab.route) },
                                )
                                .padding(horizontal = 4.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Icon(
                                imageVector = tab.icon,
                                contentDescription = tab.label,
                                tint = tint,
                                modifier = Modifier
                                    .size(19.dp)
                                    .graphicsLayer {
                                        scaleX = iconScale
                                        scaleY = iconScale
                                    },
                            )
                            Spacer(modifier = Modifier.height(2.dp))
                            Text(
                                text = tab.label,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = tint,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
            }
        }
    }
}

/**
 * Vector-drawn Vitalis leaf + calibration ring + ECG telemetry pulse emblem
 * matching web's VitalisEmblem (src/components/VitalisLogo.tsx).
 */
@Composable
private fun VitalisEcgEmblem(
    color: Color,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier) {
        val sx = size.width / 32f
        val sy = size.height / 32f
        val s = minOf(sx, sy)

        // Precision dashed calibration ring
        drawCircle(
            color = color.copy(alpha = 0.34f),
            radius = 13f * s,
            center = Offset(16f * sx, 16f * sy),
            style = Stroke(
                width = 1.8f * s,
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(3f * s, 3f * s), 0f),
            ),
        )

        // Organic botanical-biometric leaf frame
        val leafPath = Path().apply {
            moveTo(16f * sx, 4.5f * sy)
            cubicTo(21.5f * sx, 7.5f * sy, 25f * sx, 11.8f * sy, 25f * sx, 16.8f * sy)
            cubicTo(25f * sx, 22.1f * sy, 20.9f * sx, 26.5f * sy, 16f * sx, 27.5f * sy)
            cubicTo(11.1f * sx, 26.5f * sy, 7f * sx, 22.1f * sy, 7f * sx, 16.8f * sy)
            cubicTo(7f * sx, 11.8f * sy, 10.5f * sx, 7.5f * sy, 16f * sx, 4.5f * sy)
            close()
        }
        drawPath(
            path = leafPath,
            color = color,
            style = Stroke(
                width = 2f * s,
                cap = StrokeCap.Round,
                join = StrokeJoin.Round,
            ),
        )

        // Vital ECG telemetry pulse wave
        val ecgPath = Path().apply {
            moveTo(9.5f * sx, 16.5f * sy)
            lineTo(12.8f * sx, 16.5f * sy)
            lineTo(14.6f * sx, 12.2f * sy)
            lineTo(17.4f * sx, 20.4f * sy)
            lineTo(19.4f * sx, 16.5f * sy)
            lineTo(22.5f * sx, 16.5f * sy)
        }
        drawPath(
            path = ecgPath,
            color = color,
            style = Stroke(
                width = 2.1f * s,
                cap = StrokeCap.Round,
                join = StrokeJoin.Round,
            ),
        )

        // Apex telemetry dot
        drawCircle(
            color = color,
            radius = 1.4f * s,
            center = Offset(16f * sx, 7.5f * sy),
        )
    }
}
