package cc.pyintel.vitalis.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.ShowChart
import androidx.compose.material.icons.automirrored.rounded.TrendingUp
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Biotech
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.CenterFocusStrong
import androidx.compose.material.icons.automirrored.rounded.DirectionsWalk
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FitnessCenter
import androidx.compose.material.icons.rounded.MonitorHeart
import androidx.compose.material.icons.rounded.WaterDrop
import androidx.compose.material.icons.rounded.MonitorWeight
import androidx.compose.material.icons.rounded.Psychology
import androidx.compose.material.icons.rounded.Straighten
import androidx.compose.material.icons.rounded.Sync
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.BodyZone
import cc.pyintel.vitalis.domain.LabMarkerResult
import cc.pyintel.vitalis.domain.RegionalBiometrics
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.domain.WorkoutSetEntry
import cc.pyintel.vitalis.hardware.HealthConnectManager
import cc.pyintel.vitalis.hardware.HealthConnectStatus
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.AnatomicalBodyStage
import cc.pyintel.vitalis.ui.components.CompactSparkline
import cc.pyintel.vitalis.ui.components.EdgeSparkline
import cc.pyintel.vitalis.ui.components.HeroValue
import cc.pyintel.vitalis.ui.components.RangePills
import cc.pyintel.vitalis.ui.components.VitalisBrand
import cc.pyintel.vitalis.ui.components.VitalisGradientHero
import cc.pyintel.vitalis.ui.components.VitalisSticker
import cc.pyintel.vitalis.ui.components.QuickHydrationSheet
import cc.pyintel.vitalis.ui.components.RangeComparisonBar
import cc.pyintel.vitalis.ui.components.VitalisDetailSheet
import cc.pyintel.vitalis.ui.components.VitalisVizColors
import cc.pyintel.vitalis.ui.components.VitalisGroupedCard
import cc.pyintel.vitalis.ui.components.VitalisInfoLink
import cc.pyintel.vitalis.ui.components.VitalisKeyValueRow
import cc.pyintel.vitalis.ui.components.formatSignedUs
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.isAnimatorScaleEnabled
import cc.pyintel.vitalis.ui.theme.VitalisMono
import kotlinx.coroutines.launch
import java.text.NumberFormat
import java.util.Locale
import kotlin.math.pow
import kotlin.math.roundToInt

private data class VitalInfoTopic(
    val title: String,
    val value: String,
    val range: String,
    val explanation: String,
    val showLogAction: Boolean = true,
)

private data class ZoneTrainingStats(
    val sets: Int,
    val volumeKg: Double,
    val best1RmKg: Double,
    val latestExercise: String?,
)

@Composable
fun BodyScreen(
    viewModel: VitalisViewModel,
    onOpenLog: () -> Unit,
    onOpenScan: () -> Unit,
    onOpenTrends: () -> Unit = {},
    onOpenLabs: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    contentPadding: PaddingValues = PaddingValues(),
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val profile by viewModel.profile.collectAsState()
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    val isDark = MaterialTheme.colorScheme.background.luminance() < 0.5f

    val latest = profile.measurements.lastOrNull()
    val previous = if (profile.measurements.size >= 2) {
        profile.measurements[profile.measurements.size - 2]
    } else {
        null
    }
    val reg = profile.regional
    var hcStatus by remember { mutableStateOf(HealthConnectManager.status(context)) }

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        hcStatus = HealthConnectManager.status(context)
    }

    val flaggedLabMarkers = remember(profile.labReports) {
        val latestByKey = linkedMapOf<String, LabMarkerResult>()
        profile.labReports.sortedBy { it.collectedAt }.forEach { rep ->
            rep.markers.forEach { m ->
                if (m.value != null || !m.valueText.isNullOrBlank()) {
                    latestByKey[m.canonicalKey] = m
                }
            }
        }
        latestByKey.values.filter { it.flag == "low" || it.flag == "high" }
    }

    var selectedZone by rememberSaveable { mutableStateOf<BodyZone?>(null) }
    var activeInfoTopic by remember { mutableStateOf<VitalInfoTopic?>(null) }
    var showHydrationSheet by remember { mutableStateOf(false) }

    val hcPermissionLauncher = rememberLauncherForActivityResult(
        contract = PermissionController.createRequestPermissionResultContract(),
    ) { granted ->
        if (granted.isNotEmpty()) {
            viewModel.syncFromHealthConnect()
        } else {
            viewModel.showToast("Health Connect permission not granted")
        }
    }

    val setsByZone = remember(profile.workouts) {
        val counts = mutableMapOf<BodyZone, Int>()
        BodyZone.entries.forEach { counts[it] = 0 }
        for (w in profile.workouts) {
            counts[w.zone] = (counts[w.zone] ?: 0) + w.sets
        }
        counts
    }
    val totalSets = remember(setsByZone) { setsByZone.values.sum() }
    val maxZoneSets = remember(setsByZone) { (setsByZone.values.maxOrNull() ?: 0).coerceAtLeast(1) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(
                start = 14.dp,
                end = 14.dp,
                top = contentPadding.calculateTopPadding() + 4.dp,
                bottom = contentPadding.calculateBottomPadding() + 16.dp,
            ),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Hero: one confident number + edge-to-edge scrubbable chart + range pills
        var weightRange by rememberSaveable { mutableStateOf("1M") }
        var heroScrub by remember { mutableStateOf<Int?>(null) }
        val heroPoints = remember(profile.measurements, weightRange, isImp) {
            val cutoff = when (weightRange) {
                "1W" -> 7L
                "1M" -> 30L
                "3M" -> 90L
                "1Y" -> 365L
                else -> null
            }?.let { System.currentTimeMillis() - it * 86_400_000L } ?: Long.MIN_VALUE
            profile.measurements.mapNotNull { m ->
                val ms = VitalisMath.parseEpochMillisOrNull(m.recordedAt) ?: return@mapNotNull null
                if (ms < cutoff) {
                    null
                } else {
                    Triple(ms, m.recordedAt, if (isImp) VitalisMath.kgToLbs(m.weightKg) else m.weightKg)
                }
            }.sortedBy { it.first }
        }
        val heroShown = heroScrub?.let { heroPoints.getOrNull(it) } ?: heroPoints.lastOrNull()
        val heroFirst = heroPoints.firstOrNull()
        val heroUnit = if (isImp) "lb" else "kg"
        val heroDelta = if (heroShown != null && heroFirst != null && heroPoints.size >= 2) {
            heroShown.third - heroFirst.third
        } else {
            null
        }
        val heroDeltaLine = when {
            heroScrub != null && heroShown != null -> {
                val d = java.time.Instant.ofEpochMilli(heroShown.first)
                    .atZone(java.time.ZoneId.systemDefault()).toLocalDate()
                d.format(java.time.format.DateTimeFormatter.ofPattern("MMM d, yyyy"))
            }
            heroDelta != null -> {
                val arrow = if (heroDelta >= 0) "↑" else "↓"
                "$arrow ${kotlin.math.abs(heroDelta).formatUs(1)} $heroUnit · $weightRange"
            }
            else -> "Log a check-in to see your trend"
        }

        VitalisGradientHero(modifier = Modifier.clip(RoundedCornerShape(28.dp))) {
            Column(
                modifier = Modifier.padding(horizontal = 18.dp, vertical = 18.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                HeroValue(
                    label = "Weight",
                    value = heroShown?.third?.formatUs(1) ?: "--",
                    unit = heroUnit,
                    deltaLine = heroDeltaLine,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    latest?.restingHrBpm?.let {
                        VitalisSticker("HR $it", rotation = -4f)
                    }
                    latest?.let {
                        VitalisSticker(
                            "BMI ${it.bmi.formatUs(1)}",
                            background = VitalisBrand.Ink,
                            contentColor = Color.White,
                            rotation = 3f,
                        )
                    }
                    latest?.bodyFatPct?.let {
                        VitalisSticker(
                            "BF ${it.formatUs(1)}%",
                            background = VitalisBrand.LimeGreen,
                            rotation = -2f,
                        )
                    }
                }
                EdgeSparkline(
                    values = heroPoints.map { it.third },
                    height = 140.dp,
                    bleed = 18.dp,
                    onScrub = { heroScrub = it },
                )
                RangePills(
                    options = listOf("1W", "1M", "3M", "1Y", "ALL"),
                    selected = weightRange,
                    onSelect = { weightRange = it },
                )
            }
        }

        // Free-standing 3D Porcelain-Sage Anatomical Sculpture directly on the open canvas (NO card box)
        AnatomicalBodyStage(
            latest = latest,
            regional = reg,
            workouts = profile.workouts,
            unitSystem = profile.unitSystem,
            selectedZone = selectedZone,
            onSelectZone = { selectedZone = it },
        )

        // Flagged Labs Watchlist Banner (compact 1-line jump to Tools → Labs)
        if (flaggedLabMarkers.isNotEmpty()) {
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.28f),
                border = BorderStroke(
                    1.dp,
                    MaterialTheme.colorScheme.tertiary.copy(alpha = 0.22f),
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onOpenLabs),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier
                            .weight(1f)
                            .padding(end = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(
                            imageVector = Icons.Rounded.Biotech,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.tertiary,
                            modifier = Modifier.size(16.dp),
                        )
                        Text(
                            text = "${flaggedLabMarkers.size} flagged lab marker${if (flaggedLabMarkers.size == 1) "" else "s"}",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.Medium,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text(
                        text = "Review ›",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.tertiary,
                        maxLines = 1,
                    )
                }
            }
        }

        // Compact Quick Log Strip (one-tap Weight, BP, Water)
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)),
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onOpenLog),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        Icons.Rounded.MonitorWeight,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Weight", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                }
            }
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.surface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)),
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable(onClick = onOpenLog),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        Icons.Rounded.Favorite,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.tertiary,
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("BP", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
                }
            }
            Surface(
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f),
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { showHydrationSheet = true },
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 9.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(
                        Icons.Rounded.WaterDrop,
                        contentDescription = null,
                        tint = VitalisVizColors.hydration(),
                        modifier = Modifier.size(16.dp),
                    )
                    Spacer(modifier = Modifier.width(5.dp))
                    Text(
                        "Water",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        maxLines = 1,
                    )
                }
            }
        }

        // Contextual 2×3 Porcelain Bento Grid
        AnimatedContent(
            targetState = selectedZone,
            transitionSpec = {
                (fadeIn(tween(240)) +
                    slideInVertically(
                        animationSpec = spring(
                            dampingRatio = 0.78f,
                            stiffness = Spring.StiffnessMediumLow,
                        ),
                    ) { it / 10 } +
                    scaleIn(
                        initialScale = 0.96f,
                        animationSpec = spring(
                            dampingRatio = 0.8f,
                            stiffness = Spring.StiffnessMediumLow,
                        ),
                    )) togetherWith (fadeOut(tween(130)) + scaleOut(animationSpec = tween(130), targetScale = 0.98f))
            },
            label = "contextualBento",
        ) { zone ->
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                when (zone) {
                    null -> FullBodyBentoGrid(
                        measurements = profile.measurements,
                        latest = latest,
                        previous = previous,
                        setsByZone = setsByZone,
                        totalSets = totalSets,
                        maxZoneSets = maxZoneSets,
                        isImp = isImp,
                        isDark = isDark,
                        onSelectZone = { selectedZone = it },
                        onOpenLog = onOpenLog,
                        onOpenTrends = onOpenTrends,
                        onOpenInfo = { activeInfoTopic = it },
                    )
                    BodyZone.HEAD -> HeadBentoGrid(
                        latest = latest,
                        reg = reg,
                        stats = computeZoneStats(profile.workouts, BodyZone.HEAD),
                        isImp = isImp,
                        isDark = isDark,
                        onOpenLog = onOpenLog,
                    )
                    BodyZone.CHEST -> ChestBentoGrid(
                        latest = latest,
                        reg = reg,
                        stats = computeZoneStats(profile.workouts, BodyZone.CHEST),
                        isImp = isImp,
                        isDark = isDark,
                        onOpenLog = onOpenLog,
                        onOpenScan = onOpenScan,
                    )
                    BodyZone.CORE -> CoreBentoGrid(
                        latest = latest,
                        reg = reg,
                        ageYears = profile.ageYears,
                        biologicalSex = profile.biologicalSex,
                        stats = computeZoneStats(profile.workouts, BodyZone.CORE),
                        isImp = isImp,
                        isDark = isDark,
                        onOpenLog = onOpenLog,
                        onOpenProfileSettings = onOpenSettings,
                    )
                    BodyZone.ARMS -> ArmsBentoGrid(
                        latest = latest,
                        stats = computeZoneStats(profile.workouts, BodyZone.ARMS),
                        totalSets = totalSets,
                        isImp = isImp,
                        isDark = isDark,
                        onOpenLog = onOpenLog,
                    )
                    BodyZone.LEGS -> LegsBentoGrid(
                        latest = latest,
                        reg = reg,
                        stats = computeZoneStats(profile.workouts, BodyZone.LEGS),
                        totalSets = totalSets,
                        isImp = isImp,
                        isDark = isDark,
                        onOpenLog = onOpenLog,
                        onOpenScan = onOpenScan,
                    )
                }
            }
        }

        // Compact Health Connect Sync Row
        VitalisGroupedCard {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .padding(end = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Favorite,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.tertiary,
                        modifier = Modifier.size(18.dp),
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
                        Text(
                            text = "Health Connect",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                        )
                        Text(
                            text = when (hcStatus) {
                                HealthConnectStatus.AVAILABLE -> "Sync wearables & scale"
                                HealthConnectStatus.UPDATE_REQUIRED -> "Update in Play Store"
                                HealthConnectStatus.UNAVAILABLE -> "Install to sync wearables"
                            },
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
                FilledTonalButton(
                    enabled = hcStatus == HealthConnectStatus.AVAILABLE,
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                    modifier = Modifier.height(34.dp),
                    onClick = {
                        scope.launch {
                            val granted = HealthConnectManager.getGrantedPermissions(context)
                            if (HealthConnectManager.TYPE_SLEEP.let { granted.contains(androidx.health.connect.client.permission.HealthPermission.getReadPermission(androidx.health.connect.client.records.SleepSessionRecord::class)) } &&
                                HealthConnectManager.hasAnyPermission(context)
                            ) {
                                viewModel.syncFromHealthConnect()
                            } else {
                                hcPermissionLauncher.launch(HealthConnectManager.permissions)
                            }
                        }
                    },
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Sync,
                        contentDescription = null,
                        modifier = Modifier.size(14.dp),
                    )
                    Spacer(modifier = Modifier.width(4.dp))
                    Text("Sync", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }

        Spacer(modifier = Modifier.height(6.dp))
    }

    if (showHydrationSheet) {
        QuickHydrationSheet(
            currentLiters = reg.hydrationLiters ?: 0.0,
            goalLiters = 3.0,
            isImperial = isImp,
            onAddLiters = { amountL -> viewModel.quickAddWater(amountL) },
            onDismiss = { showHydrationSheet = false },
        )
    }

    activeInfoTopic?.let { topic ->
        VitalisDetailSheet(
            title = topic.title,
            subtitle = "Reference & interpretation",
            onDismiss = { activeInfoTopic = null },
        ) {
            VitalisKeyValueRow(label = "Current", value = topic.value)
            VitalisKeyValueRow(
                label = "Reference range",
                value = topic.range,
                valueColor = MaterialTheme.colorScheme.secondary,
            )
            Spacer(modifier = Modifier.height(2.dp))
            Text(
                text = topic.explanation,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (topic.showLogAction) {
                Spacer(modifier = Modifier.height(4.dp))
                Button(
                    onClick = {
                        activeInfoTopic = null
                        onOpenLog()
                    },
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.Add,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Log Check-In", fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun FullBodyBentoGrid(
    measurements: List<BodyMeasurement>,
    latest: BodyMeasurement?,
    previous: BodyMeasurement?,
    setsByZone: Map<BodyZone, Int>,
    totalSets: Int,
    maxZoneSets: Int,
    isImp: Boolean,
    isDark: Boolean,
    onSelectZone: (BodyZone?) -> Unit,
    onOpenLog: () -> Unit,
    onOpenTrends: () -> Unit,
    onOpenInfo: (VitalInfoTopic) -> Unit,
) {
    val unitWeight = if (isImp) "lb" else "kg"
    val unitLen = if (isImp) "in" else "cm"
    val bmiCategory = latest?.let { VitalisMath.classifyBmi(it.bmi) }
    val bmiMarkerPct = latest?.let { ((it.bmi - 14.0) / (36.0 - 14.0)).toFloat().coerceIn(0.04f, 0.96f) }

    val healthyRange = latest?.let { VitalisMath.healthyWeightRangeKg(it.heightCm) }
    val rangeText = healthyRange?.let { (lo, hi) ->
        if (isImp) "%.0f–%.0f lb".format(VitalisMath.kgToLbs(lo), VitalisMath.kgToLbs(hi))
        else "%.1f–%.1f kg".format(lo, hi)
    } ?: "--"
    val weightWindowPct = if (latest != null && healthyRange != null) {
        val (minKg, maxKg) = healthyRange
        val span = (maxKg - minKg).coerceAtLeast(1.0)
        val low = minKg - span * 0.35
        val high = maxKg + span * 0.35
        ((latest.weightKg - low) / (high - low)).toFloat().coerceIn(0.04f, 0.96f)
    } else null

    val weightDeltaKg = if (latest != null && previous != null) latest.weightKg - previous.weightKg else null
    val rhr = latest?.restingHrBpm
    val whtr = if (latest?.waistCm != null && latest.heightCm > 0.0) latest.waistCm / latest.heightCm else null
    val ponderal = latest?.let {
        val hM = it.heightCm / 100.0
        if (hM > 0.0) it.weightKg / hM.pow(3) else null
    }

    // Row 1: BMI Score + Body Weight
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(
                icon = Icons.AutoMirrored.Rounded.ShowChart,
                title = "BMI Score",
                pill = bmiCategory ?: "Awaiting",
                pillPositive = bmiCategory == "Healthy Weight",
            )
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                ValueWithUnit(
                    value = latest?.let { "%.1f".format(it.bmi) } ?: "--",
                    unit = "kg/m²",
                )
                VitalisInfoLink(
                    text = "Range",
                    onClick = {
                        val currentText = latest?.let {
                            "%.1f kg/m² (${bmiCategory ?: "Unknown"})".format(it.bmi)
                        } ?: "Not logged"
                        onOpenInfo(
                            VitalInfoTopic(
                                title = "BMI Score",
                                value = currentText,
                                range = "18.5 – 24.9 kg/m²",
                                explanation = "Body Mass Index compares weight to height squared as a quick population screening tool. Because it does not separate muscle from fat, pair it with waist circumference and waist-to-height ratio (WHtR) for a fuller picture.",
                            ),
                        )
                    },
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                BmiScaleBar(markerFraction = bmiMarkerPct)
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("18.5", fontFamily = VitalisMono, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text("18.5–24.9", fontFamily = VitalisMono, fontSize = 10.sp, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.secondary)
                    Text("30+", fontFamily = VitalisMono, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(
                icon = Icons.Rounded.MonitorWeight,
                title = "Weight",
                pill = latest?.let { formatHeightShort(it.heightCm, isImp) } ?: "--",
            )
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(
                    verticalAlignment = Alignment.Bottom,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    ValueWithUnit(
                        value = fmtWt(latest?.weightKg, isImp),
                        unit = if (latest != null) unitWeight else "",
                        fontSizeSp = 24,
                    )
                }
                VitalisInfoLink(
                    text = "Range",
                    onClick = {
                        val currentText = latest?.let {
                            "${fmtWt(it.weightKg, isImp)} $unitWeight"
                        } ?: "Not logged"
                        val deltaClause = if (weightDeltaKg != null) {
                            val d = if (isImp) VitalisMath.kgToLbs(weightDeltaKg) else weightDeltaKg
                            val sign = if (weightDeltaKg >= 0) "+" else ""
                            " Your latest check-in is $sign%.1f $unitWeight vs the previous entry.".format(d)
                        } else ""
                        onOpenInfo(
                            VitalInfoTopic(
                                title = "Body Weight",
                                value = currentText,
                                range = rangeText,
                                explanation = "Healthy weight range is estimated from your height using a BMI of 18.5–24.9. Daily weight fluctuates with hydration, glycogen, and sodium, so focus on the 7–28 day rolling trend.$deltaClause",
                            ),
                        )
                    },
                )
            }
            Column(verticalArrangement = Arrangement.spacedBy(5.dp)) {
                RangeMarkerBar(markerFraction = weightWindowPct)
                val subText = if (weightDeltaKg != null) {
                    val d = if (isImp) VitalisMath.kgToLbs(weightDeltaKg) else weightDeltaKg
                    val sign = if (weightDeltaKg >= 0) "+" else ""
                    "$sign%.1f $unitWeight vs prev".format(d)
                } else {
                    "Healthy: $rangeText"
                }
                Text(
                    text = subText,
                    fontFamily = VitalisMono,
                    fontSize = 10.sp,
                    color = if (weightDeltaKg != null && weightDeltaKg <= 0) {
                        MaterialTheme.colorScheme.secondary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }

    // Row 2: Heart Rate + Waist & Core
    BentoRow {
        BentoCard(
            isDark = isDark,
            modifier = Modifier.weight(1f),
            onClick = { onSelectZone(BodyZone.CHEST) },
        ) {
            BentoHeader(
                icon = Icons.Rounded.MonitorHeart,
                title = "Heart Rate",
                pill = rhrTierLabel(rhr),
                isTertiary = true,
            )
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                ValueWithUnit(value = rhr?.toString() ?: "--", unit = "bpm")
                VitalisInfoLink(
                    text = "Details",
                    tint = MaterialTheme.colorScheme.tertiary,
                    onClick = {
                        val tier = rhrTierLabel(rhr)
                        val currentText = rhr?.let { "$it bpm ($tier)" } ?: "Not logged"
                        onOpenInfo(
                            VitalInfoTopic(
                                title = "Resting Heart Rate",
                                value = currentText,
                                range = "60 – 100 bpm (optimal 50 – 68)",
                                explanation = "Resting heart rate reflects baseline cardiovascular efficiency and autonomic recovery. Lower values often accompany aerobic conditioning, while temporary spikes can signal poor sleep, dehydration, stress, or illness.",
                            ),
                        )
                    },
                )
            }
            PulseWaveGraphic(active = rhr != null)
        }

        BentoCard(
            isDark = isDark,
            modifier = Modifier.weight(1f),
            onClick = { onSelectZone(BodyZone.CORE) },
        ) {
            BentoHeader(
                icon = Icons.Rounded.Straighten,
                title = "Waist",
                pill = "< 0.50",
                pillPositive = whtr != null && whtr < 0.5,
            )
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                ValueWithUnit(
                    value = fmtLen(latest?.waistCm, isImp),
                    unit = if (latest?.waistCm != null) unitLen else "",
                )
                VitalisInfoLink(
                    text = "Range",
                    onClick = {
                        val currentText = latest?.waistCm?.let {
                            val whtrPart = whtr?.let { r -> " · WHtR %.2f".format(r) } ?: ""
                            "${fmtLen(it, isImp)} $unitLen$whtrPart"
                        } ?: "Not logged"
                        val piPart = ponderal?.let { " Your current Ponderal Index (PI) is %.1f kg/m³.".format(it) } ?: ""
                        onOpenInfo(
                            VitalInfoTopic(
                                title = "Waist & WHtR",
                                value = currentText,
                                range = "WHtR < 0.50",
                                explanation = "Waist-to-height ratio (WHtR) tracks central fat distribution independently of muscle mass. Keeping your waist below half your height is linked to lower cardiometabolic risk.$piPart",
                            ),
                        )
                    },
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                MiniStatChip("WHtR", whtr?.let { "%.2f".format(it) } ?: "--", Modifier.weight(1f))
                MiniStatChip("PI", ponderal?.let { "%.1f".format(it) } ?: "--", Modifier.weight(1f))
            }
        }
    }

    // Row 3: Muscle Zones + BMI Trajectory
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(
                icon = Icons.Rounded.FitnessCenter,
                title = "Zones",
                pill = "$totalSets sets",
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(46.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                BodyZone.entries.forEach { zone ->
                    val count = setsByZone[zone] ?: 0
                    val barPctTarget = if (count > 0) (count.toFloat() / maxZoneSets.toFloat()).coerceIn(0.24f, 1f) else 0.18f
                    var zoneMounted by remember { mutableStateOf(false) }
                    LaunchedEffect(Unit) { zoneMounted = true }
                    val animatedBarPct by animateFloatAsState(
                        targetValue = if (zoneMounted) barPctTarget else 0.05f,
                        animationSpec = spring(
                            dampingRatio = 0.78f,
                            stiffness = Spring.StiffnessLow,
                        ),
                        label = "zoneBar_${zone.name}",
                    )
                    Column(
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxHeight()
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { onSelectZone(zone) },
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.Bottom,
                    ) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .weight(1f)
                                .clip(RoundedCornerShape(7.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f))
                                .padding(2.dp),
                            contentAlignment = Alignment.BottomCenter,
                        ) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .fillMaxHeight(animatedBarPct)
                                    .clip(RoundedCornerShape(5.dp))
                                    .background(
                                        if (count > 0) MaterialTheme.colorScheme.primary
                                        else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.55f),
                                    ),
                            )
                        }
                        Spacer(modifier = Modifier.height(3.dp))
                        Text(
                            text = zone.name.first().toString(),
                            fontSize = 9.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
            Text(
                text = "Tap zone to zoom",
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        BentoCard(
            isDark = isDark,
            modifier = Modifier.weight(1f),
            onClick = if (measurements.isEmpty()) onOpenLog else onOpenTrends,
        ) {
            BentoHeader(
                icon = Icons.AutoMirrored.Rounded.TrendingUp,
                title = "Trajectory",
                pill = "${measurements.size} logs",
            )
            if (measurements.size >= 2) {
                BmiSparklineGraphic(
                    values = measurements.takeLast(12).map { it.bmi },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "View trends",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.secondary,
                    )
                    Icon(
                        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.size(13.dp),
                    )
                }
            } else {
                Text(
                    text = if (measurements.size == 1) {
                        "Baseline BMI %.1f".format(measurements.first().bmi)
                    } else {
                        "Log check-ins to unlock trend curve"
                    },
                    fontSize = 11.sp,
                    lineHeight = 15.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                FilledTonalButton(
                    onClick = onOpenLog,
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                    modifier = Modifier.height(30.dp),
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(13.dp))
                    Spacer(modifier = Modifier.width(3.dp))
                    Text("Check-In", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }
}

@Composable
private fun HeadBentoGrid(
    latest: BodyMeasurement?,
    reg: RegionalBiometrics,
    stats: ZoneTrainingStats,
    isImp: Boolean,
    isDark: Boolean,
    onOpenLog: () -> Unit,
) {
    val unitLen = if (isImp) "in" else "cm"
    val ponderal = latest?.let {
        val hM = it.heightCm / 100.0
        if (hM > 0.0) it.weightKg / hM.pow(3) else null
    }
    val sleepPct = reg.sleepHours?.let { (it / 8.0).toFloat().coerceIn(0f, 1f) } ?: 0f

    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.Straighten, "Height", "8302-2")
            ValueWithUnit(
                value = latest?.let { formatHeightShort(it.heightCm, isImp) } ?: "--",
                unit = "",
                fontSizeSp = 23,
            )
            MiniStatChip("Ponderal", ponderal?.let { "%.1f kg/m³".format(it) } ?: "--", Modifier.fillMaxWidth())
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.CenterFocusStrong, "Neck", "Cervical")
            ValueWithUnit(
                value = fmtLen(reg.neckCm, isImp),
                unit = if (reg.neckCm != null) unitLen else "",
            )
            val pct = if (reg.neckCm != null && latest != null && latest.heightCm > 0.0) {
                "%.1f%% height".format((reg.neckCm / latest.heightCm) * 100.0)
            } else "--"
            MiniStatChip("Ratio", pct, Modifier.fillMaxWidth())
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.Bedtime, "Sleep", "Target 8h", pillPositive = (reg.sleepHours ?: 0.0) >= 7.0)
            ValueWithUnit(value = reg.sleepHours?.let { "%.1f".format(it) } ?: "--", unit = "hrs")
            LinearMetricBar(progress = sleepPct)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            val hrvPill = reg.hrvMs?.let { if (it >= 60) "Recovered" else "Moderate" } ?: "RMSSD"
            BentoHeader(Icons.Rounded.Psychology, "HRV", hrvPill, isTertiary = true, pillPositive = (reg.hrvMs ?: 0) >= 60)
            ValueWithUnit(value = reg.hrvMs?.toString() ?: "--", unit = "ms")
            Text("Parasympathetic readiness", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.FitnessCenter, "Conditioning", "${stats.sets} sets")
            ValueWithUnit(value = fmtVol(stats.volumeKg, isImp), unit = "", fontSizeSp = 21)
            Text(
                text = stats.latestExercise ?: "Neck & posture sets",
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.AutoMirrored.Rounded.ShowChart, "Recovery", "Log")
            Text(
                text = "Log height, sleep, HRV & resting pulse check-ins.",
                fontSize = 11.sp,
                lineHeight = 15.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            ActionPillButton(text = "Log Check-In", onClick = onOpenLog)
        }
    }
}

@Composable
private fun ChestBentoGrid(
    latest: BodyMeasurement?,
    reg: RegionalBiometrics,
    stats: ZoneTrainingStats,
    isImp: Boolean,
    isDark: Boolean,
    onOpenLog: () -> Unit,
    onOpenScan: () -> Unit,
) {
    val unitLen = if (isImp) "in" else "cm"
    val unitWt = if (isImp) "lb" else "kg"
    val taper = if (reg.chestCm != null && latest?.waistCm != null && latest.waistCm > 0.0) {
        "%.2f×".format(reg.chestCm / latest.waistCm)
    } else "--"
    val bf = reg.bodyFatPct ?: latest?.bodyFatPct
    val comp = if (latest != null && bf != null) {
        VitalisMath.calculateBodyComposition(latest.weightKg, latest.heightCm, bf)
    } else null
    val bpStage = if (reg.systolicBp != null && reg.diastolicBp != null) {
        when {
            reg.systolicBp < 120 && reg.diastolicBp < 80 -> "Normal"
            reg.systolicBp < 130 && reg.diastolicBp < 80 -> "Elevated"
            reg.systolicBp < 140 || reg.diastolicBp < 90 -> "Stage 1"
            else -> "Stage 2"
        }
    } else "85354-9"

    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.Straighten, "Chest", "Tape")
            ValueWithUnit(value = fmtLen(reg.chestCm, isImp), unit = if (reg.chestCm != null) unitLen else "")
            MiniStatChip("Taper", taper, Modifier.fillMaxWidth())
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.MonitorHeart, "Heart Rate", rhrTierLabel(latest?.restingHrBpm), isTertiary = true)
            ValueWithUnit(value = latest?.restingHrBpm?.toString() ?: "--", unit = "bpm")
            PulseWaveGraphic(active = latest?.restingHrBpm != null)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.FitnessCenter, "Push Load", "${stats.sets} sets")
            ValueWithUnit(value = fmtWt(stats.best1RmKg.takeIf { it > 0.0 }, isImp, 0), unit = if (stats.best1RmKg > 0.0) "$unitWt 1RM" else "", fontSizeSp = 22)
            MiniStatChip(
                label = "Vol",
                value = fmtVol(stats.volumeKg, isImp),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.MonitorWeight, "Body Fat", "Comp")
            ValueWithUnit(value = bf?.let { "%.1f".format(it) } ?: "--", unit = "%")
            MiniStatChip("Lean", comp?.let { "${fmtWt(it.leanMassKg, isImp)} $unitWt" } ?: "--", Modifier.fillMaxWidth())
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(
                Icons.Rounded.Favorite,
                "Blood Pressure",
                bpStage,
                isTertiary = true,
                pillPositive = bpStage == "Normal",
            )
            ValueWithUnit(
                value = if (reg.systolicBp != null && reg.diastolicBp != null) "${reg.systolicBp}/${reg.diastolicBp}" else "--",
                unit = "mmHg",
                fontSizeSp = 22,
            )
            ActionPillButton(text = "Log BP", onClick = onOpenLog)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.CameraAlt, "Torso Scan", "On-device")
            Text(
                text = "Capture front & side contours privately on-device.",
                fontSize = 11.sp,
                lineHeight = 15.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            TonalActionPillButton(text = "Open Scan", onClick = onOpenScan)
        }
    }
}

@Composable
private fun CoreBentoGrid(
    latest: BodyMeasurement?,
    reg: RegionalBiometrics,
    ageYears: Int?,
    biologicalSex: String?,
    stats: ZoneTrainingStats,
    isImp: Boolean,
    isDark: Boolean,
    onOpenLog: () -> Unit,
    onOpenProfileSettings: () -> Unit,
) {
    val unitLen = if (isImp) "in" else "cm"
    val unitWt = if (isImp) "lb" else "kg"
    val whtr = if (latest?.waistCm != null && latest.heightCm > 0.0) latest.waistCm / latest.heightCm else null
    val whr = if (latest?.waistCm != null && reg.hipsCm != null && reg.hipsCm > 0.0) latest.waistCm / reg.hipsCm else null
    val bf = reg.bodyFatPct ?: latest?.bodyFatPct
    val comp = if (latest != null && bf != null) {
        VitalisMath.calculateBodyComposition(latest.weightKg, latest.heightCm, bf)
    } else null
    val isMaleBool = when (biologicalSex?.lowercase()) {
        "male" -> true
        "female" -> false
        else -> null
    }
    val estBmr = if (latest != null && ageYears != null && ageYears > 0 && isMaleBool != null) {
        VitalisMath.calculateBmrMifflinStJeor(
            latest.weightKg,
            latest.heightCm,
            ageYears = ageYears,
            isMale = isMaleBool,
        )
    } else {
        null
    }

    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.Straighten, "Waistline", "8280-0")
            ValueWithUnit(value = fmtLen(latest?.waistCm, isImp), unit = if (latest?.waistCm != null) unitLen else "")
            Text("Central adiposity marker", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            val pill = whtr?.let { if (it < 0.5) "Optimal" else "Elevated" } ?: "< 0.50"
            BentoHeader(Icons.AutoMirrored.Rounded.ShowChart, "WHtR", pill, pillPositive = whtr != null && whtr < 0.5)
            ValueWithUnit(value = whtr?.let { "%.2f".format(it) } ?: "--", unit = "")
            LinearMetricBar(progress = whtr?.toFloat()?.coerceIn(0f, 1f) ?: 0f)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.MonitorWeight, "Body Fat", "Comp")
            ValueWithUnit(value = bf?.let { "%.1f".format(it) } ?: "--", unit = "%")
            MiniStatChip("Lean", comp?.let { "${fmtWt(it.leanMassKg, isImp)} $unitWt" } ?: "--", Modifier.fillMaxWidth())
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.CenterFocusStrong, "Hips & WHR", whr?.let { "%.2f".format(it) } ?: "--")
            ValueWithUnit(value = fmtLen(reg.hipsCm, isImp), unit = if (reg.hipsCm != null) unitLen else "")
            Text("Target WHR < 0.90", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.FitnessCenter, "Core & Abs", "${stats.sets} sets")
            ValueWithUnit(value = fmtVol(stats.volumeKg, isImp), unit = "", fontSizeSp = 21)
            Text(
                text = stats.latestExercise ?: "Trunk stability work",
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.AutoMirrored.Rounded.TrendingUp, "Rest Burn", "Est. BMR")
            ValueWithUnit(
                value = estBmr?.let { NumberFormat.getIntegerInstance(Locale.US).format(it) } ?: "--",
                unit = if (estBmr != null) "kcal" else "",
                fontSizeSp = 21,
            )
            if (estBmr == null && latest != null) {
                TonalActionPillButton(text = "Set age & sex", onClick = onOpenProfileSettings)
            } else {
                ActionPillButton(text = "Update Core", onClick = onOpenLog)
            }
        }
    }
}

@Composable
private fun ArmsBentoGrid(
    latest: BodyMeasurement?,
    stats: ZoneTrainingStats,
    totalSets: Int,
    isImp: Boolean,
    isDark: Boolean,
    onOpenLog: () -> Unit,
) {
    val unitWt = if (isImp) "lb" else "kg"
    val share = if (totalSets > 0) stats.sets.toFloat() / totalSets.toFloat() else 0f
    val relLoad = if (stats.best1RmKg > 0.0 && latest != null && latest.weightKg > 0.0) {
        "%.2f×".format(stats.best1RmKg / latest.weightKg)
    } else "--"

    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.FitnessCenter, "Arms & Pull", "${stats.sets} sets")
            ValueWithUnit(value = fmtVol(stats.volumeKg, isImp), unit = "", fontSizeSp = 22)
            Text("Total arms volume", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.AutoMirrored.Rounded.TrendingUp, "Peak 1RM", "Epley")
            ValueWithUnit(
                value = fmtWt(stats.best1RmKg.takeIf { it > 0.0 }, isImp, 0),
                unit = if (stats.best1RmKg > 0.0) unitWt else "",
            )
            Text("Estimated single-rep max", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.MonitorWeight, "Rel. Load", "÷ BW")
            ValueWithUnit(value = relLoad, unit = if (relLoad != "--") "BW" else "")
            Text("Strength-to-bodyweight", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.AutoMirrored.Rounded.ShowChart, "Volume Share", "${(share * 100).roundToInt()}%")
            ValueWithUnit(value = stats.sets.toString(), unit = "sets")
            LinearMetricBar(progress = share)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.Straighten, "Latest Lift", "Arms")
            Text(
                text = stats.latestExercise ?: "No arms sets logged yet",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Text("Use the Gym tab to track sets.", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.CenterFocusStrong, "Check-In", "Balance")
            Text(
                text = "Record weight & body stats alongside upper-body load.",
                fontSize = 11.sp,
                lineHeight = 15.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            ActionPillButton(text = "Log Check-In", onClick = onOpenLog)
        }
    }
}

@Composable
private fun LegsBentoGrid(
    latest: BodyMeasurement?,
    reg: RegionalBiometrics,
    stats: ZoneTrainingStats,
    totalSets: Int,
    isImp: Boolean,
    isDark: Boolean,
    onOpenLog: () -> Unit,
    onOpenScan: () -> Unit,
) {
    val unitLen = if (isImp) "in" else "cm"
    val unitWt = if (isImp) "lb" else "kg"
    val whr = if (latest?.waistCm != null && reg.hipsCm != null && reg.hipsCm > 0.0) {
        "%.2f".format(latest.waistCm / reg.hipsCm)
    } else "--"
    val stepPct = reg.dailySteps?.let { (it / 10000f).coerceIn(0f, 1f) } ?: 0f
    val share = if (totalSets > 0) stats.sets.toFloat() / totalSets.toFloat() else 0f
    val relPower = if (stats.best1RmKg > 0.0 && latest != null && latest.weightKg > 0.0) {
        "%.2f×".format(stats.best1RmKg / latest.weightKg)
    } else "--"

    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.CenterFocusStrong, "Hips & Base", "WHR $whr")
            ValueWithUnit(value = fmtLen(reg.hipsCm, isImp), unit = if (reg.hipsCm != null) unitLen else "")
            Text("Pelvic posterior base", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.AutoMirrored.Rounded.DirectionsWalk, "Steps", "Goal 10k", pillPositive = (reg.dailySteps ?: 0) >= 10000)
            ValueWithUnit(
                value = reg.dailySteps?.let { NumberFormat.getIntegerInstance().format(it) } ?: "--",
                unit = "",
                fontSizeSp = 22,
            )
            LinearMetricBar(progress = stepPct)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.FitnessCenter, "Squat/Hinge", "${stats.sets} sets")
            ValueWithUnit(
                value = fmtWt(stats.best1RmKg.takeIf { it > 0.0 }, isImp, 0),
                unit = if (stats.best1RmKg > 0.0) "$unitWt 1RM" else "",
                fontSizeSp = 22,
            )
            MiniStatChip("Vol", fmtVol(stats.volumeKg, isImp), Modifier.fillMaxWidth())
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.MonitorWeight, "Rel. Power", "÷ BW")
            ValueWithUnit(value = relPower, unit = if (relPower != "--") "BW" else "")
            Text(stats.latestExercise ?: "Lower-chain load", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
    BentoRow {
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.AutoMirrored.Rounded.ShowChart, "Leg Share", "${(share * 100).roundToInt()}%")
            ValueWithUnit(value = stats.sets.toString(), unit = "sets")
            LinearMetricBar(progress = share)
        }
        BentoCard(isDark = isDark, modifier = Modifier.weight(1f)) {
            BentoHeader(Icons.Rounded.CameraAlt, "Lower Scan", "On-device")
            Text(
                text = "Compare posture & lower-body symmetry privately.",
                fontSize = 11.sp,
                lineHeight = 15.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TonalActionPillButton(text = "Scan", onClick = onOpenScan, modifier = Modifier.weight(1f))
                ActionPillButton(text = "Log", onClick = onOpenLog, modifier = Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun BentoRow(content: @Composable RowScope.() -> Unit) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        modifier = Modifier
            .fillMaxWidth()
            .height(IntrinsicSize.Max),
        content = content,
    )
}

@Composable
private fun BentoCard(
    isDark: Boolean,
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (onClick != null && pressed) 0.965f else 1f,
        animationSpec = spring(
            dampingRatio = 0.55f,
            stiffness = Spring.StiffnessMedium,
        ),
        label = "bentoCardScale",
    )
    Surface(
        shape = RoundedCornerShape(14.dp),
        color = MaterialTheme.colorScheme.surface,
        shadowElevation = 0.dp,
        border = BorderStroke(
            1.dp,
            MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (isDark) 0.22f else 0.14f),
        ),
        modifier = modifier
            .fillMaxHeight()
            .heightIn(min = 148.dp)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            }
            .clip(RoundedCornerShape(14.dp))
            .then(
                if (onClick != null) {
                    Modifier.clickable(
                        interactionSource = interactionSource,
                        indication = ripple(),
                        onClick = onClick,
                    )
                } else Modifier,
            ),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(14.dp),
            verticalArrangement = Arrangement.SpaceBetween,
            content = content,
        )
    }
}

@Composable
private fun BentoHeader(
    icon: ImageVector,
    title: String,
    pill: String,
    isTertiary: Boolean = false,
    pillPositive: Boolean = false,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
            modifier = Modifier.weight(1f),
        ) {
            TonalIconBadge(icon = icon, isTertiary = isTertiary, sizeDp = 28)
            Text(
                text = title,
                fontSize = 12.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Spacer(modifier = Modifier.width(4.dp))
        Text(
            text = pill,
            fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = VitalisMono,
            color = if (pillPositive) {
                MaterialTheme.colorScheme.onSecondaryContainer
            } else {
                MaterialTheme.colorScheme.onSurfaceVariant
            },
            maxLines = 1,
            modifier = Modifier
                .clip(RoundedCornerShape(10.dp))
                .background(
                    if (pillPositive) MaterialTheme.colorScheme.secondaryContainer
                    else MaterialTheme.colorScheme.surfaceVariant,
                )
                .padding(horizontal = 7.dp, vertical = 3.dp),
        )
    }
}

@Composable
private fun TonalIconBadge(
    icon: ImageVector,
    isTertiary: Boolean = false,
    sizeDp: Int = 34,
) {
    Box(
        modifier = Modifier
            .size(sizeDp.dp)
            .clip(RoundedCornerShape((sizeDp * 0.36f).dp))
            .background(
                if (isTertiary) MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.72f)
                else MaterialTheme.colorScheme.surfaceVariant,
            ),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = if (isTertiary) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.secondary,
            modifier = Modifier.size((sizeDp * 0.52f).dp),
        )
    }
}

@Composable
private fun ValueWithUnit(
    value: String,
    unit: String,
    fontSizeSp: Int = 26,
) {
    Row(
        verticalAlignment = Alignment.Bottom,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(
            text = value,
            fontFamily = VitalisMono,
            fontSize = fontSizeSp.sp,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurface,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f, fill = false),
        )
        if (unit.isNotEmpty()) {
            Text(
                text = unit,
                fontSize = 11.sp,
                fontWeight = FontWeight.Medium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 3.dp),
            )
        }
    }
}

@Composable
private fun MiniStatChip(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.75f))
            .padding(horizontal = 8.dp, vertical = 5.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, fontSize = 9.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        Text(value, fontFamily = VitalisMono, fontSize = 10.sp, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onSurface, maxLines = 1)
    }
}

@Composable
private fun BmiScaleBar(markerFraction: Float?) {
    val isDark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    var mounted by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { mounted = true }
    val animatedFraction by animateFloatAsState(
        targetValue = if (mounted && markerFraction != null) markerFraction else 0.04f,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessLow),
        label = "bmiMarker",
    )
    Box(modifier = Modifier.fillMaxWidth().height(12.dp), contentAlignment = Alignment.CenterStart) {
        Row(
            modifier = Modifier.fillMaxWidth().height(7.dp),
            horizontalArrangement = Arrangement.spacedBy(3.dp),
        ) {
            Box(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(topStart = 50.dp, bottomStart = 50.dp)).background(MaterialTheme.colorScheme.surfaceVariant))
            Box(Modifier.weight(1f).fillMaxHeight().background(MaterialTheme.colorScheme.primary.copy(alpha = if (isDark) 0.65f else 0.58f)))
            Box(Modifier.weight(1f).fillMaxHeight().background(MaterialTheme.colorScheme.surfaceVariant))
            Box(Modifier.weight(1f).fillMaxHeight().clip(RoundedCornerShape(topEnd = 50.dp, bottomEnd = 50.dp)).background(MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.9f)))
        }
        if (markerFraction != null) {
            val dotColor = MaterialTheme.colorScheme.primary
            val ringColor = MaterialTheme.colorScheme.surface
            Canvas(modifier = Modifier.fillMaxSize()) {
                val cx = size.width * animatedFraction
                val cy = size.height / 2f
                drawCircle(color = ringColor, radius = 6.dp.toPx(), center = Offset(cx, cy))
                drawCircle(color = dotColor, radius = 4.2.dp.toPx(), center = Offset(cx, cy))
            }
        }
    }
}

@Composable
private fun RangeMarkerBar(markerFraction: Float?) {
    val dotColor = MaterialTheme.colorScheme.primary
    val ringColor = MaterialTheme.colorScheme.surface
    val trackColor = MaterialTheme.colorScheme.surfaceVariant
    val bandColor = MaterialTheme.colorScheme.secondaryContainer
    var mounted by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { mounted = true }
    val animatedFraction by animateFloatAsState(
        targetValue = if (mounted && markerFraction != null) markerFraction else 0.04f,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessLow),
        label = "rangeMarker",
    )
    Canvas(modifier = Modifier.fillMaxWidth().height(12.dp)) {
        val barH = 7.dp.toPx()
        val top = (size.height - barH) / 2f
        drawRoundRect(
            color = trackColor,
            topLeft = Offset(0f, top),
            size = androidx.compose.ui.geometry.Size(size.width, barH),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(barH / 2f, barH / 2f),
        )
        drawRoundRect(
            color = bandColor,
            topLeft = Offset(size.width * 0.2f, top),
            size = androidx.compose.ui.geometry.Size(size.width * 0.6f, barH),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(barH / 2f, barH / 2f),
        )
        if (markerFraction != null) {
            val cx = size.width * animatedFraction
            val cy = size.height / 2f
            drawCircle(color = ringColor, radius = 5.6.dp.toPx(), center = Offset(cx, cy))
            drawCircle(color = dotColor, radius = 3.9.dp.toPx(), center = Offset(cx, cy))
        }
    }
}

@Composable
private fun LinearMetricBar(progress: Float) {
    var mounted by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { mounted = true }
    val animatedProgress by animateFloatAsState(
        targetValue = if (mounted) progress else 0f,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessLow),
        label = "linearMetricProgress",
    )
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .height(7.dp)
            .clip(RoundedCornerShape(10.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant),
    ) {
        if (animatedProgress > 0.01f) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(animatedProgress.coerceIn(0.05f, 1f))
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.primary),
            )
        }
    }
}

@Composable
private fun PulseWaveGraphic(active: Boolean) {
    val context = LocalContext.current
    val motionEnabled = remember(context) { isAnimatorScaleEnabled(context) }
    val waveColor = if (active) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.outlineVariant
    val sweep = if (active && motionEnabled) {
        val infiniteTransition = rememberInfiniteTransition(label = "ecgSweep")
        infiniteTransition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 2200, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "ecgSweepPos",
        ).value
    } else {
        0.34f
    }
    Canvas(modifier = Modifier.fillMaxWidth().height(26.dp)) {
        val sx = size.width / 260f
        val sy = size.height / 38f
        val pts = listOf(
            2f to 24f,
            54f to 24f,
            66f to 17f,
            76f to 28f,
            88f to 6f,
            100f to 33f,
            112f to 20f,
            122f to 24f,
            172f to 24f,
            182f to 12f,
            192f to 30f,
            202f to 22f,
            212f to 24f,
            258f to 24f,
        )
        val path = Path().apply {
            moveTo(pts.first().first * sx, pts.first().second * sy)
            for (i in 1 until pts.size) {
                lineTo(pts[i].first * sx, pts[i].second * sy)
            }
        }
        drawPath(
            path = path,
            brush = Brush.horizontalGradient(
                colors = listOf(
                    waveColor.copy(alpha = 0.20f),
                    waveColor.copy(alpha = 0.92f),
                    waveColor.copy(alpha = 0.20f),
                ),
            ),
            style = Stroke(
                width = 2.1.dp.toPx(),
                cap = StrokeCap.Round,
                join = StrokeJoin.Round,
            ),
        )
        // Glowing tracer dot sweeping smoothly along the ECG waveform
        val targetX = 2f + sweep * 256f
        val segIdx = pts.indexOfLast { it.first <= targetX }.coerceIn(0, pts.lastIndex - 1)
        val p0 = pts[segIdx]
        val p1 = pts[segIdx + 1]
        val t = ((targetX - p0.first) / (p1.first - p0.first).coerceAtLeast(1f)).coerceIn(0f, 1f)
        val dotCenter = Offset(
            (p0.first + (p1.first - p0.first) * t) * sx,
            (p0.second + (p1.second - p0.second) * t) * sy,
        )
        drawCircle(
            color = waveColor.copy(alpha = if (active) 0.32f else 0.16f),
            radius = 5.8.dp.toPx(),
            center = dotCenter,
        )
        drawCircle(
            color = waveColor.copy(alpha = if (active) 1f else 0.65f),
            radius = 2.4.dp.toPx(),
            center = dotCenter,
        )
    }
}

@Composable
private fun BmiSparklineGraphic(
    values: List<Double>,
    modifier: Modifier = Modifier,
) {
    val strokeColor = MaterialTheme.colorScheme.primary
    val dotRing = MaterialTheme.colorScheme.surface
    Canvas(modifier = modifier) {
        if (values.size < 2 || size.width <= 0f || size.height <= 0f) return@Canvas
        val minV = values.minOrNull() ?: return@Canvas
        val maxV = values.maxOrNull() ?: return@Canvas
        val span = (maxV - minV).coerceAtLeast(0.4)
        val padY = 6.dp.toPx()
        val padX = 4.dp.toPx()
        val usableW = (size.width - padX * 2f).coerceAtLeast(1f)
        val usableH = (size.height - padY * 2f).coerceAtLeast(1f)

        val pts = values.mapIndexed { idx, v ->
            val x = padX + usableW * (idx.toFloat() / (values.size - 1).toFloat())
            val y = padY + usableH * (1f - ((v - minV) / span).toFloat())
            Offset(x, y)
        }
        val linePath = Path().apply {
            moveTo(pts.first().x, pts.first().y)
            for (i in 1 until pts.size) {
                val prev = pts[i - 1]
                val curr = pts[i]
                val midX = (prev.x + curr.x) / 2f
                cubicTo(midX, prev.y, midX, curr.y, curr.x, curr.y)
            }
        }
        val fillPath = Path().apply {
            addPath(linePath)
            lineTo(pts.last().x, size.height)
            lineTo(pts.first().x, size.height)
            close()
        }
        drawPath(
            path = fillPath,
            brush = Brush.verticalGradient(
                colors = listOf(strokeColor.copy(alpha = 0.25f), Color.Transparent),
            ),
        )
        drawPath(
            path = linePath,
            color = strokeColor,
            style = Stroke(width = 2.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
        pts.forEach { p ->
            drawCircle(color = dotRing, radius = 3.5.dp.toPx(), center = p)
            drawCircle(color = strokeColor, radius = 2.3.dp.toPx(), center = p)
        }
    }
}

@Composable
private fun ActionPillButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.96f else 1f,
        animationSpec = spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessMedium),
        label = "actionBtnScale",
    )
    Button(
        onClick = onClick,
        interactionSource = interactionSource,
        shape = RoundedCornerShape(10.dp),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = MaterialTheme.colorScheme.primary,
            contentColor = MaterialTheme.colorScheme.onPrimary,
        ),
        modifier = modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .heightIn(min = 36.dp)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            },
    ) {
        Text(text, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun TonalActionPillButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val interactionSource = remember { MutableInteractionSource() }
    val pressed by interactionSource.collectIsPressedAsState()
    val scale by animateFloatAsState(
        targetValue = if (pressed) 0.96f else 1f,
        animationSpec = spring(dampingRatio = 0.55f, stiffness = Spring.StiffnessMedium),
        label = "tonalBtnScale",
    )
    FilledTonalButton(
        onClick = onClick,
        interactionSource = interactionSource,
        shape = RoundedCornerShape(10.dp),
        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
        modifier = modifier
            .fillMaxWidth()
            .minimumInteractiveComponentSize()
            .heightIn(min = 36.dp)
            .graphicsLayer {
                scaleX = scale
                scaleY = scale
            },
    ) {
        Text(text, fontSize = 11.sp, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

private fun computeZoneStats(workouts: List<WorkoutSetEntry>, zone: BodyZone): ZoneTrainingStats {
    val list = workouts.filter { it.zone == zone }
    var sets = 0
    var vol = 0.0
    var best1Rm = 0.0
    for (w in list) {
        sets += w.sets
        vol += w.weightKg * w.reps * w.sets
        val est = VitalisMath.estimateOneRepMaxKg(w.weightKg, w.reps)
        if (est > best1Rm) best1Rm = est
    }
    return ZoneTrainingStats(
        sets = sets,
        volumeKg = vol,
        best1RmKg = best1Rm,
        latestExercise = list.lastOrNull()?.exercise,
    )
}

private fun fmtLen(cm: Double?, isImp: Boolean): String {
    if (cm == null || cm <= 0.0) return "--"
    return if (isImp) "%.1f".format(VitalisMath.cmToInches(cm)) else "%.1f".format(cm)
}

private fun fmtWt(kg: Double?, isImp: Boolean, decimals: Int = 1): String {
    if (kg == null || kg <= 0.0) return "--"
    val v = if (isImp) VitalisMath.kgToLbs(kg) else kg
    return "%.${decimals}f".format(v)
}

private fun fmtVol(volKg: Double, isImp: Boolean): String {
    if (volKg <= 0.0) return "--"
    val v = if (isImp) VitalisMath.kgToLbs(volKg) else volKg
    val u = if (isImp) "lb" else "kg"
    return "${NumberFormat.getIntegerInstance().format(v.roundToInt())} $u"
}

private fun formatHeightShort(heightCm: Double, isImp: Boolean): String = if (isImp) {
    val (ft, inch) = VitalisMath.cmToFeetInches(heightCm)
    "$ft' $inch\""
} else {
    "%.0f cm".format(heightCm)
}

private fun rhrTierLabel(rhr: Int?): String = when {
    rhr == null -> "Not logged"
    rhr < 55 -> "Athletic"
    rhr <= 68 -> "Optimal"
    rhr <= 82 -> "Normal"
    else -> "Elevated"
}
