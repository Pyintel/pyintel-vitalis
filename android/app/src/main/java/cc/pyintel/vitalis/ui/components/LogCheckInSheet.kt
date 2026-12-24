package cc.pyintel.vitalis.ui.components

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import cc.pyintel.vitalis.domain.RegionalBiometrics
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import java.time.LocalDate

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LogCheckInSheet(
    unitSystem: UnitSystem,
    defaultHeightCm: Double?,
    defaultSystolicBp: Int? = null,
    defaultDiastolicBp: Int? = null,
    existingRegional: RegionalBiometrics = RegionalBiometrics(),
    onDismiss: () -> Unit,
    onSave: (
        recordedAt: String,
        weightKg: Double,
        heightCm: Double,
        restingHrBpm: Int?,
        waistCm: Double?,
        bodyFatPct: Double?,
        systolicBp: Int?,
        diastolicBp: Int?,
        notes: String?,
    ) -> Unit,
    onSaveBloodPressure: (recordedAt: String, systolicBp: Int, diastolicBp: Int) -> Unit,
    onSaveRegional: ((recordedAt: String, patch: RegionalBiometrics.() -> RegionalBiometrics) -> Unit)? = null,
) {
    val isImp = unitSystem == UnitSystem.IMPERIAL
    val lenUnit = if (isImp) "in" else "cm"
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    var date by remember { mutableStateOf(LocalDate.now().toString()) }
    var time by remember { mutableStateOf(currentLocalTimeHhMm()) }
    var weight by remember { mutableStateOf("") }
    var feet by remember(defaultHeightCm, isImp) {
        mutableStateOf(defaultHeightCm?.let { VitalisMath.cmToFeetInches(it).first.toString() } ?: "")
    }
    var inches by remember(defaultHeightCm, isImp) {
        mutableStateOf(defaultHeightCm?.let { VitalisMath.cmToFeetInches(it).second.toString() } ?: "")
    }
    var heightCmText by remember(defaultHeightCm, isImp) {
        mutableStateOf(defaultHeightCm?.formatUs(1) ?: "")
    }
    var waist by remember { mutableStateOf("") }
    var hr by remember { mutableStateOf("") }

    // Leave BP fields BLANK on open so weight check-ins never silently re-log old BP
    var systolicText by remember { mutableStateOf("") }
    var diastolicText by remember { mutableStateOf("") }
    var bf by remember { mutableStateOf("") }
    var notes by remember { mutableStateOf("") }

    // Expandable Regional & Recovery section
    var showRegional by remember { mutableStateOf(false) }
    var neck by remember { mutableStateOf("") }
    var chest by remember { mutableStateOf("") }
    var chestBreadth by remember { mutableStateOf("") }
    var shoulders by remember { mutableStateOf("") }
    var hips by remember { mutableStateOf("") }
    var bicepLeft by remember { mutableStateOf("") }
    var bicepRight by remember { mutableStateOf("") }
    var forearm by remember { mutableStateOf("") }
    var thigh by remember { mutableStateOf("") }
    var calf by remember { mutableStateOf("") }
    var sleepHours by remember { mutableStateOf("") }
    var hrvMs by remember { mutableStateOf("") }
    var spo2Pct by remember { mutableStateOf("") }
    var respirationBpm by remember { mutableStateOf("") }
    var hydrationLiters by remember { mutableStateOf("") }
    var steps by remember { mutableStateOf("") }

    var error by remember { mutableStateOf<String?>(null) }

    val liveSys = systolicText.trim().toIntOrNull()?.takeIf { it in 60..260 }
    val liveDia = diastolicText.trim().toIntOrNull()?.takeIf { it in 35..160 }
    val liveBpStage = if (liveSys != null && liveDia != null) {
        when {
            liveSys < 120 && liveDia < 80 -> "Normal"
            liveSys < 130 && liveDia < 80 -> "Elevated"
            liveSys < 140 || liveDia < 90 -> "Stage 1"
            else -> "Stage 2"
        }
    } else null

    fun lenPlaceholder(cm: Double?): String? = cm?.let {
        (if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1)
    }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheetState) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 12.dp)
                .padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Log Check-In or Blood Pressure",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onSurface,
            )

            error?.let {
                Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                IsoDatePickerField(
                    label = "Date",
                    isoDate = date,
                    onDateSelected = { date = it },
                    modifier = Modifier.weight(1.15f),
                )
                IsoTimePickerField(
                    label = "Time",
                    timeHhMm = time,
                    onTimeSelected = { time = it },
                    modifier = Modifier.weight(0.85f),
                )
            }

            OutlinedTextField(
                value = weight,
                onValueChange = { weight = it },
                label = { Text("Weight (${if (isImp) "lb" else "kg"}) — optional for BP/stats") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                singleLine = true,
            )

            if (isImp) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = feet,
                        onValueChange = { feet = it },
                        label = { Text("Height (ft)") },
                        placeholder = { Text("2–8") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(16.dp),
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = inches,
                        onValueChange = { inches = it },
                        label = { Text("Height (in)") },
                        placeholder = { Text("0–11") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(16.dp),
                        singleLine = true,
                    )
                }
            } else {
                OutlinedTextField(
                    value = heightCmText,
                    onValueChange = { heightCmText = it },
                    label = { Text("Height (cm)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    singleLine = true,
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedTextField(
                    value = waist,
                    onValueChange = { waist = it },
                    label = { Text("Waist ($lenUnit)") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(16.dp),
                    singleLine = true,
                )
                OutlinedTextField(
                    value = hr,
                    onValueChange = { hr = it },
                    label = { Text("Resting HR") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(16.dp),
                    singleLine = true,
                )
            }

            Text(
                text = "Blood Pressure (mmHg — leave blank unless measuring)",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                OutlinedTextField(
                    value = systolicText,
                    onValueChange = { systolicText = it },
                    label = { Text("Systolic (top)") },
                    placeholder = { Text(defaultSystolicBp?.toString()?.let { "Prev $it" } ?: "120") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(16.dp),
                    singleLine = true,
                )
                OutlinedTextField(
                    value = diastolicText,
                    onValueChange = { diastolicText = it },
                    label = { Text("Diastolic (bottom)") },
                    placeholder = { Text(defaultDiastolicBp?.toString()?.let { "Prev $it" } ?: "80") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(16.dp),
                    singleLine = true,
                )
            }
            liveBpStage?.let { stage ->
                Text(
                    text = "AHA Stage: $stage ($liveSys/$liveDia mmHg)",
                    style = MaterialTheme.typography.labelSmall,
                    color = if (stage == "Normal") MaterialTheme.colorScheme.secondary else MaterialTheme.colorScheme.tertiary,
                )
            }

            OutlinedTextField(
                value = bf,
                onValueChange = { bf = it },
                label = { Text("Body Fat % (optional)") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                singleLine = true,
            )

            // Expandable Regional & Recovery Section
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { showRegional = !showRegional }
                            .padding(horizontal = 14.dp, vertical = 12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = "Regional & Recovery",
                                style = MaterialTheme.typography.titleMedium,
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                            Text(
                                text = "Tape circumferences, sleep, HRV, SpO2, hydration & steps",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Icon(
                            imageVector = if (showRegional) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                            contentDescription = if (showRegional) "Collapse section" else "Expand section",
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    AnimatedVisibility(visible = showRegional) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f))

                            Text("Circumferences ($lenUnit)", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("Neck", neck, { neck = it }, lenPlaceholder(existingRegional.neckCm), Modifier.weight(1f))
                                RegionalNumField("Chest", chest, { chest = it }, lenPlaceholder(existingRegional.chestCm), Modifier.weight(1f))
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("Chest Breadth", chestBreadth, { chestBreadth = it }, lenPlaceholder(existingRegional.chestBreadthCm), Modifier.weight(1f))
                                RegionalNumField("Shoulders", shoulders, { shoulders = it }, lenPlaceholder(existingRegional.shoulderCm), Modifier.weight(1f))
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("Hips", hips, { hips = it }, lenPlaceholder(existingRegional.hipsCm), Modifier.weight(1f))
                                RegionalNumField("Forearm", forearm, { forearm = it }, lenPlaceholder(existingRegional.forearmCm), Modifier.weight(1f))
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("Bicep L", bicepLeft, { bicepLeft = it }, lenPlaceholder(existingRegional.bicepLeftCm), Modifier.weight(1f))
                                RegionalNumField("Bicep R", bicepRight, { bicepRight = it }, lenPlaceholder(existingRegional.bicepRightCm), Modifier.weight(1f))
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("Thigh", thigh, { thigh = it }, lenPlaceholder(existingRegional.thighCm), Modifier.weight(1f))
                                RegionalNumField("Calf", calf, { calf = it }, lenPlaceholder(existingRegional.calfCm), Modifier.weight(1f))
                            }

                            Text("Recovery & Activity", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("Sleep (hrs)", sleepHours, { sleepHours = it }, existingRegional.sleepHours?.formatUs(1), Modifier.weight(1f))
                                RegionalNumField("HRV (ms)", hrvMs, { hrvMs = it }, existingRegional.hrvMs?.toString(), Modifier.weight(1f), isInt = true)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("SpO2 (%)", spo2Pct, { spo2Pct = it }, existingRegional.spo2Pct?.formatUs(1), Modifier.weight(1f))
                                RegionalNumField("Resp (/min)", respirationBpm, { respirationBpm = it }, existingRegional.respirationBpm?.formatUs(1), Modifier.weight(1f))
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                RegionalNumField("Hydration (L)", hydrationLiters, { hydrationLiters = it }, existingRegional.hydrationLiters?.formatUs(1), Modifier.weight(1f))
                                RegionalNumField("Steps", steps, { steps = it }, existingRegional.dailySteps?.toString(), Modifier.weight(1f), isInt = true)
                            }
                        }
                    }
                }
            }

            OutlinedTextField(
                value = notes,
                onValueChange = { notes = it },
                label = { Text("Notes (optional)") },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                maxLines = 2,
            )

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                TextButton(onClick = onDismiss) { Text("Cancel") }
                Button(
                    shape = RoundedCornerShape(50),
                    onClick = {
                        error = null
                        val effectiveTimestamp = combineDateAndTime(date, time)
                        val sys = systolicText.trim().toIntOrNull()?.takeIf { it in 60..260 }
                        val dia = diastolicText.trim().toIntOrNull()?.takeIf { it in 35..160 }
                        val partialBp = (systolicText.isNotBlank() || diastolicText.isNotBlank()) && (sys == null || dia == null)
                        if (partialBp) {
                            error = "Enter both valid Systolic (60–260) and Diastolic (35–160) values, or leave both blank."
                            return@Button
                        }

                        val wVal = weight.parseDecimalUs()
                        val hCm = if (weight.isNotBlank() && wVal != null && wVal > 0.0) {
                            if (isImp) {
                                val ft = feet.trim().toIntOrNull()
                                val inc = inches.trim().toIntOrNull() ?: 0
                                if (ft == null || ft !in 2..8 || inc !in 0..11) {
                                    error = "Height must be 2–8 ft and 0–11 in."
                                    return@Button
                                }
                                VitalisMath.feetInchesToCm(ft, inc)
                            } else {
                                val cm = heightCmText.parseDecimalUs()
                                if (cm == null || cm !in 50.0..280.0) {
                                    error = "Enter a valid height between 50 and 280 cm."
                                    return@Button
                                }
                                cm
                            }
                        } else {
                            null
                        }

                        fun parseLenCm(raw: String): Double? =
                            raw.parseDecimalUs()?.takeIf { it > 0.0 }?.let {
                                if (isImp) VitalisMath.inchesToCm(it) else it
                            }

                        val pNeck = parseLenCm(neck)
                        val pChest = parseLenCm(chest)
                        val pChestBreadth = parseLenCm(chestBreadth)
                        val pShoulders = parseLenCm(shoulders)
                        val pHips = parseLenCm(hips)
                        val pBicepL = parseLenCm(bicepLeft)
                        val pBicepR = parseLenCm(bicepRight)
                        val pForearm = parseLenCm(forearm)
                        val pThigh = parseLenCm(thigh)
                        val pCalf = parseLenCm(calf)
                        val pSleep = sleepHours.parseDecimalUs()?.takeIf { it in 0.5..24.0 }
                        val pHrv = hrvMs.trim().toIntOrNull()?.takeIf { it in 5..300 }
                        val pSpo2 = spo2Pct.parseDecimalUs()?.takeIf { it in 50.0..100.0 }
                        val pResp = respirationBpm.parseDecimalUs()?.takeIf { it in 4.0..60.0 }
                        val pHydration = hydrationLiters.parseDecimalUs()?.takeIf { it in 0.1..20.0 }
                        val pSteps = steps.trim().toIntOrNull()?.takeIf { it in 0..200000 }

                        val hasRegional = listOf<Any?>(
                            pNeck, pChest, pChestBreadth, pShoulders, pHips,
                            pBicepL, pBicepR, pForearm, pThigh, pCalf,
                            pSleep, pHrv, pSpo2, pResp, pHydration, pSteps,
                        ).any { it != null }

                        if (hasRegional && onSaveRegional != null) {
                            onSaveRegional(effectiveTimestamp) {
                                copy(
                                    neckCm = pNeck ?: this.neckCm,
                                    chestCm = pChest ?: this.chestCm,
                                    chestBreadthCm = pChestBreadth ?: this.chestBreadthCm,
                                    shoulderCm = pShoulders ?: this.shoulderCm,
                                    hipsCm = pHips ?: this.hipsCm,
                                    bicepLeftCm = pBicepL ?: this.bicepLeftCm,
                                    bicepRightCm = pBicepR ?: this.bicepRightCm,
                                    forearmCm = pForearm ?: this.forearmCm,
                                    thighCm = pThigh ?: this.thighCm,
                                    calfCm = pCalf ?: this.calfCm,
                                    sleepHours = pSleep ?: this.sleepHours,
                                    hrvMs = pHrv ?: this.hrvMs,
                                    spo2Pct = pSpo2 ?: this.spo2Pct,
                                    respirationBpm = pResp ?: this.respirationBpm,
                                    hydrationLiters = pHydration ?: this.hydrationLiters,
                                    dailySteps = pSteps ?: this.dailySteps,
                                    updatedAt = effectiveTimestamp,
                                )
                            }
                        }

                        if (wVal != null && wVal > 0.0 && hCm != null && hCm > 0.0) {
                            val wKg = if (isImp) VitalisMath.lbsToKg(wVal) else wVal
                            val waistCm = parseLenCm(waist)
                            onSave(
                                effectiveTimestamp,
                                wKg,
                                hCm,
                                hr.trim().toIntOrNull()?.takeIf { it in 25..220 },
                                waistCm,
                                bf.parseDecimalUs()?.takeIf { it in 2.0..70.0 },
                                sys,
                                dia,
                                notes.trim().takeIf { it.isNotBlank() },
                            )
                            onDismiss()
                        } else if (weight.isBlank() && sys != null && dia != null) {
                            onSaveBloodPressure(effectiveTimestamp, sys, dia)
                            onDismiss()
                        } else if (weight.isBlank() && hasRegional && onSaveRegional != null) {
                            onDismiss()
                        } else {
                            error = "Enter weight & height for a full check-in, Systolic + Diastolic for BP, or regional stats."
                        }
                    },
                ) {
                    Text(
                        text = if (weight.isBlank() && liveBpStage != null) "Save Blood Pressure" else "Save Check-In",
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        }
    }
}

@Composable
private fun RegionalNumField(
    label: String,
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String?,
    modifier: Modifier = Modifier,
    isInt: Boolean = false,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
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
