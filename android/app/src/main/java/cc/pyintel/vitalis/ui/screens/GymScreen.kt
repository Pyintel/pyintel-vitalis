package cc.pyintel.vitalis.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.TrendingUp
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.domain.BodyZone
import cc.pyintel.vitalis.domain.PlanHelper
import cc.pyintel.vitalis.domain.TrainingExercise
import cc.pyintel.vitalis.domain.TrainingPlanConfig
import cc.pyintel.vitalis.domain.TrainingRoutineDay
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.domain.WorkoutSetEntry
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.IsoDatePickerField
import cc.pyintel.vitalis.ui.components.VitalisDetailSheet
import cc.pyintel.vitalis.ui.components.VitalisGroupedCard
import cc.pyintel.vitalis.ui.components.VitalisHairlineDivider
import cc.pyintel.vitalis.ui.components.VitalisInfoLink
import cc.pyintel.vitalis.ui.components.VitalisKeyValueRow
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.parseDecimalUs
import cc.pyintel.vitalis.ui.theme.VitalisMono
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

private val BodyZone.displayLabel: String
    get() = name.lowercase().replaceFirstChar { it.uppercase() }

private enum class GymTab(val label: String) {
    PLAN("Plan"),
    LOG("Log"),
    HISTORY("History"),
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GymScreen(
    viewModel: VitalisViewModel,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val profile by viewModel.profile.collectAsState()
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    val wtUnit = if (isImp) "lb" else "kg"
    val trainingPlan = profile.trainingPlan
    val cyclePlan = profile.cyclePlan
    val todayShort = remember { LocalDate.now().dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.US) }

    var activeTab by remember { mutableStateOf(GymTab.PLAN) }
    var dizzyFlag by remember { mutableStateOf(false) }
    var showReadinessSheet by remember { mutableStateOf(false) }
    var selectedExercise by remember { mutableStateOf<TrainingExercise?>(null) }
    var showImportDialog by remember { mutableStateOf(false) }

    // Plan tab day selector ("backup" or day.id)
    var selectedDayKey by remember(trainingPlan?.id) {
        val schedule = trainingPlan?.weeklySchedule.orEmpty()
        val match = schedule.firstOrNull { it.day.equals(todayShort, ignoreCase = true) }
            ?: schedule.firstOrNull { it.isTrainingDay }
            ?: schedule.firstOrNull()
        mutableStateOf(match?.id ?: if (!trainingPlan?.bodyweightBackup.isNullOrEmpty()) "backup" else "")
    }

    // Log tab state
    var date by remember { mutableStateOf(LocalDate.now().toString()) }
    var exercise by remember { mutableStateOf("") }
    var zone by remember { mutableStateOf(BodyZone.CHEST) }
    var load by remember { mutableStateOf("") }
    var reps by remember { mutableStateOf("8") }
    var sets by remember { mutableStateOf("3") }
    var rpe by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }

    // History tab state
    var zoneFilter by remember { mutableStateOf<BodyZone?>(null) }
    var pendingDelete by remember { mutableStateOf<WorkoutSetEntry?>(null) }
    var editingEntry by remember { mutableStateOf<WorkoutSetEntry?>(null) }

    val safetyStatus = remember(profile.workouts, dizzyFlag) {
        PlanHelper.getDeloadSafetyStatus(profile.workouts, dizzyOrFatigued = dizzyFlag)
    }

    val filteredWorkouts = remember(profile.workouts, zoneFilter) {
        val list = if (zoneFilter == null) profile.workouts else profile.workouts.filter { it.zone == zoneFilter }
        list.reversed()
    }

    val totalVolumeKg = remember(filteredWorkouts) {
        filteredWorkouts.sumOf { it.weightKg * it.reps * it.sets }
    }

    val cardBorder = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(
            start = 16.dp,
            end = 16.dp,
            top = contentPadding.calculateTopPadding() + 8.dp,
            bottom = contentPadding.calculateBottomPadding() + 20.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Header + segmented tabs
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        "TRAINING",
                        style = MaterialTheme.typography.labelSmall,
                        letterSpacing = 1.2.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Gym", style = MaterialTheme.typography.headlineMedium)
                        if (activeTab == GymTab.PLAN && trainingPlan != null) {
                            OutlinedButton(
                                onClick = { showImportDialog = true },
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                modifier = Modifier.height(34.dp),
                            ) {
                                Icon(
                                    Icons.Rounded.AutoAwesome,
                                    contentDescription = null,
                                    modifier = Modifier.size(15.dp),
                                )
                                Spacer(Modifier.width(5.dp))
                                Text("AI / Import", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                GymSegmentedTabs(
                    activeTab = activeTab,
                    historyCount = profile.workouts.size,
                    onSelect = { activeTab = it },
                )
            }
        }

        when (activeTab) {
            GymTab.PLAN -> {
                // Compact inline readiness / deload row
                item {
                    SafetyStatusStrip(
                        status = safetyStatus,
                        dizzyFlag = dizzyFlag,
                        onOpenDetails = { showReadinessSheet = true },
                    )
                }

                if (trainingPlan == null) {
                    item {
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                modifier = Modifier.padding(18.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Text("No Training Plan Yet", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "Generate a personalized split with any AI chatbot and paste or import the JSON here.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Button(
                                    onClick = { showImportDialog = true },
                                    shape = RoundedCornerShape(10.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("AI Prompt & Import JSON", fontWeight = FontWeight.Bold)
                                }
                            }
                        }
                    }
                } else {
                    val isBackup = selectedDayKey == "backup"
                    val activeDay: TrainingRoutineDay? = if (isBackup) {
                        null
                    } else {
                        trainingPlan.weeklySchedule.firstOrNull { it.id == selectedDayKey }
                            ?: trainingPlan.weeklySchedule.firstOrNull()
                    }
                    val activeExercises = if (isBackup) {
                        trainingPlan.bodyweightBackup
                    } else {
                        activeDay?.exercises.orEmpty()
                    }

                    // Horizontal day chips (Mon–Sun + Backup)
                    item {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(
                                trainingPlan.name,
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(
                                modifier = Modifier.horizontalScroll(rememberScrollState()),
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                trainingPlan.weeklySchedule.forEach { day ->
                                    val selected = !isBackup && activeDay?.id == day.id
                                    val isToday = day.day.equals(todayShort, ignoreCase = true)
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (selected) {
                                            MaterialTheme.colorScheme.primary
                                        } else {
                                            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f)
                                        },
                                        border = if (!selected && isToday) {
                                            BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.6f))
                                        } else {
                                            null
                                        },
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .clickable { selectedDayKey = day.id },
                                    ) {
                                        Text(
                                            day.day,
                                            fontSize = 12.sp,
                                            fontWeight = if (selected || isToday) FontWeight.Bold else FontWeight.Medium,
                                            color = if (selected) {
                                                MaterialTheme.colorScheme.onPrimary
                                            } else {
                                                MaterialTheme.colorScheme.onSurfaceVariant
                                            },
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                        )
                                    }
                                }
                                if (trainingPlan.bodyweightBackup.isNotEmpty()) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (isBackup) {
                                            MaterialTheme.colorScheme.primary
                                        } else {
                                            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f)
                                        },
                                        modifier = Modifier
                                            .clip(RoundedCornerShape(10.dp))
                                            .clickable { selectedDayKey = "backup" },
                                    ) {
                                        Text(
                                            "Backup",
                                            fontSize = 12.sp,
                                            fontWeight = if (isBackup) FontWeight.Bold else FontWeight.Medium,
                                            color = if (isBackup) {
                                                MaterialTheme.colorScheme.onPrimary
                                            } else {
                                                MaterialTheme.colorScheme.onSurfaceVariant
                                            },
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                                        )
                                    }
                                }
                            }
                        }
                    }

                    // Active Day summary + one-tap Start Workout
                    item {
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(
                                    modifier = Modifier.weight(1f).padding(end = 10.dp),
                                    verticalArrangement = Arrangement.spacedBy(2.dp),
                                ) {
                                    val label = if (isBackup) "Travel Backup" else activeDay?.label.orEmpty()
                                    val title = if (isBackup) "Closed-Gym / Bodyweight" else activeDay?.title.orEmpty()
                                    val meta = buildList {
                                        if (!isBackup) {
                                            activeDay?.focus?.takeIf { it.isNotBlank() }?.let { add(it) }
                                            activeDay?.durationMinutes?.let { add("$it min") }
                                        } else {
                                            add("${activeExercises.size} exercises")
                                        }
                                    }.joinToString(" · ")
                                    Text(
                                        label.uppercase(Locale.US),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                        fontWeight = FontWeight.Bold,
                                    )
                                    Text(title, style = MaterialTheme.typography.titleMedium)
                                    if (meta.isNotBlank()) {
                                        Text(
                                            meta,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                if (activeExercises.isNotEmpty()) {
                                    Button(
                                        onClick = {
                                            if (isBackup) {
                                                viewModel.startWorkoutFromExercises(
                                                    exercises = trainingPlan.bodyweightBackup,
                                                    label = "Travel Backup",
                                                )
                                            } else if (activeDay != null) {
                                                viewModel.startWorkoutFromTemplate(activeDay)
                                            }
                                        },
                                        shape = RoundedCornerShape(10.dp),
                                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                                    ) {
                                        Icon(Icons.Rounded.PlayArrow, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text("Start", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }

                    // Exercises list or rest/recovery note
                    if (activeExercises.isEmpty()) {
                        item {
                            Card(
                                shape = RoundedCornerShape(14.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                border = cardBorder,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(
                                    modifier = Modifier.padding(16.dp),
                                    verticalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Text(
                                        if (activeDay?.isTrainingDay == false) "Recovery / Non-Lifting Day" else "No Exercises Listed",
                                        style = MaterialTheme.typography.titleSmall,
                                    )
                                    Text(
                                        activeDay?.notes?.takeIf { it.isNotBlank() }
                                            ?: "Light walking, mobility, and recovery.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    } else {
                        item {
                            VitalisGroupedCard {
                                activeExercises.forEachIndexed { index, ex ->
                                    val hint = remember(ex.id, ex.name, ex.repRange, ex.targetSets, profile.workouts) {
                                        PlanHelper.getDoubleProgressionHint(ex, profile.workouts)
                                    }
                                    ExercisePlanRow(
                                        exercise = ex,
                                        hint = hint,
                                        isImp = isImp,
                                        onClick = { selectedExercise = ex },
                                    )
                                    if (index < activeExercises.lastIndex) {
                                        VitalisHairlineDivider(modifier = Modifier.padding(horizontal = 16.dp))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            GymTab.LOG -> {
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
                            modifier = Modifier.weight(1f),
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(
                                    "Total Volume",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Text(
                                    "${(if (isImp) VitalisMath.kgToLbs(totalVolumeKg) else totalVolumeKg).formatUs(0)} $wtUnit",
                                    fontFamily = VitalisMono,
                                    style = MaterialTheme.typography.titleLarge,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                            }
                        }
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
                            modifier = Modifier.weight(1f),
                        ) {
                            Column(modifier = Modifier.padding(14.dp)) {
                                Text(
                                    "Logged Sets",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Text("${profile.workouts.size}", fontFamily = VitalisMono, style = MaterialTheme.typography.titleLarge)
                            }
                        }
                    }
                }

                item {
                    Card(
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = cardBorder,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Log Set", style = MaterialTheme.typography.titleMedium)

                            IsoDatePickerField(label = "Date", isoDate = date, onDateSelected = { date = it })

                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                BodyZone.entries.forEach { z ->
                                    FilterChip(
                                        selected = zone == z,
                                        onClick = { zone = z },
                                        label = { Text(z.name.lowercase().replaceFirstChar { it.uppercase() }) },
                                    )
                                }
                            }

                            OutlinedTextField(
                                value = exercise,
                                onValueChange = { exercise = it },
                                label = { Text("Exercise") },
                                placeholder = { Text("e.g. Barbell Bench Press") },
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                singleLine = true,
                            )

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedTextField(
                                    value = load,
                                    onValueChange = { load = it },
                                    label = { Text("Load ($wtUnit)") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(16.dp),
                                    singleLine = true,
                                )
                                OutlinedTextField(
                                    value = reps,
                                    onValueChange = { reps = it },
                                    label = { Text("Reps") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(0.7f),
                                    shape = RoundedCornerShape(16.dp),
                                    singleLine = true,
                                )
                                OutlinedTextField(
                                    value = sets,
                                    onValueChange = { sets = it },
                                    label = { Text("Sets") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                    modifier = Modifier.weight(0.7f),
                                    shape = RoundedCornerShape(16.dp),
                                    singleLine = true,
                                )
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                                OutlinedTextField(
                                    value = rpe,
                                    onValueChange = { rpe = it },
                                    label = { Text("RPE (1–10)") },
                                    placeholder = { Text("Optional") },
                                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                                    modifier = Modifier.weight(0.8f),
                                    shape = RoundedCornerShape(16.dp),
                                    singleLine = true,
                                )
                                OutlinedTextField(
                                    value = notes,
                                    onValueChange = { notes = it },
                                    label = { Text("Notes") },
                                    placeholder = { Text("Optional") },
                                    modifier = Modifier.weight(1.4f),
                                    shape = RoundedCornerShape(16.dp),
                                    singleLine = true,
                                )
                            }

                            Button(
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth(),
                                enabled = exercise.isNotBlank(),
                                onClick = {
                                    val rawLoad = load.parseDecimalUs() ?: 0.0
                                    val kg = if (isImp) VitalisMath.lbsToKg(rawLoad) else rawLoad
                                    val parsedRpe = rpe.parseDecimalUs()?.takeIf { it in 1.0..10.0 }
                                    viewModel.addWorkoutSet(
                                        recordedAt = date.ifBlank { LocalDate.now().toString() },
                                        exercise = exercise,
                                        zone = zone,
                                        weightKg = kg,
                                        reps = reps.trim().toIntOrNull()?.coerceAtLeast(1) ?: 1,
                                        sets = sets.trim().toIntOrNull()?.coerceAtLeast(1) ?: 1,
                                        rpe = parsedRpe,
                                        notes = notes.trim().takeIf { it.isNotBlank() },
                                    )
                                    exercise = ""
                                    load = ""
                                    rpe = ""
                                    notes = ""
                                },
                            ) {
                                Text("Add Workout Entry", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }

            GymTab.HISTORY -> {
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            "Workout History (${filteredWorkouts.size})",
                            style = MaterialTheme.typography.titleMedium,
                        )
                        Row(
                            modifier = Modifier.horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            FilterChip(
                                selected = zoneFilter == null,
                                onClick = { zoneFilter = null },
                                label = { Text("All") },
                            )
                            BodyZone.entries.forEach { z ->
                                FilterChip(
                                    selected = zoneFilter == z,
                                    onClick = { zoneFilter = z },
                                    label = { Text(z.name.lowercase().replaceFirstChar { it.uppercase() }) },
                                )
                            }
                        }
                    }
                }

                if (filteredWorkouts.isEmpty()) {
                    item {
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                text = if (zoneFilter == null) "No workout sets logged yet." else "No ${zoneFilter!!.name.lowercase()} sets logged yet.",
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(20.dp),
                            )
                        }
                    }
                } else {
                    items(items = filteredWorkouts, key = { it.id }) { entry ->
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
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
                                    Text(entry.exercise, style = MaterialTheme.typography.titleMedium)
                                    val displayLoad = if (isImp) VitalisMath.kgToLbs(entry.weightKg) else entry.weightKg
                                    val rpeStr = entry.rpe?.let { " · RPE ${it.formatUs(1)}" }.orEmpty()
                                    Text(
                                        "${entry.recordedAt} · ${entry.zone.name} · ${entry.sets}×${entry.reps} @ ${displayLoad.formatUs(1)} $wtUnit$rpeStr",
                                        fontFamily = VitalisMono,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    entry.notes?.takeIf { it.isNotBlank() }?.let { note ->
                                        Text(
                                            note,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                                Row {
                                    IconButton(onClick = { editingEntry = entry }) {
                                        Icon(Icons.Rounded.Edit, contentDescription = "Edit set", tint = MaterialTheme.colorScheme.primary)
                                    }
                                    IconButton(onClick = { pendingDelete = entry }) {
                                        Icon(Icons.Rounded.Delete, contentDescription = "Delete set", tint = MaterialTheme.colorScheme.error)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showReadinessSheet) {
        val isAlert = dizzyFlag || safetyStatus.severity == "warning" || safetyStatus.severity == "caution"
        VitalisDetailSheet(
            title = "Training Readiness & Deload",
            subtitle = if (isAlert) safetyStatus.title else "Cleared for normal training",
            onDismiss = { showReadinessSheet = false },
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(
                    modifier = Modifier.weight(1f).padding(end = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        "Feeling dizzy or overly fatigued?",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        "Flags a manual deload and pauses progression prompts until you feel steady.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = dizzyFlag,
                    onCheckedChange = { dizzyFlag = it },
                )
            }

            VitalisHairlineDivider()

            VitalisKeyValueRow(
                label = "Status",
                value = if (dizzyFlag) "Deload active" else if (isAlert) safetyStatus.severity.replaceFirstChar { it.uppercase() } else "Ready",
                valueColor = if (isAlert) Color(0xFFD97706) else Color(0xFF15803D),
            )
            VitalisKeyValueRow(
                label = "Regressing sessions",
                value = "${safetyStatus.regressingSessions}",
            )
            VitalisKeyValueRow(
                label = "Deload recommended",
                value = if (safetyStatus.shouldDeload) "Yes" else "No",
                valueColor = if (safetyStatus.shouldDeload) Color(0xFFD97706) else MaterialTheme.colorScheme.onSurface,
            )

            Surface(
                shape = RoundedCornerShape(16.dp),
                color = if (isAlert) {
                    Color(0xFFF59E0B).copy(alpha = 0.12f)
                } else {
                    MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)
                },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        safetyStatus.message,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Text(
                        "Safety guidance: Stop immediately if you experience dizziness, lightheadedness, or chest pain. During a deload, reduce working volume by 40–50% or swap lifting for easy walking and mobility.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }

    selectedExercise?.let { ex ->
        val hint = remember(ex.id, ex.name, ex.repRange, ex.targetSets, profile.workouts) {
            PlanHelper.getDoubleProgressionHint(ex, profile.workouts)
        }
        val prefillAndSwitchToLog: (String) -> Unit = { chosenName ->
            exercise = chosenName
            zone = ex.zone
            sets = ex.targetSets.toString()
            val firstRep = Regex("^(\\d+)").find(ex.repRange.trim())?.groupValues?.get(1)
            if (firstRep != null) reps = firstRep
            selectedExercise = null
            activeTab = GymTab.LOG
        }
        VitalisDetailSheet(
            title = "Exercise Details",
            subtitle = "${ex.name} · ${ex.zone.displayLabel}",
            onDismiss = { selectedExercise = null },
        ) {
            VitalisKeyValueRow("Sets × Reps", "${ex.targetSets} × ${ex.repRange}")
            VitalisKeyValueRow("Rest", "${ex.restSeconds}s")
            VitalisKeyValueRow("RIR target", ex.rirTarget)

            if (hint.message.isNotBlank()) {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = if (hint.ready) {
                        Color(0xFF16A34A).copy(alpha = 0.12f)
                    } else {
                        MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f)
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                Icons.Rounded.TrendingUp,
                                contentDescription = null,
                                tint = if (hint.ready) Color(0xFF15803D) else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(15.dp),
                            )
                            Text(
                                "Double Progression",
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = if (hint.ready) Color(0xFF15803D) else MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        Text(
                            hint.message,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (hint.ready) Color(0xFF15803D) else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

            if (ex.formCues.isNotBlank()) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        "Form cues & notes",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Text(
                        ex.formCues,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (ex.substitutes.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        "Alternatives (tap to log)",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        ex.substitutes.forEach { sub ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.7f),
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .clickable { prefillAndSwitchToLog(sub) },
                            ) {
                                Text(
                                    sub,
                                    fontSize = 12.sp,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                )
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(2.dp))
            Button(
                onClick = { prefillAndSwitchToLog(ex.name) },
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text("Log This Exercise", fontWeight = FontWeight.Bold)
            }
        }
    }

    if (showImportDialog) {
        TrainingPlanImportDialog(
            currentPlan = trainingPlan,
            currentCycle = cyclePlan,
            onDismiss = { showImportDialog = false },
            onSave = { parsed ->
                parsed.trainingPlan?.let { viewModel.updateTrainingPlan(it) }
                parsed.cyclePlan?.let { viewModel.updateCyclePlan(it) }
                parsed.mealTemplates?.let { viewModel.updateMealTemplates(it) }
                showImportDialog = false
            },
        )
    }

    pendingDelete?.let { entry ->
        AlertDialog(
            onDismissRequest = { pendingDelete = null },
            title = { Text("Delete Workout Entry?") },
            text = {
                Text("Remove \"${entry.exercise}\" (${entry.sets}×${entry.reps} on ${entry.recordedAt})? This cannot be undone.")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        viewModel.deleteWorkoutSet(entry.id)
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
        EditWorkoutDialog(
            entry = entry,
            isImp = isImp,
            onDismiss = { editingEntry = null },
            onSave = { updatedDate, updatedExercise, updatedZone, wKg, updatedReps, updatedSets, updatedRpe, updatedNotes ->
                viewModel.updateWorkoutSet(
                    entry.copy(
                        recordedAt = updatedDate,
                        exercise = updatedExercise,
                        zone = updatedZone,
                        weightKg = wKg.coerceAtLeast(0.0),
                        reps = updatedReps.coerceAtLeast(1),
                        sets = updatedSets.coerceAtLeast(1),
                        rpe = updatedRpe,
                        notes = updatedNotes,
                    ),
                )
                editingEntry = null
            },
        )
    }
}

@Composable
private fun GymSegmentedTabs(
    activeTab: GymTab,
    historyCount: Int,
    onSelect: (GymTab) -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            GymTab.entries.forEach { tab ->
                val selected = activeTab == tab
                val label = if (tab == GymTab.HISTORY && historyCount > 0) "${tab.label} ($historyCount)" else tab.label
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = if (selected) MaterialTheme.colorScheme.surface else Color.Transparent,
                    shadowElevation = if (selected) 1.dp else 0.dp,
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .clickable { onSelect(tab) },
                ) {
                    Box(
                        modifier = Modifier.padding(vertical = 8.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            fontSize = 13.sp,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SafetyStatusStrip(
    status: PlanHelper.DeloadSafetyStatus,
    dizzyFlag: Boolean,
    onOpenDetails: () -> Unit,
) {
    val isAlert = dizzyFlag || status.severity == "warning" || status.severity == "caution"
    val dotColor = if (isAlert) Color(0xFFD97706) else Color(0xFF22C55E)
    val labelText = when {
        dizzyFlag -> "Deload active"
        isAlert -> status.title
        else -> "Training Ready"
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp, vertical = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier.weight(1f).padding(end = 10.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(8.dp)
                    .clip(CircleShape)
                    .background(dotColor),
            )
            Text(
                text = labelText,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        VitalisInfoLink(
            text = if (dizzyFlag) "Deload active · Details" else "Feeling dizzy?",
            onClick = onOpenDetails,
            tint = if (isAlert) Color(0xFFD97706) else MaterialTheme.colorScheme.primary,
        )
    }
}

@Composable
private fun ExercisePlanRow(
    exercise: TrainingExercise,
    hint: PlanHelper.DoubleProgressionHint,
    isImp: Boolean,
    onClick: () -> Unit,
) {
    val progressionLabel = if (hint.ready) {
        when {
            hint.incrementLb > 0 -> if (isImp) "+${hint.incrementLb} lb" else "+${hint.incrementKg.formatUs(1)} kg"
            else -> "Progress"
        }
    } else {
        null
    }

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 13.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = exercise.name,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Text(
                text = "${exercise.targetSets} × ${exercise.repRange} · ${exercise.zone.displayLabel}",
                fontFamily = VitalisMono,
                fontSize = 11.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            if (progressionLabel != null) {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = Color(0xFF16A34A).copy(alpha = 0.14f),
                ) {
                    Text(
                        text = progressionLabel,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color(0xFF15803D),
                        fontFamily = VitalisMono,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
            }
            Icon(
                imageVector = Icons.Rounded.ChevronRight,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f),
                modifier = Modifier.size(18.dp),
            )
        }
    }
}

@Composable
private fun TrainingPlanImportDialog(
    currentPlan: TrainingPlanConfig?,
    currentCycle: cc.pyintel.vitalis.domain.CyclePlanConfig?,
    onDismiss: () -> Unit,
    onSave: (PlanHelper.ParsedPlanBundle) -> Unit,
) {
    val context = LocalContext.current
    var jsonText by remember { mutableStateOf("") }
    var parseError by remember { mutableStateOf<String?>(null) }
    var preview by remember { mutableStateOf<PlanHelper.ParsedPlanBundle?>(null) }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
        }.onSuccess { content ->
            jsonText = content
            when (val res = PlanHelper.parseTrainingPlanOrBundleJson(content)) {
                is PlanHelper.ParseResult.Success -> {
                    preview = res.data
                    parseError = null
                }
                is PlanHelper.ParseResult.Error -> {
                    preview = null
                    parseError = res.message
                }
            }
        }.onFailure { err ->
            parseError = err.message ?: "Could not read file."
        }
    }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("AI Prompt & Import Plan") },
        text = {
            Column(
                modifier = Modifier.verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    "Copy the prompt into any AI chatbot, then paste or pick the returned JSON file.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        onClick = {
                            val prompt = PlanHelper.buildTrainingPlanPrompt(
                                currentPlan = currentPlan,
                                currentCycle = currentCycle,
                            )
                            copyToClipboard(context, "Vitalis Training Prompt", prompt)
                        },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Rounded.ContentCopy, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Copy Prompt", fontSize = 12.sp)
                    }
                    OutlinedButton(
                        onClick = { filePicker.launch(arrayOf("application/json", "text/*")) },
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Rounded.UploadFile, contentDescription = null, modifier = Modifier.size(15.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Pick .json", fontSize = 12.sp)
                    }
                }

                OutlinedTextField(
                    value = jsonText,
                    onValueChange = {
                        jsonText = it
                        preview = null
                        parseError = null
                    },
                    label = { Text("Paste JSON") },
                    placeholder = { Text("{ \"trainingPlan\": { ... } }") },
                    shape = RoundedCornerShape(14.dp),
                    minLines = 4,
                    maxLines = 8,
                    modifier = Modifier.fillMaxWidth(),
                )

                TextButton(
                    onClick = {
                        when (val res = PlanHelper.parseTrainingPlanOrBundleJson(jsonText)) {
                            is PlanHelper.ParseResult.Success -> {
                                preview = res.data
                                parseError = null
                            }
                            is PlanHelper.ParseResult.Error -> {
                                preview = null
                                parseError = res.message
                            }
                        }
                    },
                    enabled = jsonText.isNotBlank(),
                    modifier = Modifier.align(Alignment.End),
                ) {
                    Text("Preview JSON", fontWeight = FontWeight.SemiBold)
                }

                parseError?.let { err ->
                    Text(
                        err,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error,
                    )
                }

                preview?.let { bundle ->
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color(0xFF16A34A).copy(alpha = 0.1f),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    Icons.Rounded.CheckCircle,
                                    contentDescription = null,
                                    tint = Color(0xFF15803D),
                                    modifier = Modifier.size(16.dp),
                                )
                                Text(
                                    "Ready to Save",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF15803D),
                                )
                            }
                            bundle.trainingPlan?.let { tp ->
                                Text(
                                    "${tp.name} · ${tp.weeklySchedule.size} days · ${tp.bodyweightBackup.size} backup",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                            bundle.cyclePlan?.let { cp ->
                                Text(
                                    "Cycle: ${cp.startDate} → ${cp.endDate} (Na cap ${cp.sodiumCapMg} mg)",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                            bundle.mealTemplates?.let { mt ->
                                Text(
                                    "Also includes ${mt.size} meal template(s)",
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }
                    }
                }
            }
        },
        confirmButton = {
            Button(
                enabled = preview != null,
                onClick = { preview?.let(onSave) },
            ) {
                Text("Save Plan")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}

private fun copyToClipboard(context: Context, label: String, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
    Toast.makeText(context, "Prompt copied to clipboard", Toast.LENGTH_SHORT).show()
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EditWorkoutDialog(
    entry: WorkoutSetEntry,
    isImp: Boolean,
    onDismiss: () -> Unit,
    onSave: (
        recordedAt: String,
        exercise: String,
        zone: BodyZone,
        weightKg: Double,
        reps: Int,
        sets: Int,
        rpe: Double?,
        notes: String?,
    ) -> Unit,
) {
    val wtUnit = if (isImp) "lb" else "kg"
    var date by remember(entry.id) { mutableStateOf(entry.recordedAt) }
    var exercise by remember(entry.id) { mutableStateOf(entry.exercise) }
    var zone by remember(entry.id) { mutableStateOf(entry.zone) }
    var load by remember(entry.id, isImp) {
        mutableStateOf((if (isImp) VitalisMath.kgToLbs(entry.weightKg) else entry.weightKg).formatUs(1))
    }
    var reps by remember(entry.id) { mutableStateOf(entry.reps.toString()) }
    var sets by remember(entry.id) { mutableStateOf(entry.sets.toString()) }
    var rpe by remember(entry.id) { mutableStateOf(entry.rpe?.formatUs(1).orEmpty()) }
    var notes by remember(entry.id) { mutableStateOf(entry.notes.orEmpty()) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Edit Workout Entry") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                IsoDatePickerField(label = "Date", isoDate = date, onDateSelected = { date = it })
                FlowRow(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    BodyZone.entries.forEach { z ->
                        FilterChip(
                            selected = zone == z,
                            onClick = { zone = z },
                            label = { Text(z.name.lowercase().replaceFirstChar { it.uppercase() }) },
                        )
                    }
                }
                OutlinedTextField(
                    value = exercise,
                    onValueChange = { exercise = it },
                    label = { Text("Exercise") },
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(
                        value = load,
                        onValueChange = { load = it },
                        label = { Text("Load ($wtUnit)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    OutlinedTextField(
                        value = reps,
                        onValueChange = { reps = it },
                        label = { Text("Reps") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                        modifier = Modifier.weight(0.7f),
                    )
                    OutlinedTextField(
                        value = sets,
                        onValueChange = { sets = it },
                        label = { Text("Sets") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                        modifier = Modifier.weight(0.7f),
                    )
                }
                OutlinedTextField(
                    value = rpe,
                    onValueChange = { rpe = it },
                    label = { Text("RPE (1–10)") },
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
                enabled = exercise.isNotBlank(),
                onClick = {
                    val rawLoad = load.parseDecimalUs() ?: 0.0
                    val kg = if (isImp) VitalisMath.lbsToKg(rawLoad) else rawLoad
                    onSave(
                        date.trim().ifEmpty { entry.recordedAt },
                        exercise.trim(),
                        zone,
                        kg,
                        reps.trim().toIntOrNull()?.coerceAtLeast(1) ?: 1,
                        sets.trim().toIntOrNull()?.coerceAtLeast(1) ?: 1,
                        rpe.parseDecimalUs()?.takeIf { it in 1.0..10.0 },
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
