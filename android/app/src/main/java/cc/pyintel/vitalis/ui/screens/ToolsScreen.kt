package cc.pyintel.vitalis.ui.screens

import android.content.Intent
import android.net.Uri
import android.webkit.CookieManager
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.automirrored.rounded.TrendingDown
import androidx.compose.material.icons.automirrored.rounded.TrendingUp
import androidx.compose.material.icons.rounded.Air
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Biotech
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.Cloud
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.Medication
import androidx.compose.material.icons.rounded.Person
import androidx.compose.material.icons.rounded.PieChart
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Straighten
import androidx.compose.material.icons.rounded.SystemUpdate
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import cc.pyintel.vitalis.BuildConfig
import cc.pyintel.vitalis.data.remote.AppUpdateChecker
import cc.pyintel.vitalis.data.remote.AppUpdateInfo
import cc.pyintel.vitalis.data.remote.VitalisApiClient
import cc.pyintel.vitalis.domain.CarePlanHelper
import cc.pyintel.vitalis.domain.CarePlanRecord
import cc.pyintel.vitalis.domain.CyclePlanConfig
import cc.pyintel.vitalis.domain.FhirExporter
import cc.pyintel.vitalis.domain.LabMarkerResult
import cc.pyintel.vitalis.domain.LabReportRecord
import cc.pyintel.vitalis.domain.PlanHelper
import cc.pyintel.vitalis.domain.ScanBgModel
import cc.pyintel.vitalis.domain.ScanStorageMode
import cc.pyintel.vitalis.domain.ThemeMode
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.hardware.BiometricVaultManager
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.CameraBreathingTool
import cc.pyintel.vitalis.ui.components.CameraPulseTool
import cc.pyintel.vitalis.ui.components.formatSignedUs
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.parseDecimalUs
import cc.pyintel.vitalis.ui.theme.VitalisMono
import kotlinx.coroutines.launch
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale
import kotlin.math.abs
import kotlin.math.round

private enum class ToolsTab(val label: String) {
    CAMERA_PULSE("Camera Pulse"),
    CAMERA_BREATHING("Breathing Rate"),
    LABS("Labs"),
    CARE_PLAN("Care Plan & Meds"),
    NAVY("Navy BF%"),
    MACROS("Macros"),
    STRENGTH("1RM"),
    HABITS("Habits"),
    FHIR("FHIR R4"),
    SETTINGS("Settings"),
}

private data class LabGaugeSegment(val isNormal: Boolean, val widthPct: Float)
private data class LabGaugeThreshold(val pct: Float, val label: String)
private data class LabGaugeModel(
    val markerPct: Float,
    val segments: List<LabGaugeSegment>,
    val thresholds: List<LabGaugeThreshold>,
)

private fun mapLinear(value: Double, inMin: Double, inMax: Double, outMin: Float, outMax: Float): Float {
    if (inMax <= inMin) return (outMin + outMax) / 2f
    val ratio = ((value - inMin) / (inMax - inMin)).toFloat()
    return (outMin + ratio * (outMax - outMin)).coerceIn(outMin, outMax)
}

private fun formatCutoff(v: Double): String =
    if (v % 1.0 == 0.0) String.format(Locale.US, "%.0f", v)
    else String.format(Locale.US, "%.2f", v).trimEnd('0').trimEnd('.')

private fun computeLabGauge(marker: LabMarkerResult): LabGaugeModel? {
    val value = marker.value ?: return null
    val refLow = marker.refLow
    val refHigh = marker.refHigh

    if (refLow != null && refHigh != null && refHigh > refLow) {
        val span = refHigh - refLow
        val markerPct = when {
            value < refLow -> mapLinear(value, refLow - span * 0.6, refLow, 4f, 21f)
            value > refHigh -> mapLinear(value, refHigh, refHigh + span * 0.6, 79f, 96f)
            else -> mapLinear(value, refLow, refHigh, 27f, 73f)
        }
        return LabGaugeModel(
            markerPct = markerPct,
            segments = listOf(
                LabGaugeSegment(isNormal = false, widthPct = 24f),
                LabGaugeSegment(isNormal = true, widthPct = 52f),
                LabGaugeSegment(isNormal = false, widthPct = 24f),
            ),
            thresholds = listOf(
                LabGaugeThreshold(24f, formatCutoff(refLow)),
                LabGaugeThreshold(76f, formatCutoff(refHigh)),
            ),
        )
    }

    if (refLow != null && refLow > 0.0) {
        val markerPct = if (value < refLow) {
            mapLinear(value, 0.0, refLow, 4f, 32f)
        } else {
            mapLinear(value, refLow, refLow * 2.0, 40f, 96f)
        }
        return LabGaugeModel(
            markerPct = markerPct,
            segments = listOf(
                LabGaugeSegment(isNormal = false, widthPct = 36f),
                LabGaugeSegment(isNormal = true, widthPct = 64f),
            ),
            thresholds = listOf(LabGaugeThreshold(36f, formatCutoff(refLow))),
        )
    }

    if (refHigh != null && refHigh >= 0.0) {
        val upperScale = if (refHigh > 0.0) refHigh * 0.6 else 1.0
        val markerPct = if (value <= refHigh) {
            if (refHigh == 0.0) 32f else mapLinear(value, 0.0, refHigh, 4f, 60f)
        } else {
            mapLinear(value, refHigh, refHigh + upperScale, 68f, 96f)
        }
        return LabGaugeModel(
            markerPct = markerPct,
            segments = listOf(
                LabGaugeSegment(isNormal = true, widthPct = 64f),
                LabGaugeSegment(isNormal = false, widthPct = 36f),
            ),
            thresholds = listOf(LabGaugeThreshold(64f, formatCutoff(refHigh))),
        )
    }
    return null
}

private fun getLabDeltaTone(flag: String, delta: Double): String {
    if (delta == 0.0) return "neutral"
    return when (flag) {
        "low" -> if (delta > 0.0) "improving" else "worsening"
        "high" -> if (delta < 0.0) "improving" else "worsening"
        else -> "neutral"
    }
}

private data class LabSeriesEntry(
    val latest: LabMarkerResult,
    val delta: Double?,
)

private val ACTIVITY_LEVELS = listOf(
    1.2 to "Sedentary",
    1.375 to "Light",
    1.55 to "Moderate",
    1.725 to "Active",
    1.9 to "Athlete",
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ToolsScreen(
    activity: FragmentActivity,
    viewModel: VitalisViewModel,
    openLabsToken: Int = 0,
    openSettingsToken: Int = 0,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val context = LocalContext.current
    val profile by viewModel.profile.collectAsState()
    val authSession by viewModel.authSession.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    val wtUnit = if (isImp) "lb" else "kg"
    val lenUnit = if (isImp) "in" else "cm"

    var selectedTab by remember { mutableStateOf<ToolsTab?>(null) }
    var todayDate by remember { mutableStateOf(LocalDate.now()) }
    val scope = rememberCoroutineScope()
    var checkingUpdate by remember { mutableStateOf(false) }
    var manualUpdateInfo by remember { mutableStateOf<AppUpdateInfo?>(null) }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        todayDate = LocalDate.now()
    }

    LaunchedEffect(openLabsToken) {
        if (openLabsToken > 0) selectedTab = ToolsTab.LABS
    }
    LaunchedEffect(openSettingsToken) {
        if (openSettingsToken > 0) selectedTab = ToolsTab.SETTINGS
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(
                start = 16.dp,
                end = 16.dp,
                top = contentPadding.calculateTopPadding() + 8.dp,
                bottom = contentPadding.calculateBottomPadding() + 20.dp,
            ),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        val tab = selectedTab
        if (tab == null) {
            // Google Account–style Profile Header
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
            val syncLabel = when {
                authSession == null -> "Local Only"
                syncStatus == "syncing" -> "Syncing…"
                syncStatus == "synced" -> "Synced"
                syncStatus == "error" -> "Sync Error"
                else -> "Connected"
            }
            val syncBadgeBg = when {
                authSession == null -> MaterialTheme.colorScheme.surfaceVariant
                syncStatus == "synced" -> MaterialTheme.colorScheme.secondaryContainer
                syncStatus == "error" -> MaterialTheme.colorScheme.errorContainer
                else -> MaterialTheme.colorScheme.primaryContainer
            }
            val syncBadgeFg = when {
                authSession == null -> MaterialTheme.colorScheme.onSurfaceVariant
                syncStatus == "synced" -> MaterialTheme.colorScheme.onSecondaryContainer
                syncStatus == "error" -> MaterialTheme.colorScheme.onErrorContainer
                else -> MaterialTheme.colorScheme.onPrimaryContainer
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp, bottom = 6.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Box(
                    modifier = Modifier
                        .size(88.dp)
                        .clip(CircleShape)
                        .background(
                            Brush.linearGradient(
                                listOf(
                                    MaterialTheme.colorScheme.primary.copy(alpha = 0.28f),
                                    MaterialTheme.colorScheme.secondary.copy(alpha = 0.14f),
                                ),
                            ),
                        )
                        .border(
                            width = 2.dp,
                            color = MaterialTheme.colorScheme.primary.copy(alpha = 0.55f),
                            shape = CircleShape,
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    if (initials.isNotEmpty()) {
                        Text(
                            text = initials,
                            style = MaterialTheme.typography.headlineMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    } else {
                        Icon(
                            Icons.Rounded.Person,
                            contentDescription = "Profile",
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(40.dp),
                        )
                    }
                }

                Text(
                    text = displayName,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                    textAlign = TextAlign.Center,
                )
                Text(
                    text = emailLine,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.padding(top = 2.dp),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .background(syncBadgeBg)
                            .clickable { selectedTab = ToolsTab.SETTINGS }
                            .padding(horizontal = 10.dp, vertical = 5.dp),
                    ) {
                        Icon(
                            Icons.Rounded.Cloud,
                            contentDescription = null,
                            tint = syncBadgeFg,
                            modifier = Modifier.size(13.dp),
                        )
                        Text(
                            syncLabel,
                            fontFamily = VitalisMono,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = syncBadgeFg,
                        )
                    }

                    OutlinedButton(
                        onClick = { selectedTab = ToolsTab.SETTINGS },
                        shape = RoundedCornerShape(10.dp),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Text(
                            "Manage account",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
            }

            // Compute concise subtitles for the hub rows
            val flaggedCount = remember(profile.labReports) {
                profile.labReports.flatMap { it.markers }
                    .groupBy { it.canonicalKey }
                    .values
                    .count { list ->
                        val last = list.lastOrNull()
                        last?.flag == "low" || last?.flag == "high"
                    }
            }
            val labsSubtitle = if (profile.labReports.isEmpty()) {
                "No reports synced yet"
            } else {
                "${profile.labReports.size} report(s)" + if (flaggedCount > 0) " · $flaggedCount flagged" else " · All normal"
            }
            val careMedCount = remember(profile.carePlans) {
                profile.carePlans.sumOf { it.medications.size }
            }
            val carePendingCount = remember(profile.carePlans) {
                profile.carePlans.sumOf { p -> p.followUps.count { !it.completed } }
            }
            val careSubtitle = if (profile.carePlans.isEmpty()) {
                "Import doctor messages & meds"
            } else {
                "$careMedCount med(s)" + if (carePendingCount > 0) " · $carePendingCount follow-up(s)" else " · Up to date"
            }
            val todayLog = profile.habits.find { it.date == todayDate.toString() }
            val habitsDone = listOfNotNull(
                todayLog?.weighedIn?.takeIf { it },
                todayLog?.trained?.takeIf { it },
                todayLog?.scanned?.takeIf { it },
                todayLog?.hydrated?.takeIf { it },
                todayLog?.stepsHit?.takeIf { it },
            ).size

            ToolsHubGroup(
                title = "Account & health records",
                items = listOf(
                    ToolsHubItem(
                        icon = Icons.Rounded.Settings,
                        title = "Settings & Sync",
                        subtitle = "Units, theme, vault lock & cloud sync",
                        onClick = { selectedTab = ToolsTab.SETTINGS },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.Share,
                        title = "FHIR R4 Export",
                        subtitle = "${profile.measurements.size} check-ins · LOINC bundle",
                        onClick = { selectedTab = ToolsTab.FHIR },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.Biotech,
                        title = "Lab Results",
                        subtitle = labsSubtitle,
                        badge = if (flaggedCount > 0) "$flaggedCount" else null,
                        onClick = { selectedTab = ToolsTab.LABS },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.Medication,
                        title = "Care Plan & Medications",
                        subtitle = careSubtitle,
                        badge = if (carePendingCount > 0) "$carePendingCount" else null,
                        onClick = { selectedTab = ToolsTab.CARE_PLAN },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.SystemUpdate,
                        title = if (checkingUpdate) "Checking for updates…" else "Check for updates",
                        subtitle = "Installed: v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})",
                        onClick = {
                            if (!checkingUpdate) {
                                checkingUpdate = true
                                scope.launch {
                                    val info = AppUpdateChecker.checkForUpdate(BuildConfig.VERSION_NAME)
                                    checkingUpdate = false
                                    if (info != null) {
                                        manualUpdateInfo = info
                                    } else {
                                        viewModel.showToast("You're up to date (v${BuildConfig.VERSION_NAME})")
                                    }
                                }
                            }
                        },
                    ),
                ),
            )

            ToolsHubGroup(
                title = "Camera vitals",
                items = listOf(
                    ToolsHubItem(
                        icon = Icons.Rounded.Favorite,
                        title = "Pulse & HRV (Camera)",
                        subtitle = "Fingertip PPG · Rear camera & flash",
                        onClick = { selectedTab = ToolsTab.CAMERA_PULSE },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.Air,
                        title = "Breathing Rate (Camera)",
                        subtitle = "Chest motion · Front camera",
                        onClick = { selectedTab = ToolsTab.CAMERA_BREATHING },
                    ),
                ),
            )

            ToolsHubGroup(
                title = "Body & training tools",
                items = listOf(
                    ToolsHubItem(
                        icon = Icons.Rounded.Straighten,
                        title = "Navy Body Fat %",
                        subtitle = "Circumference BF% & normalized FFMI",
                        onClick = { selectedTab = ToolsTab.NAVY },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.PieChart,
                        title = "TDEE & Macros",
                        subtitle = "Calorie targets & protein split",
                        onClick = { selectedTab = ToolsTab.MACROS },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.FitnessCenter,
                        title = "1RM Estimator",
                        subtitle = "Epley max & percentage zones",
                        onClick = { selectedTab = ToolsTab.STRENGTH },
                    ),
                    ToolsHubItem(
                        icon = Icons.Rounded.CheckCircle,
                        title = "Daily Habits",
                        subtitle = "$habitsDone/5 completed today · 7-day grid",
                        onClick = { selectedTab = ToolsTab.HABITS },
                    ),
                ),
            )

            Text(
                text = "PyIntel Vitalis v${BuildConfig.VERSION_NAME} (build ${BuildConfig.VERSION_CODE})",
                style = MaterialTheme.typography.labelSmall,
                fontFamily = VitalisMono,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 6.dp),
            )

            val foundUpdate = manualUpdateInfo
            if (foundUpdate != null) {
                AlertDialog(
                    onDismissRequest = { manualUpdateInfo = null },
                    title = { Text("Update available") },
                    text = {
                        Text(
                            "Vitalis v${foundUpdate.version} is available (you have v${BuildConfig.VERSION_NAME}). " +
                                "Would you like to download and upgrade now?",
                        )
                    },
                    confirmButton = {
                        Button(
                            onClick = {
                                manualUpdateInfo = null
                                runCatching {
                                    val intent = Intent(Intent.ACTION_VIEW, Uri.parse(foundUpdate.apkUrl))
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
                        TextButton(onClick = { manualUpdateInfo = null }) {
                            Text("Later")
                        }
                    },
                )
            }
            return@Column
        }

        // Sub-screen header with clean back button to the Tools hub
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            IconButton(onClick = { selectedTab = null }) {
                Icon(
                    Icons.AutoMirrored.Rounded.ArrowBack,
                    contentDescription = "Back to Tools",
                    tint = MaterialTheme.colorScheme.onBackground,
                )
            }
            Column {
                Text(
                    "TOOLS",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    tab.label,
                    style = MaterialTheme.typography.headlineMedium,
                )
            }
        }

        when (tab) {
            ToolsTab.CAMERA_PULSE -> CameraPulseTool(viewModel)

            ToolsTab.CAMERA_BREATHING -> CameraBreathingTool(viewModel)

            ToolsTab.LABS -> LabsTabContent(profile.labReports)

            ToolsTab.CARE_PLAN -> CarePlanTabContent(
                carePlans = profile.carePlans,
                cyclePlan = profile.cyclePlan,
                todayDate = todayDate.toString(),
                viewModel = viewModel,
            )

            ToolsTab.NAVY -> {
                val latest = profile.measurements.lastOrNull()
                val reg = profile.regional

                var isMale by remember(profile.biologicalSex) {
                    mutableStateOf(profile.biologicalSex?.lowercase() != "female")
                }
                var weightKgRef by remember { mutableStateOf(latest?.weightKg) }
                var heightCmRef by remember { mutableStateOf(profile.heightCm ?: latest?.heightCm) }
                var neckCmRef by remember { mutableStateOf(reg.neckCm) }
                var waistCmRef by remember { mutableStateOf(latest?.waistCm) }
                var hipsCmRef by remember { mutableStateOf(reg.hipsCm) }

                var weight by remember {
                    mutableStateOf(weightKgRef?.let { (if (isImp) VitalisMath.kgToLbs(it) else it).formatUs(1) }.orEmpty())
                }
                var height by remember {
                    mutableStateOf(heightCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty())
                }
                var neck by remember {
                    mutableStateOf(neckCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty())
                }
                var waist by remember {
                    mutableStateOf(waistCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty())
                }
                var hips by remember {
                    mutableStateOf(hipsCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty())
                }

                LaunchedEffect(isImp) {
                    weight = weightKgRef?.let { (if (isImp) VitalisMath.kgToLbs(it) else it).formatUs(1) }.orEmpty()
                    height = heightCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty()
                    neck = neckCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty()
                    waist = waistCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty()
                    hips = hipsCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty()
                }

                val wKg = weight.parseDecimalUs()?.let { if (isImp) VitalisMath.lbsToKg(it) else it } ?: 0.0
                val hCm = height.parseDecimalUs()?.let { if (isImp) VitalisMath.inchesToCm(it) else it } ?: 0.0
                val nCm = neck.parseDecimalUs()?.let { if (isImp) VitalisMath.inchesToCm(it) else it } ?: 0.0
                val waCm = waist.parseDecimalUs()?.let { if (isImp) VitalisMath.inchesToCm(it) else it } ?: 0.0
                val hiCm = hips.parseDecimalUs()?.let { if (isImp) VitalisMath.inchesToCm(it) else it }
                val bf = VitalisMath.calculateNavyBodyFatPct(isMale, hCm, nCm, waCm, if (!isMale) hiCm else null)
                val comp = bf?.let { VitalisMath.calculateBodyComposition(wKg, hCm, it) }

                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("US Navy Circumference BF%", style = MaterialTheme.typography.titleMedium)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = isMale, onClick = { isMale = true }, label = { Text("Male") })
                            FilterChip(selected = !isMale, onClick = { isMale = false }, label = { Text("Female") })
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NumField("Weight ($wtUnit)", weight, {
                                weight = it
                                weightKgRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.lbsToKg(v) else v }
                            }, Modifier.weight(1f), placeholder = "Enter weight")
                            NumField("Height ($lenUnit)", height, {
                                height = it
                                heightCmRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.inchesToCm(v) else v }
                            }, Modifier.weight(1f), placeholder = "Enter height")
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NumField("Neck ($lenUnit)", neck, {
                                neck = it
                                neckCmRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.inchesToCm(v) else v }
                            }, Modifier.weight(1f), placeholder = "Enter neck")
                            NumField("Waist ($lenUnit)", waist, {
                                waist = it
                                waistCmRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.inchesToCm(v) else v }
                            }, Modifier.weight(1f), placeholder = "Enter waist")
                        }
                        if (!isMale) {
                            NumField("Hips ($lenUnit)", hips, {
                                hips = it
                                hipsCmRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.inchesToCm(v) else v }
                            }, Modifier.fillMaxWidth(), placeholder = "Enter hips")
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                            StatBox("Navy BF%", bf?.let { "${it.formatUs(1)}%" } ?: "--", Modifier.weight(1f))
                            StatBox("FFMI (Norm)", comp?.let { it.normalizedFfmi.formatUs(1) } ?: "--", Modifier.weight(1f))
                        }
                        Button(
                            enabled = bf != null,
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                viewModel.updateRegional(
                                    patch = {
                                        copy(
                                            bodyFatPct = bf,
                                            neckCm = nCm.takeIf { it > 0.0 } ?: neckCm,
                                            hipsCm = if (!isMale && hiCm != null && hiCm > 0.0) hiCm else hipsCm,
                                        )
                                    },
                                    notice = "Saved Navy BF% to profile",
                                )
                            },
                        ) {
                            Text("Save Body Fat % to Profile")
                        }
                    }
                }
            }

            ToolsTab.MACROS -> {
                val latest = profile.measurements.lastOrNull()
                var isMale by remember(profile.biologicalSex) {
                    mutableStateOf<Boolean?>(
                        when (profile.biologicalSex?.lowercase()) {
                            "male" -> true
                            "female" -> false
                            else -> null
                        },
                    )
                }
                var activityMult by remember(profile.activityMultiplier) {
                    mutableDoubleStateOf(profile.activityMultiplier ?: 1.55)
                }
                var weightKgRef by remember { mutableStateOf(latest?.weightKg) }
                var heightCmRef by remember { mutableStateOf(profile.heightCm ?: latest?.heightCm) }
                var weight by remember {
                    mutableStateOf(weightKgRef?.let { (if (isImp) VitalisMath.kgToLbs(it) else it).formatUs(1) }.orEmpty())
                }
                var height by remember {
                    mutableStateOf(heightCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty())
                }
                LaunchedEffect(isImp) {
                    weight = weightKgRef?.let { (if (isImp) VitalisMath.kgToLbs(it) else it).formatUs(1) }.orEmpty()
                    height = heightCmRef?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty()
                }
                var age by remember(profile.ageYears) {
                    mutableStateOf(profile.ageYears?.toString().orEmpty())
                }
                var delta by remember { mutableFloatStateOf(-350f) }

                val wKg = weight.parseDecimalUs()?.let { if (isImp) VitalisMath.lbsToKg(it) else it }?.takeIf { it > 0.0 }
                val hCm = height.parseDecimalUs()?.let { if (isImp) VitalisMath.inchesToCm(it) else it }?.takeIf { it > 0.0 }
                val ageInt = age.trim().toIntOrNull()?.takeIf { it in 10..120 }
                val bmr = if (wKg != null && hCm != null && ageInt != null && isMale != null) {
                    VitalisMath.calculateBmrMifflinStJeor(wKg, hCm, ageInt, isMale!!)
                } else {
                    null
                }
                val tdee = bmr?.let { (it * activityMult).toInt() }
                val plan = if (tdee != null && wKg != null) {
                    VitalisMath.calculateMacroPlan(tdee, delta.toInt(), wKg, targetWeightKg = profile.targetWeightKg)
                } else {
                    null
                }

                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("TDEE & Macro Planner", style = MaterialTheme.typography.titleMedium)

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(selected = isMale == true, onClick = { isMale = true }, label = { Text("Male") })
                            FilterChip(selected = isMale == false, onClick = { isMale = false }, label = { Text("Female") })
                        }

                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            ACTIVITY_LEVELS.forEach { (mult, label) ->
                                FilterChip(
                                    selected = abs(activityMult - mult) < 0.01,
                                    onClick = { activityMult = mult },
                                    label = { Text(label) },
                                )
                            }
                        }

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            NumField("Weight ($wtUnit)", weight, {
                                weight = it
                                weightKgRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.lbsToKg(v) else v }
                            }, Modifier.weight(1f), placeholder = "Required")
                            NumField("Height ($lenUnit)", height, {
                                height = it
                                heightCmRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.inchesToCm(v) else v }
                            }, Modifier.weight(1f), placeholder = "Required")
                            NumField("Age", age, { age = it }, Modifier.weight(0.75f), placeholder = "yrs", isInt = true)
                        }

                        if (bmr == null) {
                            Text(
                                "Enter weight, height, age, and select biological sex to compute BMR, TDEE, and macro targets.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }

                        Text("Daily Delta: ${String.format(Locale.US, "%+d", delta.toInt())} kcal", fontFamily = VitalisMono, fontWeight = FontWeight.Bold)
                        Slider(value = delta, onValueChange = { delta = it }, valueRange = -750f..500f)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            StatBox("BMR", bmr?.toString() ?: "--", Modifier.weight(1f))
                            StatBox("TDEE", tdee?.toString() ?: "--", Modifier.weight(1f))
                            StatBox("Target", plan?.targetCalories?.toString() ?: "--", Modifier.weight(1f))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            StatBox("Protein", plan?.let { "${it.proteinGrams}g" } ?: "--", Modifier.weight(1f))
                            StatBox("Carbs", plan?.let { "${it.carbGrams}g" } ?: "--", Modifier.weight(1f))
                            StatBox("Fat", plan?.let { "${it.fatGrams}g" } ?: "--", Modifier.weight(1f))
                        }
                        plan?.let { p ->
                            val weeklyDisp = if (isImp) VitalisMath.kgToLbs(p.weeklyWeightDeltaKg) else p.weeklyWeightDeltaKg
                            Text(
                                "Projected: ${weeklyDisp.formatSignedUs(2)} $wtUnit/wk" +
                                    (p.weeksToTarget?.let { " · ETA ~${it.formatUs(1)} wks" } ?: ""),
                                fontFamily = VitalisMono,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }

            ToolsTab.STRENGTH -> {
                val latestWorkout = profile.workouts.lastOrNull()
                var loadKgRef by remember { mutableStateOf(latestWorkout?.weightKg?.takeIf { it > 0.0 }) }
                var load by remember {
                    mutableStateOf(loadKgRef?.let { (if (isImp) VitalisMath.kgToLbs(it) else it).formatUs(1) }.orEmpty())
                }
                LaunchedEffect(isImp) {
                    load = loadKgRef?.let { (if (isImp) VitalisMath.kgToLbs(it) else it).formatUs(1) }.orEmpty()
                }
                var reps by remember(latestWorkout?.id) {
                    mutableFloatStateOf((latestWorkout?.reps ?: 6).coerceIn(1, 15).toFloat())
                }
                val loadKg = load.parseDecimalUs()?.let { if (isImp) VitalisMath.lbsToKg(it) else it }?.takeIf { it > 0.0 }
                val rmKg = loadKg?.let { VitalisMath.estimateOneRepMaxKg(it, reps.toInt()) }
                val rmDisp = rmKg?.let { if (isImp) VitalisMath.kgToLbs(it) else it }

                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Estimated 1RM Calculator", style = MaterialTheme.typography.titleMedium)
                        latestWorkout?.let {
                            Text(
                                "Prefilled from latest set: ${it.exercise} (${it.reps} reps)",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        NumField("Lift Load ($wtUnit)", load, {
                            load = it
                            loadKgRef = it.parseDecimalUs()?.let { v -> if (isImp) VitalisMath.lbsToKg(v) else v }
                        }, Modifier.fillMaxWidth(), placeholder = "Enter working weight")
                        Text("Reps: ${reps.toInt()}", fontFamily = VitalisMono, fontWeight = FontWeight.Bold)
                        Slider(value = reps, onValueChange = { reps = it }, valueRange = 1f..15f, steps = 13)
                        StatBox("Estimated 1RM (Epley)", rmDisp?.let { "${it.formatUs(1)} $wtUnit" } ?: "--", Modifier.fillMaxWidth())
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            listOf(0.9, 0.8, 0.7, 0.6).forEach { pct ->
                                StatBox(
                                    "${(pct * 100).toInt()}%",
                                    rmDisp?.let { (it * pct).formatUs(0) } ?: "--",
                                    Modifier.weight(1f),
                                )
                            }
                        }
                    }
                }
            }

            ToolsTab.HABITS -> {
                val days = remember(todayDate) { (6 downTo 0).map { todayDate.minusDays(it.toLong()) } }
                val habits = listOf(
                    "weighedIn" to "Weigh-In",
                    "trained" to "Workout",
                    "scanned" to "Scan",
                    "hydrated" to "Water",
                    "stepsHit" to "Steps",
                )
                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                            Text("Habit", modifier = Modifier.weight(1.3f), style = MaterialTheme.typography.labelSmall)
                            days.forEach { d ->
                                Text(
                                    d.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                                    modifier = Modifier.weight(0.5f),
                                    style = MaterialTheme.typography.labelSmall,
                                )
                            }
                        }
                        habits.forEach { (key, label) ->
                            Row(modifier = Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Text(label, modifier = Modifier.weight(1.3f), style = MaterialTheme.typography.labelMedium)
                                days.forEach { d ->
                                    val iso = d.toString()
                                    val log = profile.habits.find { it.date == iso }
                                    val done = when (key) {
                                        "weighedIn" -> log?.weighedIn == true
                                        "trained" -> log?.trained == true
                                        "scanned" -> log?.scanned == true
                                        "hydrated" -> log?.hydrated == true
                                        "stepsHit" -> log?.stepsHit == true
                                        else -> false
                                    }
                                    Box(
                                        modifier = Modifier
                                            .weight(0.5f)
                                            .padding(2.dp)
                                            .size(28.dp)
                                            .clip(RoundedCornerShape(8.dp))
                                            .background(if (done) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)
                                            .clickable { viewModel.toggleHabit(iso, key) },
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        if (done) {
                                            Icon(
                                                Icons.Rounded.Check,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.onPrimary,
                                                modifier = Modifier.size(16.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            ToolsTab.FHIR -> {
                val bundleJson = remember(profile) {
                    FhirExporter.exportProfileToFhirJson(profile)
                }
                Card(
                    shape = RoundedCornerShape(14.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("HL7 FHIR R4 Bundle Export", style = MaterialTheme.typography.titleMedium)
                        Text(
                            "${profile.measurements.size} check-in(s) and ${profile.labReports.size} lab report(s) mapped with LOINC codes & UCUM units. Exported safely as a file attachment via FileProvider.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Button(
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                runCatching {
                                    val file = FhirExporter.writeExportFile(context, bundleJson, "vitalis-fhir-r4.json")
                                    val intent = FhirExporter.createShareIntent(context, file)
                                    context.startActivity(intent)
                                }.onFailure {
                                    viewModel.showToast("Failed to export FHIR bundle")
                                }
                            },
                        ) {
                            Icon(Icons.Rounded.Share, contentDescription = null, modifier = Modifier.padding(end = 6.dp))
                            Text("Share FHIR JSON File")
                        }
                    }
                }
            }

            ToolsTab.SETTINGS -> {
                SettingsTabContent(
                    activity = activity,
                    viewModel = viewModel,
                    isImp = isImp,
                    wtUnit = wtUnit,
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LabsTabContent(labReports: List<LabReportRecord>) {
    var catFilter by remember { mutableStateOf("all") }
    var selectedReport by remember { mutableStateOf<LabReportRecord?>(null) }

    val reports = remember(labReports) {
        labReports.sortedByDescending { it.collectedAt }
    }
    val seriesEntries = remember(reports) {
        val grouped = linkedMapOf<String, MutableList<LabMarkerResult>>()
        reports.sortedBy { it.collectedAt }.forEach { rep ->
            rep.markers.forEach { m ->
                if (m.value != null || !m.valueText.isNullOrBlank()) {
                    grouped.getOrPut(m.canonicalKey) { mutableListOf() }.add(m)
                }
            }
        }
        grouped.values.map { history ->
            val latest = history.last()
            val prev = if (history.size >= 2) history[history.size - 2] else null
            val delta = if (
                prev != null &&
                latest.value != null &&
                prev.value != null &&
                latest.unit.equals(prev.unit, ignoreCase = true)
            ) {
                round((latest.value - prev.value) * 100.0) / 100.0
            } else {
                null
            }
            LabSeriesEntry(latest = latest, delta = delta)
        }.sortedWith(
            compareBy<LabSeriesEntry> {
                if (it.latest.flag == "low" || it.latest.flag == "high") 0 else 1
            }.thenBy { it.latest.name },
        )
    }

    val flagged = remember(seriesEntries) {
        seriesEntries.filter { it.latest.flag == "low" || it.latest.flag == "high" }
    }
    val visibleEntries = remember(seriesEntries, catFilter) {
        when (catFilter) {
            "all" -> seriesEntries
            "flagged" -> flagged
            else -> seriesEntries.filter { it.latest.category == catFilter }
        }
    }

    if (reports.isEmpty()) {
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("No Lab Reports Synced", style = MaterialTheme.typography.titleMedium)
                Text(
                    "Upload your MyChart PDF lab reports on vitalis.pyintel.cc under Labs & FHIR. They are parsed on-device and synced securely here.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        return
    }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        StatBox("Reports", "${reports.size}", Modifier.weight(1f))
        StatBox("Markers", "${seriesEntries.size}", Modifier.weight(1f))
        StatBox("Flagged", "${flagged.size}", Modifier.weight(1f))
    }

    if (flagged.isNotEmpty()) {
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Out-of-Range Watchlist", style = MaterialTheme.typography.titleMedium)
                flagged.forEachIndexed { idx, entry ->
                    LabMarkerRow(entry.latest, entry.delta)
                    if (idx < flagged.lastIndex) {
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))
                    }
                }
            }
        }
    }

    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        listOf(
            "all" to "All",
            "flagged" to "Flagged",
            "metabolic" to "Metabolic",
            "lipids" to "Lipids",
            "cbc" to "CBC",
            "vitamins_iron" to "Vitamins",
            "thyroid" to "Thyroid",
            "other" to "Other",
        ).forEach { (key, label) ->
            FilterChip(
                selected = catFilter == key,
                onClick = { catFilter = key },
                label = { Text(label) },
            )
        }
    }

    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Tracked Biomarkers (${visibleEntries.size})", style = MaterialTheme.typography.titleMedium)
            visibleEntries.forEachIndexed { idx, entry ->
                LabMarkerRow(entry.latest, entry.delta)
                if (idx < visibleEntries.lastIndex) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))
                }
            }
        }
    }

    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Synced Lab Reports (tap to inspect)", style = MaterialTheme.typography.titleMedium)
            reports.forEachIndexed { idx, rep ->
                val repFlagged = rep.markers.count { it.flag == "low" || it.flag == "high" }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .clickable { selectedReport = rep }
                        .padding(horizontal = 8.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(rep.panelName, style = MaterialTheme.typography.labelLarge)
                        Text(
                            "${rep.collectedAt}${if (rep.dateEstimated) " (est.)" else ""} · ${rep.markers.size} markers" +
                                if (repFlagged > 0) " · $repFlagged flagged" else "",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Text(
                        "View",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Bold,
                    )
                }
                if (idx < reports.lastIndex) {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.3f))
                }
            }
        }
    }

    selectedReport?.let { rep ->
        AlertDialog(
            onDismissRequest = { selectedReport = null },
            title = {
                Column {
                    Text(rep.panelName, style = MaterialTheme.typography.titleLarge)
                    Text(
                        "${rep.collectedAt}${if (rep.dateEstimated) " (estimated date)" else ""}${rep.labName?.let { " · $it" }.orEmpty()}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            text = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    val visible = rep.markers.filter { it.value != null || !it.valueText.isNullOrBlank() }
                    if (visible.isEmpty()) {
                        Text("No parsed markers in this report.", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    } else {
                        visible.forEachIndexed { idx, m ->
                            LabMarkerRow(m, delta = null)
                            if (idx < visible.lastIndex) {
                                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.3f))
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { selectedReport = null }) { Text("Close") }
            },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SettingsTabContent(
    activity: FragmentActivity,
    viewModel: VitalisViewModel,
    isImp: Boolean,
    wtUnit: String,
) {
    val context = LocalContext.current
    val profile by viewModel.profile.collectAsState()
    val authSession by viewModel.authSession.collectAsState()
    val syncStatus by viewModel.syncStatus.collectAsState()
    val lastSyncedAt by viewModel.lastSyncedAt.collectAsState()
    val serverUrl by viewModel.serverUrl.collectAsState()
    val authError by viewModel.authError.collectAsState()
    val scanStorageStatus by viewModel.scanStorageStatus.collectAsState()
    val bgModelStates by viewModel.bgModelStates.collectAsState()
    val e2eeUnlocked by viewModel.e2eeUnlocked.collectAsState()

    LaunchedEffect(Unit) {
        viewModel.refreshBgModelStates()
        viewModel.refreshCloudScanStatus()
    }

    var showE2eePassDialog by remember { mutableStateOf(false) }
    var e2eePassInput by remember { mutableStateOf("") }

    var serverUrlInput by remember(serverUrl) { mutableStateOf(serverUrl) }
    var targetText by remember(profile.targetWeightKg, isImp) {
        mutableStateOf(
            profile.targetWeightKg?.let {
                (if (isImp) VitalisMath.kgToLbs(it) else it).formatUs(1)
            }.orEmpty(),
        )
    }

    var ageInput by remember(profile.ageYears) { mutableStateOf(profile.ageYears?.toString().orEmpty()) }
    var sexInput by remember(profile.biologicalSex) { mutableStateOf(profile.biologicalSex?.lowercase()) }
    var activityInput by remember(profile.activityMultiplier) {
        mutableStateOf(profile.activityMultiplier ?: 1.55)
    }

    var showClearCacheDialog by remember { mutableStateOf(false) }
    var showDeleteAllDialog by remember { mutableStateOf(false) }

    val canBio = remember { BiometricVaultManager.canAuthenticate(context) }

    val syncLabel = when {
        authSession == null -> "Local Only"
        syncStatus == "syncing" -> "Syncing…"
        syncStatus == "synced" -> "Synced"
        syncStatus == "error" -> "Sync Error"
        else -> "Connected"
    }
    val syncBadgeBg = when {
        authSession == null -> MaterialTheme.colorScheme.surfaceVariant
        syncStatus == "synced" -> MaterialTheme.colorScheme.secondaryContainer
        syncStatus == "error" -> MaterialTheme.colorScheme.errorContainer
        else -> MaterialTheme.colorScheme.primaryContainer
    }
    val syncBadgeFg = when {
        authSession == null -> MaterialTheme.colorScheme.onSurfaceVariant
        syncStatus == "synced" -> MaterialTheme.colorScheme.onSecondaryContainer
        syncStatus == "error" -> MaterialTheme.colorScheme.onErrorContainer
        else -> MaterialTheme.colorScheme.onPrimaryContainer
    }

    // PyIntel Account & Cloud Sync Card
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(
                        Icons.Rounded.VerifiedUser,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.size(18.dp),
                    )
                    Text("PyIntel Account & Sync", style = MaterialTheme.typography.titleMedium)
                }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(syncBadgeBg)
                        .padding(horizontal = 10.dp, vertical = 4.dp),
                ) {
                    Icon(
                        Icons.Rounded.Cloud,
                        contentDescription = null,
                        tint = syncBadgeFg,
                        modifier = Modifier.size(13.dp),
                    )
                    Text(
                        syncLabel,
                        fontFamily = VitalisMono,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = syncBadgeFg,
                    )
                }
            }

            val activeSession = authSession
            Text(
                if (activeSession != null) {
                    val identity = activeSession.email ?: activeSession.name ?: activeSession.sub
                    "Connected to auth.pyintel.cc as $identity. Metrics, workouts, labs, goals & habits sync with Web. Scan photos remain strictly on-device."
                } else {
                    "Not signed in. Sign in to sync across devices."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            if (!authError.isNullOrBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.errorContainer)
                        .padding(horizontal = 12.dp, vertical = 8.dp),
                ) {
                    Text(
                        authError.orEmpty(),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                }
            }

            if (activeSession != null) {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))
                Text(
                    text = formatLastSynced(lastSyncedAt),
                    fontFamily = VitalisMono,
                    fontSize = 11.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Button(
                        onClick = { viewModel.syncNow() },
                        enabled = syncStatus != "syncing",
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            Icons.Rounded.Refresh,
                            contentDescription = null,
                            modifier = Modifier.padding(end = 6.dp).size(16.dp),
                        )
                        Text(if (syncStatus == "syncing") "Syncing…" else "Sync Now")
                    }
                    OutlinedButton(
                        onClick = {
                            CookieManager.getInstance().removeAllCookies(null)
                            CookieManager.getInstance().flush()
                            viewModel.signOut()
                        },
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Icon(
                            Icons.AutoMirrored.Rounded.Logout,
                            contentDescription = null,
                            modifier = Modifier.padding(end = 6.dp).size(16.dp),
                        )
                        Text("Sign Out")
                    }
                }
            }

            if (BuildConfig.DEBUG) {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))
                Text("Debug Sync Server URL", style = MaterialTheme.typography.labelMedium)
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = serverUrlInput,
                        onValueChange = { serverUrlInput = it },
                        label = { Text("Cloud Worker URL") },
                        placeholder = { Text(VitalisApiClient.DEFAULT_CLOUD_API_URL) },
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedButton(
                        shape = RoundedCornerShape(10.dp),
                        onClick = { viewModel.setServerUrl(serverUrlInput) },
                    ) {
                        Text("Save")
                    }
                }
            }
        }
    }

    // Body Scan AI & Cloud Backup Card
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Icon(
                    Icons.Rounded.AutoAwesome,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(18.dp),
                )
                Text("Body Scan AI & Cloud Backup", style = MaterialTheme.typography.titleMedium)
            }

            // Engine Selector
            Text(
                "Background Remover Engine",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = profile.scanBgModel == ScanBgModel.PLAY_SERVICES,
                    onClick = { viewModel.setScanBgModel(ScanBgModel.PLAY_SERVICES) },
                    label = { Text("Play Services") },
                )
                FilterChip(
                    selected = profile.scanBgModel == ScanBgModel.TFLITE,
                    onClick = { viewModel.setScanBgModel(ScanBgModel.TFLITE) },
                    label = { Text("Offline TFLite") },
                )
            }

            // Play Services Subject Segmentation card
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                            Text("Play Services Subject Segmentation", style = MaterialTheme.typography.labelLarge)
                            Text(
                                "On-demand Google ML Kit module downloaded through Play Services.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    if (bgModelStates.playServicesReady) {
                                        MaterialTheme.colorScheme.secondaryContainer
                                    } else {
                                        MaterialTheme.colorScheme.surface
                                    },
                                )
                                .padding(horizontal = 8.dp, vertical = 3.dp),
                        ) {
                            Text(
                                when {
                                    bgModelStates.playServicesReady -> "Ready"
                                    bgModelStates.playServicesDownloading -> "Downloading"
                                    else -> "Not Downloaded"
                                },
                                fontFamily = VitalisMono,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (bgModelStates.playServicesReady) {
                                    MaterialTheme.colorScheme.onSecondaryContainer
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                            )
                        }
                    }
                    if (bgModelStates.playServicesDownloading) {
                        if (bgModelStates.playServicesProgress > 0f && bgModelStates.playServicesProgress < 1f) {
                            LinearProgressIndicator(
                                progress = { bgModelStates.playServicesProgress.coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(10.dp)),
                            )
                        } else {
                            LinearProgressIndicator(
                                modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(10.dp)),
                            )
                        }
                    } else if (!bgModelStates.playServicesReady) {
                        OutlinedButton(
                            shape = RoundedCornerShape(10.dp),
                            onClick = { viewModel.downloadPlayServicesBgModel() },
                        ) {
                            Icon(
                                Icons.Rounded.Download,
                                contentDescription = null,
                                modifier = Modifier.padding(end = 6.dp).size(16.dp),
                            )
                            Text("Download Model")
                        }
                    }
                }
            }

            // Downloadable TFLite Selfie Segmenter card
            val tfliteKb = (bgModelStates.tfliteSizeBytes / 1024L).coerceAtLeast(0L)
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                            Text("Downloadable TFLite Model (~250 KB)", style = MaterialTheme.typography.labelLarge)
                            Text(
                                "Lightweight offline Selfie Segmenter stored privately on this device.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(
                                    if (bgModelStates.tfliteReady) {
                                        MaterialTheme.colorScheme.secondaryContainer
                                    } else {
                                        MaterialTheme.colorScheme.surface
                                    },
                                )
                                .padding(horizontal = 8.dp, vertical = 3.dp),
                        ) {
                            Text(
                                when {
                                    bgModelStates.tfliteReady -> "Ready · $tfliteKb KB"
                                    bgModelStates.tfliteDownloading -> "Downloading"
                                    else -> "Not Downloaded"
                                },
                                fontFamily = VitalisMono,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (bgModelStates.tfliteReady) {
                                    MaterialTheme.colorScheme.onSecondaryContainer
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                            )
                        }
                    }
                    if (bgModelStates.tfliteDownloading) {
                        if (bgModelStates.tfliteProgress > 0f && bgModelStates.tfliteProgress < 1f) {
                            LinearProgressIndicator(
                                progress = { bgModelStates.tfliteProgress.coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(10.dp)),
                            )
                        } else {
                            LinearProgressIndicator(
                                modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(10.dp)),
                            )
                        }
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            if (!bgModelStates.tfliteReady) {
                                OutlinedButton(
                                    shape = RoundedCornerShape(10.dp),
                                    onClick = { viewModel.downloadTfliteBgModel() },
                                ) {
                                    Icon(
                                        Icons.Rounded.Download,
                                        contentDescription = null,
                                        modifier = Modifier.padding(end = 6.dp).size(16.dp),
                                    )
                                    Text("Download Model")
                                }
                            } else {
                                OutlinedButton(
                                    shape = RoundedCornerShape(10.dp),
                                    onClick = { viewModel.deleteTfliteBgModel() },
                                ) {
                                    Icon(
                                        Icons.Rounded.Delete,
                                        contentDescription = null,
                                        tint = MaterialTheme.colorScheme.error,
                                        modifier = Modifier.padding(end = 6.dp).size(16.dp),
                                    )
                                    Text("Delete Model", color = MaterialTheme.colorScheme.error)
                                }
                            }
                        }
                    }
                }
            }

            if (!bgModelStates.lastError.isNullOrBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(12.dp))
                        .background(MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.7f))
                        .padding(horizontal = 10.dp, vertical = 7.dp),
                ) {
                    Text(
                        bgModelStates.lastError.orEmpty(),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))

            // Cloud Scan Storage selector
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    "Cloud Scan Storage",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                TextButton(
                    contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                    onClick = { viewModel.refreshCloudScanStatus() },
                ) {
                    Icon(Icons.Rounded.Refresh, contentDescription = null, modifier = Modifier.padding(end = 4.dp).size(14.dp))
                    Text("Check R2", fontSize = 11.sp)
                }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                FilterChip(
                    selected = profile.scanStorageMode == ScanStorageMode.LOCAL_ONLY,
                    onClick = { viewModel.setScanStorageMode(ScanStorageMode.LOCAL_ONLY) },
                    label = { Text("Local Only") },
                )
                FilterChip(
                    selected = profile.scanStorageMode == ScanStorageMode.PRIVATE_R2,
                    onClick = { viewModel.setScanStorageMode(ScanStorageMode.PRIVATE_R2) },
                    label = { Text("Private Auth-Gated R2") },
                )
                FilterChip(
                    selected = profile.scanStorageMode == ScanStorageMode.E2EE_R2,
                    onClick = { viewModel.setScanStorageMode(ScanStorageMode.E2EE_R2) },
                    label = { Text("Zero-Knowledge E2EE R2") },
                )
            }
            Text(
                when (profile.scanStorageMode) {
                    ScanStorageMode.LOCAL_ONLY -> "Scan photos stay strictly on this phone and are never uploaded."
                    ScanStorageMode.PRIVATE_R2 -> "Cutouts sync between Android and Web behind PyIntel Auth in private Cloudflare R2."
                    ScanStorageMode.E2EE_R2 -> "Cutouts are encrypted on-device (AES-256-GCM, VTLS v1) before upload. Without your passphrase, cloud bytes cannot be decrypted."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            // Live R2 backend status notice
            when {
                scanStorageStatus?.enabled == true -> {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.6f))
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                    ) {
                        Icon(
                            Icons.Rounded.Cloud,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSecondaryContainer,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            "Cloudflare R2 storage active and ready for scan sync.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                        )
                    }
                }
                scanStorageStatus?.enabled == false -> {
                    Row(
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(Color(0x26F59E0B))
                            .padding(horizontal = 10.dp, vertical = 8.dp),
                    ) {
                        Icon(
                            Icons.Rounded.Warning,
                            contentDescription = null,
                            tint = Color(0xFFB45309),
                            modifier = Modifier.padding(top = 1.dp).size(16.dp),
                        )
                        Text(
                            "R2 bucket not enabled yet. Enable R2 in Cloudflare Dashboard and create bucket `vitalis-scans` to activate cloud scan sync. Scans remain saved locally.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
                else -> {
                    Text(
                        if (authSession == null) {
                            "Sign in to PyIntel Account above to check live Cloudflare R2 status."
                        } else {
                            "Cloudflare R2 status unavailable right now. Tap Check R2 to retry."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            // E2EE Passphrase controls
            if (profile.scanStorageMode == ScanStorageMode.E2EE_R2) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    if (e2eeUnlocked) Icons.Rounded.LockOpen else Icons.Rounded.Lock,
                                    contentDescription = null,
                                    tint = if (e2eeUnlocked) MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(
                                    if (e2eeUnlocked) "E2EE Passphrase Unlocked" else "E2EE Passphrase Locked",
                                    style = MaterialTheme.typography.labelLarge,
                                )
                            }
                        }
                        Text(
                            "Passphrase is kept in memory for this session only and is never stored on disk or sent to Vitalis servers.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                shape = RoundedCornerShape(10.dp),
                                onClick = {
                                    e2eePassInput = ""
                                    showE2eePassDialog = true
                                },
                            ) {
                                Text(if (e2eeUnlocked) "Change Passphrase" else "Unlock / Set Passphrase")
                            }
                            if (e2eeUnlocked) {
                                OutlinedButton(
                                    shape = RoundedCornerShape(10.dp),
                                    onClick = { viewModel.lockE2eePassphrase() },
                                ) {
                                    Text("Lock Passphrase")
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showE2eePassDialog) {
        AlertDialog(
            onDismissRequest = { showE2eePassDialog = false },
            title = { Text("Zero-Knowledge E2EE Passphrase") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "Use the same passphrase on Android and Web to encrypt and decrypt R2 scan cutouts. If lost, encrypted scans cannot be recovered.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = e2eePassInput,
                        onValueChange = { e2eePassInput = it },
                        label = { Text("Passphrase") },
                        visualTransformation = PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                        singleLine = true,
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    enabled = e2eePassInput.isNotBlank(),
                    shape = RoundedCornerShape(10.dp),
                    onClick = {
                        viewModel.unlockE2eePassphrase(e2eePassInput)
                        e2eePassInput = ""
                        showE2eePassDialog = false
                    },
                ) {
                    Text("Unlock")
                }
            },
            dismissButton = {
                TextButton(onClick = { showE2eePassDialog = false }) { Text("Cancel") }
            },
        )
    }

    // Biometric Profile Card (Age, Biological Sex, Activity Level)
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text("Biometric Profile", style = MaterialTheme.typography.titleMedium)
            Text(
                "Used for BMR, resting burn, Navy BF%, and calorie targets without hardcoded assumptions.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            NumField(
                label = "Age (years)",
                value = ageInput,
                onValue = { ageInput = it },
                modifier = Modifier.fillMaxWidth(),
                placeholder = "e.g. 28",
                isInt = true,
            )
            Text("Biological Sex", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = sexInput == "male",
                    onClick = { sexInput = "male" },
                    label = { Text("Male") },
                )
                FilterChip(
                    selected = sexInput == "female",
                    onClick = { sexInput = "female" },
                    label = { Text("Female") },
                )
            }
            Text("Activity Level", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                ACTIVITY_LEVELS.forEach { (mult, label) ->
                    FilterChip(
                        selected = abs(activityInput - mult) < 0.01,
                        onClick = { activityInput = mult },
                        label = { Text(label) },
                    )
                }
            }
            Button(
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
                onClick = {
                    val ageParsed = ageInput.trim().toIntOrNull()?.takeIf { it in 10..120 }
                    viewModel.setBiometricProfile(
                        ageYears = ageParsed,
                        biologicalSex = sexInput,
                        activityMultiplier = activityInput,
                    )
                },
            ) {
                Text("Save Biometric Profile", fontWeight = FontWeight.Bold)
            }
        }
    }

    // Appearance, Vault Lock, Target Weight & Data Management Card
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text("Appearance & Security", style = MaterialTheme.typography.titleMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                ThemeMode.entries.forEach { m ->
                    FilterChip(
                        selected = profile.themeMode == m,
                        onClick = { viewModel.setThemeMode(m) },
                        label = { Text(m.name.lowercase().replaceFirstChar { it.uppercase() }) },
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text("Biometric Scan Vault Lock", style = MaterialTheme.typography.titleMedium)
                    Text(
                        if (canBio) "Require fingerprint/face/PIN to unlock or disable" else "No screen lock configured on device",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                Switch(
                    checked = profile.biometricLockEnabled,
                    enabled = canBio,
                    onCheckedChange = { wantEnable ->
                        BiometricVaultManager.promptUnlock(
                            activity = activity,
                            title = if (wantEnable) "Enable Vault Lock" else "Disable Vault Lock",
                            subtitle = if (wantEnable) {
                                "Authenticate to protect private Body Scans"
                            } else {
                                "Authenticate to disable Body Scan protection"
                            },
                            onSuccess = { viewModel.setBiometricLock(wantEnable) },
                            onError = { viewModel.showToast(it) },
                        )
                    },
                )
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                NumField(
                    label = "Target Weight ($wtUnit)",
                    value = targetText,
                    onValue = { targetText = it },
                    modifier = Modifier.weight(1f),
                    placeholder = "Optional",
                )
                Button(
                    shape = RoundedCornerShape(10.dp),
                    onClick = {
                        val kg = targetText.parseDecimalUs()?.takeIf { it > 0.0 }?.let {
                            if (isImp) VitalisMath.lbsToKg(it) else it
                        }
                        viewModel.setTargetWeightKg(kg)
                    },
                ) {
                    Text("Save")
                }
            }

            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))

            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
                onClick = { showClearCacheDialog = true },
            ) {
                Text("Clear Local Cache")
            }

            OutlinedButton(
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
                onClick = { showDeleteAllDialog = true },
            ) {
                Text("Delete All Synced Account Data", color = MaterialTheme.colorScheme.error)
            }
        }
    }

    if (showClearCacheDialog) {
        AlertDialog(
            onDismissRequest = { showClearCacheDialog = false },
            title = { Text("Clear Local Cache?") },
            text = {
                Text(
                    "Removes cached local data and on-device scan photos on this phone. " +
                        "Your synced Cloudflare D1 account data stays intact and will re-download on next sync.",
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        viewModel.clearLocalCache()
                        showClearCacheDialog = false
                    },
                ) {
                    Text("Clear Cache")
                }
            },
            dismissButton = {
                TextButton(onClick = { showClearCacheDialog = false }) { Text("Cancel") }
            },
        )
    }

    if (showDeleteAllDialog) {
        AlertDialog(
            onDismissRequest = { showDeleteAllDialog = false },
            title = { Text("Delete All Synced Account Data?") },
            text = {
                Text(
                    "Permanently deletes ALL measurements, workouts, labs, goals, habits, and local scan photos " +
                        "from BOTH this device and your synced PyIntel cloud account. This cannot be undone.",
                )
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                    onClick = {
                        viewModel.clearAllData(deleteCloud = true)
                        showDeleteAllDialog = false
                    },
                ) {
                    Text("Delete Everything")
                }
            },
            dismissButton = {
                TextButton(onClick = { showDeleteAllDialog = false }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun NumField(
    label: String,
    value: String,
    onValue: (String) -> Unit,
    modifier: Modifier = Modifier,
    placeholder: String? = null,
    isInt: Boolean = false,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValue,
        label = { Text(label) },
        placeholder = placeholder?.let { p -> { Text(p) } },
        keyboardOptions = KeyboardOptions(
            keyboardType = if (isInt) KeyboardType.Number else KeyboardType.Decimal,
        ),
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        singleLine = true,
    )
}

@Composable
private fun LabMarkerRow(marker: LabMarkerResult, delta: Double?) {
    val isFlagged = marker.flag == "low" || marker.flag == "high"
    val badgeBg = if (isFlagged) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.secondaryContainer
    val badgeFg = if (isFlagged) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onSecondaryContainer
    val badgeText = when (marker.flag) {
        "low" -> "LOW"
        "high" -> "HIGH"
        "normal" -> "OK"
        else -> "--"
    }
    val valueStr = marker.valueText?.takeIf { it.isNotBlank() }
        ?: marker.value?.let { formatCutoff(it) }
        ?: "--"
    val refLabel = when {
        marker.refLow != null && marker.refHigh != null -> "${formatCutoff(marker.refLow)}–${formatCutoff(marker.refHigh)}"
        marker.refHigh != null -> "≤${formatCutoff(marker.refHigh)}"
        marker.refLow != null -> "≥${formatCutoff(marker.refLow)}"
        !marker.refText.isNullOrBlank() -> marker.refText
        else -> "No range"
    }
    val gauge = remember(marker) { computeLabGauge(marker) }
    val deltaTone = delta?.let { getLabDeltaTone(marker.flag, it) } ?: "neutral"
    val deltaColor = when (deltaTone) {
        "improving" -> MaterialTheme.colorScheme.secondary
        "worsening" -> MaterialTheme.colorScheme.error
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f).padding(end = 8.dp)) {
                Text(marker.name, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(
                    "${marker.collectedAt} · Ref $refLabel",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Row(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                delta?.let { d ->
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        Icon(
                            imageVector = if (d < 0) Icons.AutoMirrored.Rounded.TrendingDown else Icons.AutoMirrored.Rounded.TrendingUp,
                            contentDescription = null,
                            tint = deltaColor,
                            modifier = Modifier.size(13.dp),
                        )
                        Text(
                            text = d.formatSignedUs(if (d % 1.0 == 0.0) 0 else 1),
                            fontFamily = VitalisMono,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = deltaColor,
                        )
                    }
                }
                Text(
                    text = if (marker.unit.isNotBlank() && valueStr != "--") "$valueStr ${marker.unit}" else valueStr,
                    fontFamily = VitalisMono,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (isFlagged) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurface,
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(10.dp))
                        .background(badgeBg)
                        .padding(horizontal = 8.dp, vertical = 3.dp),
                ) {
                    Text(
                        badgeText,
                        fontFamily = VitalisMono,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = badgeFg,
                    )
                }
            }
        }

        // Segment-accurate range gauge bar + aligned cutoff labels matching Web
        if (gauge != null) {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                BoxWithConstraints(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(12.dp),
                    contentAlignment = Alignment.CenterStart,
                ) {
                    val trackWidth = maxWidth
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(7.dp)
                            .clip(RoundedCornerShape(10.dp)),
                    ) {
                        gauge.segments.forEach { seg ->
                            Box(
                                modifier = Modifier
                                    .weight(seg.widthPct)
                                    .fillMaxHeight()
                                    .background(
                                        if (seg.isNormal) Color(0xBF10B981) else Color(0xBFF59E0B),
                                    ),
                            )
                        }
                    }
                    val dotX = (trackWidth * (gauge.markerPct / 100f)) - 6.dp
                    Box(
                        modifier = Modifier
                            .offset(x = dotX.coerceIn(0.dp, (trackWidth - 12.dp).coerceAtLeast(0.dp)))
                            .size(12.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.surface)
                            .padding(2.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.onSurface),
                    )
                }
                BoxWithConstraints(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(14.dp),
                ) {
                    val w = maxWidth
                    gauge.thresholds.forEach { t ->
                        val labelOffset = (w * (t.pct / 100f)) - 14.dp
                        Text(
                            text = t.label,
                            fontFamily = VitalisMono,
                            fontSize = 9.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.offset(x = labelOffset.coerceIn(0.dp, (w - 30.dp).coerceAtLeast(0.dp))),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun StatBox(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant)
            .padding(12.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, fontFamily = VitalisMono, fontSize = 18.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
    }
}

private data class ToolsHubItem(
    val icon: ImageVector,
    val title: String,
    val subtitle: String,
    val badge: String? = null,
    val onClick: () -> Unit,
)

@Composable
private fun ToolsHubGroup(
    title: String,
    items: List<ToolsHubItem>,
) {
    Column(
        modifier = Modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 6.dp),
        )
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.fillMaxWidth()) {
                items.forEachIndexed { idx, item ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(onClick = item.onClick)
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(40.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.surfaceVariant),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                imageVector = item.icon,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(
                                text = item.title,
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = item.subtitle,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        if (!item.badge.isNullOrBlank()) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.errorContainer)
                                    .padding(horizontal = 8.dp, vertical = 3.dp),
                            ) {
                                Text(
                                    text = item.badge,
                                    fontFamily = VitalisMono,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onErrorContainer,
                                )
                            }
                        }
                        Icon(
                            imageVector = Icons.Rounded.ChevronRight,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                    if (idx < items.lastIndex) {
                        HorizontalDivider(
                            modifier = Modifier.padding(start = 70.dp, end = 16.dp),
                            color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f),
                        )
                    }
                }
            }
        }
    }
}

private fun formatLastSynced(iso: String?): String {
    if (iso.isNullOrBlank()) return "Ready to sync"
    return runCatching {
        val instant = Instant.parse(iso)
        val formatter = DateTimeFormatter.ofPattern("MMM d, h:mm a").withZone(ZoneId.systemDefault())
        "Last synced: ${formatter.format(instant)}"
    }.getOrElse {
        "Last synced: $iso"
    }
}

@Composable
private fun CarePlanTabContent(
    carePlans: List<CarePlanRecord>,
    cyclePlan: CyclePlanConfig?,
    todayDate: String,
    viewModel: VitalisViewModel,
) {
    val clipboard = LocalClipboardManager.current
    val plansDesc = remember(carePlans) { carePlans.reversed() }
    val allMeds = remember(plansDesc) {
        plansDesc.flatMap { p -> p.medications.map { m -> Triple(p.id, p.provider, m) } }
    }
    val allFollowUps = remember(plansDesc) {
        plansDesc.flatMap { p -> p.followUps.map { f -> p.id to f } }
            .sortedBy { if (it.second.completed) 1 else 0 }
    }
    val checkpoints = remember(carePlans, cyclePlan, todayDate) {
        PlanHelper.getCheckpointCountdowns(carePlans, cyclePlan, todayDate)
    }
    val guidance = remember(plansDesc) {
        plansDesc.flatMap { it.lifestyleGuidance }.distinctBy { it.lowercase().trim() }
    }

    var doctorMessage by remember { mutableStateOf("") }
    var pastedJson by remember { mutableStateOf("") }
    var parseError by remember { mutableStateOf<String?>(null) }
    var previewPlan by remember { mutableStateOf<CarePlanRecord?>(null) }

    val cardBorder = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))

    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        // Compact horizontal Checkpoint Countdown row
        if (checkpoints.isNotEmpty()) {
            Column(verticalArrangement = Arrangement.spacedBy(7.dp)) {
                Text(
                    "Upcoming Checkpoints",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    checkpoints.forEach { cp ->
                        val badgeText = when {
                            cp.status == "today" -> "Today"
                            cp.daysUntil > 0 -> "${cp.daysUntil}d"
                            else -> "${abs(cp.daysUntil)}d ago"
                        }
                        val badgeBg = when (cp.status) {
                            "overdue" -> MaterialTheme.colorScheme.errorContainer
                            "today" -> MaterialTheme.colorScheme.tertiaryContainer
                            else -> MaterialTheme.colorScheme.primaryContainer
                        }
                        val badgeFg = when (cp.status) {
                            "overdue" -> MaterialTheme.colorScheme.onErrorContainer
                            "today" -> MaterialTheme.colorScheme.onTertiaryContainer
                            else -> MaterialTheme.colorScheme.onPrimaryContainer
                        }
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = MaterialTheme.colorScheme.surface,
                            border = cardBorder,
                        ) {
                            Column(
                                modifier = Modifier
                                    .width(178.dp)
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        text = cp.dueDate,
                                        fontFamily = VitalisMono,
                                        fontSize = 10.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Surface(shape = RoundedCornerShape(10.dp), color = badgeBg) {
                                        Text(
                                            text = badgeText,
                                            fontFamily = VitalisMono,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = badgeFg,
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                                Text(
                                    text = cp.title,
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }
        }

        // Active Medications & Supplements
        if (allMeds.isNotEmpty()) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = cardBorder,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(
                            Icons.Rounded.Medication,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.size(20.dp),
                        )
                        Column {
                            Text("Medications & Supplements", style = MaterialTheme.typography.titleMedium)
                            Text(
                                "Tap to log doses. Weekly items stay checked all week.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    allMeds.forEach { (planId, provider, med) ->
                        val taken = CarePlanHelper.isMedicationTakenForPeriod(med, todayDate)
                        val takenCount = med.takenDates.size
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = if (taken) {
                                MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.4f)
                            },
                            border = BorderStroke(
                                1.dp,
                                if (taken) MaterialTheme.colorScheme.primary.copy(alpha = 0.4f)
                                else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.3f),
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(med.name, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                                        Text(
                                            med.dose,
                                            fontFamily = VitalisMono,
                                            fontSize = 12.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.primary,
                                        )
                                    }
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = MaterialTheme.colorScheme.surface,
                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)),
                                    ) {
                                        Text(
                                            CarePlanHelper.formatFrequencyBadge(med).uppercase(Locale.US),
                                            fontFamily = VitalisMono,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                        )
                                    }
                                }

                                val metaParts = listOfNotNull(
                                    med.durationText?.let { "For $it" },
                                    med.endDate?.let { "through $it" },
                                    provider,
                                )
                                if (metaParts.isNotEmpty()) {
                                    Text(
                                        metaParts.joinToString(" · "),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }

                                val medNameLower = med.name.lowercase(Locale.US)
                                val isFerrousSulfate = medNameLower.contains("ferrous") || medNameLower.contains("iron sulfate")
                                val isVitDWeekly = (medNameLower.contains("vitamin d") || medNameLower.contains("cholecalciferol")) &&
                                    (med.dose.contains("50") || med.frequency == "weekly")
                                val reminderText = when {
                                    isFerrousSulfate -> "Pair w/ Vit C · Space 1–2h from dairy/tea/coffee"
                                    isVitDWeekly -> "Sun weekly · Step down to 1,000 IU daily after end date"
                                    else -> null
                                }
                                if (reminderText != null) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f),
                                    ) {
                                        Text(
                                            text = reminderText,
                                            fontSize = 10.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                            modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                        )
                                    }
                                }

                                if (!med.interactions.isNullOrBlank()) {
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.7f),
                                        modifier = Modifier.fillMaxWidth(),
                                    ) {
                                        Row(
                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                            verticalAlignment = Alignment.Top,
                                        ) {
                                            Icon(
                                                Icons.Rounded.Warning,
                                                contentDescription = null,
                                                tint = MaterialTheme.colorScheme.onTertiaryContainer,
                                                modifier = Modifier.size(14.dp).padding(top = 1.dp),
                                            )
                                            Text(
                                                med.interactions,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onTertiaryContainer,
                                            )
                                        }
                                    }
                                }

                                if (!med.instructions.isNullOrBlank()) {
                                    Text(
                                        med.instructions,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }

                                if (!med.stepDownPlan.isNullOrBlank()) {
                                    Text(
                                        "Next phase: ${med.stepDownPlan}",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MaterialTheme.colorScheme.secondary,
                                    )
                                }

                                Row(
                                    modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        if (takenCount > 0) "$takenCount dose(s) logged" else "Not logged yet",
                                        fontFamily = VitalisMono,
                                        fontSize = 11.sp,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Button(
                                        onClick = { viewModel.toggleCareMedicationDose(planId, med.id, todayDate) },
                                        shape = RoundedCornerShape(10.dp),
                                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                                        colors = if (taken) {
                                            ButtonDefaults.buttonColors(
                                                containerColor = MaterialTheme.colorScheme.primary,
                                                contentColor = MaterialTheme.colorScheme.onPrimary,
                                            )
                                        } else {
                                            ButtonDefaults.buttonColors(
                                                containerColor = MaterialTheme.colorScheme.surface,
                                                contentColor = MaterialTheme.colorScheme.onSurface,
                                            )
                                        },
                                        border = if (taken) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                    ) {
                                        if (taken) {
                                            Icon(Icons.Rounded.Check, contentDescription = null, modifier = Modifier.size(14.dp))
                                            Spacer(Modifier.width(4.dp))
                                        }
                                        Text(
                                            when {
                                                taken && med.frequency == "weekly" -> "Taken this week"
                                                taken -> "Taken today"
                                                med.frequency == "weekly" -> "Mark weekly dose"
                                                else -> "Mark taken"
                                            },
                                            fontSize = 12.sp,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Follow-Ups & Action Items
        if (allFollowUps.isNotEmpty()) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = cardBorder,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        "Follow-Ups & Reminders (${allFollowUps.count { !it.second.completed }} remaining)",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    allFollowUps.forEach { (planId, item) ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = if (item.completed) 0.25f else 0.5f),
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .clickable { viewModel.toggleCareFollowUp(planId, item.id) },
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                verticalAlignment = Alignment.Top,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Icon(
                                    Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = if (item.completed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f),
                                    modifier = Modifier.size(20.dp).padding(top = 1.dp),
                                )
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        item.title,
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontWeight = FontWeight.SemiBold,
                                        color = if (item.completed) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                                    )
                                    val sub = listOfNotNull(
                                        item.dueDate?.let { "Target: $it" },
                                        item.timeframeText,
                                        item.category.uppercase(Locale.US),
                                    ).joinToString(" · ")
                                    if (sub.isNotEmpty()) {
                                        Text(
                                            sub,
                                            fontFamily = VitalisMono,
                                            fontSize = 11.sp,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Lifestyle & Diet Guidance
        if (guidance.isNotEmpty()) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = cardBorder,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Lifestyle & Diet Guidance", style = MaterialTheme.typography.titleMedium)
                    guidance.forEach { line ->
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                "• $line",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                            )
                        }
                    }
                }
            }
        }

        // Built-in Prompt + Doctor Message Import Card
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = cardBorder,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text("Import Doctor Message", style = MaterialTheme.typography.titleMedium)
                Text(
                    "1. Paste a doctor message below and copy the built-in AI prompt. 2. Paste the JSON your AI agent returns to save medications & follow-ups.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(
                    value = doctorMessage,
                    onValueChange = { doctorMessage = it },
                    label = { Text("Doctor message (optional)") },
                    minLines = 3,
                    maxLines = 6,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedButton(
                    onClick = {
                        clipboard.setText(AnnotatedString(CarePlanHelper.buildCarePlanPrompt(doctorMessage)))
                        viewModel.showToast(
                            if (doctorMessage.isNotBlank()) "Copied prompt + message" else "Copied built-in AI prompt"
                        )
                    },
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(if (doctorMessage.isNotBlank()) "Copy Prompt + Message" else "Copy Built-In AI Prompt")
                }

                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))

                OutlinedTextField(
                    value = pastedJson,
                    onValueChange = {
                        pastedJson = it
                        parseError = null
                    },
                    label = { Text("Paste AI JSON output") },
                    minLines = 3,
                    maxLines = 6,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
                if (!parseError.isNullOrBlank()) {
                    Text(
                        parseError!!,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
                Button(
                    onClick = {
                        when (val res = CarePlanHelper.parseCarePlanJson(pastedJson)) {
                            is CarePlanHelper.ParseResult.Ok -> {
                                previewPlan = res.plan
                                parseError = null
                            }
                            is CarePlanHelper.ParseResult.Err -> parseError = res.message
                        }
                    },
                    enabled = pastedJson.isNotBlank(),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Preview & Import Care Plan")
                }
            }
        }

        // Preview dialog/card before saving
        val pending = previewPlan
        if (pending != null) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Ready to Import", fontFamily = VitalisMono, fontSize = 11.sp, color = MaterialTheme.colorScheme.primary)
                    Text(pending.sourceTitle, style = MaterialTheme.typography.titleMedium)
                    Text(
                        listOfNotNull(pending.provider, pending.messageDate).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        "${pending.medications.size} medication(s) · ${pending.followUps.size} follow-up(s) · ${pending.lifestyleGuidance.size} guidance item(s)",
                        style = MaterialTheme.typography.labelMedium,
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = { previewPlan = null },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Discard")
                        }
                        Button(
                            onClick = {
                                viewModel.importCarePlan(pending)
                                previewPlan = null
                                pastedJson = ""
                                doctorMessage = ""
                            },
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.weight(1f),
                        ) {
                            Text("Save")
                        }
                    }
                }
            }
        }

        // Saved Doctor Messages History
        if (plansDesc.isNotEmpty()) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = cardBorder,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Saved Doctor Messages (${plansDesc.size})", style = MaterialTheme.typography.titleMedium)
                    plansDesc.forEach { plan ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(plan.sourceTitle, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                Text(
                                    listOfNotNull(
                                        plan.messageDate,
                                        plan.provider,
                                        "${plan.medications.size} med(s)",
                                    ).joinToString(" · "),
                                    fontFamily = VitalisMono,
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            IconButton(onClick = { viewModel.deleteCarePlan(plan.id) }) {
                                Icon(
                                    Icons.Rounded.Delete,
                                    contentDescription = "Delete ${plan.sourceTitle}",
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
