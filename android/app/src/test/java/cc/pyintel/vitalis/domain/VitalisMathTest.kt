package cc.pyintel.vitalis.domain

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class VitalisMathTest {

    @Test
    fun bmiAndHealthyRange() {
        assertEquals(22.9, VitalisMath.calculateBmi(70.0, 175.0), 0.01)
        assertEquals("Healthy Weight", VitalisMath.classifyBmi(22.9))
        assertEquals("Overweight", VitalisMath.classifyBmi(27.0))
        val (lo, hi) = VitalisMath.healthyWeightRangeKg(180.0)
        assertEquals(59.9, lo, 0.1)
        assertEquals(80.7, hi, 0.1)
    }

    @Test
    fun navyBodyFatAndComposition() {
        val maleBf = VitalisMath.calculateNavyBodyFatPct(true, 178.0, 39.0, 88.0)
        assertNotNull(maleBf)
        assertTrue(maleBf!! in 14.0..22.0)

        val femaleBf = VitalisMath.calculateNavyBodyFatPct(false, 165.0, 33.0, 72.0, 96.0)
        assertNotNull(femaleBf)
        assertTrue(femaleBf!! in 20.0..32.0)

        assertNull(VitalisMath.calculateNavyBodyFatPct(true, 178.0, 40.0, 38.0))

        val comp = VitalisMath.calculateBodyComposition(80.0, 180.0, 20.0)
        assertNotNull(comp)
        assertEquals(64.0, comp!!.leanMassKg, 0.01)
        assertEquals(16.0, comp.fatMassKg, 0.01)
        assertEquals(19.8, comp.ffmi, 0.01)
    }

    @Test
    fun macroPlanProjection() {
        val plan = VitalisMath.calculateMacroPlan(
            tdeeKcal = 2600,
            calorieDeltaKcal = -500,
            weightKg = 90.0,
            leanMassKg = 70.0,
            proteinPerKg = 2.0,
            fatShare = 0.25,
            targetWeightKg = 80.0,
        )
        assertEquals(2100, plan.targetCalories)
        assertEquals(140, plan.proteinGrams)
        assertEquals(58, plan.fatGrams)
        assertNotNull(plan.weeksToTarget)
        assertTrue(plan.weeksToTarget!! in 20.0..24.0)
    }

    @Test
    fun ramanujanEllipseAndCalibration() {
        assertEquals(94.2, VitalisMath.estimateEllipseCircumferenceCm(30.0, 30.0), 0.1)
        assertEquals(91.8, VitalisMath.estimateEllipseCircumferenceCm(34.0, 24.0), 0.1)
        assertEquals(1.05, VitalisMath.computeCalibrationFactor(94.5, 90.0)!!, 0.001)
        assertEquals(1.35, VitalisMath.computeCalibrationFactor(200.0, 90.0)!!, 0.001)
        assertEquals(94.5, VitalisMath.applyCalibrationFactor(90.0, 1.05)!!, 0.01)
    }

    @Test
    fun goalProgressAndRollingTrend() {
        val goal = GoalMilestone(
            id = "g1",
            title = "Cut",
            metric = GoalMetric.WEIGHT,
            startValue = 100.0,
            currentValue = 90.0,
            targetValue = 80.0,
            unit = "lb",
            targetDate = "2027-01-29",
        )
        val prog = VitalisMath.computeGoalProgress(goal, LocalDate.of(2027, 1, 1))
        assertEquals(50.0, prog.percent, 0.01)
        assertEquals(10.0, prog.remaining!!, 0.01)
        assertEquals(28L, prog.daysRemaining)
        assertEquals(2.5, prog.weeklyPace!!, 0.01)

        val trend = VitalisMath.computeRollingTrend(
            listOf(
                "2027-01-01" to 90.0,
                "2027-01-04" to 91.0,
                "2027-01-08" to 89.0,
                "2027-01-15" to 88.0,
            ),
            windowDays = 7,
        )
        assertEquals(4, trend.series.size)
        assertEquals(-2.0, trend.totalDelta!!, 0.01)
        assertTrue(trend.weeklySlope!! < 0.0)
    }

    @Test
    fun fhirExportContainsLoincCodes() {
        val json = FhirExporter.exportMeasurementsToFhirJson(
            listOf(
                BodyMeasurement(
                    id = "m1",
                    recordedAt = "2027-01-01",
                    weightKg = 75.0,
                    heightCm = 180.0,
                    bmi = 23.1,
                    restingHrBpm = 60,
                    waistCm = 82.0,
                ),
            ),
        )
        assertTrue(json.contains("\"resourceType\": \"Bundle\""))
        assertTrue(json.contains("29463-7"))
        assertTrue(json.contains("8302-2"))
        assertTrue(json.contains("39156-5"))
        assertTrue(json.contains("8867-4"))
        assertTrue(json.contains("8280-0"))
    }

    @Test
    fun weeklySleepReportComputesDebtAndDedupesPerDay() {
        val entries = listOf(
            RegionalBiometricsEntry("s1", "2027-01-01T08:00:00Z", "HC", RegionalBiometrics(sleepHours = 6.0)),
            RegionalBiometricsEntry("s2", "2027-01-01T12:00:00Z", "HC", RegionalBiometrics(sleepHours = 6.5)),
            RegionalBiometricsEntry("s3", "2027-01-02", "HC", RegionalBiometrics(sleepHours = 7.0)),
            RegionalBiometricsEntry("s4", "2027-01-03", "HC", RegionalBiometrics(sleepHours = 8.5)),
            RegionalBiometricsEntry("s5", "2027-01-04", "HC", RegionalBiometrics(sleepHours = 6.0)),
        )
        val report = VitalisMath.computeWeeklySleepReport(
            entries = entries,
            targetHoursPerNight = 8.0,
            endDate = LocalDate.of(2027, 1, 7),
        )
        assertEquals(7, report.days.size)
        assertEquals(4, report.nightsLogged)
        assertEquals(28.0, report.totalHours, 0.01)
        assertEquals(7.0, report.avgHours!!, 0.01)
        assertEquals(4.0, report.deficitHours, 0.01) // 4 * 8 - 28 = +4.0h debt
        assertEquals(8.5, report.bestNightHours!!, 0.01)
        assertEquals(6.0, report.worstNightHours!!, 0.01)
    }

    @Test
    fun bloodPressureClassificationAndSummary() {
        assertEquals("Normal", VitalisMath.classifyBloodPressure(118, 76))
        assertEquals("Elevated", VitalisMath.classifyBloodPressure(124, 78))
        assertEquals("Stage 1", VitalisMath.classifyBloodPressure(132, 82))
        assertEquals("Stage 2", VitalisMath.classifyBloodPressure(142, 92))
        assertEquals("Crisis", VitalisMath.classifyBloodPressure(185, 110))

        val summary = VitalisMath.computeBpSummary(
            listOf(
                RegionalBiometricsEntry("b1", "2027-01-01T08:00", "Manual", RegionalBiometrics(systolicBp = 120, diastolicBp = 80)),
                RegionalBiometricsEntry("b2", "2027-01-01T20:00", "Manual", RegionalBiometrics(systolicBp = 134, diastolicBp = 84)),
            ),
        )
        assertNotNull(summary)
        assertEquals(2, summary!!.totalReadings)
        assertEquals(127, summary.avgSystolic)
        assertEquals(82, summary.avgDiastolic)
        assertEquals("Stage 1", summary.category)
        assertEquals(120, summary.morningAvgSystolic)
        assertEquals(134, summary.eveningAvgSystolic)
    }

    @Test
    fun sleepVitalsCorrelationPairsShortVsGoodNights() {
        val corr = VitalisMath.computeSleepVitalsCorrelation(
            regionalHistory = listOf(
                RegionalBiometricsEntry("s1", "2027-01-01", "HC", RegionalBiometrics(sleepHours = 5.5, systolicBp = 134)),
                RegionalBiometricsEntry("s2", "2027-01-02", "HC", RegionalBiometrics(sleepHours = 8.0, systolicBp = 122)),
            ),
            measurements = listOf(
                BodyMeasurement("m1", "2027-01-01", 80.0, 180.0, 24.7, restingHrBpm = 72),
                BodyMeasurement("m2", "2027-01-02", 80.0, 180.0, 24.7, restingHrBpm = 64),
            ),
        )
        assertNotNull(corr)
        assertEquals(72, corr!!.shortSleepAvgHr)
        assertEquals(64, corr.goodSleepAvgHr)
        assertEquals(134, corr.shortSleepAvgSys)
        assertEquals(122, corr.goodSleepAvgSys)
    }
}
