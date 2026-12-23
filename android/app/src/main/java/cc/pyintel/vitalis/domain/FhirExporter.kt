package cc.pyintel.vitalis.domain

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.putJsonObject
import java.io.File
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

object FhirExporter {
    private val prettyJson = Json { prettyPrint = true }

    private val UCUM_MAP: Map<String, String> = mapOf(
        "kg" to "kg",
        "cm" to "cm",
        "mm" to "mm",
        "m" to "m",
        "l" to "L",
        "%" to "%",
        "kg/m2" to "kg/m2",
        "kg/m^2" to "kg/m2",
        "bpm" to "/min",
        "/min" to "/min",
        "beats/min" to "/min",
        "beats/minute" to "/min",
        "breaths/min" to "/min",
        "mmhg" to "mm[Hg]",
        "mm[hg]" to "mm[Hg]",
        "ms" to "ms",
        "h" to "h",
        "hr" to "h",
        "hrs" to "h",
        "hours" to "h",
        "steps" to "{steps}",
        "{steps}" to "{steps}",
        "mg/dl" to "mg/dL",
        "g/dl" to "g/dL",
        "g/l" to "g/L",
        "mmol/l" to "mmol/L",
        "umol/l" to "umol/L",
        "u/l" to "U/L",
        "iu/l" to "[IU]/L",
        "miu/l" to "m[IU]/L",
        "uiu/ml" to "u[IU]/mL",
        "ng/ml" to "ng/mL",
        "ng/dl" to "ng/dL",
        "pg/ml" to "pg/mL",
        "meq/l" to "meq/L",
        "fl" to "fL",
        "pg" to "pg",
        "x10e3/ul" to "10*3/uL",
        "k/ul" to "10*3/uL",
        "x10e6/ul" to "10*6/uL",
        "m/ul" to "10*6/uL",
        "10*3/ul" to "10*3/uL",
        "10*6/ul" to "10*6/uL",
    )

    private fun resolveUcumCode(unit: String): String? {
        val key = unit.trim().lowercase().replace("µ", "u").replace("μ", "u")
        if (key.isEmpty()) return null
        return UCUM_MAP[key]
    }

    private fun sanitizeSubjectId(raw: String): String {
        val cleaned = raw.replace(Regex("[^A-Za-z0-9\\-.]"), "").take(64)
        return cleaned.ifBlank { "vitalis-user" }
    }

    private fun observation(
        id: String,
        subjectId: String,
        effectiveDate: String,
        categoryCode: String,
        categoryDisplay: String,
        loincCode: String?,
        display: String,
        value: Double,
        unit: String,
        ucumCode: String? = resolveUcumCode(unit),
    ): JsonObject = buildJsonObject {
        put("resourceType", "Observation")
        put("id", id)
        put("status", "final")
        putJsonArray("category") {
            addJsonObject {
                putJsonArray("coding") {
                    addJsonObject {
                        put("system", "http://terminology.hl7.org/CodeSystem/observation-category")
                        put("code", categoryCode)
                        put("display", categoryDisplay)
                    }
                }
            }
        }
        putJsonObject("code") {
            putJsonArray("coding") {
                if (!loincCode.isNullOrBlank()) {
                    addJsonObject {
                        put("system", "http://loinc.org")
                        put("code", loincCode)
                        put("display", display)
                    }
                }
            }
            put("text", display)
        }
        putJsonObject("subject") {
            put("reference", "Patient/${sanitizeSubjectId(subjectId)}")
        }
        put("effectiveDateTime", effectiveDate)
        putJsonObject("valueQuantity") {
            put("value", value)
            if (unit.isNotBlank()) put("unit", unit)
            if (!ucumCode.isNullOrBlank()) {
                put("system", "http://unitsofmeasure.org")
                put("code", ucumCode)
            }
        }
    }

    private fun labObservation(
        marker: LabMarkerResult,
        subjectId: String,
    ): JsonObject? {
        val numeric = marker.value
        val textVal = marker.valueText?.takeIf { it.isNotBlank() }
        if (numeric == null && textVal == null) return null

        val ucumCode = resolveUcumCode(marker.unit)
        val (interpCode, interpDisplay) = when (marker.flag.lowercase()) {
            "low" -> "L" to "Low"
            "high" -> "H" to "High"
            "normal" -> "N" to "Normal"
            else -> null to null
        }

        return buildJsonObject {
            put("resourceType", "Observation")
            put("id", marker.id)
            put("status", "final")
            putJsonArray("category") {
                addJsonObject {
                    putJsonArray("coding") {
                        addJsonObject {
                            put("system", "http://terminology.hl7.org/CodeSystem/observation-category")
                            put("code", "laboratory")
                            put("display", "Laboratory")
                        }
                    }
                }
            }
            putJsonObject("code") {
                putJsonArray("coding") {
                    if (!marker.loincCode.isNullOrBlank()) {
                        addJsonObject {
                            put("system", "http://loinc.org")
                            put("code", marker.loincCode)
                            put("display", marker.name)
                        }
                    }
                }
                put("text", marker.name)
            }
            putJsonObject("subject") {
                put("reference", "Patient/${sanitizeSubjectId(subjectId)}")
            }
            if (marker.collectedAt.isNotBlank()) {
                put("effectiveDateTime", marker.collectedAt)
            }
            if (numeric != null) {
                putJsonObject("valueQuantity") {
                    put("value", numeric)
                    if (marker.unit.isNotBlank()) put("unit", marker.unit)
                    if (!ucumCode.isNullOrBlank()) {
                        put("system", "http://unitsofmeasure.org")
                        put("code", ucumCode)
                    }
                }
            } else if (textVal != null) {
                put("valueString", textVal)
            }
            if (interpCode != null && interpDisplay != null) {
                putJsonArray("interpretation") {
                    addJsonObject {
                        putJsonArray("coding") {
                            addJsonObject {
                                put("system", "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation")
                                put("code", interpCode)
                                put("display", interpDisplay)
                            }
                        }
                    }
                }
            }
            if (marker.refLow != null || marker.refHigh != null || !marker.refText.isNullOrBlank()) {
                putJsonArray("referenceRange") {
                    addJsonObject {
                        marker.refLow?.let { low ->
                            putJsonObject("low") {
                                put("value", low)
                                if (marker.unit.isNotBlank()) put("unit", marker.unit)
                            }
                        }
                        marker.refHigh?.let { high ->
                            putJsonObject("high") {
                                put("value", high)
                                if (marker.unit.isNotBlank()) put("unit", marker.unit)
                            }
                        }
                        marker.refText?.takeIf { it.isNotBlank() }?.let { put("text", it) }
                    }
                }
            }
        }
    }

    fun exportProfileToFhirJson(
        profile: VitalisProfile,
        subjectId: String = "vitalis-user",
    ): String = exportMeasurementsToFhirJson(
        measurements = profile.measurements,
        regional = profile.regional,
        labReports = profile.labReports,
        subjectId = subjectId,
    )

    fun exportMeasurementsToFhirJson(
        measurements: List<BodyMeasurement>,
        regional: RegionalBiometrics? = null,
        labReports: List<LabReportRecord> = emptyList(),
        subjectId: String = "vitalis-user",
    ): String {
        val safeSubject = sanitizeSubjectId(subjectId)
        val bundle = buildJsonObject {
            put("resourceType", "Bundle")
            put("id", UUID.randomUUID().toString())
            put("type", "collection")
            put("timestamp", Instant.now().toString())
            putJsonArray("entry") {
                for (m in measurements) {
                    fun pushVital(suffix: String, loinc: String, display: String, value: Double, unit: String, ucum: String) {
                        addJsonObject {
                            put("fullUrl", "urn:uuid:${UUID.randomUUID()}")
                            put(
                                "resource",
                                observation(
                                    id = "${m.id}-$suffix",
                                    subjectId = safeSubject,
                                    effectiveDate = m.recordedAt,
                                    categoryCode = "vital-signs",
                                    categoryDisplay = "Vital Signs",
                                    loincCode = loinc,
                                    display = display,
                                    value = value,
                                    unit = unit,
                                    ucumCode = ucum,
                                ),
                            )
                        }
                    }

                    pushVital("wt", "29463-7", "Body weight", m.weightKg, "kg", "kg")
                    pushVital("ht", "8302-2", "Body height", m.heightCm, "cm", "cm")
                    pushVital("bmi", "39156-5", "Body mass index", m.bmi, "kg/m2", "kg/m2")
                    m.restingHrBpm?.let { hr ->
                        pushVital("hr", "8867-4", "Heart rate", hr.toDouble(), "beats/min", "/min")
                    }
                    m.waistCm?.let { waist ->
                        pushVital("waist", "8280-0", "Waist circumference", waist, "cm", "cm")
                    }
                    m.bodyFatPct?.let { bf ->
                        pushVital("bf", "41982-0", "Percentage of body fat Measured", bf, "%", "%")
                    }
                }

                if (regional != null) {
                    val regDate = regional.updatedAt?.takeIf { it.isNotBlank() } ?: LocalDate.now().toString()
                    fun pushRegional(idSuffix: String, loinc: String, display: String, value: Double, unit: String, ucum: String) {
                        addJsonObject {
                            put("fullUrl", "urn:uuid:${UUID.randomUUID()}")
                            put(
                                "resource",
                                observation(
                                    id = "regional-$idSuffix",
                                    subjectId = safeSubject,
                                    effectiveDate = regDate,
                                    categoryCode = "vital-signs",
                                    categoryDisplay = "Vital Signs",
                                    loincCode = loinc,
                                    display = display,
                                    value = value,
                                    unit = unit,
                                    ucumCode = ucum,
                                ),
                            )
                        }
                    }

                    regional.systolicBp?.let { pushRegional("bp-sys", "8480-6", "Systolic blood pressure", it.toDouble(), "mmHg", "mm[Hg]") }
                    regional.diastolicBp?.let { pushRegional("bp-dia", "8462-4", "Diastolic blood pressure", it.toDouble(), "mmHg", "mm[Hg]") }
                    regional.spo2Pct?.let { pushRegional("spo2", "2708-6", "Oxygen saturation in Arterial blood", it, "%", "%") }
                    regional.respirationBpm?.let { pushRegional("resp", "9279-1", "Respiratory rate", it, "breaths/min", "/min") }
                    regional.bodyFatPct?.let { pushRegional("bf", "41982-0", "Percentage of body fat Measured", it, "%", "%") }
                    regional.neckCm?.let { pushRegional("neck", "56074-8", "Neck circumference", it, "cm", "cm") }
                    regional.chestCm?.let { pushRegional("chest", "8287-5", "Chest circumference", it, "cm", "cm") }
                    regional.hipsCm?.let { pushRegional("hips", "56072-2", "Hip circumference", it, "cm", "cm") }
                    regional.hrvMs?.let { pushRegional("hrv", "80404-7", "Heart rate variability", it.toDouble(), "ms", "ms") }
                    regional.sleepHours?.let { pushRegional("sleep", "93832-4", "Sleep duration", it, "h", "h") }
                    regional.dailySteps?.let { pushRegional("steps", "55423-8", "Number of steps", it.toDouble(), "steps", "{steps}") }
                    regional.hydrationLiters?.let { pushRegional("hydration", "9052-2", "Fluid intake", it, "L", "L") }
                    regional.gripStrengthKg?.let { pushRegional("grip", "83174-3", "Hand grip strength", it, "kg", "kg") }
                }

                for (report in labReports) {
                    for (marker in report.markers) {
                        val obs = labObservation(marker, safeSubject) ?: continue
                        addJsonObject {
                            put("fullUrl", "urn:uuid:${UUID.randomUUID()}")
                            put("resource", obs)
                        }
                    }
                }
            }
        }
        return prettyJson.encodeToString(JsonObject.serializer(), bundle)
    }

    /**
     * Writes an export JSON payload to `cacheDir/exports/` so it can be shared via [FileProvider]
     * without hitting Android's Binder `TransactionTooLargeException` on `EXTRA_TEXT`.
     */
    fun writeExportFile(
        context: Context,
        json: String,
        fileName: String = "vitalis-fhir-r4.json",
    ): File {
        val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "vitalis-fhir-r4.json" }
        val exportsDir = File(context.cacheDir, "exports").apply { if (!exists()) mkdirs() }
        val target = File(exportsDir, safeName)
        target.writeText(json, Charsets.UTF_8)
        return target
    }

    fun createShareIntent(
        context: Context,
        file: File,
        subject: String = "PyIntel Vitalis FHIR R4 Bundle",
    ): Intent {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        return Intent(Intent.ACTION_SEND).apply {
            type = "application/json"
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }
}
