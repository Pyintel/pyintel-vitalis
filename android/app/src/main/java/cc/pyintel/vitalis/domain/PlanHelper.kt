package cc.pyintel.vitalis.domain

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min
import kotlin.math.round
import kotlin.math.roundToInt

/**
 * Pure Kotlin domain helpers matching Web `src/utils/planHelpers.ts` and `src/utils/planImport.ts`.
 * Zero hardcoded personal plans — users design plans with any AI chatbot and paste/import JSON.
 */
object PlanHelper {
    const val PLAN_IMPORT_SCHEMA_VERSION = 1
    private const val LB_TO_KG = 1.0 / 2.20462262185
    private const val DEFAULT_SODIUM_CAP_MG = 2000.0

    private val NON_DAIRY_EXCEPTIONS = listOf(
        "dairy-free", "dairy free", "non-dairy", "non dairy",
        "oat milk", "almond milk", "soy milk", "coconut milk",
        "rice milk", "cashew milk", "pea milk", "plant milk", "vegan",
    )

    private val DAIRY_KEYWORDS = listOf(
        "milk", "yogurt", "curd", "paneer", "cheese", "whey", "casein",
        "butter", "ghee", "cream", "kefir", "lassi", "latte", "cappuccino",
        "ice cream", "ricotta", "mozzarella", "cheddar",
    )

    private val VALID_LOAD_TYPES = setOf("upper", "lower", "core", "bodyweight")
    private val VALID_CHECKPOINT_CATEGORIES = setOf("lab", "medication", "milestone", "other")
    private val ISO_DATE_PREFIX = Regex("^(\\d{4}-\\d{2}-\\d{2})")
    private val CODE_FENCE_REGEX = Regex("```(?:json)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE)
    private val TIME_HOLD_REGEX = Regex("\\ds\\b|\\bsec|\\bmin", RegexOption.IGNORE_CASE)
    private val REP_RANGE_REGEX = Regex("^(\\d+)\\s*[-–—]\\s*(\\d+)$")
    private val SINGLE_REP_REGEX = Regex("^(\\d+)$")
    private val NON_ALNUM_REGEX = Regex("[^a-z0-9]+")

    private val parserJson = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    // -------------------------------------------------------------------------
    // Result & Output Types
    // -------------------------------------------------------------------------

    data class DoubleProgressionHint(
        val ready: Boolean,
        val status: String, // "increase" | "build" | "no_data" | "hold"
        val incrementLb: Int,
        val incrementKg: Double,
        val topReps: Int?,
        val lastReps: Int?,
        val lastWeightKg: Double?,
        val lastDate: String?,
        val message: String,
    )

    data class DeloadSafetyStatus(
        val severity: String, // "ok" | "caution" | "warning"
        val shouldDeload: Boolean,
        val regressingSessions: Int,
        val reason: String, // "none" | "regression" | "manual_flag"
        val title: String,
        val message: String,
    )

    data class IronDairyTimingWarning(
        val entryId: String,
        val entryName: String,
        val date: String,
        val loggedAt: String?,
        val severity: String, // "warning" | "caution"
        val reason: String, // "explicit_tag" | "keyword_match"
        val message: String,
    )

    data class DailySodiumSummary(
        val date: String,
        val totalMg: Double,
        val capMg: Double,
        val remainingMg: Double,
        val overageMg: Double,
        val pctOfCap: Int,
        val status: String, // "ok" | "approaching" | "over"
        val entryCount: Int,
        val trackedCount: Int,
    )

    data class CyclePhaseStatus(
        val status: String, // "pre_cycle" | "active" | "complete"
        val currentDay: Int,
        val totalDays: Int,
        val currentWeek: Int,
        val daysRemaining: Int,
        val progressPct: Int,
        val gymStarted: Boolean,
        val daysUntilGymStart: Int,
        val activePhase: StepRampPhase?,
        val stepTargetMin: Int,
        val stepTargetMax: Int,
        val stepTargetLabel: String,
    )

    data class RollingWeightTrend(
        val latestWeightKg: Double?,
        val rollingAvgKg: Double?,
        val previousRollingAvgKg: Double?,
        val weeklyChangeKg: Double?,
        val weeklyChangePct: Double?,
        val targetMinPct: Double,
        val targetMaxPct: Double,
        val status: String, // "on_track" | "too_fast" | "too_slow" | "gaining" | "insufficient_data"
        val sampleCount: Int,
    )

    data class PartialSyncStatus(
        val isPartial: Boolean,
        val flags: List<String>, // "sleep", "steps"
        val message: String?,
    )

    data class CheckpointCountdown(
        val id: String,
        val title: String,
        val dueDate: String,
        val daysUntil: Long,
        val status: String, // "upcoming" | "today" | "overdue"
        val category: String, // "lab" | "medication" | "milestone" | "other"
        val provider: String?,
        val notes: String?,
        val source: String, // "cycle" | "care_plan"
    )

    data class ParsedMealTemplatesResult(
        val templates: List<MealTemplate>,
        val config: NutritionConfig? = null,
    )

    data class ParsedPlanBundle(
        val trainingPlan: TrainingPlanConfig? = null,
        val cyclePlan: CyclePlanConfig? = null,
        val mealTemplates: List<MealTemplate>? = null,
        val nutritionConfig: NutritionConfig? = null,
    )

    sealed interface ParseResult<out T> {
        data class Success<T>(val data: T) : ParseResult<T>
        data class Error(val message: String) : ParseResult<Nothing>
    }

    // -------------------------------------------------------------------------
    // 1. Double Progression Hints
    // -------------------------------------------------------------------------

    fun getDoubleProgressionHint(
        exercise: TrainingExercise,
        workouts: List<WorkoutSetEntry>,
    ): DoubleProgressionHint {
        val parsedRange = parseRepRange(exercise.repRange)
            ?: return DoubleProgressionHint(
                ready = false,
                status = "hold",
                incrementLb = 0,
                incrementKg = 0.0,
                topReps = null,
                lastReps = null,
                lastWeightKg = null,
                lastDate = null,
                message = "Progress by holding clean form for ${exercise.repRange}.",
            )

        val candidateNames = (listOf(exercise.name) + exercise.substitutes)
            .map(::normalizeExerciseName)
            .filter { it.isNotEmpty() }
            .toSet()
        val matching = workouts.filter { normalizeExerciseName(it.exercise) in candidateNames }

        if (matching.isEmpty()) {
            return DoubleProgressionHint(
                ready = false,
                status = "no_data",
                incrementLb = 0,
                incrementKg = 0.0,
                topReps = parsedRange.second,
                lastReps = null,
                lastWeightKg = null,
                lastDate = null,
                message = "No logged sets yet — start at ${exercise.targetSets} × ${exercise.repRange}.",
            )
        }

        val sorted = matching.sortedBy { VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L }
        val lastDate = normalizeDateKey(sorted.last().recordedAt)
        val latestSession = sorted.filter { normalizeDateKey(it.recordedAt) == lastDate }

        val totalSets = latestSession.sumOf { max(1, it.sets) }
        val minReps = latestSession.minOf { it.reps }
        val lastWeightKg = latestSession.last().weightKg
        val hitAllSets = totalSets >= exercise.targetSets && minReps >= parsedRange.second

        val isLower = exercise.loadType == "lower" || (exercise.loadType == null && exercise.zone == BodyZone.LEGS)
        val isBodyweight = exercise.loadType == "bodyweight"

        if (hitAllSets) {
            if (isBodyweight) {
                return DoubleProgressionHint(
                    ready = true,
                    status = "increase",
                    incrementLb = 0,
                    incrementKg = 0.0,
                    topReps = parsedRange.second,
                    lastReps = minReps,
                    lastWeightKg = lastWeightKg,
                    lastDate = lastDate,
                    message = "Top of rep range (${parsedRange.second}) hit across $totalSets sets — progress tempo, reps, or add light load next session.",
                )
            }
            val incrementLb = if (isLower) 10 else 5
            val incrementKg = round(incrementLb * LB_TO_KG * 10.0) / 10.0
            val weightNote = if (lastWeightKg > 0.0) {
                " (from ${VitalisMath.kgToLbs(lastWeightKg).roundToInt()} lb)"
            } else {
                ""
            }
            return DoubleProgressionHint(
                ready = true,
                status = "increase",
                incrementLb = incrementLb,
                incrementKg = incrementKg,
                topReps = parsedRange.second,
                lastReps = minReps,
                lastWeightKg = lastWeightKg,
                lastDate = lastDate,
                message = "Add +$incrementLb lb (+$incrementKg kg)$weightNote next session — hit ${parsedRange.second} reps cleanly across $totalSets sets.",
            )
        }

        return DoubleProgressionHint(
            ready = false,
            status = "build",
            incrementLb = 0,
            incrementKg = 0.0,
            topReps = parsedRange.second,
            lastReps = minReps,
            lastWeightKg = lastWeightKg,
            lastDate = lastDate,
            message = "Stay at current load and build toward ${exercise.targetSets} × ${parsedRange.second} (last min: $minReps reps across $totalSets sets).",
        )
    }

    // -------------------------------------------------------------------------
    // 2. Deload / Safety Status (Hemoglobin Recovery Context)
    // -------------------------------------------------------------------------

    fun getDeloadSafetyStatus(
        workouts: List<WorkoutSetEntry>,
        dizzyOrFatigued: Boolean = false,
        windowSessions: Int = 6,
    ): DeloadSafetyStatus {
        val window = max(2, windowSessions)
        val byExercise = LinkedHashMap<String, LinkedHashMap<String, Double>>()
        for (w in workouts) {
            val exKey = normalizeExerciseName(w.exercise)
            val dateKey = normalizeDateKey(w.recordedAt)
            val score = if (w.weightKg > 0.0) {
                VitalisMath.estimateOneRepMaxKg(w.weightKg, w.reps)
            } else {
                (w.reps * max(1, w.sets)).toDouble()
            }
            val exDates = byExercise.getOrPut(exKey) { LinkedHashMap() }
            val prev = exDates[dateKey]
            if (prev == null || score > prev) exDates[dateKey] = score
        }

        val regressingDates = mutableSetOf<String>()
        for (dateMap in byExercise.values) {
            val ordered = dateMap.entries.sortedBy { it.key }
            val recent = if (ordered.size > window) ordered.takeLast(window) else ordered
            for (i in 1 until recent.size) {
                val prevScore = recent[i - 1].value
                val currScore = recent[i].value
                if (prevScore > 0.0 && currScore < prevScore * 0.98) {
                    regressingDates.add(recent[i].key)
                }
            }
        }
        val regressingSessions = regressingDates.size

        if (dizzyOrFatigued) {
            return DeloadSafetyStatus(
                severity = "warning",
                shouldDeload = true,
                regressingSessions = regressingSessions,
                reason = "manual_flag",
                title = "Safety Pause — Dizziness / Fatigue Flagged",
                message = "Skip heavy top sets today. During Hemoglobin recovery, dizziness or unusual fatigue warrants light mobility/walking, hydration, and rest. Contact your clinician if symptoms persist.",
            )
        }

        if (regressingSessions >= 2) {
            return DeloadSafetyStatus(
                severity = "caution",
                shouldDeload = true,
                regressingSessions = regressingSessions,
                reason = "regression",
                title = "Deload Recommended — Performance Dip Detected",
                message = "$regressingSessions recent sessions showed regression. Take a 1-week deload (drop volume ~40%, keep 3+ RIR) to support Hemoglobin recovery and protect work capacity.",
            )
        }

        return DeloadSafetyStatus(
            severity = "ok",
            shouldDeload = false,
            regressingSessions = regressingSessions,
            reason = "none",
            title = "Training Ready",
            message = "No regression trend flagged. Stick to 1–2 RIR and stop immediately if dizzy, lightheaded, or unusually short of breath during Hemoglobin recovery.",
        )
    }

    // -------------------------------------------------------------------------
    // 3. Daily Sodium Summary
    // -------------------------------------------------------------------------

    fun getDailySodiumSummary(
        entries: List<FoodEntry>,
        dateIso: String = LocalDate.now().toString(),
        capMg: Double = DEFAULT_SODIUM_CAP_MG,
    ): DailySodiumSummary {
        val date = normalizeDateKey(dateIso)
        val safeCap = if (capMg.isFinite() && capMg > 0.0) capMg else DEFAULT_SODIUM_CAP_MG
        val dayEntries = entries.filter { normalizeDateKey(it.date) == date }

        var totalMg = 0.0
        var trackedCount = 0
        for (e in dayEntries) {
            val s = e.sodiumMg
            if (s != null && s.isFinite()) {
                totalMg += max(0.0, s)
                trackedCount += 1
            }
        }
        val roundedTotal = round(totalMg)
        val remainingMg = max(0.0, safeCap - roundedTotal)
        val overageMg = max(0.0, roundedTotal - safeCap)
        val pctOfCap = ((roundedTotal / safeCap) * 100.0).roundToInt()
        val status = when {
            roundedTotal > safeCap -> "over"
            pctOfCap >= 85 -> "approaching"
            else -> "ok"
        }

        return DailySodiumSummary(
            date = date,
            totalMg = roundedTotal,
            capMg = safeCap,
            remainingMg = remainingMg,
            overageMg = overageMg,
            pctOfCap = pctOfCap,
            status = status,
            entryCount = dayEntries.size,
            trackedCount = trackedCount,
        )
    }

    // -------------------------------------------------------------------------
    // 4. Iron / Dairy Timing Warnings
    // -------------------------------------------------------------------------

    fun getIronDairyTimingWarnings(
        entries: List<FoodEntry>,
        carePlans: List<CarePlanRecord>,
        dateIso: String = LocalDate.now().toString(),
        ironDoseTimeIso: String? = null,
    ): List<IronDairyTimingWarning> {
        val targetDate = normalizeDateKey(dateIso)
        if (!hasActiveIronMedication(carePlans, targetDate)) return emptyList()

        val doseMs = ironDoseTimeIso?.let { VitalisMath.parseEpochMillisOrNull(it) }
        val warnings = mutableListOf<IronDairyTimingWarning>()

        for (entry in entries) {
            if (normalizeDateKey(entry.date) != targetDate) continue
            val reason = classifyDairyFood(entry) ?: continue

            val foodMs = entry.loggedAt?.let { VitalisMath.parseEpochMillisOrNull(it) }
            if (doseMs != null && foodMs != null) {
                val diffMinutes = abs(foodMs - doseMs) / 60_000.0
                if (diffMinutes <= 120.0) {
                    warnings.add(
                        IronDairyTimingWarning(
                            entryId = entry.id,
                            entryName = entry.name,
                            date = entry.date,
                            loggedAt = entry.loggedAt,
                            severity = "warning",
                            reason = reason,
                            message = "${entry.name} was logged within ${diffMinutes.roundToInt()} min of Ferrous Sulfate. Calcium can blunt iron absorption — space dairy 1–2 hrs from your iron dose.",
                        ),
                    )
                }
                continue
            }

            warnings.add(
                IronDairyTimingWarning(
                    entryId = entry.id,
                    entryName = entry.name,
                    date = entry.date,
                    loggedAt = entry.loggedAt,
                    severity = "caution",
                    reason = reason,
                    message = "${entry.name} contains dairy. Keep at least 1–2 hrs between dairy and your daily Ferrous Sulfate dose for best absorption.",
                ),
            )
        }
        return warnings
    }

    // -------------------------------------------------------------------------
    // 5. Cycle Phase & Step-Ramp Status
    // -------------------------------------------------------------------------

    fun getCyclePhaseStatus(
        cyclePlan: CyclePlanConfig,
        dateIso: String = LocalDate.now().toString(),
    ): CyclePhaseStatus {
        val refDate = normalizeDateKey(dateIso)
        val totalDays = max(1, dayDiff(cyclePlan.startDate, cyclePlan.endDate).toInt())
        val elapsedDays = dayDiff(cyclePlan.startDate, refDate).toInt()
        val daysUntilGymStart = max(0, dayDiff(refDate, cyclePlan.gymStartDate).toInt())
        val gymStarted = dayDiff(cyclePlan.gymStartDate, refDate) >= 0L

        val status = when {
            elapsedDays < 0 -> "pre_cycle"
            elapsedDays >= totalDays -> "complete"
            else -> "active"
        }

        val currentDay = min(totalDays, max(1, elapsedDays + 1))
        val currentWeek = if (elapsedDays < 0) {
            1
        } else {
            min(ceil(totalDays / 7.0).toInt(), ceil(currentDay / 7.0).toInt())
        }
        val daysRemaining = max(0, dayDiff(refDate, cyclePlan.endDate).toInt())
        val progressPct = if (elapsedDays < 0) {
            0
        } else {
            min(100, max(0, (((elapsedDays + 1).toDouble() / totalDays) * 100.0).roundToInt()))
        }

        val sortedPhases = cyclePlan.stepRampPhases.sortedBy { it.startWeek }
        val activePhase = sortedPhases.firstOrNull { currentWeek in it.startWeek..it.endWeek }
            ?: sortedPhases.let { list ->
                when {
                    list.isEmpty() -> null
                    currentWeek < list.first().startWeek -> list.first()
                    else -> list.last()
                }
            }

        val stepTargetMin = activePhase?.minSteps ?: 6000
        val stepTargetMax = activePhase?.maxSteps ?: stepTargetMin
        val stepTargetLabel = if (stepTargetMin == stepTargetMax) {
            "%,d steps/day".format(stepTargetMin)
        } else {
            "%,d–%,d steps/day".format(stepTargetMin, stepTargetMax)
        }

        return CyclePhaseStatus(
            status = status,
            currentDay = currentDay,
            totalDays = totalDays,
            currentWeek = currentWeek,
            daysRemaining = daysRemaining,
            progressPct = progressPct,
            gymStarted = gymStarted,
            daysUntilGymStart = daysUntilGymStart,
            activePhase = activePhase,
            stepTargetMin = stepTargetMin,
            stepTargetMax = stepTargetMax,
            stepTargetLabel = stepTargetLabel,
        )
    }

    // -------------------------------------------------------------------------
    // 6. 7-Day Rolling Weight Trend
    // -------------------------------------------------------------------------

    fun getRollingWeightTrend(
        measurements: List<BodyMeasurement>,
        days: Int = 7,
        targetMinPct: Double = 0.5,
        targetMaxPct: Double = 1.0,
    ): RollingWeightTrend {
        val windowDays = max(2, days)
        val valid = measurements
            .filter { it.weightKg.isFinite() && it.weightKg > 0.0 }
            .sortedBy { VitalisMath.parseEpochMillisOrNull(it.recordedAt) ?: 0L }

        if (valid.isEmpty()) {
            return RollingWeightTrend(
                latestWeightKg = null,
                rollingAvgKg = null,
                previousRollingAvgKg = null,
                weeklyChangeKg = null,
                weeklyChangePct = null,
                targetMinPct = targetMinPct,
                targetMaxPct = targetMaxPct,
                status = "insufficient_data",
                sampleCount = 0,
            )
        }

        val latest = valid.last()
        val latestDate = normalizeDateKey(latest.recordedAt)

        val currentWindow = valid.filter {
            val d = dayDiff(it.recordedAt, latestDate)
            d in 0 until windowDays
        }
        val previousWindow = valid.filter {
            val d = dayDiff(it.recordedAt, latestDate)
            d in windowDays until (windowDays * 2)
        }

        val rollingAvgKg = round(currentWindow.map { it.weightKg }.average() * 100.0) / 100.0
        var previousRollingAvgKg: Double? = null
        var weeklyChangeKg: Double? = null
        var weeklyChangePct: Double? = null

        if (previousWindow.isNotEmpty()) {
            val prevAvg = round(previousWindow.map { it.weightKg }.average() * 100.0) / 100.0
            previousRollingAvgKg = prevAvg
            weeklyChangeKg = round((rollingAvgKg - prevAvg) * 100.0) / 100.0
            weeklyChangePct = round((weeklyChangeKg / prevAvg) * 10000.0) / 100.0
        } else if (valid.size >= 2) {
            val first = valid.first()
            val spanDays = max(1L, dayDiff(first.recordedAt, latestDate))
            val deltaKg = latest.weightKg - first.weightKg
            weeklyChangeKg = round(((deltaKg / spanDays) * 7.0) * 100.0) / 100.0
            weeklyChangePct = round((weeklyChangeKg / first.weightKg) * 10000.0) / 100.0
        }

        val status = if (weeklyChangePct == null) {
            "insufficient_data"
        } else {
            val lossRatePct = -weeklyChangePct
            when {
                weeklyChangePct > 0.1 -> "gaining"
                lossRatePct > targetMaxPct -> "too_fast"
                lossRatePct < targetMinPct -> "too_slow"
                else -> "on_track"
            }
        }

        return RollingWeightTrend(
            latestWeightKg = round(latest.weightKg * 100.0) / 100.0,
            rollingAvgKg = rollingAvgKg,
            previousRollingAvgKg = previousRollingAvgKg,
            weeklyChangeKg = weeklyChangeKg,
            weeklyChangePct = weeklyChangePct,
            targetMinPct = targetMinPct,
            targetMaxPct = targetMaxPct,
            status = status,
            sampleCount = currentWindow.size,
        )
    }

    // -------------------------------------------------------------------------
    // 7. Partial Health Connect Sync Detection
    // -------------------------------------------------------------------------

    fun detectPartialHealthConnectSync(regional: RegionalBiometrics?): PartialSyncStatus {
        if (regional == null) {
            return PartialSyncStatus(isPartial = false, flags = emptyList(), message = null)
        }
        val flags = mutableListOf<String>()
        val sleep = regional.sleepHours
        if (sleep != null && sleep.isFinite() && sleep < 2.0) {
            flags.add("sleep")
        }
        val steps = regional.dailySteps
        if (steps != null && steps < 500) {
            flags.add("steps")
        }
        if (flags.isEmpty()) {
            return PartialSyncStatus(isPartial = false, flags = emptyList(), message = null)
        }
        val parts = mutableListOf<String>()
        if ("sleep" in flags) parts.add("sleep (${sleep}h)")
        if ("steps" in flags) parts.add("steps ($steps)")
        return PartialSyncStatus(
            isPartial = true,
            flags = flags,
            message = "Partial Health Connect sync detected: ${parts.joinToString(" and ")} look incomplete. Do not treat this snapshot as true resting state.",
        )
    }

    // -------------------------------------------------------------------------
    // 8. Checkpoint Countdowns
    // -------------------------------------------------------------------------

    fun getCheckpointCountdowns(
        carePlans: List<CarePlanRecord>,
        cyclePlan: CyclePlanConfig? = null,
        dateIso: String = LocalDate.now().toString(),
    ): List<CheckpointCountdown> {
        val refDate = normalizeDateKey(dateIso)
        val byKey = LinkedHashMap<String, CheckpointCountdown>()

        fun makeEntry(
            id: String,
            title: String,
            dueDateRaw: String,
            category: String,
            source: String,
            provider: String?,
            notes: String?,
        ): CheckpointCountdown {
            val dueDate = normalizeDateKey(dueDateRaw)
            val daysUntil = dayDiff(refDate, dueDate)
            val status = when {
                daysUntil > 0L -> "upcoming"
                daysUntil == 0L -> "today"
                else -> "overdue"
            }
            return CheckpointCountdown(
                id = id,
                title = title,
                dueDate = dueDate,
                daysUntil = daysUntil,
                status = status,
                category = category,
                provider = provider,
                notes = notes,
                source = source,
            )
        }

        cyclePlan?.checkpoints.orEmpty().forEach { cp ->
            if (cp.dueDate.isBlank()) return@forEach
            val key = "${normalizeDateKey(cp.dueDate)}__${cp.category}"
            byKey[key] = makeEntry(
                id = cp.id,
                title = cp.title,
                dueDateRaw = cp.dueDate,
                category = cp.category,
                source = "cycle",
                provider = cp.provider,
                notes = cp.notes,
            )
        }

        carePlans.forEach { plan ->
            plan.followUps.forEach { fu ->
                val dueDate = fu.dueDate ?: return@forEach
                if (dueDate.isBlank() || fu.completed) return@forEach
                val category = when {
                    fu.category == "lab" -> "lab"
                    fu.title.lowercase().contains("vitamin d") -> "medication"
                    else -> "other"
                }
                val key = "${normalizeDateKey(dueDate)}__$category"
                val existing = byKey[key]
                if (existing != null) {
                    byKey[key] = existing.copy(
                        provider = existing.provider ?: plan.provider,
                        notes = existing.notes ?: fu.notes,
                    )
                } else {
                    byKey[key] = makeEntry(
                        id = fu.id,
                        title = fu.title,
                        dueDateRaw = dueDate,
                        category = category,
                        source = "care_plan",
                        provider = plan.provider,
                        notes = fu.notes,
                    )
                }
            }
        }

        return byKey.values.sortedBy { it.dueDate }
    }

    // -------------------------------------------------------------------------
    // 9. Universal AI Prompt Builders & Strict JSON Parsers
    // -------------------------------------------------------------------------

    fun buildMealTemplatesPrompt(
        config: NutritionConfig? = null,
        dietNotes: List<String> = emptyList(),
        existingTemplates: List<MealTemplate> = emptyList(),
    ): String {
        val targetLine = if (config != null) {
            val t = config.targets
            val extras = buildList {
                t.proteinG?.let { add("proteinG=${it.roundToInt()}") }
                t.carbsG?.let { add("carbsG=${it.roundToInt()}") }
                t.fatG?.let { add("fatG=${it.roundToInt()}") }
                t.fiberG?.let { add("fiberG=${it.roundToInt()}") }
                t.waterMl?.let { add("waterMl=${it.roundToInt()}") }
                t.custom.forEach { (k, v) -> add("$k=${v.roundToInt()}") }
            }.joinToString(", ")
            buildString {
                append("My current daily targets in Vitalis:\n")
                append("calories=${t.calories.roundToInt()}")
                if (extras.isNotEmpty()) append(", $extras")
                append("\nGoal: ${config.goal}")
                config.dietStyle?.takeIf { it.isNotBlank() }?.let { append(" | Diet style: $it") }
                if (config.restrictions.isNotEmpty()) {
                    append(" | Restrictions: ${config.restrictions.joinToString(", ")}")
                }
                if (config.meals.isNotEmpty()) {
                    append("\nMeal slots: ${config.meals.joinToString(", ")}")
                }
            }
        } else {
            "I have not set daily targets yet — please ask me for my goals and help compute sensible targets."
        }

        val careLine = if (dietNotes.isNotEmpty()) {
            "\n\nNotes from my saved Care Plan / medications to respect:\n- ${dietNotes.joinToString("\n- ")}"
        } else {
            ""
        }

        val existingLine = if (existingTemplates.isNotEmpty()) {
            "\n\nExisting meal templates to adjust/replace if I ask: ${existingTemplates.joinToString("; ") { "${it.slot}: ${it.name} (${it.calories.roundToInt()} kcal)" }}"
        } else {
            ""
        }

        return """You are a practical meal-planning assistant for the PyIntel Vitalis app.
Let's design reusable daily meal templates together — ask me questions first, adjust based on my feedback, and ONLY generate the final JSON once I approve the meals.

CONTEXT
$targetLine$careLine$existingLine

RULES
- Ask 1–3 short questions at a time and wait for my answers.
- Cover: foods I actually like/eat regularly, foods I avoid/allergies, cooking time/budget, dairy/iron/medication timing considerations, sodium cap, and how many reusable meal templates I want.
- Make sure the macro totals roughly match my daily targets (state assumptions clearly).
- I am not asking for medical diagnosis; keep recommendations practical and transparent.
- Once I confirm I'm happy with the plan, output a downloadable `vitalis-meal-templates.json` file (or ONLY one ```json code block) matching this exact schema:

{
  "schemaVersion": $PLAN_IMPORT_SCHEMA_VERSION,
  "type": "vitalis_meal_templates",
  "templates": [
    {
      "slot": "Breakfast | Lunch | Dinner | Snacks | Post-Workout",
      "name": "Short descriptive meal name",
      "calories": 650,
      "proteinG": 45,
      "carbsG": 70,
      "fatG": 18,
      "fiberG": 12,
      "sodiumMg": 280,
      "dairyTagged": false,
      "ironFriendly": true,
      "items": ["Exact ingredient + portion 1", "Exact ingredient + portion 2"],
      "notes": "Optional prep or timing note"
    }
  ]
}"""
    }

    fun parseMealTemplatesJson(text: String): ParseResult<ParsedMealTemplatesResult> {
        val obj = when (val ex = extractJsonObject(text)) {
            is ParseResult.Error -> return ex
            is ParseResult.Success -> ex.data
        }
        val rawList = obj.arrayOrNull("templates")
            ?: obj.arrayOrNull("mealTemplates")
            ?: obj.arrayOrNull("meals")?.takeIf { arr -> arr.any { it is JsonObject } }
            ?: return ParseResult.Error("Expected a \"templates\" array of meal objects in the JSON.")

        val templates = rawList.take(24).mapIndexedNotNull { idx, el ->
            parseMealTemplate(el as? JsonObject, idx)
        }
        if (templates.isEmpty()) {
            return ParseResult.Error("No valid meal templates found. Each item needs at least \"name\" and \"calories\".")
        }

        val config = obj.objectOrNull("config")?.let(::parseNutritionConfigObject)
        return ParseResult.Success(ParsedMealTemplatesResult(templates = templates, config = config))
    }

    fun buildTrainingPlanPrompt(
        currentPlan: TrainingPlanConfig? = null,
        currentCycle: CyclePlanConfig? = null,
        notes: String? = null,
    ): String {
        val existing = if (currentPlan != null) {
            "\n\nMy current training plan: ${currentPlan.name} (${currentPlan.weeklySchedule.size} days, ${currentPlan.bodyweightBackup.size} bodyweight backup exercises)."
        } else {
            ""
        }
        val cycle = if (currentCycle != null) {
            "\n\nMy current cycle config: ${currentCycle.startDate} to ${currentCycle.endDate}, start ${currentCycle.startWeightKg} kg, milestone ${currentCycle.milestoneMinKg}–${currentCycle.milestoneMaxKg} kg, sodium cap ${currentCycle.sodiumCapMg} mg."
        } else {
            ""
        }
        val extra = if (!notes.isNullOrBlank()) "\n\nAdditional context:\n$notes" else ""

        return """You are a strength & conditioning coach helping me design a personalized workout plan for the PyIntel Vitalis app.
Let's decide the plan together — ask me questions first, iterate with me, and ONLY output the final JSON once I approve it.

RULES
- Ask 1–3 short questions at a time and wait for my answers.
- Cover: my goal, experience level, days per week, gym vs home equipment, session length, cardio/step targets, injuries/health/energy limits (e.g., RIR/deload safety), and whether I want a travel/bodyweight backup.
- Optionally ask if I want a cycle plan (start date, end date, phased step-ramp targets, milestone checkpoints).
- Use `zone` values ONLY from: "head", "chest", "core", "arms", "legs".
- Use `loadType` values ONLY from: "upper", "lower", "core", "bodyweight".
- Once I confirm the plan, output a downloadable `vitalis-training-plan.json` file (or ONLY one ```json code block) matching this exact schema:

{
  "schemaVersion": $PLAN_IMPORT_SCHEMA_VERSION,
  "type": "vitalis_training_plan",
  "trainingPlan": {
    "name": "Short plan title",
    "notes": "Overall coaching/safety notes (RIR, deload triggers, etc.)",
    "weeklySchedule": [
      {
        "day": "Mon",
        "label": "Workout A",
        "title": "Squat & Push Focus",
        "focus": "Lower quad + horizontal/vertical push",
        "isTrainingDay": true,
        "durationMinutes": 55,
        "exercises": [
          {
            "name": "Barbell Back Squat",
            "zone": "legs",
            "targetSets": 3,
            "repRange": "6-8",
            "restSeconds": 150,
            "substitutes": ["Goblet Squat", "Leg Press"],
            "formCues": "Brace core, control depth, drive smoothly.",
            "rirTarget": "1-2 RIR",
            "loadType": "lower"
          }
        ],
        "notes": "Optional day note"
      },
      {
        "day": "Tue",
        "label": "Zone 2 Walk",
        "title": "Moderate Incline Walk + Mobility",
        "focus": "Aerobic recovery",
        "isTrainingDay": false,
        "durationMinutes": 30,
        "notes": "25-35 min moderate incline walk",
        "exercises": []
      },
      {
        "day": "Sun",
        "label": "Rest",
        "title": "Rest & Recovery",
        "focus": "Recovery",
        "isTrainingDay": false,
        "exercises": []
      }
    ],
    "bodyweightBackup": [
      {
        "name": "Push-Ups",
        "zone": "chest",
        "targetSets": 3,
        "repRange": "AMRAP-2",
        "restSeconds": 60,
        "substitutes": ["Incline Push-Ups"],
        "formCues": "Keep straight line head to heels.",
        "rirTarget": "2 RIR",
        "loadType": "bodyweight"
      }
    ]
  },
  "cyclePlan": {
    "startDate": "YYYY-MM-DD",
    "endDate": "YYYY-MM-DD",
    "gymStartDate": "YYYY-MM-DD",
    "startWeightKg": 0,
    "milestoneMinKg": 0,
    "milestoneMaxKg": 0,
    "longTermGoalKg": 0,
    "targetWeeklyLossPctMin": 0.5,
    "targetWeeklyLossPctMax": 1.0,
    "sodiumCapMg": 2000,
    "stepRampPhases": [
      { "label": "Weeks 1–2", "startWeek": 1, "endWeek": 2, "minSteps": 6000, "maxSteps": 6000 }
    ],
    "checkpoints": [
      { "title": "Milestone check-in", "dueDate": "YYYY-MM-DD", "category": "lab", "notes": "Optional note" }
    ]
  }
}

(You may omit `cyclePlan` if I only asked for workouts.)$existing$cycle$extra"""
    }

    fun parseTrainingPlanOrBundleJson(
        text: String,
        nowIso: String = Instant.now().toString(),
    ): ParseResult<ParsedPlanBundle> {
        val obj = when (val ex = extractJsonObject(text)) {
            is ParseResult.Error -> return ex
            is ParseResult.Success -> ex.data
        }

        var trainingPlan: TrainingPlanConfig? = null
        val nestedTp = obj.objectOrNull("trainingPlan")
        if (nestedTp != null) {
            trainingPlan = when (val res = parseTrainingPlanObject(nestedTp, nowIso)) {
                is ParseResult.Error -> return res
                is ParseResult.Success -> res.data
            }
        } else if (obj.arrayOrNull("weeklySchedule") != null || obj.arrayOrNull("bodyweightBackup") != null) {
            trainingPlan = when (val res = parseTrainingPlanObject(obj, nowIso)) {
                is ParseResult.Error -> return res
                is ParseResult.Success -> res.data
            }
        }

        val cyclePlan = obj.objectOrNull("cyclePlan")?.let { cpObj ->
            when (val res = parseCyclePlanObject(cpObj, nowIso)) {
                is ParseResult.Error -> return res
                is ParseResult.Success -> res.data
            }
        }

        val rawTemplates = obj.arrayOrNull("mealTemplates") ?: obj.arrayOrNull("templates")
        val mealTemplates = rawTemplates?.take(24)
            ?.mapIndexedNotNull { idx, el -> parseMealTemplate(el as? JsonObject, idx) }
            ?.takeIf { it.isNotEmpty() }

        val nutritionConfig = (obj.objectOrNull("nutritionConfig") ?: obj.objectOrNull("config"))
            ?.let(::parseNutritionConfigObject)

        if (trainingPlan == null && cyclePlan == null && mealTemplates == null) {
            return ParseResult.Error(
                "JSON did not contain a valid trainingPlan (weeklySchedule/bodyweightBackup), cyclePlan, or mealTemplates.",
            )
        }

        return ParseResult.Success(
            ParsedPlanBundle(
                trainingPlan = trainingPlan,
                cyclePlan = cyclePlan,
                mealTemplates = mealTemplates,
                nutritionConfig = nutritionConfig,
            ),
        )
    }

    // -------------------------------------------------------------------------
    // Internal Helpers
    // -------------------------------------------------------------------------

    private fun parseRepRange(repRange: String): Pair<Int, Int>? {
        val trimmed = repRange.trim()
        if (TIME_HOLD_REGEX.containsMatchIn(trimmed)) return null
        REP_RANGE_REGEX.find(trimmed)?.let { m ->
            val lo = m.groupValues[1].toIntOrNull()
            val hi = m.groupValues[2].toIntOrNull()
            if (lo != null && hi != null && hi >= lo && hi > 0) return lo to hi
        }
        SINGLE_REP_REGEX.find(trimmed)?.let { m ->
            val n = m.groupValues[1].toIntOrNull()
            if (n != null && n > 0) return n to n
        }
        return null
    }

    private fun normalizeExerciseName(name: String): String =
        NON_ALNUM_REGEX.replace(name.lowercase(), " ").trim()

    private fun normalizeDateKey(iso: String?): String {
        if (iso.isNullOrBlank()) return LocalDate.now().toString()
        return ISO_DATE_PREFIX.find(iso.trim())?.groupValues?.get(1) ?: LocalDate.now().toString()
    }

    private fun dayDiff(fromDateIso: String, toDateIso: String): Long {
        val fromDate = VitalisMath.parseLocalDateOrNull(normalizeDateKey(fromDateIso)) ?: return 0L
        val toDate = VitalisMath.parseLocalDateOrNull(normalizeDateKey(toDateIso)) ?: return 0L
        return ChronoUnit.DAYS.between(fromDate, toDate)
    }

    private fun classifyDairyFood(entry: FoodEntry): String? {
        if (entry.dairyTagged == true) return "explicit_tag"
        if (entry.dairyTagged == false) return null
        val lower = entry.name.lowercase()
        if (NON_DAIRY_EXCEPTIONS.any { lower.contains(it) }) return null
        for (kw in DAIRY_KEYWORDS) {
            if (Regex("\\b$kw\\b", RegexOption.IGNORE_CASE).containsMatchIn(lower)) {
                return "keyword_match"
            }
        }
        return null
    }

    private fun hasActiveIronMedication(carePlans: List<CarePlanRecord>, refDateIso: String): Boolean {
        for (plan in carePlans) {
            for (med in plan.medications) {
                val text = "${med.name} ${med.instructions.orEmpty()} ${med.interactions.orEmpty()}".lowercase()
                if (!text.contains("ferrous") && !text.contains("iron")) continue
                val endDate = med.endDate
                if (!endDate.isNullOrBlank() && normalizeDateKey(endDate) < refDateIso) continue
                return true
            }
        }
        return false
    }

    private fun makeId(prefix: String, seed: String): String {
        var hash = 2166136261u
        for (ch in seed) {
            hash = hash xor ch.code.toUInt()
            hash *= 16777619u
        }
        return "$prefix-${hash.toString(36)}"
    }

    private fun extractJsonObject(text: String): ParseResult<JsonObject> {
        var src = text.trim()
        if (src.isEmpty()) {
            return ParseResult.Error("Paste JSON or upload a .json file from your AI chatbot.")
        }
        val fence = CODE_FENCE_REGEX.find(src)
        if (fence != null) {
            src = fence.groupValues[1].trim()
        } else {
            val a = src.indexOf('{')
            val b = src.lastIndexOf('}')
            if (a >= 0 && b > a) src = src.substring(a, b + 1)
        }
        val element = runCatching { parserJson.parseToJsonElement(src) }.getOrNull()
            ?: return ParseResult.Error("Not valid JSON. Paste the full JSON block or upload the .json file your AI returned.")
        val obj = element as? JsonObject
            ?: return ParseResult.Error("Expected a JSON object.")
        val sv = obj.double("schemaVersion")
        if (sv != null && sv > PLAN_IMPORT_SCHEMA_VERSION) {
            return ParseResult.Error("This JSON uses a newer schema version than this version of Vitalis supports.")
        }
        return ParseResult.Success(obj)
    }

    private fun parseMealTemplate(obj: JsonObject?, index: Int): MealTemplate? {
        if (obj == null) return null
        val name = obj.string("name")?.trim()?.take(140)?.takeIf { it.isNotEmpty() } ?: return null
        val calories = obj.double("calories")?.takeIf { it.isFinite() && it in 0.0..10000.0 } ?: return null
        val slot = obj.string("slot")?.trim()?.take(60)?.takeIf { it.isNotEmpty() } ?: "Meal ${index + 1}"
        val proteinG = obj.double("proteinG")?.coerceIn(0.0, 1000.0) ?: 0.0
        val carbsG = obj.double("carbsG")?.coerceIn(0.0, 2000.0) ?: 0.0
        val fatG = obj.double("fatG")?.coerceIn(0.0, 1000.0) ?: 0.0
        val fiberG = obj.double("fiberG")?.coerceIn(0.0, 300.0) ?: 0.0
        val sodiumMg = obj.double("sodiumMg")?.coerceIn(0.0, 20000.0) ?: 0.0
        val items = obj.stringList("items", maxItems = 20, maxLen = 180)
        val notes = obj.string("notes")?.trim()?.take(320)?.takeIf { it.isNotEmpty() }
        return MealTemplate(
            id = obj.string("id")?.trim()?.take(80)?.takeIf { it.isNotEmpty() }
                ?: makeId("tpl", "$slot:$name:$index"),
            slot = slot,
            name = name,
            calories = round(calories),
            proteinG = round(proteinG * 10.0) / 10.0,
            carbsG = round(carbsG * 10.0) / 10.0,
            fatG = round(fatG * 10.0) / 10.0,
            fiberG = round(fiberG * 10.0) / 10.0,
            sodiumMg = round(sodiumMg),
            dairyTagged = obj.boolean("dairyTagged"),
            ironFriendly = obj.boolean("ironFriendly"),
            items = items,
            notes = notes,
        )
    }

    private fun parseNutritionConfigObject(obj: JsonObject): NutritionConfig? {
        val targetsObj = obj.objectOrNull("targets") ?: return null
        val calories = targetsObj.double("calories")?.takeIf { it.isFinite() && it > 0.0 } ?: return null
        val customMap = LinkedHashMap<String, Double>()
        targetsObj.objectOrNull("custom")?.forEach { (k, v) ->
            val dv = (v as? JsonPrimitive)?.takeIf { it !is JsonNull }?.doubleOrNull
            if (dv != null && dv.isFinite()) customMap[k] = dv
        }
        return NutritionConfig(
            schemaVersion = obj.int("schemaVersion") ?: 1,
            goal = obj.string("goal")?.trim()?.takeIf { it.isNotEmpty() } ?: "maintenance",
            dietStyle = obj.string("dietStyle")?.trim()?.takeIf { it.isNotEmpty() },
            restrictions = obj.stringList("restrictions", maxItems = 20, maxLen = 100),
            targets = NutritionTargets(
                calories = calories,
                proteinG = targetsObj.double("proteinG"),
                carbsG = targetsObj.double("carbsG"),
                fatG = targetsObj.double("fatG"),
                fiberG = targetsObj.double("fiberG"),
                waterMl = targetsObj.double("waterMl"),
                custom = customMap,
            ),
            meals = obj.stringList("meals", maxItems = 12, maxLen = 60),
            notes = obj.string("notes")?.trim()?.takeIf { it.isNotEmpty() },
        )
    }

    private fun parseExercise(obj: JsonObject?, seedPrefix: String, index: Int): TrainingExercise? {
        if (obj == null) return null
        val name = obj.string("name")?.trim()?.take(120)?.takeIf { it.isNotEmpty() } ?: return null
        val zone = when (obj.string("zone")?.trim()?.lowercase()) {
            "head" -> BodyZone.HEAD
            "chest" -> BodyZone.CHEST
            "core" -> BodyZone.CORE
            "arms" -> BodyZone.ARMS
            "legs" -> BodyZone.LEGS
            else -> BodyZone.CHEST
        }
        val loadType = obj.string("loadType")?.trim()?.lowercase()?.takeIf { it in VALID_LOAD_TYPES }
        val targetSets = (obj.double("targetSets")?.roundToInt() ?: 3).coerceIn(1, 20)
        val repRange = obj.string("repRange")?.trim()?.take(40)?.takeIf { it.isNotEmpty() } ?: "8-12"
        val restSeconds = (obj.double("restSeconds")?.roundToInt() ?: 90).coerceIn(15, 600)
        val rirTarget = obj.string("rirTarget")?.trim()?.take(40)?.takeIf { it.isNotEmpty() } ?: "1-2 RIR"
        val formCues = obj.string("formCues")?.trim()?.take(320).orEmpty()
        val substitutes = obj.stringList("substitutes", maxItems = 8, maxLen = 100)
        val defaultWeightKg = obj.double("defaultWeightKg")?.takeIf { it.isFinite() && it in 0.0..1000.0 }
        return TrainingExercise(
            id = obj.string("id")?.trim()?.take(80)?.takeIf { it.isNotEmpty() }
                ?: makeId("ex", "$seedPrefix:$index:$name"),
            name = name,
            zone = zone,
            targetSets = targetSets,
            repRange = repRange,
            restSeconds = restSeconds,
            substitutes = substitutes,
            formCues = formCues,
            rirTarget = rirTarget,
            loadType = loadType,
            defaultWeightKg = defaultWeightKg,
        )
    }

    private fun parseTrainingPlanObject(
        raw: JsonObject,
        nowIso: String,
    ): ParseResult<TrainingPlanConfig> {
        val name = raw.string("name")?.trim()?.take(140)?.takeIf { it.isNotEmpty() } ?: "Custom Training Plan"
        val notes = raw.string("notes")?.trim()?.take(600)?.takeIf { it.isNotEmpty() }
        val rawSchedule = raw.arrayOrNull("weeklySchedule").orEmpty()

        val weeklySchedule = rawSchedule.take(14).mapIndexedNotNull { i, el ->
            val d = el as? JsonObject ?: return@mapIndexedNotNull null
            val day = d.string("day")?.trim()?.take(20)?.takeIf { it.isNotEmpty() } ?: "Day ${i + 1}"
            val label = d.string("label")?.trim()?.take(80)?.takeIf { it.isNotEmpty() } ?: day
            val title = d.string("title")?.trim()?.take(120)?.takeIf { it.isNotEmpty() } ?: label
            val focus = d.string("focus")?.trim()?.take(140).orEmpty()
            val durationMinutes = d.double("durationMinutes")?.roundToInt()?.coerceIn(5, 300)
            val dayNotes = d.string("notes")?.trim()?.take(320)?.takeIf { it.isNotEmpty() }
            val exercises = d.arrayOrNull("exercises").orEmpty().take(25).mapIndexedNotNull { j, exEl ->
                parseExercise(exEl as? JsonObject, "$day:$label", j)
            }
            val isTrainingDay = d.boolean("isTrainingDay")
                ?: d.boolean("isRestDay")?.let { !it && exercises.isNotEmpty() }
                ?: exercises.isNotEmpty()
            TrainingRoutineDay(
                id = d.string("id")?.trim()?.take(80)?.takeIf { it.isNotEmpty() }
                    ?: makeId("day", "$i:$day:$label"),
                day = day,
                label = label,
                title = title,
                focus = focus,
                isTrainingDay = isTrainingDay,
                durationMinutes = durationMinutes,
                notes = dayNotes,
                exercises = exercises,
            )
        }

        val bodyweightBackup = raw.arrayOrNull("bodyweightBackup").orEmpty().take(20).mapIndexedNotNull { i, el ->
            parseExercise(el as? JsonObject, "bw-backup", i)
        }

        if (weeklySchedule.isEmpty() && bodyweightBackup.isEmpty()) {
            return ParseResult.Error("Training plan JSON needs at least one entry in weeklySchedule or bodyweightBackup.")
        }

        return ParseResult.Success(
            TrainingPlanConfig(
                id = raw.string("id")?.trim()?.take(80)?.takeIf { it.isNotEmpty() } ?: makeId("tp", name),
                name = name,
                weeklySchedule = weeklySchedule,
                bodyweightBackup = bodyweightBackup,
                notes = notes,
                updatedAt = nowIso,
            ),
        )
    }

    private fun parseCyclePlanObject(
        raw: JsonObject,
        nowIso: String,
    ): ParseResult<CyclePlanConfig> {
        val startDate = raw.string("startDate")?.let { ISO_DATE_PREFIX.find(it.trim())?.groupValues?.get(1) }
        val endDate = raw.string("endDate")?.let { ISO_DATE_PREFIX.find(it.trim())?.groupValues?.get(1) }
        if (startDate == null || endDate == null) {
            return ParseResult.Error("cyclePlan requires valid ISO startDate and endDate (YYYY-MM-DD).")
        }

        val stepRampPhases = raw.arrayOrNull("stepRampPhases").orEmpty().take(12).mapNotNull { el ->
            val o = el as? JsonObject ?: return@mapNotNull null
            val startWeek = (o.double("startWeek")?.roundToInt() ?: 1).coerceIn(1, 52)
            val endWeek = (o.double("endWeek")?.roundToInt() ?: startWeek).coerceIn(startWeek, 52)
            val minSteps = (o.double("minSteps")?.roundToInt() ?: 6000).coerceIn(0, 100000)
            val maxSteps = (o.double("maxSteps")?.roundToInt() ?: minSteps).coerceIn(minSteps, 100000)
            val label = o.string("label")?.trim()?.take(80)?.takeIf { it.isNotEmpty() } ?: "Weeks $startWeek–$endWeek"
            val notes = o.string("notes")?.trim()?.take(240)?.takeIf { it.isNotEmpty() }
            StepRampPhase(
                id = o.string("id")?.trim()?.take(80)?.takeIf { it.isNotEmpty() }
                    ?: makeId("phase", "$startWeek-$endWeek:$label"),
                label = label,
                startWeek = startWeek,
                endWeek = endWeek,
                minSteps = minSteps,
                maxSteps = maxSteps,
                notes = notes,
            )
        }

        val checkpoints = raw.arrayOrNull("checkpoints").orEmpty().take(20).mapNotNull { el ->
            val o = el as? JsonObject ?: return@mapNotNull null
            val title = o.string("title")?.trim()?.take(140)?.takeIf { it.isNotEmpty() } ?: return@mapNotNull null
            val dueRaw = o.string("dueDate") ?: o.string("date") ?: return@mapNotNull null
            val dueDate = ISO_DATE_PREFIX.find(dueRaw.trim())?.groupValues?.get(1) ?: return@mapNotNull null
            val catRaw = o.string("category")?.trim()?.lowercase()
            val category = if (catRaw in VALID_CHECKPOINT_CATEGORIES) catRaw!! else "milestone"
            CycleCheckpoint(
                id = o.string("id")?.trim()?.take(80)?.takeIf { it.isNotEmpty() }
                    ?: makeId("cp", "$dueDate:$title"),
                title = title,
                dueDate = dueDate,
                category = category,
                provider = o.string("provider")?.trim()?.take(120)?.takeIf { it.isNotEmpty() },
                notes = o.string("notes")?.trim()?.take(320)?.takeIf { it.isNotEmpty() },
            )
        }

        val startWeightKg = raw.double("startWeightKg")?.coerceIn(0.0, 400.0) ?: 0.0
        val milestoneMinKg = raw.double("milestoneMinKg")?.coerceIn(0.0, 400.0) ?: startWeightKg
        val milestoneMaxKg = raw.double("milestoneMaxKg")?.coerceIn(milestoneMinKg, 400.0) ?: milestoneMinKg
        val longTermGoalKg = raw.double("longTermGoalKg")?.coerceIn(0.0, 400.0) ?: milestoneMinKg
        val gymStartDate = raw.string("gymStartDate")
            ?.let { ISO_DATE_PREFIX.find(it.trim())?.groupValues?.get(1) }
            ?: startDate

        return ParseResult.Success(
            CyclePlanConfig(
                id = raw.string("id")?.trim()?.take(80)?.takeIf { it.isNotEmpty() }
                    ?: makeId("cycle", "$startDate:$endDate"),
                startDate = startDate,
                endDate = endDate,
                gymStartDate = gymStartDate,
                startWeightKg = startWeightKg,
                milestoneMinKg = milestoneMinKg,
                milestoneMaxKg = milestoneMaxKg,
                longTermGoalKg = longTermGoalKg,
                targetWeeklyLossPctMin = raw.double("targetWeeklyLossPctMin")?.coerceIn(0.0, 5.0) ?: 0.5,
                targetWeeklyLossPctMax = raw.double("targetWeeklyLossPctMax")?.coerceIn(0.0, 5.0) ?: 1.0,
                stepRampPhases = stepRampPhases,
                sodiumCapMg = (raw.double("sodiumCapMg")?.roundToInt() ?: 2000).coerceIn(0, 20000),
                checkpoints = checkpoints,
                notes = raw.string("notes")?.trim()?.take(500)?.takeIf { it.isNotEmpty() },
                updatedAt = nowIso,
            ),
        )
    }

    private fun JsonObject.string(key: String): String? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.contentOrNull

    private fun JsonObject.double(key: String): Double? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.doubleOrNull

    private fun JsonObject.int(key: String): Int? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.intOrNull

    private fun JsonObject.boolean(key: String): Boolean? =
        (this[key] as? JsonPrimitive)?.takeIf { it !is JsonNull }?.booleanOrNull

    private fun JsonObject.objectOrNull(key: String): JsonObject? =
        this[key]?.takeIf { it is JsonObject }?.jsonObject

    private fun JsonObject.arrayOrNull(key: String): JsonArray? =
        this[key]?.takeIf { it is JsonArray }?.jsonArray

    private fun JsonObject.stringList(key: String, maxItems: Int, maxLen: Int): List<String> =
        arrayOrNull(key)?.take(maxItems)?.mapNotNull {
            (it as? JsonPrimitive)?.contentOrNull?.trim()?.take(maxLen)?.takeIf(String::isNotEmpty)
        }.orEmpty()
}
