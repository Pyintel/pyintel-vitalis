// Universal AI prompt builders & strict JSON parsers for Vitalis fitness plans:
// Meal Templates, Training Plans (weekly split + bodyweight backup), and 90-day Cycle Plans.
// Zero hardcoded personal plans — the user and any chatbot design the plan together,
// then paste or upload the resulting .json file.

import type {
  BodyRegionId,
  CycleCheckpoint,
  CyclePlanConfig,
  MealTemplate,
  NutritionConfig,
  StepRampPhase,
  TrainingExercise,
  TrainingLoadType,
  TrainingPlanConfig,
  TrainingRoutineDay,
} from '../types/health.ts';
import { parseNutritionConfig } from './nutrition.ts';

export const PLAN_IMPORT_SCHEMA_VERSION = 1;

const VALID_ZONES = new Set<BodyRegionId>(['head', 'chest', 'core', 'arms', 'legs']);
const VALID_LOAD_TYPES = new Set<TrainingLoadType>(['upper', 'lower', 'core', 'bodyweight']);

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
  return trimmed ? trimmed.slice(0, maxLen) : undefined;
}

function cleanNum(v: unknown, min = 0, max = 100000): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) return undefined;
  return v;
}

function normalizeIsoDate(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(v.trim());
  return m ? m[1] : undefined;
}

function cleanStrArray(v: unknown, maxItems = 20, maxLen = 140): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const entry of v.slice(0, maxItems)) {
    const s = cleanStr(entry, maxLen);
    if (s) out.push(s);
  }
  return out;
}

function extractJsonObject(text: string): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } {
  let src = text.trim();
  if (!src) return { ok: false, error: 'Paste JSON or upload a .json file from your AI chatbot.' };

  const fence = src.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    src = fence[1].trim();
  } else {
    const a = src.indexOf('{');
    const b = src.lastIndexOf('}');
    if (a >= 0 && b > a) src = src.slice(a, b + 1);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(src);
  } catch {
    return { ok: false, error: 'Not valid JSON. Paste the full JSON block or upload the .json file your AI returned.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Expected a JSON object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (
    typeof obj.schemaVersion === 'number' &&
    Number.isFinite(obj.schemaVersion) &&
    obj.schemaVersion > PLAN_IMPORT_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: 'This JSON uses a newer schema version than this version of Vitalis supports.',
    };
  }

  return { ok: true, data: obj };
}

function parseExercise(raw: unknown, seedPrefix: string, index: number): TrainingExercise | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const name = cleanStr(o.name, 120);
  if (!name) return null;

  const zoneRaw = typeof o.zone === 'string' ? o.zone.trim().toLowerCase() : 'chest';
  const zone: BodyRegionId = VALID_ZONES.has(zoneRaw as BodyRegionId)
    ? (zoneRaw as BodyRegionId)
    : 'chest';

  const loadRaw = typeof o.loadType === 'string' ? o.loadType.trim().toLowerCase() : undefined;
  const loadType: TrainingLoadType | undefined =
    loadRaw && VALID_LOAD_TYPES.has(loadRaw as TrainingLoadType)
      ? (loadRaw as TrainingLoadType)
      : undefined;

  const targetSets = Math.round(cleanNum(o.targetSets, 1, 20) ?? 3);
  const repRange = cleanStr(o.repRange, 40) ?? '8-12';
  const restSeconds = Math.round(cleanNum(o.restSeconds, 15, 600) ?? 90);
  const rirTarget = cleanStr(o.rirTarget, 40) ?? '1-2 RIR';
  const formCues = cleanStr(o.formCues, 320) ?? '';
  const substitutes = cleanStrArray(o.substitutes, 8, 100);
  const defaultWeightKg = cleanNum(o.defaultWeightKg, 0, 1000);

  return {
    id: cleanStr(o.id, 80) ?? makeId('ex', `${seedPrefix}:${index}:${name}`),
    name,
    zone,
    targetSets,
    repRange,
    restSeconds,
    substitutes,
    formCues,
    rirTarget,
    ...(loadType ? { loadType } : {}),
    ...(defaultWeightKg !== undefined ? { defaultWeightKg } : {}),
  };
}

function parseMealTemplate(raw: unknown, index: number): MealTemplate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const name = cleanStr(o.name, 140);
  const calories = cleanNum(o.calories, 0, 10000);
  if (!name || calories === undefined) return null;

  const slot = cleanStr(o.slot, 60) ?? `Meal ${index + 1}`;
  const proteinG = cleanNum(o.proteinG, 0, 1000) ?? 0;
  const carbsG = cleanNum(o.carbsG, 0, 2000) ?? 0;
  const fatG = cleanNum(o.fatG, 0, 1000) ?? 0;
  const fiberG = cleanNum(o.fiberG, 0, 300) ?? 0;
  const sodiumMg = cleanNum(o.sodiumMg, 0, 20000) ?? 0;
  const items = cleanStrArray(o.items, 20, 180);
  const notes = cleanStr(o.notes, 320);

  return {
    id: cleanStr(o.id, 80) ?? makeId('tpl', `${slot}:${name}:${index}`),
    slot,
    name,
    calories: Math.round(calories),
    proteinG: Math.round(proteinG * 10) / 10,
    carbsG: Math.round(carbsG * 10) / 10,
    fatG: Math.round(fatG * 10) / 10,
    fiberG: Math.round(fiberG * 10) / 10,
    sodiumMg: Math.round(sodiumMg),
    ...(typeof o.dairyTagged === 'boolean' ? { dairyTagged: o.dairyTagged } : {}),
    ...(typeof o.ironFriendly === 'boolean' ? { ironFriendly: o.ironFriendly } : {}),
    items,
    ...(notes ? { notes } : {}),
  };
}

function parseTrainingPlanObject(
  raw: Record<string, unknown>,
  nowIso: string
): { ok: true; plan: TrainingPlanConfig } | { ok: false; error: string } {
  const name = cleanStr(raw.name, 140) ?? 'Custom Training Plan';
  const notes = cleanStr(raw.notes, 600);
  const rawSchedule = Array.isArray(raw.weeklySchedule) ? raw.weeklySchedule : [];

  const weeklySchedule: TrainingRoutineDay[] = [];
  for (let i = 0; i < Math.min(rawSchedule.length, 14); i += 1) {
    const entry = rawSchedule[i];
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const d = entry as Record<string, unknown>;
    const day = cleanStr(d.day, 20) ?? `Day ${i + 1}`;
    const label = cleanStr(d.label, 80) ?? day;
    const title = cleanStr(d.title, 120) ?? label;
    const focus = cleanStr(d.focus, 140) ?? '';
    const durationMinutes = cleanNum(d.durationMinutes, 5, 300);
    const dayNotes = cleanStr(d.notes, 320);

    const exList = Array.isArray(d.exercises) ? d.exercises : [];
    const exercises: TrainingExercise[] = [];
    for (let j = 0; j < Math.min(exList.length, 25); j += 1) {
      const ex = parseExercise(exList[j], `${day}:${label}`, j);
      if (ex) exercises.push(ex);
    }

    const isTrainingDay =
      typeof d.isTrainingDay === 'boolean'
        ? d.isTrainingDay
        : typeof d.isRestDay === 'boolean'
          ? !d.isRestDay && exercises.length > 0
          : exercises.length > 0;

    weeklySchedule.push({
      id: cleanStr(d.id, 80) ?? makeId('day', `${i}:${day}:${label}`),
      day,
      label,
      title,
      focus,
      isTrainingDay,
      ...(durationMinutes !== undefined ? { durationMinutes: Math.round(durationMinutes) } : {}),
      exercises,
      ...(dayNotes ? { notes: dayNotes } : {}),
    });
  }

  const rawBackup = Array.isArray(raw.bodyweightBackup) ? raw.bodyweightBackup : [];
  const bodyweightBackup: TrainingExercise[] = [];
  for (let i = 0; i < Math.min(rawBackup.length, 20); i += 1) {
    const ex = parseExercise(rawBackup[i], 'bw-backup', i);
    if (ex) bodyweightBackup.push(ex);
  }

  if (weeklySchedule.length === 0 && bodyweightBackup.length === 0) {
    return {
      ok: false,
      error: 'Training plan JSON needs at least one entry in weeklySchedule or bodyweightBackup.',
    };
  }

  return {
    ok: true,
    plan: {
      id: cleanStr(raw.id, 80) ?? makeId('tp', name),
      name,
      weeklySchedule,
      bodyweightBackup,
      ...(notes ? { notes } : {}),
      updatedAt: nowIso,
    },
  };
}

function parseCyclePlanObject(
  raw: Record<string, unknown>,
  nowIso: string
): { ok: true; cyclePlan: CyclePlanConfig } | { ok: false; error: string } {
  const startDate = normalizeIsoDate(raw.startDate);
  const endDate = normalizeIsoDate(raw.endDate);
  if (!startDate || !endDate) {
    return { ok: false, error: 'cyclePlan requires valid ISO startDate and endDate (YYYY-MM-DD).' };
  }

  const rawPhases = Array.isArray(raw.stepRampPhases) ? raw.stepRampPhases : [];
  const stepRampPhases: StepRampPhase[] = [];
  for (let i = 0; i < Math.min(rawPhases.length, 12); i += 1) {
    const p = rawPhases[i];
    if (!p || typeof p !== 'object' || Array.isArray(p)) continue;
    const o = p as Record<string, unknown>;
    const startWeek = Math.round(cleanNum(o.startWeek, 1, 52) ?? 1);
    const endWeek = Math.round(cleanNum(o.endWeek, startWeek, 52) ?? startWeek);
    const minSteps = Math.round(cleanNum(o.minSteps, 0, 100000) ?? 6000);
    const maxSteps = Math.round(cleanNum(o.maxSteps, minSteps, 100000) ?? minSteps);
    const label = cleanStr(o.label, 80) ?? `Weeks ${startWeek}–${endWeek}`;
    const notes = cleanStr(o.notes, 240);
    stepRampPhases.push({
      id: cleanStr(o.id, 80) ?? makeId('phase', `${startWeek}-${endWeek}:${label}`),
      label,
      startWeek,
      endWeek,
      minSteps,
      maxSteps,
      ...(notes ? { notes } : {}),
    });
  }

  const rawCheckpoints = Array.isArray(raw.checkpoints) ? raw.checkpoints : [];
  const checkpoints: CycleCheckpoint[] = [];
  for (let i = 0; i < Math.min(rawCheckpoints.length, 20); i += 1) {
    const c = rawCheckpoints[i];
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    const o = c as Record<string, unknown>;
    const title = cleanStr(o.title, 140);
    const dueDate = normalizeIsoDate(o.dueDate ?? o.date);
    if (!title || !dueDate) continue;
    const catRaw = typeof o.category === 'string' ? o.category.trim().toLowerCase() : 'milestone';
    const category: CycleCheckpoint['category'] =
      catRaw === 'lab' || catRaw === 'medication' || catRaw === 'milestone' || catRaw === 'other'
        ? catRaw
        : 'milestone';
    checkpoints.push({
      id: cleanStr(o.id, 80) ?? makeId('cp', `${dueDate}:${title}`),
      title,
      dueDate,
      category,
      ...(cleanStr(o.provider, 120) ? { provider: cleanStr(o.provider, 120) } : {}),
      ...(cleanStr(o.notes, 320) ? { notes: cleanStr(o.notes, 320) } : {}),
    });
  }

  const startWeightKg = cleanNum(raw.startWeightKg, 20, 400) ?? 0;
  const milestoneMinKg = cleanNum(raw.milestoneMinKg, 20, 400) ?? startWeightKg;
  const milestoneMaxKg = cleanNum(raw.milestoneMaxKg, milestoneMinKg, 400) ?? milestoneMinKg;
  const longTermGoalKg = cleanNum(raw.longTermGoalKg, 20, 400) ?? milestoneMinKg;
  const gymStartDate = normalizeIsoDate(raw.gymStartDate) ?? startDate;

  return {
    ok: true,
    cyclePlan: {
      id: cleanStr(raw.id, 80) ?? makeId('cycle', `${startDate}:${endDate}`),
      startDate,
      endDate,
      gymStartDate,
      startWeightKg,
      milestoneMinKg,
      milestoneMaxKg,
      longTermGoalKg,
      targetWeeklyLossPctMin: cleanNum(raw.targetWeeklyLossPctMin, 0, 5) ?? 0.5,
      targetWeeklyLossPctMax: cleanNum(raw.targetWeeklyLossPctMax, 0, 5) ?? 1.0,
      stepRampPhases,
      sodiumCapMg: Math.round(cleanNum(raw.sodiumCapMg, 0, 20000) ?? 2000),
      checkpoints,
      ...(cleanStr(raw.notes, 500) ? { notes: cleanStr(raw.notes, 500) } : {}),
      updatedAt: nowIso,
    },
  };
}

export interface ParsedMealTemplatesResult {
  templates: MealTemplate[];
  config?: NutritionConfig;
}

/**
 * Parses pasted AI output or uploaded .json for reusable Meal Templates
 * (and optional NutritionConfig if included).
 */
export function parseMealTemplatesJson(
  text: string
): { ok: true; data: ParsedMealTemplatesResult } | { ok: false; error: string } {
  const extracted = extractJsonObject(text);
  if (!extracted.ok) return extracted;
  const obj = extracted.data;

  const rawList = Array.isArray(obj.templates)
    ? obj.templates
    : Array.isArray(obj.mealTemplates)
      ? obj.mealTemplates
      : Array.isArray(obj.meals) && obj.meals.some((m) => m && typeof m === 'object')
        ? obj.meals
        : null;

  if (!rawList) {
    return {
      ok: false,
      error: 'Expected a "templates" array of meal objects in the JSON.',
    };
  }

  const templates: MealTemplate[] = [];
  for (let i = 0; i < Math.min(rawList.length, 24); i += 1) {
    const parsed = parseMealTemplate(rawList[i], i);
    if (parsed) templates.push(parsed);
  }

  if (templates.length === 0) {
    return {
      ok: false,
      error: 'No valid meal templates found. Each item needs at least "name" and "calories".',
    };
  }

  let config: NutritionConfig | undefined;
  if (obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)) {
    const res = parseNutritionConfig(JSON.stringify(obj.config));
    if (res.ok) config = res.config;
  }

  return { ok: true, data: { templates, ...(config ? { config } : {}) } };
}

export interface ParsedPlanBundle {
  trainingPlan?: TrainingPlanConfig;
  cyclePlan?: CyclePlanConfig;
  mealTemplates?: MealTemplate[];
  nutritionConfig?: NutritionConfig;
}

/**
 * Auto-detects and parses a standalone Training Plan JSON, standalone Cycle Plan JSON,
 * standalone Meal Templates JSON, or a combined Vitalis plan bundle JSON.
 */
export function parseTrainingPlanOrBundleJson(
  text: string,
  nowIso = new Date().toISOString()
): { ok: true; bundle: ParsedPlanBundle } | { ok: false; error: string } {
  const extracted = extractJsonObject(text);
  if (!extracted.ok) return extracted;
  const obj = extracted.data;

  const bundle: ParsedPlanBundle = {};

  // Training plan nested or top-level
  if (obj.trainingPlan && typeof obj.trainingPlan === 'object' && !Array.isArray(obj.trainingPlan)) {
    const res = parseTrainingPlanObject(obj.trainingPlan as Record<string, unknown>, nowIso);
    if (!res.ok) return res;
    bundle.trainingPlan = res.plan;
  } else if (Array.isArray(obj.weeklySchedule) || Array.isArray(obj.bodyweightBackup)) {
    const res = parseTrainingPlanObject(obj, nowIso);
    if (!res.ok) return res;
    bundle.trainingPlan = res.plan;
  }

  // Optional cycle plan
  if (obj.cyclePlan && typeof obj.cyclePlan === 'object' && !Array.isArray(obj.cyclePlan)) {
    const res = parseCyclePlanObject(obj.cyclePlan as Record<string, unknown>, nowIso);
    if (!res.ok) return res;
    bundle.cyclePlan = res.cyclePlan;
  }

  // Optional meal templates
  const rawTemplates = Array.isArray(obj.mealTemplates)
    ? obj.mealTemplates
    : Array.isArray(obj.templates)
      ? obj.templates
      : null;
  if (rawTemplates) {
    const parsed: MealTemplate[] = [];
    for (let i = 0; i < Math.min(rawTemplates.length, 24); i += 1) {
      const tpl = parseMealTemplate(rawTemplates[i], i);
      if (tpl) parsed.push(tpl);
    }
    if (parsed.length > 0) bundle.mealTemplates = parsed;
  }

  // Optional nutrition config
  if (obj.nutritionConfig && typeof obj.nutritionConfig === 'object' && !Array.isArray(obj.nutritionConfig)) {
    const res = parseNutritionConfig(JSON.stringify(obj.nutritionConfig));
    if (res.ok) bundle.nutritionConfig = res.config;
  } else if (obj.config && typeof obj.config === 'object' && !Array.isArray(obj.config)) {
    const res = parseNutritionConfig(JSON.stringify(obj.config));
    if (res.ok) bundle.nutritionConfig = res.config;
  }

  if (!bundle.trainingPlan && !bundle.cyclePlan && !bundle.mealTemplates) {
    return {
      ok: false,
      error: 'JSON did not contain a valid trainingPlan (weeklySchedule/bodyweightBackup), cyclePlan, or mealTemplates.',
    };
  }

  return { ok: true, bundle };
}

/**
 * Prompt the user pastes into ANY AI chatbot to collaboratively design
 * reusable meal templates matching their goals, preferences, and restrictions.
 */
export function buildMealTemplatesPrompt(options?: {
  config?: NutritionConfig | null;
  dietNotes?: string[];
  existingTemplates?: MealTemplate[];
}): string {
  const targetLine = options?.config
    ? `My current daily targets in Vitalis:\n${JSON.stringify(options.config.targets)}\nGoal: ${options.config.goal}${options.config.dietStyle ? ` | Diet style: ${options.config.dietStyle}` : ''}${options.config.restrictions?.length ? ` | Restrictions: ${options.config.restrictions.join(', ')}` : ''}\nMeal slots: ${options.config.meals.join(', ')}`
    : 'I have not set daily targets yet — please ask me for my goals and help compute sensible targets.';

  const careLine =
    options?.dietNotes && options.dietNotes.length > 0
      ? `\n\nNotes from my saved Care Plan / medications to respect:\n- ${options.dietNotes.join('\n- ')}`
      : '';

  const existingLine =
    options?.existingTemplates && options.existingTemplates.length > 0
      ? `\n\nExisting meal templates to adjust/replace if I ask:\n${JSON.stringify(options.existingTemplates)}`
      : '';

  return `You are a practical meal-planning assistant for the PyIntel Vitalis app.
Let's design reusable daily meal templates together — ask me questions first, adjust based on my feedback, and ONLY generate the final JSON once I approve the meals.

CONTEXT
${targetLine}${careLine}${existingLine}

RULES
- Ask 1–3 short questions at a time and wait for my answers.
- Cover: foods I actually like/eat regularly, foods I avoid/allergies, cooking time/budget, dairy/iron/medication timing considerations, sodium cap, and how many reusable meal templates I want.
- Make sure the macro totals roughly match my daily targets (state assumptions clearly).
- I am not asking for medical diagnosis; keep recommendations practical and transparent.
- Once I confirm I'm happy with the plan, output a downloadable \`vitalis-meal-templates.json\` file (or ONLY one \`\`\`json code block) matching this exact schema:

{
  "schemaVersion": ${PLAN_IMPORT_SCHEMA_VERSION},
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
}`;
}

/**
 * Prompt the user pastes into ANY AI chatbot to collaboratively design
 * a weekly training split, bodyweight travel backup, and optional 90-day cycle plan.
 */
export function buildTrainingPlanPrompt(options?: {
  currentPlan?: TrainingPlanConfig | null;
  currentCycle?: CyclePlanConfig | null;
  notes?: string;
}): string {
  const existing = options?.currentPlan
    ? `\n\nMy current training plan (adjust if I ask):\n${JSON.stringify(options.currentPlan)}`
    : '';
  const cycle = options?.currentCycle
    ? `\n\nMy current cycle config:\n${JSON.stringify(options.currentCycle)}`
    : '';
  const extra = options?.notes ? `\n\nAdditional context:\n${options.notes}` : '';

  return `You are a strength & conditioning coach helping me design a personalized workout plan for the PyIntel Vitalis app.
Let's decide the plan together — ask me questions first, iterate with me, and ONLY output the final JSON once I approve it.

RULES
- Ask 1–3 short questions at a time and wait for my answers.
- Cover: my goal, experience level, days per week, gym vs home equipment, session length, cardio/step targets, injuries/health/energy limits (e.g., RIR/deload safety), and whether I want a travel/bodyweight backup.
- Optionally ask if I want a cycle plan (start date, end date, phased step-ramp targets, milestone checkpoints).
- Use \`zone\` values ONLY from: "head", "chest", "core", "arms", "legs".
- Use \`loadType\` values ONLY from: "upper", "lower", "core", "bodyweight".
- Once I confirm the plan, output a downloadable \`vitalis-training-plan.json\` file (or ONLY one \`\`\`json code block) matching this exact schema:

{
  "schemaVersion": ${PLAN_IMPORT_SCHEMA_VERSION},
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

(You may omit \`cyclePlan\` if I only asked for workouts.)${existing}${cycle}${extra}`;
}

export function triggerJsonDownload(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
