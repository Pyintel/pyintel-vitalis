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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.UploadFile
import androidx.compose.material.icons.rounded.Warning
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
import cc.pyintel.vitalis.domain.MealTemplate
import cc.pyintel.vitalis.domain.NutritionConfig
import cc.pyintel.vitalis.domain.PlanHelper
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.CalorieArcGauge
import cc.pyintel.vitalis.ui.components.MacroProgressTile
import cc.pyintel.vitalis.ui.components.VitalisDetailSheet
import cc.pyintel.vitalis.ui.components.VitalisHairlineDivider
import cc.pyintel.vitalis.ui.components.VitalisInfoLink
import cc.pyintel.vitalis.ui.components.VitalisKeyValueRow
import cc.pyintel.vitalis.ui.components.VitalisVizColors
import cc.pyintel.vitalis.ui.components.WeekCalendarStrip
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.parseDecimalUs
import cc.pyintel.vitalis.ui.theme.VitalisMono
import java.time.LocalDate
import kotlin.math.roundToInt

private val DEFAULT_MEALS = listOf("Breakfast", "Lunch", "Dinner", "Snacks")

private enum class NutritionTab(val label: String) {
    TODAY("Today"),
    TEMPLATES("Templates"),
    SETUP("Setup"),
}

@Composable
fun NutritionScreen(
    viewModel: VitalisViewModel,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val profile by viewModel.profile.collectAsState()
    val nutrition = profile.nutrition
    val config = nutrition?.config
    val targets = config?.targets
    val templates = nutrition?.templates.orEmpty()
    val meals = config?.meals?.takeIf { it.isNotEmpty() } ?: DEFAULT_MEALS
    var selectedDayIso by remember { mutableStateOf(LocalDate.now().toString()) }
    val today = selectedDayIso
    val todayEntries = remember(nutrition?.entries, today) {
        nutrition?.entries.orEmpty().filter { it.date == today }
    }

    val sodiumCapMg = remember(config, profile.cyclePlan) {
        config?.targets?.custom?.get("sodiumMg")
            ?: profile.cyclePlan?.sodiumCapMg?.toDouble()
            ?: 2000.0
    }
    val sodiumSummary = remember(nutrition?.entries, today, sodiumCapMg) {
        PlanHelper.getDailySodiumSummary(nutrition?.entries.orEmpty(), today, sodiumCapMg)
    }
    val ironWarnings = remember(nutrition?.entries, profile.carePlans, today) {
        PlanHelper.getIronDairyTimingWarnings(nutrition?.entries.orEmpty(), profile.carePlans, today)
    }
    val dietNotes = remember(profile.carePlans) {
        profile.carePlans.mapNotNull { it.dietNotes?.takeIf { d -> d.isNotBlank() } }
    }

    var activeTab by remember { mutableStateOf(NutritionTab.TODAY) }
    var showImportDialog by remember { mutableStateOf(false) }
    var showTargetsSheet by remember { mutableStateOf(false) }
    var showAddFoodSheet by remember { mutableStateOf(false) }
    var expandedTemplateIds by remember { mutableStateOf(setOf<String>()) }
    var warningsExpanded by remember { mutableStateOf(false) }

    // Today quick-add state
    var name by remember { mutableStateOf("") }
    var meal by remember(meals) { mutableStateOf(meals.first()) }
    var calories by remember { mutableStateOf("") }
    var protein by remember { mutableStateOf("") }
    var carbs by remember { mutableStateOf("") }
    var fat by remember { mutableStateOf("") }
    var sodium by remember { mutableStateOf("") }
    var dairyTagged by remember { mutableStateOf(false) }

    val totalCal = todayEntries.sumOf { it.calories }
    val totalPro = todayEntries.sumOf { it.proteinG }
    val totalCarb = todayEntries.sumOf { it.carbsG }
    val totalFat = todayEntries.sumOf { it.fatG }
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
                        "DAILY INTAKE",
                        style = MaterialTheme.typography.labelSmall,
                        letterSpacing = 1.2.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text("Nutrition", style = MaterialTheme.typography.headlineMedium)
                        if (activeTab == NutritionTab.TEMPLATES && templates.isNotEmpty()) {
                            OutlinedButton(
                                onClick = { showImportDialog = true },
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                modifier = Modifier.height(34.dp),
                            ) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(15.dp))
                                Spacer(Modifier.width(5.dp))
                                Text("AI / Import", fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }

                NutritionSegmentedTabs(
                    activeTab = activeTab,
                    templateCount = templates.size,
                    onSelect = { activeTab = it },
                )
            }
        }

        when (activeTab) {
            NutritionTab.TODAY -> {
                // 7-day rolling calendar strip
                item {
                    val selectedLocalDate = remember(today) {
                        runCatching { LocalDate.parse(today) }.getOrDefault(LocalDate.now())
                    }
                    val loggedDates = remember(nutrition?.entries) {
                        nutrition?.entries.orEmpty()
                            .mapNotNull { runCatching { LocalDate.parse(it.date.take(10)) }.getOrNull() }
                            .toSet()
                    }
                    WeekCalendarStrip(
                        selectedDate = selectedLocalDate,
                        onSelectDate = { selectedDayIso = it.toString() },
                        loggedDates = loggedDates,
                    )
                }

                // Compact Iron/Dairy timing warning strip (ONLY shown when triggered)
                if (ironWarnings.isNotEmpty()) {
                    item {
                        IronDairyWarningStrip(
                            warnings = ironWarnings,
                            expanded = warningsExpanded,
                            onToggle = { warningsExpanded = !warningsExpanded },
                        )
                    }
                }

                // Visual Hero: Calorie Arc + 3-Column Macro Row
                item {
                    Card(
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = cardBorder,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 18.dp, vertical = 18.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(14.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text("Today", style = MaterialTheme.typography.titleMedium)
                                VitalisInfoLink(
                                    text = "Targets",
                                    onClick = { showTargetsSheet = true },
                                )
                            }

                            CalorieArcGauge(
                                consumed = totalCal,
                                target = targets?.calories ?: 2000.0,
                                size = 188.dp,
                                strokeWidth = 18.dp,
                                accentColor = MaterialTheme.colorScheme.primary,
                            )

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(14.dp),
                            ) {
                                MacroProgressTile(
                                    label = "Protein",
                                    loggedGrams = totalPro,
                                    targetGrams = targets?.proteinG ?: 150.0,
                                    accentColor = VitalisVizColors.protein(),
                                    modifier = Modifier.weight(1f),
                                )
                                MacroProgressTile(
                                    label = "Carbs",
                                    loggedGrams = totalCarb,
                                    targetGrams = targets?.carbsG ?: 200.0,
                                    accentColor = VitalisVizColors.carbs(),
                                    modifier = Modifier.weight(1f),
                                )
                                MacroProgressTile(
                                    label = "Fat",
                                    loggedGrams = totalFat,
                                    targetGrams = targets?.fatG ?: 65.0,
                                    accentColor = VitalisVizColors.fat(),
                                    modifier = Modifier.weight(1f),
                                )
                            }

                            VitalisHairlineDivider()

                            MacroBar(
                                label = "Sodium",
                                value = sodiumSummary.totalMg,
                                target = sodiumSummary.capMg,
                                unit = "mg",
                                barColor = when (sodiumSummary.status) {
                                    "over" -> MaterialTheme.colorScheme.error
                                    "approaching" -> Color(0xFFD97706)
                                    else -> MaterialTheme.colorScheme.primary
                                },
                            )
                        }
                    }
                }

                // Primary action row freeing Today screen for logged meals
                item {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Button(
                            onClick = { showAddFoodSheet = true },
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
                        ) {
                            Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Add Food", fontSize = 14.sp, fontWeight = FontWeight.Bold)
                        }
                        if (templates.isNotEmpty()) {
                            VitalisInfoLink(
                                text = "Templates",
                                showInfoIcon = false,
                                onClick = { activeTab = NutritionTab.TEMPLATES },
                            )
                        }
                    }
                }

                item {
                    Text(
                        "Today's Log (${todayEntries.size})",
                        style = MaterialTheme.typography.titleMedium,
                    )
                }

                if (todayEntries.isEmpty()) {
                    item {
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                "Nothing logged today yet.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }
                } else {
                    items(items = todayEntries.reversed(), key = { it.id }) { entry ->
                        Card(
                            shape = RoundedCornerShape(14.dp),
                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                            border = cardBorder,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(start = 16.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(entry.name, style = MaterialTheme.typography.titleMedium)
                                    val timeStr = entry.loggedAt?.let { " · ${VitalisMath.formatDateTimeLabel(it)}" }.orEmpty()
                                    val naStr = entry.sodiumMg?.let { " · Na ${it.roundToInt()}mg" }.orEmpty()
                                    val dairyStr = if (entry.dairyTagged == true) " · Dairy" else ""
                                    Text(
                                        "${entry.meal}$timeStr · ${entry.calories.roundToInt()} kcal · P ${entry.proteinG.formatUs(0)}g C ${entry.carbsG.formatUs(0)}g F ${entry.fatG.formatUs(0)}g$naStr$dairyStr",
                                        fontFamily = VitalisMono,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                IconButton(onClick = { viewModel.deleteFoodEntry(entry.id) }) {
                                    Icon(Icons.Rounded.Delete, contentDescription = "Delete food", tint = MaterialTheme.colorScheme.error)
                                }
                            }
                        }
                    }
                }
            }

            NutritionTab.TEMPLATES -> {
                if (templates.isEmpty()) {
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
                                Text("No Meal Templates Yet", style = MaterialTheme.typography.titleMedium)
                                Text(
                                    "Create reusable meals with any AI chatbot and paste or import the JSON for one-tap logging.",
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
                    items(items = templates, key = { it.id }) { tpl ->
                        val expanded = tpl.id in expandedTemplateIds
                        MealTemplateCard(
                            template = tpl,
                            expanded = expanded,
                            cardBorder = cardBorder,
                            onToggleExpand = {
                                expandedTemplateIds = if (expanded) {
                                    expandedTemplateIds - tpl.id
                                } else {
                                    expandedTemplateIds + tpl.id
                                }
                            },
                            onLog = { viewModel.logMealTemplate(tpl, today) },
                        )
                    }
                }
            }

            NutritionTab.SETUP -> {
                item {
                    Card(
                        shape = RoundedCornerShape(14.dp),
                        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                        border = cardBorder,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text("Targets & Profile", style = MaterialTheme.typography.titleMedium)
                            if (config == null) {
                                Text(
                                    "No nutrition targets configured yet. Set them up on Vitalis Web or import meal templates via JSON.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else {
                                SetupInfoRow("Goal", config.goal.replace('_', ' '))
                                config.dietStyle?.takeIf { it.isNotBlank() }?.let { SetupInfoRow("Diet Style", it) }
                                SetupInfoRow("Calories", "${config.targets.calories.roundToInt()} kcal")
                                config.targets.proteinG?.let { SetupInfoRow("Protein", "${it.roundToInt()} g") }
                                config.targets.carbsG?.let { SetupInfoRow("Carbs", "${it.roundToInt()} g") }
                                config.targets.fatG?.let { SetupInfoRow("Fat", "${it.roundToInt()} g") }
                                config.targets.fiberG?.let { SetupInfoRow("Fiber", "${it.roundToInt()} g") }
                                SetupInfoRow("Sodium Cap", "${sodiumCapMg.roundToInt()} mg")
                                config.targets.waterMl?.let { SetupInfoRow("Water", "${it.roundToInt()} mL") }
                                if (config.restrictions.isNotEmpty()) {
                                    SetupInfoRow("Restrictions", config.restrictions.joinToString(", "))
                                }
                                if (config.meals.isNotEmpty()) {
                                    SetupInfoRow("Meal Slots", config.meals.joinToString(", "))
                                }
                                config.notes?.takeIf { it.isNotBlank() }?.let {
                                    Text(
                                        it,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.padding(top = 4.dp),
                                    )
                                }
                            }

                            OutlinedButton(
                                onClick = {
                                    activeTab = NutritionTab.TEMPLATES
                                    showImportDialog = true
                                },
                                shape = RoundedCornerShape(10.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("AI Prompt & Import Meal Templates", fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    }
                }
            }
        }
    }

    if (showTargetsSheet) {
        VitalisDetailSheet(
            title = "Nutrition Targets & Care Notes",
            subtitle = config?.goal?.replace('_', ' ')?.replaceFirstChar { it.uppercase() } ?: "Daily targets & timing guidance",
            onDismiss = { showTargetsSheet = false },
        ) {
            Text(
                "Sodium Cap Breakdown",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
            )
            VitalisKeyValueRow("Daily cap", "${sodiumSummary.capMg.roundToInt()} mg")
            VitalisKeyValueRow(
                label = "Logged today",
                value = "${sodiumSummary.totalMg.roundToInt()} mg (${sodiumSummary.pctOfCap}%)",
                valueColor = when (sodiumSummary.status) {
                    "over" -> MaterialTheme.colorScheme.error
                    "approaching" -> Color(0xFFD97706)
                    else -> MaterialTheme.colorScheme.onSurface
                },
            )
            if (sodiumSummary.overageMg > 0.0) {
                VitalisKeyValueRow(
                    label = "Over cap by",
                    value = "${sodiumSummary.overageMg.roundToInt()} mg",
                    valueColor = MaterialTheme.colorScheme.error,
                )
            } else {
                VitalisKeyValueRow(
                    label = "Remaining",
                    value = "${sodiumSummary.remainingMg.roundToInt()} mg",
                )
            }
            VitalisKeyValueRow(
                label = "Tracked entries",
                value = "${sodiumSummary.trackedCount}/${sodiumSummary.entryCount}",
            )

            if (targets != null) {
                VitalisHairlineDivider()
                Text(
                    "Macro Targets",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                )
                VitalisKeyValueRow("Calories", "${targets.calories.roundToInt()} kcal")
                targets.proteinG?.let { VitalisKeyValueRow("Protein", "${it.roundToInt()} g") }
                targets.carbsG?.let { VitalisKeyValueRow("Carbs", "${it.roundToInt()} g") }
                targets.fatG?.let { VitalisKeyValueRow("Fat", "${it.roundToInt()} g") }
                targets.fiberG?.let { VitalisKeyValueRow("Fiber", "${it.roundToInt()} g") }
                targets.waterMl?.let { VitalisKeyValueRow("Water", "${it.roundToInt()} mL") }
            }

            if (dietNotes.isNotEmpty() || !config?.notes.isNullOrBlank()) {
                VitalisHairlineDivider()
                Text(
                    "Care Plan Diet Notes",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                )
                dietNotes.forEach { note ->
                    Text(
                        "• $note",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                config?.notes?.takeIf { it.isNotBlank() }?.let { note ->
                    Text(
                        note,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            VitalisHairlineDivider()
            Text(
                "Iron & Dairy Timing",
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
            )
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    "Calcium in dairy can reduce iron absorption. Keep dairy-containing meals or drinks spaced at least 2 hours from iron supplements or iron-focused meals. Tag foods containing dairy when logging to get automatic timing alerts.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(12.dp),
                )
            }
        }
    }

    if (showAddFoodSheet) {
        VitalisDetailSheet(
            title = "Add Food",
            subtitle = "Logging to $meal · $today",
            onDismiss = { showAddFoodSheet = false },
        ) {
            Row(
                modifier = Modifier.horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                meals.forEach { slot ->
                    val selected = meal == slot
                    Surface(
                        shape = RoundedCornerShape(10.dp),
                        color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f),
                        modifier = Modifier
                            .clip(RoundedCornerShape(10.dp))
                            .clickable { meal = slot },
                    ) {
                        Text(
                            slot,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                        )
                    }
                }
            }
            OutlinedTextField(
                value = name,
                onValueChange = { name = it },
                label = { Text("Food name") },
                singleLine = true,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth(),
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    value = calories,
                    onValueChange = { calories = it },
                    label = { Text("kcal") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = protein,
                    onValueChange = { protein = it },
                    label = { Text("P (g)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = carbs,
                    onValueChange = { carbs = it },
                    label = { Text("C (g)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f),
                )
                OutlinedTextField(
                    value = fat,
                    onValueChange = { fat = it },
                    label = { Text("F (g)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f),
                )
            }
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                OutlinedTextField(
                    value = sodium,
                    onValueChange = { sodium = it },
                    label = { Text("Sodium (mg)") },
                    placeholder = { Text("Optional") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f),
                )
                FilterChip(
                    selected = dairyTagged,
                    onClick = { dairyTagged = !dairyTagged },
                    label = { Text("Dairy") },
                )
            }
            Button(
                onClick = {
                    val cal = calories.parseDecimalUs() ?: return@Button
                    if (name.isBlank()) return@Button
                    viewModel.addFoodEntry(
                        date = today,
                        meal = meal,
                        name = name,
                        calories = cal,
                        proteinG = protein.parseDecimalUs() ?: 0.0,
                        carbsG = carbs.parseDecimalUs() ?: 0.0,
                        fatG = fat.parseDecimalUs() ?: 0.0,
                        sodiumMg = sodium.parseDecimalUs(),
                        dairyTagged = if (dairyTagged) true else null,
                    )
                    name = ""
                    calories = ""
                    protein = ""
                    carbs = ""
                    fat = ""
                    sodium = ""
                    dairyTagged = false
                    showAddFoodSheet = false
                },
                enabled = name.isNotBlank() && (calories.parseDecimalUs() ?: -1.0) >= 0.0,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Rounded.Add, contentDescription = null)
                Text("  Save to $meal", fontWeight = FontWeight.Bold)
            }
        }
    }

    if (showImportDialog) {
        MealTemplatesImportDialog(
            config = config,
            dietNotes = dietNotes,
            existingTemplates = templates,
            onDismiss = { showImportDialog = false },
            onSave = { parsedTemplates ->
                viewModel.updateMealTemplates(parsedTemplates)
                showImportDialog = false
            },
        )
    }
}

@Composable
private fun NutritionSegmentedTabs(
    activeTab: NutritionTab,
    templateCount: Int,
    onSelect: (NutritionTab) -> Unit,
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
            NutritionTab.entries.forEach { tab ->
                val selected = activeTab == tab
                val label = if (tab == NutritionTab.TEMPLATES && templateCount > 0) "${tab.label} ($templateCount)" else tab.label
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
private fun IronDairyWarningStrip(
    warnings: List<PlanHelper.IronDairyTimingWarning>,
    expanded: Boolean,
    onToggle: () -> Unit,
) {
    val hasStrongWarning = warnings.any { it.severity == "warning" }
    val bg = if (hasStrongWarning) {
        MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.72f)
    } else {
        MaterialTheme.colorScheme.tertiaryContainer.copy(alpha = 0.4f)
    }
    val tint = if (hasStrongWarning) {
        MaterialTheme.colorScheme.onErrorContainer
    } else {
        MaterialTheme.colorScheme.onTertiaryContainer
    }

    Surface(
        shape = RoundedCornerShape(16.dp),
        color = bg,
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onToggle() },
    ) {
        Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                ) {
                    Icon(Icons.Rounded.Warning, contentDescription = null, tint = tint, modifier = Modifier.size(15.dp))
                    Text(
                        "${warnings.size} Iron / Dairy timing note${if (warnings.size == 1) "" else "s"}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = tint,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                if (expanded) {
                    Icon(
                        Icons.Rounded.ExpandLess,
                        contentDescription = "Collapse",
                        tint = tint,
                        modifier = Modifier.size(18.dp),
                    )
                } else {
                    VitalisInfoLink(
                        text = "Why?",
                        onClick = onToggle,
                        tint = tint,
                    )
                }
            }
            AnimatedVisibility(visible = expanded) {
                Column(
                    modifier = Modifier.padding(top = 6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    warnings.forEach { w ->
                        Text(
                            "• ${w.message}",
                            style = MaterialTheme.typography.bodySmall,
                            color = tint,
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun MealTemplateCard(
    template: MealTemplate,
    expanded: Boolean,
    cardBorder: BorderStroke,
    onToggleExpand: () -> Unit,
    onLog: () -> Unit,
) {
    val hasDetails = template.items.isNotEmpty() || !template.notes.isNullOrBlank()
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        border = cardBorder,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = hasDetails) { onToggleExpand() },
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(
                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        template.slot.uppercase(),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        template.name,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Button(
                    onClick = onLog,
                    shape = RoundedCornerShape(10.dp),
                    contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                    modifier = Modifier.height(36.dp),
                ) {
                    Icon(Icons.Rounded.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(3.dp))
                    Text("Log", fontSize = 13.sp, fontWeight = FontWeight.Bold)
                }
            }

            Text(
                "${template.calories.roundToInt()} kcal · P ${template.proteinG.formatUs(0)}g C ${template.carbsG.formatUs(0)}g F ${template.fatG.formatUs(0)}g · Fib ${template.fiberG.formatUs(0)}g · Na ${template.sodiumMg.roundToInt()}mg",
                fontFamily = VitalisMono,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(6.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                if (template.ironFriendly == true) {
                    TagPill("Iron-friendly", Color(0xFF15803D), Color(0xFF16A34A).copy(alpha = 0.14f))
                }
                when (template.dairyTagged) {
                    false -> TagPill("Dairy-free", MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.primary.copy(alpha = 0.12f))
                    true -> TagPill("Dairy", Color(0xFFB45309), Color(0xFFF59E0B).copy(alpha = 0.18f))
                    null -> Unit
                }
                if (hasDetails) {
                    Icon(
                        if (expanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(18.dp),
                    )
                }
            }

            AnimatedVisibility(visible = expanded) {
                Column(
                    modifier = Modifier.padding(top = 4.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    template.items.forEach { item ->
                        Text(
                            "• $item",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    template.notes?.takeIf { it.isNotBlank() }?.let { note ->
                        Text(
                            note,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun TagPill(label: String, textColor: Color, bgColor: Color) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = bgColor,
    ) {
        Text(
            label,
            fontSize = 11.sp,
            fontWeight = FontWeight.SemiBold,
            color = textColor,
            modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
        )
    }
}

@Composable
private fun SetupInfoRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(
            value,
            style = MaterialTheme.typography.bodySmall,
            fontFamily = VitalisMono,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

@Composable
private fun MealTemplatesImportDialog(
    config: NutritionConfig?,
    dietNotes: List<String>,
    existingTemplates: List<MealTemplate>,
    onDismiss: () -> Unit,
    onSave: (List<MealTemplate>) -> Unit,
) {
    val context = LocalContext.current
    var jsonText by remember { mutableStateOf("") }
    var parseError by remember { mutableStateOf<String?>(null) }
    var preview by remember { mutableStateOf<List<MealTemplate>?>(null) }

    val filePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument(),
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            context.contentResolver.openInputStream(uri)?.bufferedReader()?.use { it.readText() }.orEmpty()
        }.onSuccess { content ->
            jsonText = content
            when (val res = PlanHelper.parseMealTemplatesJson(content)) {
                is PlanHelper.ParseResult.Success -> {
                    preview = res.data.templates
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
        title = { Text("AI Prompt & Import Meals") },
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
                            val prompt = PlanHelper.buildMealTemplatesPrompt(
                                config = config,
                                dietNotes = dietNotes,
                                existingTemplates = existingTemplates,
                            )
                            copyNutritionText(context, "Vitalis Meal Prompt", prompt)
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
                    placeholder = { Text("{ \"templates\": [ ... ] }") },
                    shape = RoundedCornerShape(14.dp),
                    minLines = 4,
                    maxLines = 8,
                    modifier = Modifier.fillMaxWidth(),
                )

                TextButton(
                    onClick = {
                        when (val res = PlanHelper.parseMealTemplatesJson(jsonText)) {
                            is PlanHelper.ParseResult.Success -> {
                                preview = res.data.templates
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

                preview?.let { list ->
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
                                    "${list.size} Meal Template(s) Ready",
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF15803D),
                                )
                            }
                            list.forEach { tpl ->
                                Text(
                                    "• ${tpl.slot}: ${tpl.name} (${tpl.calories.roundToInt()} kcal)",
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
                enabled = !preview.isNullOrEmpty(),
                onClick = { preview?.let(onSave) },
            ) {
                Text("Save Templates")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}

private fun copyNutritionText(context: Context, label: String, text: String) {
    val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return
    clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
    Toast.makeText(context, "Prompt copied to clipboard", Toast.LENGTH_SHORT).show()
}

@Composable
private fun MacroBar(
    label: String,
    value: Double,
    target: Double?,
    unit: String,
    barColor: Color = MaterialTheme.colorScheme.primary,
) {
    val frac = target?.takeIf { it > 0.0 }?.let { (value / it).toFloat().coerceIn(0f, 1f) } ?: 0f
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                "${value.roundToInt()}${target?.let { " / ${it.roundToInt()}" }.orEmpty()} $unit",
                fontFamily = VitalisMono,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
        if (target != null && target > 0.0) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(7.dp)
                    .clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(frac)
                        .height(7.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(barColor),
                )
            }
        }
    }
}
