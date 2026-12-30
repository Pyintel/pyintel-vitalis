package cc.pyintel.vitalis.ui.screens

import android.content.Intent
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.TrendingDown
import androidx.compose.material.icons.automirrored.rounded.TrendingUp
import androidx.compose.material.icons.rounded.Bedtime
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.DirectionsWalk
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.MonitorHeart
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.SyncProblem
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.CyclePlanConfig
import cc.pyintel.vitalis.domain.PlanHelper
import cc.pyintel.vitalis.domain.RegionalBiometricsEntry
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.GradientProgressBar
import cc.pyintel.vitalis.ui.components.IsoDatePickerField
import cc.pyintel.vitalis.ui.components.RangeComparisonBar
import cc.pyintel.vitalis.ui.components.SleepRhythmBars
import cc.pyintel.vitalis.ui.components.VitalisDetailSheet
import cc.pyintel.vitalis.ui.components.VitalisGroupedCard
import cc.pyintel.vitalis.ui.components.VitalisHairlineDivider
import cc.pyintel.vitalis.ui.components.VitalisInfoLink
import cc.pyintel.vitalis.ui.components.VitalisVizColors
import cc.pyintel.vitalis.ui.components.WeekCalendarStrip
import cc.pyintel.vitalis.ui.components.VitalisKeyValueRow
import cc.pyintel.vitalis.ui.components.VitalisSummaryRow
import cc.pyintel.vitalis.ui.components.formatSignedUs
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.parseDecimalUs
import cc.pyintel.vitalis.ui.theme.VitalisMono
import java.time.LocalDate
import java.time.ZoneId
import kotlin.math.abs
import kotlin.math.sign

private enum class TrendMetric(val label: String, val usesWarmAccent: Boolean = false) {
    WEIGHT("Weight"),
    BMI("BMI"),
    WAIST("Waist"),
    HR("Resting HR", usesWarmAccent = true),
    BODY_FAT("Body Fat"),
    SYSTOLIC_BP("Systolic BP", usesWarmAccent = true),
    DIASTOLIC_BP("Diastolic BP", usesWarmAccent = true),
    SPO2("SpO₂"),
    RESPIRATION("Resp. Rate"),
    HRV("HRV"),
    SLEEP("Sleep"),
    HYDRATION("Hydration"),
    STEPS("Steps"),
}

private enum class TrendTimeframe(val label: String) {
    M1("1M"),
    M3("3M"),
    YTD("YTD"),
    Y1("1Y"),
    ALL("ALL"),
}

private enum class RegionalHistoryFilter(val label: String) {
    ALL("All"),
    CARDIO("Cardio / BP"),
    RECOVERY("Recovery"),
    TAPE("Tape"),
}

private enum class TrendsSheet {
    VELOCITY,
    CYCLE,
    PARTIAL_SYNC,
    BP,
    SLEEP,
    REGIONAL_HISTORY,
    ALL_CHECKINS,
}

private fun buildSmoothPath(points: List<Offset>): Path {
    val path = Path()
    if (points.isEmpty()) return path
    path.moveTo(points.first().x, points.first().y)
    if (points.size == 1) return path
    for (i in 0 until points.lastIndex) {
        val p0 = points[i]
        val p1 = points[i + 1]
        val ctrlX = (p0.x + p1.x) / 2f
        path.cubicTo(ctrlX, p0.y, ctrlX, p1.y, p1.x, p1.y)
    }
    return path
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TrendsScreen(
    viewModel: VitalisViewModel,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val profile by viewModel.profile.collectAsState()
    val context = LocalContext.current
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    val wtUnit = if (isImp) "lb" else "kg"
    val lenUnit = if (isImp) "in" else "cm"

    var metric by remember { mutableStateOf(TrendMetric.WEIGHT) }
    var timeframe by remember { mutableStateOf(TrendTimeframe.ALL) }
    var smoothWindow by remember { mutableIntStateOf(7) }
    var regionalFilter by remember { mutableStateOf(RegionalHistoryFilter.ALL) }
    var selectedIdx by remember(metric, timeframe, smoothWindow) { mutableStateOf<Int?>(null) }
    var activeSheet by remember { mutableStateOf<TrendsSheet?>(null) }
    var pendingDelete by remember { mutableStateOf<BodyMeasurement?>(null) }
    var editingEntry by remember { mutableStateOf<BodyMeasurement?>(null) }

    val cutoffMs = remember(timeframe) {
        if (timeframe == TrendTimeframe.ALL) return@remember Long.MIN_VALUE
        val today = LocalDate.now()
        val cutoffDate = when (timeframe) {
            TrendTimeframe.M1 -> today.minusMonths(1)
            TrendTimeframe.M3 -> today.minusMonths(3)
            TrendTimeframe.YTD -> LocalDate.of(today.year, 1, 1)
            TrendTimeframe.Y1 -> today.minusYears(1)
            TrendTimeframe.ALL -> today
        }
        cutoffDate.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
    }

    val filteredMeasurements = remember(profile.measurements, cutoffMs) {
        if (cutoffMs == Long.MIN_VALUE) profile.measurements
        else profile.measurements.filter { (VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L) >= cutoffMs }
    }

    val filteredRegionalForChart = remember(profile.regionalHistory, cutoffMs) {
        if (cutoffMs == Long.MIN_VALUE) profile.regionalHistory
        else profile.regionalHistory.filter { (VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L) >= cutoffMs }
    }

    val points = remember(filteredMeasurements, filteredRegionalForChart, metric, isImp) {
        when (metric) {
            TrendMetric.WEIGHT, TrendMetric.BMI, TrendMetric.WAIST, TrendMetric.HR, TrendMetric.BODY_FAT -> {
                filteredMeasurements.mapNotNull { m ->
                    val v = when (metric) {
                        TrendMetric.WEIGHT -> if (isImp) VitalisMath.kgToLbs(m.weightKg) else m.weightKg
                        TrendMetric.BMI -> m.bmi
                        TrendMetric.WAIST -> m.waistCm?.let { if (isImp) VitalisMath.cmToInches(it) else it }
                        TrendMetric.HR -> m.restingHrBpm?.toDouble()
                        TrendMetric.BODY_FAT -> m.bodyFatPct
                        else -> null
                    }
                    if (v != null) m.recordedAt to v else null
                }
            }
            else -> {
                filteredRegionalForChart.mapNotNull { entry ->
                    val r = entry.values
                    val v = when (metric) {
                        TrendMetric.SYSTOLIC_BP -> r.systolicBp?.toDouble()
                        TrendMetric.DIASTOLIC_BP -> r.diastolicBp?.toDouble()
                        TrendMetric.SPO2 -> r.spo2Pct
                        TrendMetric.RESPIRATION -> r.respirationBpm
                        TrendMetric.HRV -> r.hrvMs?.toDouble()
                        TrendMetric.SLEEP -> r.sleepHours
                        TrendMetric.HYDRATION -> r.hydrationLiters?.let { if (isImp) it * 33.814 else it }
                        TrendMetric.STEPS -> r.dailySteps?.toDouble()
                        else -> null
                    }
                    if (v != null) entry.recordedAt to v else null
                }
            }
        }
    }

    val trend = remember(points, smoothWindow) {
        VitalisMath.computeRollingTrend(points, if (smoothWindow > 0) smoothWindow else 1)
    }

    val unit = when (metric) {
        TrendMetric.WEIGHT -> wtUnit
        TrendMetric.WAIST -> lenUnit
        TrendMetric.HR -> "bpm"
        TrendMetric.BODY_FAT, TrendMetric.SPO2 -> "%"
        TrendMetric.SYSTOLIC_BP, TrendMetric.DIASTOLIC_BP -> "mmHg"
        TrendMetric.RESPIRATION -> "br/m"
        TrendMetric.HRV -> "ms"
        TrendMetric.SLEEP -> "hrs"
        TrendMetric.HYDRATION -> if (isImp) "oz" else "L"
        TrendMetric.STEPS -> "steps"
        TrendMetric.BMI -> ""
    }

    val etaWeeks = remember(profile.targetWeightKg, profile.measurements, trend.weeklySlope, metric, isImp) {
        val targetKg = profile.targetWeightKg ?: return@remember null
        val latest = profile.measurements.lastOrNull() ?: return@remember null
        val slope = trend.weeklySlope ?: return@remember null
        if (metric != TrendMetric.WEIGHT || abs(slope) < 0.05) return@remember null
        val curr = if (isImp) VitalisMath.kgToLbs(latest.weightKg) else latest.weightKg
        val tgt = if (isImp) VitalisMath.kgToLbs(targetKg) else targetKg
        val rem = tgt - curr
        if (rem == 0.0) 0.0 else if (sign(rem) == sign(slope)) abs(rem) / abs(slope) else null
    }

    val reversedMeasurements = remember(profile.measurements) {
        profile.measurements.sortedWith(
            compareByDescending<BodyMeasurement> { VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L }
                .thenByDescending { it.recordedAt },
        )
    }

    val filteredRegionalHistory = remember(profile.regionalHistory, regionalFilter) {
        profile.regionalHistory
            .filter { entry ->
                val v = entry.values
                when (regionalFilter) {
                    RegionalHistoryFilter.ALL -> true
                    RegionalHistoryFilter.CARDIO -> v.systolicBp != null || v.diastolicBp != null || v.spo2Pct != null || v.respirationBpm != null
                    RegionalHistoryFilter.RECOVERY -> v.sleepHours != null || v.hrvMs != null || v.hydrationLiters != null || v.dailySteps != null
                    RegionalHistoryFilter.TAPE -> listOfNotNull(
                        v.neckCm, v.chestCm, v.chestBreadthCm, v.shoulderCm,
                        v.hipsCm, v.bicepRightCm, v.bicepLeftCm, v.forearmCm,
                        v.thighCm, v.calfCm, v.bodyFatPct, v.gripStrengthKg,
                    ).isNotEmpty()
                }
            }
            .sortedWith(
                compareByDescending<RegionalBiometricsEntry> { VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L }
                    .thenByDescending { it.recordedAt },
            )
    }

    val weeklySleep = remember(profile.regionalHistory) {
        VitalisMath.computeWeeklySleepReport(profile.regionalHistory)
    }

    val bpSummary = remember(profile.regionalHistory) {
        VitalisMath.computeBpSummary(profile.regionalHistory)
    }

    val sleepCorrelation = remember(profile.regionalHistory, profile.measurements) {
        VitalisMath.computeSleepVitalsCorrelation(profile.regionalHistory, profile.measurements)
    }

    val cyclePlan = profile.cyclePlan
    val cycleStatus = remember(cyclePlan) {
        cyclePlan?.let { PlanHelper.getCyclePhaseStatus(it) }
    }
    val rollingWeightTrend = remember(profile.measurements, cyclePlan) {
        if (cyclePlan != null) {
            PlanHelper.getRollingWeightTrend(
                measurements = profile.measurements,
                days = 7,
                targetMinPct = cyclePlan.targetWeeklyLossPctMin,
                targetMaxPct = cyclePlan.targetWeeklyLossPctMax,
            )
        } else {
            null
        }
    }
    val partialSync = remember(profile.regional) {
        PlanHelper.detectPartialHealthConnectSync(profile.regional)
    }

    fun shareDoctorSummary() {
        val latestM = profile.measurements.lastOrNull()
        val wtStr = latestM?.let {
            if (isImp) "${VitalisMath.kgToLbs(it.weightKg).formatUs(1)} lb" else "${it.weightKg.formatUs(1)} kg"
        } ?: "--"
        val flagged = profile.labReports
            .flatMap { it.markers }
            .filter { it.flag == "low" || it.flag == "high" }
            .distinctBy { it.canonicalKey }
        val text = buildString {
            appendLine("PyIntel Vitalis — Health Summary (${LocalDate.now()})")
            appendLine()
            appendLine("Body: Weight $wtStr · BMI ${latestM?.bmi?.formatUs(1) ?: "--"} · Resting HR ${latestM?.restingHrBpm ?: "--"} bpm")
            if (bpSummary != null) {
                appendLine("Blood Pressure (${bpSummary.totalReadings} readings): Avg ${bpSummary.avgSystolic}/${bpSummary.avgDiastolic} mmHg (${bpSummary.category})")
                if (bpSummary.morningAvgSystolic != null && bpSummary.morningAvgDiastolic != null) {
                    appendLine("  • Morning (4–12h): ${bpSummary.morningAvgSystolic}/${bpSummary.morningAvgDiastolic} mmHg (n=${bpSummary.morningCount})")
                }
                if (bpSummary.eveningAvgSystolic != null && bpSummary.eveningAvgDiastolic != null) {
                    appendLine("  • Evening (17–24h): ${bpSummary.eveningAvgSystolic}/${bpSummary.eveningAvgDiastolic} mmHg (n=${bpSummary.eveningCount})")
                }
            }
            if (weeklySleep.nightsLogged > 0) {
                val debt = if (weeklySleep.deficitHours > 0) "-${weeklySleep.deficitHours.formatUs(1)}h debt" else "+${abs(weeklySleep.deficitHours).formatUs(1)}h surplus"
                appendLine("Weekly Sleep (${weeklySleep.nightsLogged}/7 nights): Avg ${weeklySleep.avgHours?.formatUs(1) ?: "--"}h · $debt")
            }
            if (flagged.isNotEmpty()) {
                appendLine("Flagged Lab Markers:")
                flagged.take(10).forEach { m ->
                    appendLine("  • ${m.name}: ${m.valueText ?: m.value?.toString() ?: "--"} ${m.unit} (${m.flag.uppercase()})")
                }
            }
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_SUBJECT, "Vitalis Health Summary (${LocalDate.now()})")
            putExtra(Intent.EXTRA_TEXT, text)
        }
        context.startActivity(Intent.createChooser(intent, "Share Doctor Summary"))
    }

    val cardBorder = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.25f))
    val valueDigits = if (metric == TrendMetric.STEPS) 0 else 1
    val slopeDigits = if (metric == TrendMetric.STEPS) 0 else 2
    val hasSleepInsight = metric == TrendMetric.SLEEP || weeklySleep.nightsLogged > 0
    val hasRegionalInsight = profile.regionalHistory.isNotEmpty()
    val hasAnyInsight = bpSummary != null || hasSleepInsight || hasRegionalInsight

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 16.dp,
            end = 16.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // 0. 7-Day Rolling Strip + Reference-Style Bento Overview
        item {
            val today = remember { LocalDate.now() }
            val loggedDates = remember(profile.measurements, profile.regionalHistory) {
                buildSet {
                    profile.measurements.forEach { m ->
                        runCatching { LocalDate.parse(m.recordedAt.take(10)) }.getOrNull()?.let(::add)
                    }
                    profile.regionalHistory.forEach { r ->
                        runCatching { LocalDate.parse(r.recordedAt.take(10)) }.getOrNull()?.let(::add)
                    }
                }
            }
            var selectedDay by remember { mutableStateOf(today) }
            val selectedDayIso = selectedDay.toString()
            val isTodaySelected = selectedDay == today
            val dayLabel = if (isTodaySelected) {
                "Today"
            } else {
                "${selectedDay.month.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.US)} ${selectedDay.dayOfMonth}"
            }

            val dayRegional = remember(profile.regionalHistory, selectedDayIso) {
                profile.regionalHistory.filter { it.recordedAt.startsWith(selectedDayIso) }
            }
            val dayMeasurements = remember(profile.measurements, selectedDayIso) {
                profile.measurements.filter { it.recordedAt.startsWith(selectedDayIso) }
            }

            val stepGoal = cycleStatus?.stepTargetMin?.toDouble() ?: 10000.0
            val currentSteps = dayRegional.lastOrNull { it.values.dailySteps != null }?.values?.dailySteps?.toDouble()
                ?: if (isTodaySelected) profile.regional.dailySteps?.toDouble() else null
            val displaySteps = currentSteps ?: 0.0

            val recentSleepHours = remember(profile.regionalHistory, selectedDayIso) {
                profile.regionalHistory
                    .filter { it.recordedAt.take(10) <= selectedDayIso }
                    .sortedBy { it.recordedAt }
                    .mapNotNull { it.values.sleepHours }
                    .takeLast(8)
            }
            val selectedDaySleep = dayRegional.lastOrNull { it.values.sleepHours != null }?.values?.sleepHours
                ?: if (isTodaySelected) profile.regional.sleepHours else null

            val selectedDayHr = dayMeasurements.lastOrNull { it.restingHrBpm != null }?.restingHrBpm?.toDouble()
                ?: if (isTodaySelected) profile.measurements.lastOrNull()?.restingHrBpm?.toDouble() else null

            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                WeekCalendarStrip(
                    selectedDate = selectedDay,
                    onSelectDate = { selectedDay = it },
                    loggedDates = loggedDates,
                )

                // Full-width Daily Steps / Goal bar
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surface,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(14.dp))
                        .clickable { metric = TrendMetric.STEPS },
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column {
                                Text(
                                    "Daily Steps · $dayLabel",
                                    fontSize = 13.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                Text(
                                    if (currentSteps != null) "${currentSteps.toInt()} / ${stepGoal.toInt()}" else "No log · Goal ${stepGoal.toInt()}",
                                    fontFamily = VitalisMono,
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Text(
                                "${((displaySteps / stepGoal.coerceAtLeast(1.0)) * 100).toInt().coerceIn(0, 999)}%",
                                fontFamily = VitalisMono,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        GradientProgressBar(
                            progress = (displaySteps / stepGoal.coerceAtLeast(1.0)).toFloat(),
                            height = 10.dp,
                            startColor = VitalisVizColors.calories(),
                            endColor = MaterialTheme.colorScheme.primary,
                            thumbIcon = Icons.Rounded.DirectionsWalk,
                        )
                    }
                }

                // 2-Column Bento: Sleep Rhythm + Heart Rate Range
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .clickable { metric = TrendMetric.SLEEP },
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                "Sleep",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                selectedDaySleep?.let {
                                    val h = it.toInt()
                                    val m = ((it - h) * 60).toInt()
                                    "${h}h ${m}m"
                                } ?: "--",
                                fontFamily = VitalisMono,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                            SleepRhythmBars(
                                hours = recentSleepHours,
                                barColor = VitalisVizColors.sleep(),
                            )
                        }
                    }

                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(14.dp))
                            .clickable { metric = TrendMetric.HR },
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(
                                "Heart Rate",
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Medium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                selectedDayHr?.let { "${it.toInt()} bpm" } ?: "--",
                                fontFamily = VitalisMono,
                                fontSize = 18.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                            RangeComparisonBar(
                                current = selectedDayHr ?: 0.0,
                                minVal = 40.0,
                                maxVal = 120.0,
                                accentColor = VitalisVizColors.heart(),
                                labelLeft = selectedDayHr?.let { "${it.toInt()}" } ?: "--",
                                labelRight = "40–120",
                            )
                        }
                    }
                }
            }
        }

        // 1. Compact Header + Metric Pill Strip + Frameless Hero Metric Block
        item {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Trends",
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = MaterialTheme.colorScheme.surface,
                        border = cardBorder,
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .clickable(onClick = ::shareDoctorSummary),
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Icon(
                                Icons.Rounded.Share,
                                contentDescription = "Share doctor summary",
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(14.dp),
                            )
                            Text(
                                "Summary",
                                fontSize = 11.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                }

                // Scrollable metric pill strip (all 13 TrendMetric options)
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    TrendMetric.entries.forEach { m ->
                        val active = metric == m
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surface,
                            border = if (active) null else cardBorder,
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { metric = m },
                        ) {
                            Text(
                                text = m.label,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            )
                        }
                    }
                }

                // Frameless Hero Metric Block (Robinhood / Apple Health style)
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 2.dp, vertical = 2.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val latestVal = trend.series.lastOrNull()?.smoothed
                    val slope = trend.weeklySlope
                    val deltaColor = when {
                        slope == null -> MaterialTheme.colorScheme.onSurfaceVariant
                        slope < 0 -> MaterialTheme.colorScheme.secondary
                        slope > 0 -> MaterialTheme.colorScheme.tertiary
                        else -> MaterialTheme.colorScheme.onSurfaceVariant
                    }

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Row(
                            modifier = Modifier.align(Alignment.CenterVertically),
                            verticalAlignment = Alignment.Bottom,
                            horizontalArrangement = Arrangement.spacedBy(5.dp),
                        ) {
                            Text(
                                text = latestVal?.formatUs(valueDigits) ?: "--",
                                fontFamily = VitalisMono,
                                fontSize = 34.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = (-0.8).sp,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                            )
                            if (unit.isNotEmpty() && latestVal != null) {
                                Text(
                                    text = unit,
                                    fontFamily = VitalisMono,
                                    fontSize = 15.sp,
                                    fontWeight = FontWeight.Medium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(bottom = 5.dp),
                                )
                            }
                        }

                        if (slope != null) {
                            Surface(
                                modifier = Modifier.align(Alignment.CenterVertically),
                                shape = RoundedCornerShape(10.dp),
                                color = deltaColor.copy(alpha = 0.14f),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    if (slope < 0) {
                                        Icon(
                                            Icons.AutoMirrored.Rounded.TrendingDown,
                                            contentDescription = null,
                                            tint = deltaColor,
                                            modifier = Modifier.size(13.dp),
                                        )
                                    } else if (slope > 0) {
                                        Icon(
                                            Icons.AutoMirrored.Rounded.TrendingUp,
                                            contentDescription = null,
                                            tint = deltaColor,
                                            modifier = Modifier.size(13.dp),
                                        )
                                    }
                                    Text(
                                        text = "${slope.formatSignedUs(slopeDigits)}${if (unit.isNotEmpty()) " $unit" else ""}/wk",
                                        fontFamily = VitalisMono,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = deltaColor,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }

                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        VitalisInfoLink(
                            text = "${if (smoothWindow > 0) "${smoothWindow}d avg" else "Raw"} · Velocity",
                            onClick = { activeSheet = TrendsSheet.VELOCITY },
                        )
                        if (cyclePlan != null && cycleStatus != null && rollingWeightTrend != null) {
                            VitalisInfoLink(
                                text = "Cycle D${cycleStatus.currentDay}/${cycleStatus.totalDays} · W${cycleStatus.currentWeek}",
                                onClick = { activeSheet = TrendsSheet.CYCLE },
                            )
                        }
                        if (partialSync.isPartial) {
                            VitalisInfoLink(
                                text = "Partial sync · Why?",
                                tint = MaterialTheme.colorScheme.tertiary,
                                onClick = { activeSheet = TrendsSheet.PARTIAL_SYNC },
                            )
                        }
                    }
                }
            }
        }

        // 2. Frameless Chart (matches screen background, Robinhood / Apple Stocks style)
        item {
            val lineColor = if (metric.usesWarmAccent) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary
            val rawColor = lineColor.copy(alpha = 0.42f)
            val gridColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)
            val surfaceColor = MaterialTheme.colorScheme.background
            val refColor = MaterialTheme.colorScheme.secondary.copy(alpha = 0.55f)

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 4.dp, bottom = 2.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                    if (trend.series.isEmpty()) {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(210.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.35f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    "No ${metric.label.lowercase()} history in this range",
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                Text(
                                    "Log a check-in or sync Health Connect to chart trends.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    } else {
                        val allVals = remember(trend.series, metric) {
                            val base = trend.series.flatMap { listOf(it.raw, it.smoothed) }
                            if (metric == TrendMetric.BMI) base + listOf(18.5, 24.9) else base
                        }
                        val rawMin = remember(allVals) { allVals.minOrNull() ?: 0.0 }
                        val rawMax = remember(allVals) { allVals.maxOrNull() ?: 1.0 }
                        val pad = ((rawMax - rawMin).coerceAtLeast(1.0)) * 0.1
                        val minV = (rawMin - pad).coerceAtLeast(0.0)
                        val maxV = rawMax + pad
                        val span = (maxV - minV).coerceAtLeast(1.0)
                        val midV = minV + span / 2.0

                        val epochOffsets = remember(trend.series) {
                            val parsed = trend.series.map { VitalisMath.parseEpochMillisOrNull(it.date) }
                            if (parsed.all { it != null }) {
                                val first = parsed.first()!!
                                parsed.map { (it!! - first).toFloat() }
                            } else {
                                trend.series.indices.map { it.toFloat() }
                            }
                        }
                        val maxOffset = (epochOffsets.lastOrNull() ?: 0f).coerceAtLeast(1f)
                        val startLabel = VitalisMath.formatDateTimeLabel(trend.series.first().date)
                        val endLabel = VitalisMath.formatDateTimeLabel(trend.series.last().date)
                        val activePoint = selectedIdx?.let { trend.series.getOrNull(it) }

                        // Interactive scrubbing tooltip & legend row
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Box(modifier = Modifier.size(7.dp).clip(CircleShape).background(rawColor))
                                    Text(
                                        "Raw${if (unit.isNotEmpty()) " ($unit)" else ""}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (smoothWindow > 0 && trend.series.size >= 2) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .width(12.dp)
                                                .height(2.5.dp)
                                                .clip(RoundedCornerShape(10.dp))
                                                .background(lineColor),
                                        )
                                        Text(
                                            "${smoothWindow}d avg",
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }

                            if (activePoint != null) {
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = MaterialTheme.colorScheme.onSurface,
                                ) {
                                    Text(
                                        text = "${VitalisMath.formatDateTimeLabel(activePoint.date)} · ${activePoint.raw.formatUs(valueDigits)} $unit".trim(),
                                        fontFamily = VitalisMono,
                                        fontSize = 10.sp,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MaterialTheme.colorScheme.surface,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    )
                                }
                            } else {
                                Text(
                                    text = "Tap chart to inspect",
                                    fontSize = 10.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.65f),
                                )
                            }
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(220.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(
                                modifier = Modifier
                                    .width(46.dp)
                                    .height(220.dp)
                                    .padding(vertical = 4.dp),
                                verticalArrangement = Arrangement.SpaceBetween,
                                horizontalAlignment = Alignment.End,
                            ) {
                                Text(maxV.formatUs(valueDigits), fontFamily = VitalisMono, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                                Text(midV.formatUs(valueDigits), fontFamily = VitalisMono, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                                Text(minV.formatUs(valueDigits), fontFamily = VitalisMono, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Canvas(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(220.dp)
                                    .padding(vertical = 8.dp, horizontal = 4.dp)
                                    .pointerInput(trend.series, epochOffsets, maxOffset) {
                                        detectTapGestures { pos ->
                                            if (trend.series.size == 1) {
                                                selectedIdx = 0
                                            } else {
                                                val frac = (pos.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                                                selectedIdx = epochOffsets.indices.minByOrNull { idx ->
                                                    abs((epochOffsets[idx] / maxOffset) - frac)
                                                }
                                            }
                                        }
                                    }
                                    .pointerInput(trend.series, epochOffsets, maxOffset) {
                                        detectHorizontalDragGestures(
                                            onDragEnd = {},
                                            onDragCancel = {},
                                            onHorizontalDrag = { change, _ ->
                                                if (trend.series.size > 1) {
                                                    val frac = (change.position.x / size.width.coerceAtLeast(1)).coerceIn(0f, 1f)
                                                    selectedIdx = epochOffsets.indices.minByOrNull { idx ->
                                                        abs((epochOffsets[idx] / maxOffset) - frac)
                                                    }
                                                }
                                            },
                                        )
                                    },
                            ) {
                                val dashEffect = PathEffect.dashPathEffect(floatArrayOf(10f, 10f), 0f)
                                for (g in 0..2) {
                                    val y = size.height * (g / 2f)
                                    drawLine(
                                        color = gridColor,
                                        start = Offset(0f, y),
                                        end = Offset(size.width, y),
                                        strokeWidth = 1.5f,
                                        pathEffect = dashEffect,
                                    )
                                }

                                // Healthy BMI reference bounds (18.5 & 24.9)
                                if (metric == TrendMetric.BMI) {
                                    listOf(18.5, 24.9).forEach { bound ->
                                        val yRef = size.height - (((bound - minV) / span).toFloat() * size.height)
                                        if (yRef in 0f..size.height) {
                                            drawLine(
                                                color = refColor,
                                                start = Offset(0f, yRef),
                                                end = Offset(size.width, yRef),
                                                strokeWidth = 2f,
                                                pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 8f), 0f),
                                            )
                                        }
                                    }
                                }

                                val rawPoints = mutableListOf<Offset>()
                                val smoothPoints = mutableListOf<Offset>()
                                trend.series.forEachIndexed { idx, pt ->
                                    val x = if (trend.series.size > 1) {
                                        (epochOffsets[idx] / maxOffset) * size.width
                                    } else {
                                        size.width / 2f
                                    }
                                    val yRaw = size.height - (((pt.raw - minV) / span).toFloat() * size.height)
                                    val ySmooth = size.height - (((pt.smoothed - minV) / span).toFloat() * size.height)
                                    rawPoints.add(Offset(x, yRaw))
                                    smoothPoints.add(Offset(x, ySmooth))
                                }

                                val showSmoothed = smoothWindow > 0 && rawPoints.size >= 2
                                val fillSource = if (showSmoothed) smoothPoints else rawPoints
                                val smoothLinePath = buildSmoothPath(smoothPoints)
                                val rawLinePath = buildSmoothPath(rawPoints)

                                // Vertical gradient fill beneath the smooth curve
                                if (fillSource.size >= 2) {
                                    val fillPath = buildSmoothPath(fillSource).apply {
                                        lineTo(fillSource.last().x, size.height)
                                        lineTo(fillSource.first().x, size.height)
                                        close()
                                    }
                                    drawPath(
                                        path = fillPath,
                                        brush = Brush.verticalGradient(
                                            colors = listOf(
                                                lineColor.copy(alpha = 0.28f),
                                                lineColor.copy(alpha = 0.01f),
                                            ),
                                            startY = 0f,
                                            endY = size.height,
                                        ),
                                    )
                                }

                                if (rawPoints.size >= 2) {
                                    drawPath(
                                        path = rawLinePath,
                                        color = if (showSmoothed) rawColor else lineColor,
                                        style = Stroke(
                                            width = if (showSmoothed) 3f else 5.5f,
                                            cap = StrokeCap.Round,
                                            join = StrokeJoin.Round,
                                        ),
                                    )
                                    if (showSmoothed) {
                                        drawPath(
                                            path = smoothLinePath,
                                            color = lineColor,
                                            style = Stroke(
                                                width = 6f,
                                                cap = StrokeCap.Round,
                                                join = StrokeJoin.Round,
                                            ),
                                        )
                                    }
                                }

                                // Vertical crosshair when a point is selected
                                selectedIdx?.let { idx ->
                                    rawPoints.getOrNull(idx)?.let { p ->
                                        drawLine(
                                            color = lineColor.copy(alpha = 0.55f),
                                            start = Offset(p.x, 0f),
                                            end = Offset(p.x, size.height),
                                            strokeWidth = 2f,
                                            pathEffect = dashEffect,
                                        )
                                    }
                                }

                                // Dual-ring crisp data points
                                rawPoints.forEachIndexed { idx, p ->
                                    val isSelected = idx == selectedIdx
                                    val outerR = if (isSelected) 11f else 7.5f
                                    val innerR = if (isSelected) 6.5f else 4.5f
                                    drawCircle(surfaceColor, radius = outerR, center = p)
                                    drawCircle(lineColor, radius = innerR, center = p)
                                }
                            }
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 54.dp, end = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(startLabel, fontFamily = VitalisMono, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (endLabel != startLabel) {
                                Text(endLabel, fontFamily = VitalisMono, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }

                    VitalisHairlineDivider()

                    // Clean bottom timeframe selector strip (1M · 3M · YTD · 1Y · ALL)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        TrendTimeframe.entries.forEach { tf ->
                            val active = timeframe == tf
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (active) MaterialTheme.colorScheme.primaryContainer else Color.Transparent,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable { timeframe = tf },
                            ) {
                                Text(
                                    text = tf.label,
                                    fontFamily = VitalisMono,
                                    fontSize = 11.sp,
                                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                                    color = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                                )
                            }
                        }
                    }
                }
        }

        // 3. Compact Grouped "Insights" Card
        if (hasAnyInsight) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Insights",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.padding(horizontal = 2.dp),
                    )
                    VitalisGroupedCard {
                        var rendered = false
                        if (bpSummary != null) {
                            rendered = true
                            VitalisSummaryRow(
                                title = "Blood Pressure",
                                value = "${bpSummary.avgSystolic}/${bpSummary.avgDiastolic}",
                                subtitle = "${bpSummary.totalReadings} reading${if (bpSummary.totalReadings == 1) "" else "s"}",
                                icon = Icons.Rounded.Favorite,
                                iconTint = MaterialTheme.colorScheme.tertiary,
                                badge = bpSummary.category,
                                badgeIsWarning = bpSummary.category != "Normal",
                                onClick = { activeSheet = TrendsSheet.BP },
                            )
                        }
                        if (hasSleepInsight) {
                            if (rendered) VitalisHairlineDivider()
                            rendered = true
                            val sleepDebtLabel = when {
                                weeklySleep.nightsLogged == 0 -> "No data"
                                weeklySleep.deficitHours > 0.0 -> "-${weeklySleep.deficitHours.formatUs(1)}h debt"
                                weeklySleep.deficitHours < 0.0 -> "+${abs(weeklySleep.deficitHours).formatUs(1)}h surplus"
                                else -> "On target"
                            }
                            VitalisSummaryRow(
                                title = "Weekly Sleep",
                                value = "${weeklySleep.avgHours?.formatUs(1) ?: "--"}h avg",
                                subtitle = "${weeklySleep.nightsLogged}/7 nights",
                                icon = Icons.Rounded.Bedtime,
                                iconTint = MaterialTheme.colorScheme.primary,
                                badge = sleepDebtLabel,
                                badgeIsWarning = weeklySleep.nightsLogged > 0 && weeklySleep.deficitHours > 0.0,
                                onClick = { activeSheet = TrendsSheet.SLEEP },
                            )
                        }
                        if (hasRegionalInsight) {
                            if (rendered) VitalisHairlineDivider()
                            VitalisSummaryRow(
                                title = "Regional Vitals Log",
                                value = "${profile.regionalHistory.size} ${if (profile.regionalHistory.size == 1) "entry" else "entries"}",
                                icon = Icons.Rounded.MonitorHeart,
                                iconTint = MaterialTheme.colorScheme.secondary,
                                onClick = { activeSheet = TrendsSheet.REGIONAL_HISTORY },
                            )
                        }
                    }
                }
            }
        }

        // 4. Compact "Recent Check-Ins" (top 3 inline + "View all N" sheet)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 2.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = "Recent Check-Ins",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    if (reversedMeasurements.isNotEmpty()) {
                        VitalisInfoLink(
                            text = "View all ${reversedMeasurements.size}",
                            showInfoIcon = false,
                            onClick = { activeSheet = TrendsSheet.ALL_CHECKINS },
                        )
                    }
                }

                VitalisGroupedCard {
                    if (reversedMeasurements.isEmpty()) {
                        Text(
                            text = "No check-ins logged yet.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 16.dp, vertical = 18.dp),
                        )
                    } else {
                        val preview = reversedMeasurements.take(3)
                        preview.forEachIndexed { idx, m ->
                            if (idx > 0) VitalisHairlineDivider()
                            CheckInHistoryRow(
                                entry = m,
                                isImp = isImp,
                                onEdit = { editingEntry = m },
                                onDelete = { pendingDelete = m },
                            )
                        }
                    }
                }
            }
        }
    }

    // Progressive Disclosure Bottom Sheets
    when (activeSheet) {
        TrendsSheet.VELOCITY -> {
            VitalisDetailSheet(
                title = "Velocity & Smoothing",
                subtitle = "${metric.label} · ${timeframe.label} window",
                onDismiss = { activeSheet = null },
            ) {
                Text(
                    text = "Smoothing Window",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    listOf(0 to "Off", 7 to "7d", 28 to "28d").forEach { (win, label) ->
                        val active = smoothWindow == win
                        Surface(
                            shape = RoundedCornerShape(10.dp),
                            color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(10.dp))
                                .clickable { smoothWindow = win },
                        ) {
                            Box(
                                contentAlignment = Alignment.Center,
                                modifier = Modifier.padding(vertical = 9.dp),
                            ) {
                                Text(
                                    text = label,
                                    fontFamily = VitalisMono,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
                Spacer(modifier = Modifier.height(2.dp))
                VitalisHairlineDivider()
                val latestPoint = trend.series.lastOrNull()
                val unitSuffix = if (unit.isNotEmpty()) " $unit" else ""
                VitalisKeyValueRow(
                    label = if (smoothWindow > 0) "Latest (${smoothWindow}d avg)" else "Latest",
                    value = latestPoint?.let { "${it.smoothed.formatUs(valueDigits)}$unitSuffix" } ?: "--",
                    valueColor = if (metric.usesWarmAccent) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary,
                )
                if (smoothWindow > 0 && latestPoint != null) {
                    VitalisKeyValueRow(
                        label = "Latest raw",
                        value = "${latestPoint.raw.formatUs(valueDigits)}$unitSuffix",
                    )
                }
                val slope = trend.weeklySlope
                VitalisKeyValueRow(
                    label = "Rate / week",
                    value = slope?.let { "${it.formatSignedUs(slopeDigits)}$unitSuffix/wk" } ?: "--",
                    valueColor = when {
                        slope == null -> MaterialTheme.colorScheme.onSurface
                        slope < 0 -> MaterialTheme.colorScheme.secondary
                        slope > 0 -> MaterialTheme.colorScheme.tertiary
                        else -> MaterialTheme.colorScheme.onSurface
                    },
                )
                VitalisKeyValueRow(
                    label = "Net change (${timeframe.label})",
                    value = trend.totalDelta?.let { "${it.formatSignedUs(slopeDigits)}$unitSuffix" } ?: "--",
                )
                if (metric == TrendMetric.WEIGHT) {
                    VitalisKeyValueRow(
                        label = "Target ETA",
                        value = etaWeeks?.let { "${it.formatUs(1)} wks" } ?: "--",
                    )
                }
                VitalisKeyValueRow(
                    label = "Data points",
                    value = "${trend.series.size}",
                )
                Text(
                    text = "Rolling averages filter day-to-day water and noise so underlying velocity is easier to read. Slope is calculated via linear regression over the selected timeframe.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        TrendsSheet.CYCLE -> {
            if (cyclePlan != null && cycleStatus != null && rollingWeightTrend != null) {
                VitalisDetailSheet(
                    title = "90-Day Cycle & Step Ramp",
                    subtitle = "Day ${cycleStatus.currentDay} of ${cycleStatus.totalDays} · Week ${cycleStatus.currentWeek}",
                    onDismiss = { activeSheet = null },
                ) {
                    CycleStepRampCard(
                        cyclePlan = cyclePlan,
                        status = cycleStatus,
                        weightTrend = rollingWeightTrend,
                        isImp = isImp,
                        cardBorder = cardBorder,
                        embedded = true,
                    )
                }
            }
        }

        TrendsSheet.PARTIAL_SYNC -> {
            VitalisDetailSheet(
                title = "Partial Sync Notice",
                subtitle = "Incomplete daily snapshot detected",
                onDismiss = { activeSheet = null },
            ) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.4f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(
                            Icons.Rounded.SyncProblem,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.tertiary,
                            modifier = Modifier.size(20.dp),
                        )
                        Text(
                            text = partialSync.message
                                ?: "Today's Health Connect snapshot looks incomplete, so resting metrics may not reflect your true baseline.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                }
                if ("sleep" in partialSync.flags) {
                    VitalisKeyValueRow(
                        label = "Sleep logged",
                        value = "< 2h (partial)",
                        valueColor = MaterialTheme.colorScheme.tertiary,
                    )
                }
                if ("steps" in partialSync.flags) {
                    VitalisKeyValueRow(
                        label = "Daily steps",
                        value = "< 500 (partial)",
                        valueColor = MaterialTheme.colorScheme.tertiary,
                    )
                }
                Text(
                    text = "When sleep is under 2 hours or steps are under 500, Vitalis flags the latest snapshot as partial—usually caused by syncing early in the morning or before your wearable finishes uploading.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        TrendsSheet.BP -> {
            if (bpSummary != null) {
                VitalisDetailSheet(
                    title = "Blood Pressure Insights",
                    subtitle = "${bpSummary.totalReadings} reading${if (bpSummary.totalReadings == 1) "" else "s"} · ${bpSummary.category}",
                    onDismiss = { activeSheet = null },
                ) {
                    BpInsightsCard(
                        summary = bpSummary,
                        cardBorder = cardBorder,
                        embedded = true,
                    )
                }
            }
        }

        TrendsSheet.SLEEP -> {
            VitalisDetailSheet(
                title = "Weekly Sleep Report",
                subtitle = "${weeklySleep.nightsLogged}/7 nights · Target ${weeklySleep.targetHoursPerNight.formatUs(0)}h",
                onDismiss = { activeSheet = null },
            ) {
                WeeklySleepReportCard(
                    report = weeklySleep,
                    correlation = sleepCorrelation,
                    cardBorder = cardBorder,
                    embedded = true,
                )
            }
        }

        TrendsSheet.REGIONAL_HISTORY -> {
            VitalisDetailSheet(
                title = "Regional Vitals Log",
                subtitle = "${filteredRegionalHistory.size} of ${profile.regionalHistory.size} entries",
                onDismiss = { activeSheet = null },
            ) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    RegionalHistoryFilter.entries.forEach { f ->
                        FilterChip(
                            selected = regionalFilter == f,
                            onClick = { regionalFilter = f },
                            label = { Text(f.label) },
                        )
                    }
                }
                if (filteredRegionalHistory.isEmpty()) {
                    Text(
                        text = "No entries match this filter.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(vertical = 12.dp),
                    )
                } else {
                    VitalisGroupedCard {
                        filteredRegionalHistory.forEachIndexed { idx, entry ->
                            if (idx > 0) VitalisHairlineDivider()
                            RegionalHistoryEntryRow(entry = entry, isImp = isImp)
                        }
                    }
                }
            }
        }

        TrendsSheet.ALL_CHECKINS -> {
            VitalisDetailSheet(
                title = "All Check-Ins",
                subtitle = "${reversedMeasurements.size} total",
                onDismiss = { activeSheet = null },
            ) {
                if (reversedMeasurements.isEmpty()) {
                    Text(
                        text = "No check-ins logged yet.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    VitalisGroupedCard {
                        reversedMeasurements.forEachIndexed { idx, m ->
                            if (idx > 0) VitalisHairlineDivider()
                            CheckInHistoryRow(
                                entry = m,
                                isImp = isImp,
                                onEdit = { editingEntry = m },
                                onDelete = { pendingDelete = m },
                            )
                        }
                    }
                }
            }
        }

        null -> Unit
    }

    pendingDelete?.let { entry ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Delete Check-In?") },
            text = {
                val wt = if (isImp) "${VitalisMath.kgToLbs(entry.weightKg).formatUs(1)} lb" else "${entry.weightKg.formatUs(1)} kg"
                Text("Remove your ${VitalisMath.formatDateTimeLabel(entry.recordedAt)} check-in ($wt, BMI ${entry.bmi.formatUs(1)})? This cannot be undone.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        viewModel.deleteMeasurement(entry.id)
                        pendingDelete = null
                    },
                ) {
                    Text("Delete", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDelete = null }) { Text("Cancel") }
            },
        )
    }

    editingEntry?.let { entry ->
        EditMeasurementDialog(
            entry = entry,
            isImp = isImp,
            onDismiss = { editingEntry = null },
            onSave = { updatedDate, wKg, hCm, hr, waistCm, bf, notes ->
                viewModel.updateMeasurement(
                    entry.copy(
                        recordedAt = updatedDate,
                        weightKg = kotlin.math.round(wKg * 100.0) / 100.0,
                        heightCm = kotlin.math.round(hCm * 10.0) / 10.0,
                        bmi = VitalisMath.calculateBmi(wKg, hCm),
                        restingHrBpm = hr,
                        waistCm = waistCm,
                        bodyFatPct = bf,
                        notes = notes,
                    ),
                )
                editingEntry = null
            },
        )
    }
}

@Composable
private fun CheckInHistoryRow(
    entry: BodyMeasurement,
    isImp: Boolean,
    onEdit: () -> Unit,
    onDelete: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 16.dp, end = 6.dp, top = 11.dp, bottom = 11.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Text(
                    "BMI ${entry.bmi.formatUs(1)}",
                    fontFamily = VitalisMono,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.65f),
                ) {
                    Text(
                        VitalisMath.classifyBmi(entry.bmi),
                        fontSize = 9.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 1.dp),
                    )
                }
            }
            val wt = if (isImp) "${VitalisMath.kgToLbs(entry.weightKg).formatUs(1)} lb" else "${entry.weightKg.formatUs(1)} kg"
            val extra = buildString {
                entry.waistCm?.let {
                    append(if (isImp) " · W ${VitalisMath.cmToInches(it).formatUs(1)} in" else " · W ${it.formatUs(1)} cm")
                }
                entry.restingHrBpm?.let { append(" · $it bpm") }
                entry.bodyFatPct?.let { append(" · ${it.formatUs(1)}% BF") }
            }
            Text(
                "${VitalisMath.formatDateTimeLabel(entry.recordedAt)} · $wt$extra",
                fontFamily = VitalisMono,
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            entry.notes?.takeIf { it.isNotBlank() }?.let { note ->
                Text(
                    note,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconButton(
                onClick = onEdit,
                modifier = Modifier.size(34.dp),
            ) {
                Icon(
                    Icons.Rounded.Edit,
                    contentDescription = "Edit check-in",
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(18.dp),
                )
            }
            IconButton(
                onClick = onDelete,
                modifier = Modifier.size(34.dp),
            ) {
                Icon(
                    Icons.Rounded.Delete,
                    contentDescription = "Delete check-in",
                    tint = MaterialTheme.colorScheme.error.copy(alpha = 0.85f),
                    modifier = Modifier.size(18.dp),
                )
            }
        }
    }
}

@Composable
private fun RegionalHistoryEntryRow(
    entry: RegionalBiometricsEntry,
    isImp: Boolean,
) {
    val summaryParts = remember(entry, isImp) {
        val v = entry.values
        buildList {
            if (v.systolicBp != null && v.diastolicBp != null) {
                add("BP ${v.systolicBp}/${v.diastolicBp} mmHg")
            } else if (v.systolicBp != null) {
                add("Sys ${v.systolicBp}")
            } else if (v.diastolicBp != null) {
                add("Dia ${v.diastolicBp}")
            }
            v.spo2Pct?.let { add("SpO2 ${it.formatUs(1)}%") }
            v.respirationBpm?.let { add("Resp ${it.formatUs(1)}/min") }
            v.hrvMs?.let { add("HRV $it ms") }
            v.sleepHours?.let { add("Sleep ${it.formatUs(1)} h") }
            v.hydrationLiters?.let { add("Water ${it.formatUs(1)} L") }
            v.dailySteps?.let { add("$it steps") }
            v.bodyFatPct?.let { add("BF ${it.formatUs(1)}%") }
            fun addLen(label: String, cm: Double?) {
                cm?.let {
                    val txt = if (isImp) "${VitalisMath.cmToInches(it).formatUs(1)} in" else "${it.formatUs(1)} cm"
                    add("$label $txt")
                }
            }
            addLen("Neck", v.neckCm)
            addLen("Chest", v.chestCm)
            addLen("Chest W", v.chestBreadthCm)
            addLen("Shoulders", v.shoulderCm)
            addLen("Hips", v.hipsCm)
            addLen("Bicep R", v.bicepRightCm)
            addLen("Bicep L", v.bicepLeftCm)
            addLen("Forearm", v.forearmCm)
            v.gripStrengthKg?.let {
                add(if (isImp) "Grip ${VitalisMath.kgToLbs(it).formatUs(1)} lb" else "Grip ${it.formatUs(1)} kg")
            }
            addLen("Thigh", v.thighCm)
            addLen("Calf", v.calfCm)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 11.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                VitalisMath.formatDateTimeLabel(entry.recordedAt),
                fontFamily = VitalisMono,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.primary,
            )
            entry.source?.takeIf { it.isNotBlank() }?.let { src ->
                Text(
                    src,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        if (summaryParts.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    summaryParts.joinToString(" · "),
                    fontFamily = VitalisMono,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                )
                val sBp = entry.values.systolicBp
                val dBp = entry.values.diastolicBp
                if (sBp != null && dBp != null) {
                    val cat = VitalisMath.classifyBloodPressure(sBp, dBp)
                    val isHigh = cat != "Normal"
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = if (isHigh) MaterialTheme.colorScheme.tertiaryContainer else MaterialTheme.colorScheme.secondaryContainer,
                    ) {
                        Text(
                            cat,
                            fontSize = 10.sp,
                            fontWeight = FontWeight.Bold,
                            color = if (isHigh) MaterialTheme.colorScheme.onTertiaryContainer else MaterialTheme.colorScheme.onSecondaryContainer,
                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun CycleStepRampCard(
    cyclePlan: CyclePlanConfig,
    status: PlanHelper.CyclePhaseStatus,
    weightTrend: PlanHelper.RollingWeightTrend,
    isImp: Boolean,
    cardBorder: BorderStroke,
    embedded: Boolean = false,
) {
    val wtUnit = if (isImp) "lb" else "kg"
    val fmtWt: (Double) -> String = { kg ->
        (if (isImp) VitalisMath.kgToLbs(kg) else kg).formatUs(1)
    }
    val dayWeekPill = when (status.status) {
        "pre_cycle" -> "Pre-Cycle · D1"
        "complete" -> "Complete · ${status.totalDays}d"
        else -> "D${status.currentDay}/${status.totalDays} · W${status.currentWeek}"
    }
    val shortStepTarget = when {
        status.stepTargetMin == status.stepTargetMax -> {
            if (status.stepTargetMin % 1000 == 0) "${status.stepTargetMin / 1000}k/d"
            else "%,d/d".format(status.stepTargetMin)
        }
        status.stepTargetMin % 1000 == 0 && status.stepTargetMax % 1000 == 0 ->
            "${status.stepTargetMin / 1000}–${status.stepTargetMax / 1000}k/d"
        else -> "%,d–%,d/d".format(status.stepTargetMin, status.stepTargetMax)
    }
    val rollingAvgText = weightTrend.rollingAvgKg?.let { "${fmtWt(it)} $wtUnit" } ?: "--"
    val milestoneText = "${fmtWt(cyclePlan.milestoneMinKg)}–${fmtWt(cyclePlan.milestoneMaxKg)} $wtUnit"
    val rateBadge = weightTrend.weeklyChangePct?.let { pct ->
        "${pct.formatSignedUs(2)}%/wk"
    }

    val body: @Composable () -> Unit = {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = if (embedded) 0.dp else 14.dp, vertical = if (embedded) 0.dp else 12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (embedded) "Progress" else "90-Day Cycle & Step Ramp",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                )
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                ) {
                    Text(
                        text = dayWeekPill,
                        fontFamily = VitalisMono,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                    )
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.55f),
                    modifier = Modifier.weight(0.9f),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            Icons.Rounded.DirectionsWalk,
                            contentDescription = null,
                            tint = MaterialTheme.colorScheme.secondary,
                            modifier = Modifier.size(16.dp),
                        )
                        Column {
                            Text("Step Target", style = MaterialTheme.typography.labelSmall, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(
                                shortStepTarget,
                                fontFamily = VitalisMono,
                                fontSize = 13.sp,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                            )
                        }
                    }
                }
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.5f),
                    modifier = Modifier.weight(1.3f),
                ) {
                    Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("7d Avg vs Milestone", style = MaterialTheme.typography.labelSmall, fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            if (rateBadge != null) {
                                Text(
                                    rateBadge,
                                    fontFamily = VitalisMono,
                                    fontSize = 9.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (weightTrend.status == "on_track") MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        Text(
                            "$rollingAvgText → $milestoneText",
                            fontFamily = VitalisMono,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                        )
                    }
                }
            }

            LinearProgressIndicator(
                progress = { (status.progressPct / 100f).coerceIn(0f, 1f) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(5.dp)
                    .clip(RoundedCornerShape(10.dp)),
                color = MaterialTheme.colorScheme.primary,
                trackColor = MaterialTheme.colorScheme.surfaceVariant,
            )

            if (embedded) {
                VitalisKeyValueRow(
                    label = "Cycle progress",
                    value = "${status.progressPct}% (${status.daysRemaining}d left)",
                )
                VitalisKeyValueRow(
                    label = "Weekly loss pace target",
                    value = "${cyclePlan.targetWeeklyLossPctMin.formatUs(2)}–${cyclePlan.targetWeeklyLossPctMax.formatUs(2)}%/wk",
                )
            }
        }
    }

    if (embedded) {
        body()
    } else {
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = cardBorder,
            modifier = Modifier.fillMaxWidth(),
        ) {
            body()
        }
    }
}

@Composable
private fun BpInsightsCard(
    summary: VitalisMath.BpSummary,
    cardBorder: BorderStroke,
    embedded: Boolean = false,
) {
    val isNormal = summary.category == "Normal"
    val body: @Composable () -> Unit = {
        Column(
            modifier = Modifier.padding(if (embedded) 0.dp else 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(
                        Icons.Rounded.Favorite,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.tertiary,
                        modifier = Modifier.size(18.dp),
                    )
                    Column {
                        Text(
                            if (embedded) "Average Reading" else "Blood Pressure Insights",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            "${summary.totalReadings} reading${if (summary.totalReadings == 1) "" else "s"} · Avg ${summary.avgSystolic}/${summary.avgDiastolic} mmHg",
                            fontFamily = VitalisMono,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (isNormal) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.tertiaryContainer,
                ) {
                    Text(
                        summary.category,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (isNormal) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onTertiaryContainer,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }
            if (summary.morningAvgSystolic != null || summary.eveningAvgSystolic != null) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text("Morning (4–12h)", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(
                                if (summary.morningAvgSystolic != null && summary.morningAvgDiastolic != null)
                                    "${summary.morningAvgSystolic}/${summary.morningAvgDiastolic}"
                                else "--",
                                fontFamily = VitalisMono,
                                style = MaterialTheme.typography.titleMedium,
                            )
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Text("Evening (17–24h)", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(
                                if (summary.eveningAvgSystolic != null && summary.eveningAvgDiastolic != null)
                                    "${summary.eveningAvgSystolic}/${summary.eveningAvgDiastolic}"
                                else "--",
                                fontFamily = VitalisMono,
                                style = MaterialTheme.typography.titleMedium,
                            )
                        }
                    }
                }
            }
        }
    }

    if (embedded) {
        body()
    } else {
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = cardBorder,
            modifier = Modifier.fillMaxWidth(),
        ) {
            body()
        }
    }
}

@Composable
private fun WeeklySleepReportCard(
    report: VitalisMath.WeeklySleepReport,
    correlation: VitalisMath.SleepVitalsCorrelation?,
    cardBorder: BorderStroke,
    embedded: Boolean = false,
) {
    val isDebt = report.deficitHours > 0.0
    val debtLabel = when {
        report.nightsLogged == 0 -> "No sleep yet"
        isDebt -> "-${report.deficitHours.formatUs(1)}h debt"
        report.deficitHours < 0.0 -> "+${abs(report.deficitHours).formatUs(1)}h surplus"
        else -> "On target"
    }
    val badgeBg = when {
        report.nightsLogged == 0 -> MaterialTheme.colorScheme.surfaceVariant
        isDebt -> MaterialTheme.colorScheme.tertiaryContainer
        else -> MaterialTheme.colorScheme.secondaryContainer
    }
    val badgeFg = when {
        report.nightsLogged == 0 -> MaterialTheme.colorScheme.onSurfaceVariant
        isDebt -> MaterialTheme.colorScheme.onTertiaryContainer
        else -> MaterialTheme.colorScheme.onSecondaryContainer
    }
    val maxBarHours = maxOf(10.0, report.bestNightHours ?: 8.0)

    val body: @Composable () -> Unit = {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(if (embedded) 0.dp else 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Icon(
                        Icons.Rounded.Bedtime,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.size(20.dp),
                    )
                    Column {
                        Text(
                            if (embedded) "7-Day Breakdown" else "Weekly Sleep Report",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Text(
                            "${report.nightsLogged} / 7 nights · Target ${report.targetHoursPerNight.formatUs(0)}h",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                Surface(shape = RoundedCornerShape(10.dp), color = badgeBg) {
                    Text(
                        text = debtLabel,
                        fontFamily = VitalisMono,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold,
                        color = badgeFg,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                    )
                }
            }

            // 7-day bar chart
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(108.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.Bottom,
            ) {
                report.days.forEach { bar ->
                    val frac = bar.hours?.let { (it / maxBarHours).toFloat().coerceIn(0.06f, 1f) } ?: 0f
                    val color = when {
                        bar.hours == null -> MaterialTheme.colorScheme.surfaceVariant
                        bar.hours >= 7.0 -> MaterialTheme.colorScheme.secondary
                        else -> MaterialTheme.colorScheme.tertiary
                    }
                    Column(
                        modifier = Modifier.weight(1f),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Text(
                            text = bar.hours?.let { "${it.formatUs(1)}" } ?: "–",
                            fontFamily = VitalisMono,
                            fontSize = 9.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Box(
                            modifier = Modifier
                                .width(22.dp)
                                .height(68.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)),
                            contentAlignment = Alignment.BottomCenter,
                        ) {
                            if (bar.hours != null) {
                                Box(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height((68f * frac).dp)
                                        .clip(RoundedCornerShape(8.dp))
                                        .background(color),
                                )
                            }
                        }
                        Text(
                            text = bar.dayLabel,
                            fontSize = 10.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

            if (report.nightsLogged > 0) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        "Avg: ${report.avgHours?.formatUs(1) ?: "--"}h",
                        fontFamily = VitalisMono,
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        "Best: ${report.bestNightHours?.formatUs(1) ?: "--"}h · Worst: ${report.worstNightHours?.formatUs(1) ?: "--"}h",
                        fontFamily = VitalisMono,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (correlation != null) {
                val insight = buildList {
                    if (correlation.shortSleepAvgSys != null && correlation.goodSleepAvgSys != null) {
                        val diff = correlation.shortSleepAvgSys - correlation.goodSleepAvgSys
                        val sign = if (diff >= 0) "+" else ""
                        add("BP ${sign}${diff} mmHg")
                    }
                    if (correlation.shortSleepAvgHr != null && correlation.goodSleepAvgHr != null) {
                        val diff = correlation.shortSleepAvgHr - correlation.goodSleepAvgHr
                        val sign = if (diff >= 0) "+" else ""
                        add("HR ${sign}${diff} bpm")
                    }
                }.joinToString(" · ")
                if (insight.isNotEmpty()) {
                    Text(
                        "Under 7h sleep vs 7h+: $insight (${correlation.pairedNights} paired days)",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.tertiary,
                    )
                }
            }
        }
    }

    if (embedded) {
        body()
    } else {
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            border = cardBorder,
            modifier = Modifier.fillMaxWidth(),
        ) {
            body()
        }
    }
}

@Composable
private fun EditMeasurementDialog(
    entry: BodyMeasurement,
    isImp: Boolean,
    onDismiss: () -> Unit,
    onSave: (
        recordedAt: String,
        weightKg: Double,
        heightCm: Double,
        restingHrBpm: Int?,
        waistCm: Double?,
        bodyFatPct: Double?,
        notes: String?,
    ) -> Unit,
) {
    val wtUnit = if (isImp) "lb" else "kg"
    val lenUnit = if (isImp) "in" else "cm"

    var date by remember(entry.id) { mutableStateOf(entry.recordedAt) }
    var weight by remember(entry.id, isImp) {
        mutableStateOf((if (isImp) VitalisMath.kgToLbs(entry.weightKg) else entry.weightKg).formatUs(1))
    }
    var waist by remember(entry.id, isImp) {
        mutableStateOf(
            entry.waistCm?.let { (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1) }.orEmpty(),
        )
    }
    var hr by remember(entry.id) { mutableStateOf(entry.restingHrBpm?.toString().orEmpty()) }
    var bf by remember(entry.id) { mutableStateOf(entry.bodyFatPct?.formatUs(1).orEmpty()) }
    var notes by remember(entry.id) { mutableStateOf(entry.notes.orEmpty()) }

    val parsedW = weight.parseDecimalUs()?.takeIf { it > 0.0 }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit Check-In") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                IsoDatePickerField(label = "Date", isoDate = date, onDateSelected = { date = it })
                OutlinedTextField(
                    value = weight,
                    onValueChange = { weight = it },
                    label = { Text("Weight ($wtUnit)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = waist,
                        onValueChange = { waist = it },
                        label = { Text("Waist ($lenUnit)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = hr,
                        onValueChange = { hr = it },
                        label = { Text("HR (bpm)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                }
                OutlinedTextField(
                    value = bf,
                    onValueChange = { bf = it },
                    label = { Text("Body Fat %") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text("Notes") },
                    shape = RoundedCornerShape(14.dp),
                    maxLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                enabled = parsedW != null,
                onClick = {
                    val wKg = if (isImp) VitalisMath.lbsToKg(parsedW!!) else parsedW!!
                    val waistCm = waist.parseDecimalUs()?.takeIf { it > 0.0 }?.let {
                        if (isImp) VitalisMath.inchesToCm(it) else it
                    }
                    onSave(
                        date.trim().ifEmpty { entry.recordedAt },
                        wKg,
                        entry.heightCm,
                        hr.trim().toIntOrNull()?.takeIf { it in 25..220 },
                        waistCm,
                        bf.parseDecimalUs()?.takeIf { it in 2.0..70.0 },
                        notes.trim().takeIf { it.isNotBlank() },
                    )
                },
            ) {
                Text("Save")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}
