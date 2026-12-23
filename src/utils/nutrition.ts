// Nutrition: config schema, AI onboarding prompt, JSON import validation, local storage.

export const NUTRITION_SCHEMA_VERSION = 1;

export interface NutritionTargets {
  calories: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  waterMl?: number;
  /** Any extra tracked nutrient, e.g. { sodiumMg: 2300 } */
  custom?: Record<string, number>;
}

export interface NutritionConfig {
  schemaVersion: number;
  goal: string; // e.g. fat_loss | maintenance | muscle_gain | custom text
  dietStyle?: string;
  restrictions?: string[];
  targets: NutritionTargets;
  meals: string[]; // meal slot names
  notes?: string;
}

export interface FoodEntry {
  id: string;
  date: string; // YYYY-MM-DD
  meal: string;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  /** Nutrients the data source did not provide (logged as 0, never estimated). */
  missing?: string[];
  source?: string;
}

export interface NutritionState {
  config: NutritionConfig | null;
  entries: FoodEntry[];
}

const KEY = 'vitalis.nutrition.v1';

export const DEFAULT_MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];

export function loadNutrition(): NutritionState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as NutritionState;
      return { config: p.config ?? null, entries: Array.isArray(p.entries) ? p.entries : [] };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return { config: null, entries: [] };
}

export function saveNutrition(state: NutritionState): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}

const num = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 100000 ? v : undefined;

/** Parses pasted AI output (tolerates ```json fences / surrounding prose). */
export function parseNutritionConfig(
  text: string
): { ok: true; config: NutritionConfig } | { ok: false; error: string } {
  let src = text.trim();
  const fence = src.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) src = fence[1].trim();
  else {
    const a = src.indexOf('{');
    const b = src.lastIndexOf('}');
    if (a >= 0 && b > a) src = src.slice(a, b + 1);
  }
  let o: any;
  try {
    o = JSON.parse(src);
  } catch {
    return { ok: false, error: 'Not valid JSON. Paste the full JSON your AI produced.' };
  }
  if (!o || typeof o !== 'object') return { ok: false, error: 'Expected a JSON object.' };
  if (o.schemaVersion !== undefined && o.schemaVersion > NUTRITION_SCHEMA_VERSION)
    return { ok: false, error: 'Config is from a newer schema version than this app supports.' };
  const t = o.targets ?? {};
  const calories = num(t.calories);
  if (!calories || calories < 500) return { ok: false, error: 'targets.calories is missing or invalid.' };
  const custom: Record<string, number> = {};
  if (t.custom && typeof t.custom === 'object')
    for (const [k, v] of Object.entries(t.custom)) {
      const n = num(v);
      if (n !== undefined) custom[k.slice(0, 40)] = n;
    }
  const meals = Array.isArray(o.meals)
    ? o.meals.filter((m: unknown) => typeof m === 'string' && m.trim()).slice(0, 10).map((m: string) => m.trim())
    : [];
  return {
    ok: true,
    config: {
      schemaVersion: NUTRITION_SCHEMA_VERSION,
      goal: typeof o.goal === 'string' ? o.goal.slice(0, 80) : 'custom',
      dietStyle: typeof o.dietStyle === 'string' ? o.dietStyle.slice(0, 80) : undefined,
      restrictions: Array.isArray(o.restrictions)
        ? o.restrictions.filter((r: unknown) => typeof r === 'string').slice(0, 20)
        : [],
      targets: {
        calories,
        proteinG: num(t.proteinG),
        carbsG: num(t.carbsG),
        fatG: num(t.fatG),
        fiberG: num(t.fiberG),
        waterMl: num(t.waterMl),
        custom: Object.keys(custom).length ? custom : undefined,
      },
      meals: meals.length ? meals : DEFAULT_MEALS,
      notes: typeof o.notes === 'string' ? o.notes.slice(0, 500) : undefined,
    },
  };
}

/** Prompt the user copies into their own AI agent. Pass current config for re-calibration. */
export function buildOnboardingPrompt(current?: NutritionConfig | null): string {
  return `You are a nutrition onboarding assistant for the Vitalis app. Interview me, then output a JSON config.

RULES
- Ask 1-3 short questions at a time, wait for my answers. Max ~10 questions total.
- Cover: goal (fat loss / maintenance / muscle gain / other), age, sex, height, weight, activity level, diet style, allergies/restrictions, meals per day, which nutrients I want to track (calories, protein, carbs, fat, fiber, water, others), and how strict I want to be.
- Compute sensible daily targets from my answers (state your assumptions briefly). I'm not asking for medical advice.${
    current ? `\n- I already have this config; adjust it based on what I tell you:\n${JSON.stringify(current)}` : ''
  }
- When done, reply with ONLY one JSON code block, matching this schema exactly:

{
  "schemaVersion": ${NUTRITION_SCHEMA_VERSION},
  "goal": "fat_loss | maintenance | muscle_gain | <custom>",
  "dietStyle": "string",
  "restrictions": ["string"],
  "targets": {
    "calories": number,
    "proteinG": number, "carbsG": number, "fatG": number,
    "fiberG": number, "waterMl": number,
    "custom": { "sodiumMg": number }
  },
  "meals": ["Breakfast", "Lunch", "Dinner", "Snacks"],
  "notes": "short summary"
}

Omit target fields I don't want to track. Numbers only (no units in values). Start by asking your first questions.`;
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
