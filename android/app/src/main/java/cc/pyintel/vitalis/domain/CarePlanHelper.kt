package cc.pyintel.vitalis.domain

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.WeekFields

object CarePlanHelper {
    const val SCHEMA_VERSION = 1

    private val validFrequencies = setOf("daily", "twice_daily", "weekly", "as_needed", "custom")
    private val validCategories = setOf("appointment", "lab", "action", "other")
    private val validFlags = setOf("normal", "low", "high", "unknown")
    private val validLabCategories = setOf("metabolic", "lipids", "cbc", "vitamins_iron", "thyroid", "other")
    private val jsonParser = Json { ignoreUnknownKeys = true; isLenient = true }

    private fun makeId(prefix: String, seed: String): String {
        var hash = 2166136261L.toInt()
        for (ch in seed) {
            hash = hash xor ch.code
            hash *= 16777619
        }
        return "$prefix-${hash.toUInt().toString(36)}"
    }

    private fun cleanStr(raw: String?, maxLen: Int): String? {
        val trimmed = raw?.trim().orEmpty()
        if (trimmed.isEmpty()) return null
        return trimmed.take(maxLen)
    }

    private fun normalizeIsoDate(raw: String?): String? {
        val s = raw?.trim().orEmpty()
        val isoMatch = Regex("^(\\d{4}-\\d{2}-\\d{2})").find(s)
        if (isoMatch != null) return isoMatch.groupValues[1]
        val mdyMatch = Regex("^(\\d{1,2})/(\\d{1,2})/(\\d{4})$").find(s)
        if (mdyMatch != null) {
            val m = mdyMatch.groupValues[1].padStart(2, '0')
            val d = mdyMatch.groupValues[2].padStart(2, '0')
            val y = mdyMatch.groupValues[3]
            return "$y-$m-$d"
        }
        return null
    }

    fun buildCarePlanPrompt(doctorMessage: String? = null): String {
        val msgBlock = if (!doctorMessage.isNullOrBlank()) {
            "\n\n---\nDOCTOR MESSAGE / THREAD\n---\n${doctorMessage.trim()}\n---"
        } else {
            "\n\n(Paste the doctor's message or email thread below this prompt.)"
        }
        return """You are a clinical message parser for the PyIntel Vitalis health app.
Read the doctor's message or email thread below and convert every actionable instruction into a single structured JSON object that Vitalis can track automatically (medications, supplements, timing/interaction warnings, step-down schedules, follow-up appointments, lifestyle guidance, diet notes, and mentioned lab values).

RULES
- Extract facts ONLY from the message. Do NOT invent diagnoses, dosages, or lab reference ranges.
- Resolve relative durations (e.g. "next 3 months", "next 4 months") to ISO dates (YYYY-MM-DD) using the latest message date when possible.
- Preserve exact dosing instructions, spacing/interaction warnings (e.g. "avoid dairy 1–2 hours before or after"), and step-down plans (e.g. "switch to 1,000 IU daily after 4 months").
- For medications/supplements, use frequency values: "daily", "twice_daily", "weekly", "as_needed", or "custom".
- For follow-ups, use category values: "appointment", "lab", "action", or "other".
- For labMentions, use flag values: "normal", "low", "high", or "unknown", and category values: "metabolic", "lipids", "cbc", "vitamins_iron", "thyroid", or "other".
- Reply with ONLY one ```json code block matching this schema exactly:

{
  "schemaVersion": $SCHEMA_VERSION,
  "sourceTitle": "Short title, e.g. Blood Test Results - Abnormal",
  "provider": "Doctor / clinic name (optional)",
  "messageDate": "YYYY-MM-DD",
  "summary": "2-3 sentence plain-language summary of the message and plan",
  "medications": [
    {
      "name": "Medication or supplement name",
      "dose": "Exact dose, e.g. 325 mg (65 mg elemental iron)",
      "frequency": "daily | twice_daily | weekly | as_needed | custom",
      "frequencyLabel": "Optional human label, e.g. Once a week",
      "durationText": "e.g. 3 months",
      "endDate": "YYYY-MM-DD (optional)",
      "instructions": "Optional general instructions",
      "interactions": "Optional spacing/food/drug interactions",
      "stepDownPlan": "Optional maintenance/step-down instructions"
    }
  ],
  "followUps": [
    {
      "title": "Actionable follow-up item",
      "dueDate": "YYYY-MM-DD (optional)",
      "timeframeText": "e.g. After 3 months",
      "category": "appointment | lab | action | other",
      "notes": "Optional context"
    }
  ],
  "lifestyleGuidance": ["Concise actionable habit or lifestyle recommendation"],
  "dietNotes": "Optional short summary of dietary restrictions/focus",
  "labMentions": [
    {
      "name": "Biomarker name, e.g. Hemoglobin",
      "value": 11,
      "unit": "g/dL (omit if not stated)",
      "flag": "low | high | normal | unknown",
      "category": "cbc | lipids | metabolic | vitamins_iron | thyroid | other",
      "note": "Optional doctor note"
    }
  ]
}$msgBlock"""
    }

    sealed class ParseResult {
        data class Ok(val plan: CarePlanRecord) : ParseResult()
        data class Err(val message: String) : ParseResult()
    }

    fun parseCarePlanJson(rawText: String, nowIso: String = Instant.now().toString()): ParseResult {
        var src = rawText.trim()
        if (src.isEmpty()) return ParseResult.Err("Paste the JSON returned by your AI agent.")

        val fence = Regex("```(?:json)?\\s*([\\s\\S]*?)```", RegexOption.IGNORE_CASE).find(src)
        src = if (fence != null) {
            fence.groupValues[1].trim()
        } else {
            val start = src.indexOf('{')
            val end = src.lastIndexOf('}')
            if (start >= 0 && end > start) src.substring(start, end + 1) else src
        }

        val obj: JsonObject = try {
            jsonParser.parseToJsonElement(src).jsonObject
        } catch (_: Exception) {
            return ParseResult.Err("Not valid JSON. Paste the full JSON block your AI produced.")
        }

        val schemaVer = obj["schemaVersion"]?.jsonPrimitive?.intOrNull
        if (schemaVer != null && schemaVer > SCHEMA_VERSION) {
            return ParseResult.Err("Care plan JSON is from a newer schema version than this app supports.")
        }

        val messageDate = normalizeIsoDate(obj["messageDate"]?.jsonPrimitive?.content) ?: LocalDate.now().toString()
        val sourceTitle = cleanStr(obj["sourceTitle"]?.jsonPrimitive?.content, 140) ?: "Doctor Message & Care Plan"
        val provider = cleanStr(obj["provider"]?.jsonPrimitive?.content, 120)
        val summary = cleanStr(obj["summary"]?.jsonPrimitive?.content, 600)
        val dietNotes = cleanStr(obj["dietNotes"]?.jsonPrimitive?.content, 400)
        val planId = cleanStr(obj["id"]?.jsonPrimitive?.content, 80)
            ?: makeId("care", "$messageDate:$sourceTitle:${provider.orEmpty()}")

        val medications = (obj["medications"] as? JsonArray).orEmpty().take(30).mapIndexedNotNull { i, elem ->
            val m = elem as? JsonObject ?: return@mapIndexedNotNull null
            val name = cleanStr(m["name"]?.jsonPrimitive?.content, 120) ?: return@mapIndexedNotNull null
            val dose = cleanStr(m["dose"]?.jsonPrimitive?.content, 120) ?: "As directed"
            val freqRaw = m["frequency"]?.jsonPrimitive?.content?.trim()?.lowercase().orEmpty()
            val frequency = if (freqRaw in validFrequencies) freqRaw else "daily"
            val taken = (m["takenDates"] as? JsonArray).orEmpty()
                .mapNotNull { normalizeIsoDate(it.jsonPrimitive.content) }
                .distinct()
                .sorted()
            CareMedication(
                id = cleanStr(m["id"]?.jsonPrimitive?.content, 80) ?: makeId("med", "$planId:$i:$name"),
                name = name,
                dose = dose,
                frequency = frequency,
                frequencyLabel = cleanStr(m["frequencyLabel"]?.jsonPrimitive?.content, 80),
                durationText = cleanStr(m["durationText"]?.jsonPrimitive?.content, 80),
                endDate = normalizeIsoDate(m["endDate"]?.jsonPrimitive?.content),
                instructions = cleanStr(m["instructions"]?.jsonPrimitive?.content, 320),
                interactions = cleanStr(m["interactions"]?.jsonPrimitive?.content, 320),
                stepDownPlan = cleanStr(m["stepDownPlan"]?.jsonPrimitive?.content, 320),
                takenDates = taken,
            )
        }

        val followUps = (obj["followUps"] as? JsonArray).orEmpty().take(30).mapIndexedNotNull { i, elem ->
            val f = elem as? JsonObject ?: return@mapIndexedNotNull null
            val title = cleanStr(f["title"]?.jsonPrimitive?.content, 180) ?: return@mapIndexedNotNull null
            val catRaw = f["category"]?.jsonPrimitive?.content?.trim()?.lowercase().orEmpty()
            val category = if (catRaw in validCategories) catRaw else "action"
            CareFollowUp(
                id = cleanStr(f["id"]?.jsonPrimitive?.content, 80) ?: makeId("fu", "$planId:$i:$title"),
                title = title,
                dueDate = normalizeIsoDate(f["dueDate"]?.jsonPrimitive?.content),
                timeframeText = cleanStr(f["timeframeText"]?.jsonPrimitive?.content, 80),
                category = category,
                notes = cleanStr(f["notes"]?.jsonPrimitive?.content, 320),
                completed = f["completed"]?.jsonPrimitive?.booleanOrNull ?: false,
                completedAt = cleanStr(f["completedAt"]?.jsonPrimitive?.content, 40),
            )
        }

        val lifestyleGuidance = (obj["lifestyleGuidance"] as? JsonArray).orEmpty().take(20).mapNotNull {
            cleanStr(runCatching { it.jsonPrimitive.content }.getOrNull(), 240)
        }

        val labMentions = (obj["labMentions"] as? JsonArray).orEmpty().take(40).mapNotNull { elem ->
            val l = elem as? JsonObject ?: return@mapNotNull null
            val name = cleanStr(l["name"]?.jsonPrimitive?.content, 100) ?: return@mapNotNull null
            val flagRaw = l["flag"]?.jsonPrimitive?.content?.trim()?.lowercase().orEmpty()
            val catRaw = l["category"]?.jsonPrimitive?.content?.trim()?.lowercase().orEmpty()
            CareLabMention(
                name = name,
                value = l["value"]?.jsonPrimitive?.doubleOrNull,
                valueText = cleanStr(l["valueText"]?.jsonPrimitive?.content, 40),
                unit = cleanStr(l["unit"]?.jsonPrimitive?.content, 32),
                flag = if (flagRaw in validFlags) flagRaw else "unknown",
                category = if (catRaw in validLabCategories) catRaw else "other",
                note = cleanStr(l["note"]?.jsonPrimitive?.content, 200),
            )
        }

        if (medications.isEmpty() && followUps.isEmpty() && lifestyleGuidance.isEmpty() && labMentions.isEmpty() && summary == null) {
            return ParseResult.Err("Care plan JSON had no medications, follow-ups, guidance, labs, or summary.")
        }

        return ParseResult.Ok(
            CarePlanRecord(
                id = planId,
                sourceTitle = sourceTitle,
                provider = provider,
                messageDate = messageDate,
                importedAt = nowIso,
                summary = summary,
                medications = medications,
                followUps = followUps,
                lifestyleGuidance = lifestyleGuidance,
                labMentions = labMentions,
                dietNotes = dietNotes,
            )
        )
    }

    fun formatFrequencyBadge(med: CareMedication): String {
        if (!med.frequencyLabel.isNullOrBlank()) return med.frequencyLabel
        return when (med.frequency) {
            "daily" -> "Daily"
            "twice_daily" -> "Twice daily"
            "weekly" -> "Once weekly"
            "as_needed" -> "As needed"
            else -> "Custom"
        }
    }

    private fun isoWeekKey(dateIso: String): String {
        return runCatching {
            val date = LocalDate.parse(dateIso.take(10))
            val wf = WeekFields.ISO
            "${date.get(wf.weekBasedYear())}-W${date.get(wf.weekOfWeekBasedYear()).toString().padStart(2, '0')}"
        }.getOrDefault(dateIso)
    }

    fun isMedicationTakenForPeriod(med: CareMedication, refDateIso: String = LocalDate.now().toString()): Boolean {
        if (med.takenDates.isEmpty()) return false
        return if (med.frequency == "weekly") {
            val targetWeek = isoWeekKey(refDateIso)
            med.takenDates.any { isoWeekKey(it) == targetWeek }
        } else {
            refDateIso in med.takenDates
        }
    }
}
