// Care Plan / Doctor Message import: AI prompt builder, JSON validator, and tracking helpers.

import type {
  CareFollowUp,
  CareLabMention,
  CareMedication,
  CarePlanRecord,
  LabCategory,
  LabFlag,
  LabMarkerResult,
  LabReportRecord,
} from '../types/health.ts';
import { todayIso } from './nutrition.ts';

export const CARE_PLAN_SCHEMA_VERSION = 1;

const VALID_FREQUENCIES = new Set<CareMedication['frequency']>([
  'daily',
  'twice_daily',
  'weekly',
  'as_needed',
  'custom',
]);

const VALID_FOLLOWUP_CATEGORIES = new Set<CareFollowUp['category']>([
  'appointment',
  'lab',
  'action',
  'other',
]);

const VALID_LAB_FLAGS = new Set<LabFlag>(['normal', 'low', 'high', 'unknown']);
const VALID_LAB_CATEGORIES = new Set<LabCategory>([
  'metabolic',
  'lipids',
  'cbc',
  'vitamins_iron',
  'thyroid',
  'other',
]);

function makeId(prefix: string, seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

function cleanStr(v: unknown, maxLen: number): string | undefined {
  if (typeof v !== 'string') return undefined;
  const trimmed = v.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function normalizeIsoDate(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  if (iso) return iso[1];
  const mdy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (mdy) {
    return `${mdy[3]}-${mdy[1].padStart(2, '0')}-${mdy[2].padStart(2, '0')}`;
  }
  return undefined;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

/**
 * Builds the built-in AI prompt for extracting a structured Vitalis Care Plan
 * from a doctor message, MyChart/FollowMyHealth email thread, or visit summary.
 */
export function buildCarePlanPrompt(doctorMessage?: string): string {
  const messageBlock = doctorMessage?.trim()
    ? `\n\n---\nDOCTOR MESSAGE / THREAD\n---\n${doctorMessage.trim()}\n---`
    : `\n\n(Paste the doctor's message or email thread below this prompt.)`;

  return `You are a clinical message parser for the PyIntel Vitalis health app.
Read the doctor's message or email thread below and convert every actionable instruction into a single structured JSON object that Vitalis can track automatically (medications, supplements, timing/interaction warnings, step-down schedules, follow-up appointments, lifestyle guidance, diet notes, and mentioned lab values).

RULES
- Extract facts ONLY from the message. Do NOT invent diagnoses, dosages, or lab reference ranges.
- Resolve relative durations (e.g. "next 3 months", "next 4 months") to ISO dates (YYYY-MM-DD) using the latest message date when possible.
- Preserve exact dosing instructions, spacing/interaction warnings (e.g. "avoid dairy 1–2 hours before or after"), and step-down plans (e.g. "switch to 1,000 IU daily after 4 months").
- For medications/supplements, use frequency values: "daily", "twice_daily", "weekly", "as_needed", or "custom".
- For follow-ups, use category values: "appointment", "lab", "action", or "other".
- For labMentions, use flag values: "normal", "low", "high", or "unknown", and category values: "metabolic", "lipids", "cbc", "vitamins_iron", "thyroid", or "other".
- Reply with ONLY one \`\`\`json code block matching this schema exactly:

{
  "schemaVersion": ${CARE_PLAN_SCHEMA_VERSION},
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
  "lifestyleGuidance": [
    "Concise actionable habit or lifestyle recommendation"
  ],
  "dietNotes": "Optional short summary of dietary restrictions/focus to add to Nutrition notes",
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
}${messageBlock}`;
}

/**
 * Parses pasted AI output (tolerates ```json fences and surrounding prose)
 * into a validated CarePlanRecord.
 */
export function parseCarePlanJson(
  text: string,
  nowIso = new Date().toISOString()
): { ok: true; plan: CarePlanRecord } | { ok: false; error: string } {
  let src = text.trim();
  if (!src) return { ok: false, error: 'Paste the JSON returned by your AI agent.' };

  const fence = src.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    src = fence[1].trim();
  } else {
    const start = src.indexOf('{');
    const end = src.lastIndexOf('}');
    if (start >= 0 && end > start) src = src.slice(start, end + 1);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(src);
  } catch {
    return { ok: false, error: 'Not valid JSON. Paste the full JSON block your AI produced.' };
  }

  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Expected a JSON object.' };
  }

  const o = raw as Record<string, unknown>;
  if (
    typeof o.schemaVersion === 'number' &&
    Number.isFinite(o.schemaVersion) &&
    o.schemaVersion > CARE_PLAN_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: 'Care plan JSON is from a newer schema version than this app supports.',
    };
  }

  const messageDate = normalizeIsoDate(o.messageDate) ?? todayIso();
  const sourceTitle = cleanStr(o.sourceTitle, 140) ?? 'Doctor Message & Care Plan';
  const provider = cleanStr(o.provider, 120);
  const summary = cleanStr(o.summary, 600);
  const dietNotes = cleanStr(o.dietNotes, 400);
  const planSeed = `${messageDate}:${sourceTitle}:${provider ?? ''}`;
  const planId = makeId('care', planSeed);

  const medications: CareMedication[] = [];
  if (Array.isArray(o.medications)) {
    for (let i = 0; i < Math.min(o.medications.length, 30); i += 1) {
      const m = o.medications[i];
      if (!m || typeof m !== 'object' || Array.isArray(m)) continue;
      const rec = m as Record<string, unknown>;
      const name = cleanStr(rec.name, 120);
      const dose = cleanStr(rec.dose, 120);
      if (!name) continue;
      const freqRaw = typeof rec.frequency === 'string' ? rec.frequency.trim().toLowerCase() : 'daily';
      const frequency: CareMedication['frequency'] = VALID_FREQUENCIES.has(
        freqRaw as CareMedication['frequency']
      )
        ? (freqRaw as CareMedication['frequency'])
        : 'custom';
      const med: CareMedication = {
        id: cleanStr(rec.id, 80) ?? makeId('med', `${planId}:${i}:${name}`),
        name,
        dose: dose ?? 'As directed',
        frequency,
      };
      const frequencyLabel = cleanStr(rec.frequencyLabel, 80);
      const durationText = cleanStr(rec.durationText, 80);
      const endDate = normalizeIsoDate(rec.endDate);
      const instructions = cleanStr(rec.instructions, 320);
      const interactions = cleanStr(rec.interactions, 320);
      const stepDownPlan = cleanStr(rec.stepDownPlan, 320);
      if (frequencyLabel) med.frequencyLabel = frequencyLabel;
      if (durationText) med.durationText = durationText;
      if (endDate) med.endDate = endDate;
      if (instructions) med.instructions = instructions;
      if (interactions) med.interactions = interactions;
      if (stepDownPlan) med.stepDownPlan = stepDownPlan;
      if (Array.isArray(rec.takenDates)) {
        const dates = Array.from(
          new Set(rec.takenDates.map(normalizeIsoDate).filter((d): d is string => Boolean(d)))
        ).sort();
        if (dates.length > 0) med.takenDates = dates;
      }
      medications.push(med);
    }
  }

  const followUps: CareFollowUp[] = [];
  if (Array.isArray(o.followUps)) {
    for (let i = 0; i < Math.min(o.followUps.length, 30); i += 1) {
      const f = o.followUps[i];
      if (!f || typeof f !== 'object' || Array.isArray(f)) continue;
      const rec = f as Record<string, unknown>;
      const title = cleanStr(rec.title, 180);
      if (!title) continue;
      const catRaw = typeof rec.category === 'string' ? rec.category.trim().toLowerCase() : 'action';
      const category: CareFollowUp['category'] = VALID_FOLLOWUP_CATEGORIES.has(
        catRaw as CareFollowUp['category']
      )
        ? (catRaw as CareFollowUp['category'])
        : 'action';
      const item: CareFollowUp = {
        id: cleanStr(rec.id, 80) ?? makeId('fu', `${planId}:${i}:${title}`),
        title,
        category,
        completed: Boolean(rec.completed),
      };
      const dueDate = normalizeIsoDate(rec.dueDate);
      const timeframeText = cleanStr(rec.timeframeText, 80);
      const notes = cleanStr(rec.notes, 320);
      const completedAt = cleanStr(rec.completedAt, 40);
      if (dueDate) item.dueDate = dueDate;
      if (timeframeText) item.timeframeText = timeframeText;
      if (notes) item.notes = notes;
      if (completedAt) item.completedAt = completedAt;
      followUps.push(item);
    }
  }

  const lifestyleGuidance: string[] = [];
  if (Array.isArray(o.lifestyleGuidance)) {
    for (const entry of o.lifestyleGuidance.slice(0, 20)) {
      const s = cleanStr(entry, 240);
      if (s) lifestyleGuidance.push(s);
    }
  }

  const labMentions: CareLabMention[] = [];
  if (Array.isArray(o.labMentions)) {
    for (const rawLab of o.labMentions.slice(0, 40)) {
      if (!rawLab || typeof rawLab !== 'object' || Array.isArray(rawLab)) continue;
      const rec = rawLab as Record<string, unknown>;
      const name = cleanStr(rec.name, 100);
      if (!name) continue;
      const numVal =
        typeof rec.value === 'number' && Number.isFinite(rec.value) ? rec.value : null;
      const valueText = cleanStr(rec.valueText, 40);
      const unit = cleanStr(rec.unit, 32);
      const flagRaw = typeof rec.flag === 'string' ? rec.flag.trim().toLowerCase() : 'unknown';
      const flag: LabFlag = VALID_LAB_FLAGS.has(flagRaw as LabFlag)
        ? (flagRaw as LabFlag)
        : 'unknown';
      const catRaw = typeof rec.category === 'string' ? rec.category.trim().toLowerCase() : 'other';
      const category: LabCategory = VALID_LAB_CATEGORIES.has(catRaw as LabCategory)
        ? (catRaw as LabCategory)
        : 'other';
      const note = cleanStr(rec.note, 200);
      labMentions.push({
        name,
        value: numVal,
        ...(valueText ? { valueText } : {}),
        ...(unit ? { unit } : {}),
        flag,
        category,
        ...(note ? { note } : {}),
      });
    }
  }

  if (
    medications.length === 0 &&
    followUps.length === 0 &&
    lifestyleGuidance.length === 0 &&
    labMentions.length === 0 &&
    !summary
  ) {
    return {
      ok: false,
      error: 'Care plan JSON had no medications, follow-ups, guidance, labs, or summary.',
    };
  }

  const plan: CarePlanRecord = {
    id: cleanStr(o.id, 80) ?? planId,
    sourceTitle,
    ...(provider ? { provider } : {}),
    messageDate,
    importedAt: nowIso,
    ...(summary ? { summary } : {}),
    medications,
    followUps,
    lifestyleGuidance,
    ...(labMentions.length > 0 ? { labMentions } : {}),
    ...(dietNotes ? { dietNotes } : {}),
  };

  return { ok: true, plan };
}

/**
 * Converts lab mentions extracted from a doctor message into a LabReportRecord
 * so they can optionally be imported into the user's Labs & Biomarker History.
 */
export function carePlanToLabReport(plan: CarePlanRecord): LabReportRecord | null {
  const mentions = plan.labMentions ?? [];
  if (mentions.length === 0) return null;

  const markers: LabMarkerResult[] = mentions.map((m, idx) => {
    const key = slugify(m.name) || `marker_${idx}`;
    return {
      id: makeId('labm', `${plan.id}:${plan.messageDate}:${key}`),
      name: m.name,
      canonicalKey: key,
      category: m.category,
      value: m.value,
      ...(m.valueText ? { valueText: m.valueText } : {}),
      unit: m.unit ?? '',
      flag: m.flag,
      panelName: `${plan.sourceTitle} (Message)`,
      collectedAt: plan.messageDate,
      ...(m.note ? { notes: m.note } : {}),
    };
  });

  return {
    id: makeId('labr', `${plan.id}:message:${plan.messageDate}`),
    panelName: `${plan.sourceTitle} (Message)`,
    collectedAt: plan.messageDate,
    dateEstimated: true,
    sourceFileName: 'doctor-message-import.json',
    ...(plan.provider ? { provider: plan.provider } : {}),
    status: 'Message Summary',
    importedAt: plan.importedAt,
    markers,
  };
}

export function formatFrequencyBadge(med: CareMedication): string {
  if (med.frequencyLabel) return med.frequencyLabel;
  switch (med.frequency) {
    case 'daily':
      return 'Daily';
    case 'twice_daily':
      return 'Twice daily';
    case 'weekly':
      return 'Once weekly';
    case 'as_needed':
      return 'As needed';
    default:
      return 'Custom schedule';
  }
}

function getIsoWeekKey(dateIso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso);
  if (!m) return dateIso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Returns true if the medication is already logged as taken for the current period
 * (today for daily/twice_daily/as_needed/custom, or this ISO week for weekly).
 */
export function isMedicationTakenForPeriod(med: CareMedication, refDateIso = todayIso()): boolean {
  const dates = med.takenDates ?? [];
  if (dates.length === 0) return false;
  if (med.frequency === 'weekly') {
    const targetWeek = getIsoWeekKey(refDateIso);
    return dates.some((d) => getIsoWeekKey(d) === targetWeek);
  }
  return dates.includes(refDateIso);
}
