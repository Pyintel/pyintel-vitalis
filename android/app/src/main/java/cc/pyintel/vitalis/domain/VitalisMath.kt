package cc.pyintel.vitalis.domain

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.round
import kotlin.math.roundToInt
import kotlin.math.sign
import kotlin.math.sqrt

object VitalisMath {
    private const val LB_PER_KG = 2.20462262185
    private const val CM_PER_INCH = 2.54

    fun lbsToKg(lbs: Double): Double = lbs / LB_PER_KG
    fun kgToLbs(kg: Double): Double = kg * LB_PER_KG
    fun cmToInches(cm: Double): Double = cm / CM_PER_INCH
    fun inchesToCm(inches: Double): Double = inches * CM_PER_INCH
    fun feetInchesToCm(feet: Int, inches: Int): Double = (feet * 12 + inches) * CM_PER_INCH

    fun cmToFeetInches(cm: Double): Pair<Int, Int> {
        val totalInches = (cm / CM_PER_INCH).roundToInt()
        return Pair(totalInches / 12, totalInches % 12)
    }

    private fun roundTo(value: Double, decimals: Int): Double {
        val factor = 10.0.pow(decimals)
        return round(value * factor) / factor
    }

    fun calculateBmi(weightKg: Double, heightCm: Double): Double {
        require(weightKg > 0.0 && heightCm > 0.0) { "Weight and height must be positive." }
        val hM = heightCm / 100.0
        return roundTo(weightKg / (hM * hM), 1)
    }

    fun classifyBmi(bmi: Double): String = when {
        bmi < 18.5 -> "Underweight"
        bmi < 25.0 -> "Healthy Weight"
        bmi < 30.0 -> "Overweight"
        else -> "Obesity"
    }

    fun healthyWeightRangeKg(heightCm: Double): Pair<Double, Double> {
        val hM = heightCm / 100.0
        return Pair(roundTo(18.5 * hM * hM, 1), roundTo(24.9 * hM * hM, 1))
    }

    fun calculateNavyBodyFatPct(
        isMale: Boolean,
        heightCm: Double,
        neckCm: Double,
        waistCm: Double,
        hipCm: Double? = null,
    ): Double? {
        if (heightCm <= 0.0 || neckCm <= 0.0 || waistCm <= 0.0) return null
        val denom = if (isMale) {
            val diff = waistCm - neckCm
            if (diff <= 0.0) return null
            1.0324 - 0.19077 * log10(diff) + 0.15456 * log10(heightCm)
        } else {
            val hip = hipCm ?: return null
            if (hip <= 0.0) return null
            val diff = waistCm + hip - neckCm
            if (diff <= 0.0) return null
            1.29579 - 0.35004 * log10(diff) + 0.221 * log10(heightCm)
        }
        if (!denom.isFinite() || denom <= 0.0) return null
        val raw = 495.0 / denom - 450.0
        if (!raw.isFinite()) return null
        return roundTo(raw.coerceIn(3.0, 60.0), 1)
    }

    data class BodyComposition(
        val leanMassKg: Double,
        val fatMassKg: Double,
        val ffmi: Double,
        val normalizedFfmi: Double,
    )

    fun calculateBodyComposition(
        weightKg: Double,
        heightCm: Double,
        bodyFatPct: Double,
    ): BodyComposition? {
        if (weightKg <= 0.0 || heightCm <= 0.0 || bodyFatPct < 0.0 || bodyFatPct >= 100.0) {
            return null
        }
        val fatKg = weightKg * (bodyFatPct / 100.0)
        val leanKg = weightKg - fatKg
        val hM = heightCm / 100.0
        val ffmi = leanKg / (hM * hM)
        val normalized = ffmi + 6.1 * (1.8 - hM)
        return BodyComposition(
            leanMassKg = roundTo(leanKg, 1),
            fatMassKg = roundTo(fatKg, 1),
            ffmi = roundTo(ffmi, 1),
            normalizedFfmi = roundTo(normalized, 1),
        )
    }

    fun estimateOneRepMaxKg(weightKg: Double, reps: Int): Double {
        if (weightKg <= 0.0 || reps <= 0) return 0.0
        if (reps == 1) return roundTo(weightKg, 1)
        return roundTo(weightKg * (1.0 + reps / 30.0), 1)
    }

    fun calculateBmrMifflinStJeor(
        weightKg: Double,
        heightCm: Double,
        ageYears: Int,
        isMale: Boolean,
    ): Int {
        if (weightKg <= 0.0 || heightCm <= 0.0 || ageYears <= 0) return 0
        val base = 10.0 * weightKg + 6.25 * heightCm - 5.0 * ageYears
        return (if (isMale) base + 5.0 else base - 161.0).roundToInt()
    }

    data class MacroPlan(
        val targetCalories: Int,
        val weeklyWeightDeltaKg: Double,
        val proteinGrams: Int,
        val fatGrams: Int,
        val carbGrams: Int,
        val weeksToTarget: Double?,
    )

    fun calculateMacroPlan(
        tdeeKcal: Int,
        calorieDeltaKcal: Int,
        weightKg: Double,
        leanMassKg: Double? = null,
        proteinPerKg: Double = 1.8,
        fatShare: Double = 0.28,
        targetWeightKg: Double? = null,
    ): MacroPlan {
        val targetCalories = max(1200, tdeeKcal + calorieDeltaKcal)
        val effectiveDelta = targetCalories - tdeeKcal
        val weeklyDeltaKg = roundTo((effectiveDelta * 7.0) / 7700.0, 2)
        val refMass = if (leanMassKg != null && leanMassKg > 0.0) leanMassKg else max(0.0, weightKg)
        val proteinGrams = (refMass * max(0.8, proteinPerKg)).roundToInt()
        val fatGrams = ((targetCalories * fatShare.coerceIn(0.15, 0.5)) / 9.0).roundToInt()
        val carbGrams = max(0, ((targetCalories - proteinGrams * 4 - fatGrams * 9) / 4.0).roundToInt())

        val weeksToTarget = if (
            targetWeightKg != null && targetWeightKg > 0.0 && weightKg > 0.0 && abs(weeklyDeltaKg) > 0.001
        ) {
            val remaining = targetWeightKg - weightKg
            when {
                remaining == 0.0 -> 0.0
                sign(remaining) == sign(weeklyDeltaKg) -> roundTo(abs(remaining) / abs(weeklyDeltaKg), 1)
                else -> null
            }
        } else {
            null
        }

        return MacroPlan(targetCalories, weeklyDeltaKg, proteinGrams, fatGrams, carbGrams, weeksToTarget)
    }

    fun estimateEllipseCircumferenceCm(widthCm: Double, depthCm: Double): Double {
        require(widthCm > 0.0 && depthCm > 0.0) { "Width and depth must be positive." }
        val a = widthCm / 2.0
        val b = depthCm / 2.0
        val perimeter = PI * (3.0 * (a + b) - sqrt((3.0 * a + b) * (a + 3.0 * b)))
        return roundTo(perimeter, 1)
    }

    fun computeCalibrationFactor(actualTapeCm: Double, opticalEstimateCm: Double): Double? {
        if (actualTapeCm <= 0.0 || opticalEstimateCm <= 0.0) return null
        return roundTo((actualTapeCm / opticalEstimateCm).coerceIn(0.7, 1.35), 3)
    }

    fun applyCalibrationFactor(opticalEstimateCm: Double?, factor: Double?): Double? {
        if (opticalEstimateCm == null || opticalEstimateCm <= 0.0) return null
        val k = if (factor != null && factor > 0.0) factor else 1.0
        return roundTo(opticalEstimateCm * k, 1)
    }

    data class GoalProgress(
        val percent: Double,
        val remaining: Double?,
        val daysRemaining: Long?,
        val weeklyPace: Double?,
    )

    fun computeGoalProgress(
        goal: GoalMilestone,
        today: LocalDate = LocalDate.now(),
    ): GoalProgress {
        val daysRemaining = goal.targetDate?.let {
            runCatching { ChronoUnit.DAYS.between(today, LocalDate.parse(it)) }.getOrNull()
        }
        val start = goal.startValue
        val current = goal.currentValue
        val target = goal.targetValue

        var percent = 0.0
        var remaining: Double? = null

        if (start == null || start == target) {
            if (current != null) {
                percent = if (current == target) 100.0 else 0.0
                remaining = if (current == target) 0.0 else roundTo(abs(target - current), 2)
            }
        } else {
            val downward = target < start
            if (current != null) {
                val span = abs(start - target)
                val completed = if (downward) start - current else current - start
                percent = roundTo(((completed / span) * 100.0).coerceIn(0.0, 100.0), 1)
                val rem = if (downward) current - target else target - current
                remaining = if (rem <= 0.0) 0.0 else roundTo(rem, 2)
            } else {
                remaining = roundTo(abs(target - start), 2)
            }
        }

        val weeklyPace = if (daysRemaining != null && daysRemaining > 0L && remaining != null) {
            roundTo(remaining / (daysRemaining / 7.0), 2)
        } else {
            null
        }

        return GoalProgress(percent, remaining, daysRemaining, weeklyPace)
    }

    data class TrendPoint(val date: String, val raw: Double, val smoothed: Double)
    data class TrendResult(
        val series: List<TrendPoint>,
        val weeklySlope: Double?,
        val totalDelta: Double?,
    )

    fun computeRollingTrend(
        points: List<Pair<String, Double>>,
        windowDays: Int = 7,
    ): TrendResult {
        val valid = points
            .mapNotNull { (iso, v) ->
                val d = parseLocalDateOrNull(iso)
                if (d != null && v.isFinite()) Triple(iso, d, v) else null
            }
            .sortedWith(compareBy({ parseEpochMillisOrNull(it.first) ?: it.second.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli() }, { it.first }))

        if (valid.isEmpty()) return TrendResult(emptyList(), null, null)

        val effectiveWindow = max(1, windowDays).toLong()
        val series = valid.mapIndexed { idx, (iso, date, value) ->
            val cutoff = date.minusDays(effectiveWindow - 1L)
            var sum = 0.0
            var count = 0
            for (j in idx downTo 0) {
                if (valid[j].second.isBefore(cutoff)) break
                sum += valid[j].third
                count += 1
            }
            TrendPoint(iso, roundTo(value, 2), roundTo(sum / count, 2))
        }

        if (valid.size < 2) return TrendResult(series, null, null)

        val totalDelta = roundTo(valid.last().third - valid.first().third, 2)
        val t0 = valid.first().second
        val xs = valid.map { ChronoUnit.DAYS.between(t0, it.second).toDouble() }
        val ys = valid.map { it.third }
        val meanX = xs.average()
        val meanY = ys.average()
        var num = 0.0
        var den = 0.0
        for (i in xs.indices) {
            val dx = xs[i] - meanX
            num += dx * (ys[i] - meanY)
            den += dx * dx
        }
        val slope = if (den > 0.0) roundTo((num / den) * 7.0, 2) else null
        return TrendResult(series, slope, totalDelta)
    }

    data class SleepDayBar(
        val date: String,
        val dayLabel: String,
        val hours: Double?,
    )

    data class WeeklySleepReport(
        val days: List<SleepDayBar>,
        val targetHoursPerNight: Double,
        val nightsLogged: Int,
        val totalHours: Double,
        val avgHours: Double?,
        /** Positive = sleep debt (hours behind target). Negative = surplus (hours ahead). */
        val deficitHours: Double,
        val bestNightHours: Double?,
        val worstNightHours: Double?,
    )

    /**
     * Computes a rolling 7-day sleep report & sleep debt from regional history entries.
     * Takes the latest reading per local date so repeated syncs never double-count.
     */
    fun computeWeeklySleepReport(
        entries: List<RegionalBiometricsEntry>,
        targetHoursPerNight: Double = 8.0,
        endDate: LocalDate = LocalDate.now(),
        windowDays: Int = 7,
    ): WeeklySleepReport {
        val byDate = linkedMapOf<LocalDate, Pair<Long, Double>>()
        for (e in entries) {
            val hrs = e.values.sleepHours ?: continue
            if (!hrs.isFinite() || hrs <= 0.0 || hrs > 24.0) continue
            val d = parseLocalDateOrNull(e.recordedAt) ?: continue
            val ts = parseEpochMillisOrNull(e.recordedAt)
                ?: d.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            val prev = byDate[d]
            if (prev == null || ts >= prev.first) {
                byDate[d] = ts to hrs
            }
        }

        val startDate = endDate.minusDays((max(1, windowDays) - 1).toLong())
        val bars = mutableListOf<SleepDayBar>()
        val logged = mutableListOf<Double>()
        var cursor = startDate
        while (!cursor.isAfter(endDate)) {
            val hrs = byDate[cursor]?.second?.let { roundTo(it, 1) }
            val label = cursor.dayOfWeek.name.take(3).lowercase().replaceFirstChar { it.uppercase() }
            bars += SleepDayBar(date = cursor.toString(), dayLabel = label, hours = hrs)
            if (hrs != null) logged += hrs
            cursor = cursor.plusDays(1)
        }

        val total = roundTo(logged.sum(), 1)
        val avg = if (logged.isNotEmpty()) roundTo(total / logged.size, 1) else null
        val deficit = roundTo((logged.size * targetHoursPerNight) - total, 1)
        return WeeklySleepReport(
            days = bars,
            targetHoursPerNight = targetHoursPerNight,
            nightsLogged = logged.size,
            totalHours = total,
            avgHours = avg,
            deficitHours = deficit,
            bestNightHours = logged.maxOrNull(),
            worstNightHours = logged.minOrNull(),
        )
    }

    fun classifyBloodPressure(systolic: Int, diastolic: Int): String = when {
        systolic >= 180 || diastolic >= 120 -> "Crisis"
        systolic >= 140 || diastolic >= 90 -> "Stage 2"
        systolic >= 130 || diastolic >= 80 -> "Stage 1"
        systolic >= 120 && diastolic < 80 -> "Elevated"
        else -> "Normal"
    }

    data class BpSummary(
        val totalReadings: Int,
        val avgSystolic: Int,
        val avgDiastolic: Int,
        val category: String,
        val morningAvgSystolic: Int?,
        val morningAvgDiastolic: Int?,
        val morningCount: Int,
        val eveningAvgSystolic: Int?,
        val eveningAvgDiastolic: Int?,
        val eveningCount: Int,
    )

    fun computeBpSummary(entries: List<RegionalBiometricsEntry>): BpSummary? {
        val bpEntries = entries.filter { it.values.systolicBp != null && it.values.diastolicBp != null }
        if (bpEntries.isEmpty()) return null

        val avgSys = bpEntries.map { it.values.systolicBp!! }.average().toInt()
        val avgDia = bpEntries.map { it.values.diastolicBp!! }.average().toInt()

        val morning = mutableListOf<Pair<Int, Int>>()
        val evening = mutableListOf<Pair<Int, Int>>()
        for (e in bpEntries) {
            val pair = e.values.systolicBp!! to e.values.diastolicBp!!
            val hour = if (hasTimeComponent(e.recordedAt)) {
                parseEpochMillisOrNull(e.recordedAt)?.let {
                    Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).hour
                }
            } else {
                null
            }
            when (hour) {
                in 4..11 -> morning += pair
                in 17..23 -> evening += pair
            }
        }

        return BpSummary(
            totalReadings = bpEntries.size,
            avgSystolic = avgSys,
            avgDiastolic = avgDia,
            category = classifyBloodPressure(avgSys, avgDia),
            morningAvgSystolic = if (morning.isNotEmpty()) morning.map { it.first }.average().toInt() else null,
            morningAvgDiastolic = if (morning.isNotEmpty()) morning.map { it.second }.average().toInt() else null,
            morningCount = morning.size,
            eveningAvgSystolic = if (evening.isNotEmpty()) evening.map { it.first }.average().toInt() else null,
            eveningAvgDiastolic = if (evening.isNotEmpty()) evening.map { it.second }.average().toInt() else null,
            eveningCount = evening.size,
        )
    }

    data class SleepVitalsCorrelation(
        val shortSleepAvgHr: Int?,
        val goodSleepAvgHr: Int?,
        val shortSleepAvgSys: Int?,
        val goodSleepAvgSys: Int?,
        val pairedNights: Int,
    )

    /**
     * Compares average resting HR / systolic BP on short sleep nights (< 7h) vs. good sleep nights (>= 7h).
     */
    fun computeSleepVitalsCorrelation(
        regionalHistory: List<RegionalBiometricsEntry>,
        measurements: List<BodyMeasurement>,
    ): SleepVitalsCorrelation? {
        val sleepByDate = linkedMapOf<LocalDate, Double>()
        val sysByDate = linkedMapOf<LocalDate, MutableList<Int>>()
        for (e in regionalHistory) {
            val d = parseLocalDateOrNull(e.recordedAt) ?: continue
            e.values.sleepHours?.let { if (it > 0.0 && it <= 24.0) sleepByDate[d] = it }
            e.values.systolicBp?.let { sysByDate.getOrPut(d) { mutableListOf() }.add(it) }
        }
        val hrByDate = linkedMapOf<LocalDate, MutableList<Int>>()
        for (m in measurements) {
            val d = parseLocalDateOrNull(m.recordedAt) ?: continue
            m.restingHrBpm?.let { hrByDate.getOrPut(d) { mutableListOf() }.add(it) }
        }

        val shortHr = mutableListOf<Int>()
        val goodHr = mutableListOf<Int>()
        val shortSys = mutableListOf<Int>()
        val goodSys = mutableListOf<Int>()
        var paired = 0
        for ((d, hrs) in sleepByDate) {
            val hList = hrByDate[d]
            val sList = sysByDate[d]
            if (hList == null && sList == null) continue
            paired += 1
            val isShort = hrs < 7.0
            if (hList != null) {
                val avg = hList.average().toInt()
                if (isShort) shortHr += avg else goodHr += avg
            }
            if (sList != null) {
                val avg = sList.average().toInt()
                if (isShort) shortSys += avg else goodSys += avg
            }
        }
        val hasHrPair = shortHr.isNotEmpty() && goodHr.isNotEmpty()
        val hasSysPair = shortSys.isNotEmpty() && goodSys.isNotEmpty()
        if (!hasHrPair && !hasSysPair) return null
        return SleepVitalsCorrelation(
            shortSleepAvgHr = if (hasHrPair) shortHr.average().toInt() else null,
            goodSleepAvgHr = if (hasHrPair) goodHr.average().toInt() else null,
            shortSleepAvgSys = if (hasSysPair) shortSys.average().toInt() else null,
            goodSleepAvgSys = if (hasSysPair) goodSys.average().toInt() else null,
            pairedNights = paired,
        )
    }

    fun daysBetweenIso(a: String, b: String): Long {
        val da = parseLocalDateOrNull(a) ?: return 0L
        val db = parseLocalDateOrNull(b) ?: return 0L
        return ChronoUnit.DAYS.between(da, db)
    }

    fun hasTimeComponent(iso: String): Boolean {
        val trimmed = iso.trim()
        return trimmed.contains('T') || trimmed.contains(' ')
    }

    fun parseLocalDateOrNull(iso: String): LocalDate? {
        val trimmed = iso.trim()
        if (trimmed.isEmpty()) return null
        if (!hasTimeComponent(trimmed)) {
            return runCatching { LocalDate.parse(trimmed) }.getOrNull()
        }
        return runCatching {
            Instant.parse(trimmed).atZone(ZoneId.systemDefault()).toLocalDate()
        }.recoverCatching {
            OffsetDateTime.parse(trimmed).atZoneSameInstant(ZoneId.systemDefault()).toLocalDate()
        }.recoverCatching {
            LocalDateTime.parse(trimmed.replace(' ', 'T')).toLocalDate()
        }.recoverCatching {
            if (trimmed.length >= 10) LocalDate.parse(trimmed.substring(0, 10)) else error("bad date")
        }.getOrNull()
    }

    fun parseEpochMillisOrNull(iso: String): Long? {
        val trimmed = iso.trim()
        if (trimmed.isEmpty()) return null
        if (!hasTimeComponent(trimmed)) {
            return runCatching {
                LocalDate.parse(trimmed).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            }.getOrNull()
        }
        return runCatching {
            Instant.parse(trimmed).toEpochMilli()
        }.recoverCatching {
            OffsetDateTime.parse(trimmed).toInstant().toEpochMilli()
        }.recoverCatching {
            LocalDateTime.parse(trimmed.replace(' ', 'T')).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }.recoverCatching {
            if (trimmed.length >= 10) {
                LocalDate.parse(trimmed.substring(0, 10)).atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            } else {
                error("bad date")
            }
        }.getOrNull()
    }

    private val TIME_LABEL_FORMATTER: DateTimeFormatter = DateTimeFormatter.ofPattern("HH:mm")
    private val DATE_LABEL_FORMATTER: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyy-MM-dd")

    fun formatDateTimeLabel(iso: String): String {
        val trimmed = iso.trim()
        if (!hasTimeComponent(trimmed)) return trimmed
        val millis = parseEpochMillisOrNull(trimmed) ?: return trimmed
        val zdt = Instant.ofEpochMilli(millis).atZone(ZoneId.systemDefault())
        return "${zdt.format(DATE_LABEL_FORMATTER)} · ${zdt.format(TIME_LABEL_FORMATTER)}"
    }
}
