package cc.pyintel.vitalis.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.RegionalBiometricsEntry
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.IsoDatePickerField
import cc.pyintel.vitalis.ui.components.formatSignedUs
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.parseDecimalUs
import cc.pyintel.vitalis.ui.theme.VitalisMono
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.sign

private enum class TrendMetric(val label: String) {
    WEIGHT("Weight"),
    BMI("BMI"),
    WAIST("Waist"),
    HR("HR"),
    BODY_FAT("Body Fat"),
}

private enum class RegionalHistoryFilter(val label: String) {
    ALL("All"),
    CARDIO("Cardio / BP"),
    RECOVERY("Recovery"),
    TAPE("Tape"),
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TrendsScreen(
    viewModel: VitalisViewModel,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val profile by viewModel.profile.collectAsState()
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    val wtUnit = if (isImp) "lb" else "kg"
    val lenUnit = if (isImp) "in" else "cm"

    var metric by remember { mutableStateOf(TrendMetric.WEIGHT) }
    var smoothWindow by remember { mutableIntStateOf(7) }
    var regionalFilter by remember { mutableStateOf(RegionalHistoryFilter.ALL) }
    var pendingDelete by remember { mutableStateOf<BodyMeasurement?>(null) }
    var editingEntry by remember { mutableStateOf<BodyMeasurement?>(null) }

    val points = remember(profile.measurements, metric, isImp) {
        profile.measurements.mapNotNull { m ->
            val v = when (metric) {
                TrendMetric.WEIGHT -> if (isImp) VitalisMath.kgToLbs(m.weightKg) else m.weightKg
                TrendMetric.BMI -> m.bmi
                TrendMetric.WAIST -> m.waistCm?.let { if (isImp) VitalisMath.cmToInches(it) else it }
                TrendMetric.HR -> m.restingHrBpm?.toDouble()
                TrendMetric.BODY_FAT -> m.bodyFatPct
            }
            if (v != null) m.recordedAt to v else null
        }
    }

    val trend = remember(points, smoothWindow) {
        VitalisMath.computeRollingTrend(points, if (smoothWindow > 0) smoothWindow else 1)
    }

    val unit = when (metric) {
        TrendMetric.WEIGHT -> wtUnit
        TrendMetric.WAIST -> lenUnit
        TrendMetric.HR -> "bpm"
        TrendMetric.BODY_FAT -> "%"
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

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 16.dp,
            end = 16.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 16.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    "LONGITUDINAL",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text("Trends & Velocity", style = MaterialTheme.typography.headlineMedium)

                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TrendMetric.entries.forEach { m ->
                        FilterChip(
                            selected = metric == m,
                            onClick = { metric = m },
                            label = { Text(m.label) },
                        )
                    }
                }

                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.Center,
                ) {
                    Text(
                        "Smoothing:",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 14.dp, end = 2.dp),
                    )
                    listOf(0 to "Off", 7 to "7d Avg", 28 to "28d Avg").forEach { (win, label) ->
                        FilterChip(
                            selected = smoothWindow == win,
                            onClick = { smoothWindow = win },
                            label = { Text(label) },
                        )
                    }
                }

                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Card(
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                if (smoothWindow > 0) "${smoothWindow}d Avg" else "Latest",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                trend.series.lastOrNull()?.let { "${it.smoothed.formatUs(1)} $unit".trim() } ?: "--",
                                fontFamily = VitalisMono,
                                style = MaterialTheme.typography.titleLarge,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                    Card(
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                "Rate / Wk",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                trend.weeklySlope?.formatSignedUs(2) ?: "--",
                                fontFamily = VitalisMono,
                                style = MaterialTheme.typography.titleLarge,
                            )
                        }
                    }
                    Card(
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(14.dp)) {
                            Text(
                                "ETA",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                etaWeeks?.let { "${it.formatUs(1)}w" } ?: "--",
                                fontFamily = VitalisMono,
                                style = MaterialTheme.typography.titleLarge,
                            )
                        }
                    }
                }
            }
        }

        // Native Compose Canvas Chart with calendar-day scaled X-axis, Y labels, dates & legend
        item {
            Card(
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth(),
            ) {
                val lineColor = if (metric == TrendMetric.HR) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary
                val rawColor = lineColor.copy(alpha = 0.38f)
                val gridColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)

                if (trend.series.isEmpty()) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                            .padding(20.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            "No ${metric.label.lowercase()} data logged yet.",
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                } else {
                    val allVals = remember(trend.series) {
                        trend.series.flatMap { listOf(it.raw, it.smoothed) }
                    }
                    val minV = remember(allVals) { allVals.minOrNull() ?: 0.0 }
                    val maxV = remember(allVals) { allVals.maxOrNull() ?: 1.0 }
                    val span = (maxV - minV).coerceAtLeast(1.0)
                    val midV = minV + span / 2.0
                    val displayMax = minV + span

                    val dateOffsets = remember(trend.series) {
                        val parsed = trend.series.mapNotNull { VitalisMath.parseLocalDateOrNull(it.date) }
                        val first = parsed.firstOrNull()
                        if (first != null && parsed.size == trend.series.size) {
                            parsed.map { ChronoUnit.DAYS.between(first, it).toFloat() }
                        } else {
                            trend.series.indices.map { it.toFloat() }
                        }
                    }
                    val maxDayOffset = (dateOffsets.lastOrNull() ?: 0f).coerceAtLeast(1f)
                    val startDateLabel = VitalisMath.formatDateTimeLabel(trend.series.first().date)
                    val endDateLabel = VitalisMath.formatDateTimeLabel(trend.series.last().date)

                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        // Raw vs Smoothed legend
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(rawColor),
                                )
                                Text(
                                    text = "Raw${if (unit.isNotEmpty()) " ($unit)" else ""}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (smoothWindow > 0) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .width(14.dp)
                                            .height(3.dp)
                                            .clip(RoundedCornerShape(50))
                                            .background(lineColor),
                                    )
                                    Text(
                                        text = "${smoothWindow}d avg",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(200.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            // Min / Mid / Max Y-axis labels
                            Column(
                                modifier = Modifier
                                    .width(44.dp)
                                    .height(200.dp)
                                    .padding(vertical = 2.dp),
                                verticalArrangement = Arrangement.SpaceBetween,
                                horizontalAlignment = Alignment.End,
                            ) {
                                Text(
                                    displayMax.formatUs(1),
                                    fontFamily = VitalisMono,
                                    fontSize = 10.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                )
                                Text(
                                    midV.formatUs(1),
                                    fontFamily = VitalisMono,
                                    fontSize = 10.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                )
                                Text(
                                    minV.formatUs(1),
                                    fontFamily = VitalisMono,
                                    fontSize = 10.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                )
                            }
                            Spacer(modifier = Modifier.width(8.dp))
                            Canvas(
                                modifier = Modifier
                                    .weight(1f)
                                    .height(200.dp)
                                    .padding(vertical = 6.dp, horizontal = 4.dp),
                            ) {
                                for (g in 0..2) {
                                    val y = size.height * (g / 2f)
                                    drawLine(gridColor, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.5f)
                                }

                                val rawPath = Path()
                                val smoothPath = Path()

                                trend.series.forEachIndexed { idx, pt ->
                                    val x = if (trend.series.size > 1) {
                                        (dateOffsets[idx] / maxDayOffset) * size.width
                                    } else {
                                        size.width / 2f
                                    }
                                    val yRaw = size.height - (((pt.raw - minV) / span).toFloat() * size.height)
                                    val ySmooth = size.height - (((pt.smoothed - minV) / span).toFloat() * size.height)
                                    if (idx == 0) {
                                        rawPath.moveTo(x, yRaw)
                                        smoothPath.moveTo(x, ySmooth)
                                    } else {
                                        rawPath.lineTo(x, yRaw)
                                        smoothPath.lineTo(x, ySmooth)
                                    }
                                    drawCircle(lineColor, radius = 5.5f, center = Offset(x, yRaw))
                                }

                                if (trend.series.size >= 2) {
                                    drawPath(rawPath, color = rawColor, style = Stroke(width = 3f, cap = StrokeCap.Round))
                                    if (smoothWindow > 0) {
                                        drawPath(smoothPath, color = lineColor, style = Stroke(width = 6f, cap = StrokeCap.Round))
                                    }
                                }
                            }
                        }

                        // Start / End date labels aligned under chart area
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 52.dp, end = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = startDateLabel,
                                fontFamily = VitalisMono,
                                fontSize = 10.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            if (endDateLabel != startDateLabel) {
                                Text(
                                    text = endDateLabel,
                                    fontFamily = VitalisMono,
                                    fontSize = 10.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }
        }

        item {
            Text(
                "Check-In History (${reversedMeasurements.size})",
                style = MaterialTheme.typography.titleMedium,
            )
        }

        items(items = reversedMeasurements, key = { it.id }) { m ->
            Card(
                shape = RoundedCornerShape(20.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 16.dp, end = 6.dp, top = 12.dp, bottom = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            "BMI ${m.bmi.formatUs(1)} · ${VitalisMath.classifyBmi(m.bmi)}",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        val wt = if (isImp) "${VitalisMath.kgToLbs(m.weightKg).formatUs(1)} lb" else "${m.weightKg.formatUs(1)} kg"
                        val extra = buildString {
                            m.waistCm?.let {
                                append(if (isImp) " · W ${VitalisMath.cmToInches(it).formatUs(1)} in" else " · W ${it.formatUs(1)} cm")
                            }
                            m.restingHrBpm?.let { append(" · $it bpm") }
                            m.bodyFatPct?.let { append(" · ${it.formatUs(1)}% BF") }
                        }
                        Text(
                            "${VitalisMath.formatDateTimeLabel(m.recordedAt)} · $wt$extra",
                            fontFamily = VitalisMono,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        m.notes?.takeIf { it.isNotBlank() }?.let { note ->
                            Text(
                                note,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                    Row {
                        IconButton(onClick = { editingEntry = m }) {
                            Icon(Icons.Rounded.Edit, contentDescription = "Edit check-in", tint = MaterialTheme.colorScheme.primary)
                        }
                        IconButton(onClick = { pendingDelete = m }) {
                            Icon(Icons.Rounded.Delete, contentDescription = "Delete check-in", tint = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }
        }

        if (profile.regionalHistory.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        "Vitals & Regional History (${filteredRegionalHistory.size})",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        RegionalHistoryFilter.entries.forEach { f ->
                            FilterChip(
                                selected = regionalFilter == f,
                                onClick = { regionalFilter = f },
                                label = { Text(f.label) },
                            )
                        }
                    }
                }
            }

            items(items = filteredRegionalHistory, key = { "rh-${it.id}" }) { entry ->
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
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 12.dp),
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
                            Text(
                                summaryParts.joinToString(" · "),
                                fontFamily = VitalisMono,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                }
            }
        }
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
