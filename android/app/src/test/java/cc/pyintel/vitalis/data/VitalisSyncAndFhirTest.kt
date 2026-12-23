package cc.pyintel.vitalis.data

import cc.pyintel.vitalis.data.remote.VitalisApiClient
import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.BodyScanRecord
import cc.pyintel.vitalis.domain.BodyZone
import cc.pyintel.vitalis.domain.DeletedIds
import cc.pyintel.vitalis.domain.FhirExporter
import cc.pyintel.vitalis.domain.GoalMetric
import cc.pyintel.vitalis.domain.GoalMilestone
import cc.pyintel.vitalis.domain.HabitDayLog
import cc.pyintel.vitalis.domain.LabMarkerResult
import cc.pyintel.vitalis.domain.LabReportRecord
import cc.pyintel.vitalis.domain.RegionalBiometrics
import cc.pyintel.vitalis.domain.ScanAngle
import cc.pyintel.vitalis.domain.ThemeMode
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisProfile
import cc.pyintel.vitalis.domain.WorkoutSetEntry
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VitalisSyncAndFhirTest {

    @Test
    fun apiClientRoundTripsAllSchemaFieldsIncludingFormerlyDroppedAndDoubleVitals() {
        val original = VitalisProfile(
            unitSystem = UnitSystem.METRIC,
            themeMode = ThemeMode.DARK,
            heightCm = 178.5,
            targetWeightKg = 74.0,
            ageYears = 29,
            biologicalSex = "male",
            activityMultiplier = 1.55,
            privacyPinHash = "pbkdf2_v2:aa:bb",
            biometricLockEnabled = true,
            updatedAt = "2026-12-22T12:00:00Z",
            measurements = listOf(
                BodyMeasurement(
                    id = "m1",
                    recordedAt = "2026-12-20",
                    weightKg = 77.2,
                    heightCm = 178.5,
                    bmi = 24.2,
                    restingHrBpm = 58,
                    waistCm = 81.5,
                    bodyFatPct = 15.3,
                    notes = "Morning check-in",
                ),
            ),
            workouts = listOf(
                WorkoutSetEntry(
                    id = "w1",
                    recordedAt = "2026-12-20",
                    exercise = "Bench Press",
                    zone = BodyZone.CHEST,
                    weightKg = 80.0,
                    reps = 8,
                    sets = 3,
                    rpe = 8.0,
                ),
            ),
            regional = RegionalBiometrics(
                updatedAt = "2026-12-21",
                neckCm = 39.0,
                sleepHours = 7.5,
                hrvMs = 64,
                hydrationLiters = 2.8,
                chestCm = 102.0,
                chestBreadthCm = 34.5,
                shoulderCm = 118.0,
                systolicBp = 118,
                diastolicBp = 76,
                spo2Pct = 98.4,
                respirationBpm = 14.5,
                hipsCm = 94.0,
                bodyFatPct = 15.3,
                bicepRightCm = 36.2,
                bicepLeftCm = 35.8,
                forearmCm = 29.4,
                gripStrengthKg = 51.2,
                thighCm = 57.5,
                calfCm = 38.1,
                dailySteps = 10450,
            ),
            scans = listOf(
                BodyScanRecord(
                    id = "s1",
                    recordedAt = "2026-12-21",
                    angle = ScanAngle.FRONT,
                    imageFileName = "scan_local_only.jpg",
                    waistCm = 81.5,
                ),
            ),
            goals = listOf(
                GoalMilestone(
                    id = "g1",
                    title = "Lean Out",
                    metric = GoalMetric.BODY_FAT,
                    startValue = 18.0,
                    currentValue = 15.3,
                    targetValue = 12.0,
                    unit = "%",
                    targetDate = "2027-04-01",
                    notes = "Slow cut",
                ),
            ),
            labReports = listOf(
                LabReportRecord(
                    id = "lr1",
                    panelName = "CMP",
                    collectedAt = "2026-12-01",
                    sourceFileName = "cmp.pdf",
                    dateEstimated = true,
                    importedAt = "2026-12-02T10:00:00Z",
                    markers = listOf(
                        LabMarkerResult(
                            id = "lm1",
                            name = "hs-CRP",
                            canonicalKey = "hs_crp",
                            category = "metabolic",
                            value = null,
                            valueText = "<0.5",
                            qualifier = "<",
                            unit = "mg/L",
                            refHigh = 3.0,
                            flag = "normal",
                            loincCode = "30522-7",
                            panelName = "CMP",
                            collectedAt = "2026-12-01",
                        ),
                    ),
                ),
            ),
            habits = listOf(HabitDayLog("2026-12-21", weighedIn = true, hydrated = true)),
            deletedIds = DeletedIds(measurements = listOf("m-old"), goals = listOf("g-old")),
        )

        val encoded = VitalisApiClient.encodeProfileForCloud(original)
        val encodedText = encoded.toString()

        // Privacy guarantee: never transmit local scan file name or image bytes.
        assertFalse(encodedText.contains("scan_local_only.jpg"))
        assertFalse(encodedText.contains("imageFileName"))
        assertFalse(encodedText.contains("imageDataUrl"))

        val decoded = VitalisApiClient.decodeProfile(encoded)
        assertEquals(UnitSystem.METRIC, decoded.unitSystem)
        assertEquals(29, decoded.ageYears)
        assertEquals("male", decoded.biologicalSex)
        assertEquals(1.55, decoded.activityMultiplier!!, 0.001)
        assertEquals("pbkdf2_v2:aa:bb", decoded.privacyPinHash)
        assertEquals("2026-12-22T12:00:00Z", decoded.updatedAt)

        // All 11 formerly dropped fields + Double SpO2/resp
        assertEquals(2.8, decoded.regional.hydrationLiters!!, 0.001)
        assertEquals(34.5, decoded.regional.chestBreadthCm!!, 0.001)
        assertEquals(118.0, decoded.regional.shoulderCm!!, 0.001)
        assertEquals(36.2, decoded.regional.bicepRightCm!!, 0.001)
        assertEquals(35.8, decoded.regional.bicepLeftCm!!, 0.001)
        assertEquals(29.4, decoded.regional.forearmCm!!, 0.001)
        assertEquals(51.2, decoded.regional.gripStrengthKg!!, 0.001)
        assertEquals(57.5, decoded.regional.thighCm!!, 0.001)
        assertEquals(38.1, decoded.regional.calfCm!!, 0.001)
        assertEquals(98.4, decoded.regional.spo2Pct!!, 0.001)
        assertEquals(14.5, decoded.regional.respirationBpm!!, 0.001)

        assertEquals("Slow cut", decoded.goals.single().notes)
        assertTrue(decoded.labReports.single().dateEstimated)
        assertEquals("<", decoded.labReports.single().markers.single().qualifier)
        assertEquals("<0.5", decoded.labReports.single().markers.single().valueText)
        assertNull(decoded.labReports.single().markers.single().value)
        assertEquals(listOf("m-old"), decoded.deletedIds.measurements)
        assertEquals(listOf("g-old"), decoded.deletedIds.goals)
        // Local scan filename stripped on wire and restored only during ProfileMerger.merge.
        assertEquals("", decoded.scans.single().imageFileName)
    }

    @Test
    fun profileMergerUnionsOfflineEditsRespectsTombstonesAndMergesHabitsAndRegional() {
        val remote = VitalisProfile(
            themeMode = ThemeMode.LIGHT,
            biometricLockEnabled = false,
            updatedAt = "2026-12-22T10:00:00Z",
            measurements = listOf(
                BodyMeasurement("m1", "2026-12-19", 78.0, 178.0, 24.6),
                BodyMeasurement("m-del-local", "2026-12-20", 77.5, 178.0, 24.5),
            ),
            scans = listOf(
                BodyScanRecord("s1", "2026-12-20", ScanAngle.FRONT, ""),
            ),
            regional = RegionalBiometrics(
                updatedAt = "2026-12-21",
                chestCm = 100.0,
                spo2Pct = 98.5,
            ),
            habits = listOf(HabitDayLog("2026-12-21", weighedIn = true, trained = false)),
            deletedIds = DeletedIds(workouts = listOf("w-del-remote")),
        )

        val local = VitalisProfile(
            themeMode = ThemeMode.DARK,
            biometricLockEnabled = true,
            updatedAt = "2026-12-22T11:00:00Z",
            measurements = listOf(
                BodyMeasurement("m2", "2026-12-22", 76.8, 178.0, 24.2),
            ),
            workouts = listOf(
                WorkoutSetEntry("w-del-remote", "2026-12-20", "Squat", BodyZone.LEGS, 100.0, 5, 3),
                WorkoutSetEntry("w-keep", "2026-12-22", "Deadlift", BodyZone.LEGS, 120.0, 5, 3),
            ),
            scans = listOf(
                BodyScanRecord("s1", "2026-12-20", ScanAngle.FRONT, "scan_local.jpg"),
            ),
            regional = RegionalBiometrics(
                updatedAt = "2026-12-22",
                chestCm = 101.5,
                gripStrengthKg = 50.0,
            ),
            habits = listOf(HabitDayLog("2026-12-21", weighedIn = false, trained = true, hydrated = true)),
            deletedIds = DeletedIds(measurements = listOf("m-del-local")),
        )

        val merged = ProfileMerger.merge(remote = remote, local = local)

        assertEquals(ThemeMode.DARK, merged.themeMode)
        assertTrue(merged.biometricLockEnabled)
        assertEquals(listOf("m1", "m2"), merged.measurements.map { it.id })
        assertEquals(listOf("w-keep"), merged.workouts.map { it.id })
        assertEquals("scan_local.jpg", merged.scans.single().imageFileName)
        assertEquals(101.5, merged.regional.chestCm!!, 0.001) // newer local wins
        assertEquals(98.5, merged.regional.spo2Pct!!, 0.001) // filled from older remote
        assertEquals(50.0, merged.regional.gripStrengthKg!!, 0.001)

        val habit = merged.habits.single()
        assertTrue(habit.weighedIn)
        assertTrue(habit.trained)
        assertTrue(habit.hydrated)
    }

    @Test
    fun fhirExporterIncludesBpBodyFatRegionalAndLabsWithoutIllegalTotal() {
        val profile = VitalisProfile(
            measurements = listOf(
                BodyMeasurement(
                    id = "m1",
                    recordedAt = "2026-12-21",
                    weightKg = 76.0,
                    heightCm = 178.0,
                    bmi = 24.0,
                    restingHrBpm = 56,
                    waistCm = 80.0,
                    bodyFatPct = 14.8,
                ),
            ),
            regional = RegionalBiometrics(
                updatedAt = "2026-12-21",
                systolicBp = 116,
                diastolicBp = 74,
                spo2Pct = 98.2,
                respirationBpm = 14.0,
                gripStrengthKg = 52.0,
            ),
            labReports = listOf(
                LabReportRecord(
                    id = "lr1",
                    panelName = "Lipids",
                    collectedAt = "2026-12-10",
                    markers = listOf(
                        LabMarkerResult(
                            id = "lm1",
                            name = "LDL Cholesterol",
                            canonicalKey = "ldl",
                            category = "lipids",
                            value = 112.0,
                            unit = "mg/dL",
                            refHigh = 99.0,
                            flag = "high",
                            loincCode = "13457-7",
                            panelName = "Lipids",
                            collectedAt = "2026-12-10",
                        ),
                        LabMarkerResult(
                            id = "lm2",
                            name = "hs-CRP",
                            canonicalKey = "hs_crp",
                            value = null,
                            valueText = "<0.5",
                            unit = "mg/L",
                            flag = "normal",
                            loincCode = "30522-7",
                            panelName = "Lipids",
                            collectedAt = "2026-12-10",
                        ),
                    ),
                ),
            ),
        )

        val jsonStr = FhirExporter.exportProfileToFhirJson(profile, subjectId = "user/with spaces!")
        val obj = Json.parseToJsonElement(jsonStr).jsonObject

        assertEquals("Bundle", obj["resourceType"]?.jsonPrimitive?.content)
        assertEquals("collection", obj["type"]?.jsonPrimitive?.content)
        assertNull("Collection bundles must not include Bundle.total", obj["total"])

        val entries = obj["entry"]!!.jsonArray
        assertTrue(entries.isNotEmpty())
        assertTrue(jsonStr.contains("41982-0")) // body fat
        assertTrue(jsonStr.contains("8480-6")) // systolic BP
        assertTrue(jsonStr.contains("8462-4")) // diastolic BP
        assertTrue(jsonStr.contains("2708-6")) // SpO2
        assertTrue(jsonStr.contains("13457-7")) // LDL
        assertTrue(jsonStr.contains("\"valueString\": \"<0.5\""))
        assertTrue(jsonStr.contains("urn:uuid:"))
        assertFalse(jsonStr.contains("user/with spaces!"))
    }

    @Test
    fun serverUrlValidationEnforcesHttpsAndPyIntelHostInReleaseMode() {
        assertTrue(VitalisApiClient.isAllowedServerUrl("https://vitalis.pyintel.cc", allowDebugHosts = false))
        assertTrue(VitalisApiClient.isAllowedServerUrl("https://staging.pyintel.cc", allowDebugHosts = false))
        assertFalse(VitalisApiClient.isAllowedServerUrl("http://vitalis.pyintel.cc", allowDebugHosts = false))
        assertFalse(VitalisApiClient.isAllowedServerUrl("https://evil.example.com", allowDebugHosts = false))
        assertFalse(VitalisApiClient.isAllowedServerUrl("https://pyintel-vitalis.riteshrajas-arulselvan.workers.dev", allowDebugHosts = false))
        assertTrue(VitalisApiClient.isAllowedServerUrl("http://10.0.2.2:8787", allowDebugHosts = true))
        assertTrue(VitalisApiClient.isAllowedServerUrl("http://localhost:8787", allowDebugHosts = true))
    }
}
