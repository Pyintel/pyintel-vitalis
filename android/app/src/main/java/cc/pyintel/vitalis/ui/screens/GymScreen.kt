package cc.pyintel.vitalis.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cc.pyintel.vitalis.domain.BodyZone
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.domain.WorkoutSetEntry
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.IsoDatePickerField
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.parseDecimalUs
import cc.pyintel.vitalis.ui.theme.VitalisMono
import java.time.LocalDate

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun GymScreen(
    viewModel: VitalisViewModel,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val profile by viewModel.profile.collectAsState()
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    val wtUnit = if (isImp) "lb" else "kg"

    var date by remember { mutableStateOf(LocalDate.now().toString()) }
    var exercise by remember { mutableStateOf("") }
    var zone by remember { mutableStateOf(BodyZone.CHEST) }
    var load by remember { mutableStateOf("") }
    var reps by remember { mutableStateOf("8") }
    var sets by remember { mutableStateOf("3") }
    var rpe by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }
    var zoneFilter by remember { mutableStateOf<BodyZone?>(null) }

    var pendingDelete by remember { mutableStateOf<WorkoutSetEntry?>(null) }
    var editingEntry by remember { mutableStateOf<WorkoutSetEntry?>(null) }

    val filteredWorkouts = remember(profile.workouts, zoneFilter) {
        val list = if (zoneFilter == null) profile.workouts else profile.workouts.filter { it.zone == zoneFilter }
        list.reversed()
    }

    val totalVolumeKg = remember(filteredWorkouts) {
        filteredWorkouts.sumOf { it.weightKg * it.reps * it.sets }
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
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("TRAINING", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text("Gym Workout Log", style = MaterialTheme.typography.headlineMedium)

                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    Card(
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text(
                                if (zoneFilter == null) "Total Volume" else "${zoneFilter!!.name.lowercase().replaceFirstChar { it.uppercase() }} Volume",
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
                        shape = RoundedCornerShape(22.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        modifier = Modifier.weight(1f),
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text("Logged Entries", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text("${filteredWorkouts.size}", fontFamily = VitalisMono, style = MaterialTheme.typography.titleLarge)
                        }
                    }
                }

                Card(
                    shape = RoundedCornerShape(24.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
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
                            shape = RoundedCornerShape(50),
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

                // Zone Filter Bar
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        "Workout History (${filteredWorkouts.size})",
                        style = MaterialTheme.typography.titleMedium,
                    )
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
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
        }

        if (filteredWorkouts.isEmpty()) {
            item {
                Card(
                    shape = RoundedCornerShape(20.dp),
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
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
                            Text(entry.exercise, style = MaterialTheme.typography.titleMedium)
                            val displayLoad = if (isImp) VitalisMath.kgToLbs(entry.weightKg) else entry.weightKg
                            val rpeStr = entry.rpe?.let { " · RPE ${it.formatUs(1)}" }.orEmpty()
                            Text(
                                "${entry.recordedAt} · ${entry.zone.name} · ${entry.sets}×${entry.reps} @ ${displayLoad.formatUs(1)} $wtUnit$rpeStr",
                                fontFamily = VitalisMono,
                                style = MaterialTheme.typography.bodyMedium,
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
