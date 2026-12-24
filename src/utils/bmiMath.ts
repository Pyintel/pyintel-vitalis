import type { BmiCategory, BmiSummary, BodyMeasurement } from '../types/health';

const LB_PER_KG = 2.20462262185;
const CM_PER_INCH = 2.54;

export function lbsToKg(lbs: number): number {
  return lbs / LB_PER_KG;
}

export function kgToLbs(kg: number): number {
  return kg * LB_PER_KG;
}

export function feetInchesToCm(feet: number, inches: number): number {
  return (feet * 12 + inches) * CM_PER_INCH;
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  const totalInches = Math.round(cm / CM_PER_INCH);
  return {
    feet: Math.floor(totalInches / 12),
    inches: totalInches % 12,
  };
}

export function cmToInches(cm: number): number {
  return cm / CM_PER_INCH;
}

export function inchesToCm(inches: number): number {
  return inches * CM_PER_INCH;
}

export function calculateBmi(weightKg: number, heightCm: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm) || weightKg <= 0 || heightCm <= 0) {
    throw new Error('Weight and height must be positive numbers.');
  }
  const heightM = heightCm / 100;
  const raw = weightKg / (heightM * heightM);
  return Math.round(raw * 10) / 10;
}

export function classifyBmi(bmi: number): BmiCategory {
  if (bmi < 18.5) return 'Underweight';
  if (bmi < 25) return 'Healthy Weight';
  if (bmi < 30) return 'Overweight';
  return 'Obesity';
}

export function getBmiSummary(weightKg: number, heightCm: number): BmiSummary {
  const bmi = calculateBmi(weightKg, heightCm);
  const heightM = heightCm / 100;
  const minKg = Math.round(18.5 * heightM * heightM * 10) / 10;
  const maxKg = Math.round(24.9 * heightM * heightM * 10) / 10;

  return {
    bmi,
    category: classifyBmi(bmi),
    healthyWeightRangeKg: [minKg, maxKg],
  };
}

export function calculateWaistToHeightRatio(waistCm: number, heightCm: number): number | null {
  if (!Number.isFinite(waistCm) || !Number.isFinite(heightCm) || waistCm <= 0 || heightCm <= 0) {
    return null;
  }
  return Math.round((waistCm / heightCm) * 100) / 100;
}

export function calculatePonderalIndex(weightKg: number, heightCm: number): number | null {
  if (!Number.isFinite(weightKg) || !Number.isFinite(heightCm) || weightKg <= 0 || heightCm <= 0) {
    return null;
  }
  const heightM = heightCm / 100;
  return Math.round((weightKg / (heightM * heightM * heightM)) * 10) / 10;
}

export function calculateHealthyMidpointKg(heightCm: number): number | null {
  if (!Number.isFinite(heightCm) || heightCm <= 0) return null;
  const heightM = heightCm / 100;
  return Math.round(21.7 * heightM * heightM * 10) / 10;
}

export function estimateOneRepMaxKg(weightKg: number, reps: number): number {
  if (!Number.isFinite(weightKg) || !Number.isFinite(reps) || weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  // Epley formula
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function calculateBmrMifflinStJeor(
  weightKg: number,
  heightCm: number,
  ageYears: number,
  sex: 'male' | 'female'
): number {
  if (weightKg <= 0 || heightCm <= 0 || ageYears <= 0) return 0;
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return Math.round(sex === 'male' ? base + 5 : base - 161);
}

/**
 * Estimates body fat percentage using the U.S. Navy circumference method (cm).
 * Returns null when geometry is missing or mathematically invalid.
 */
export function calculateNavyBodyFatPct(input: {
  sex: 'male' | 'female';
  heightCm: number;
  neckCm: number;
  waistCm: number;
  hipCm?: number;
}): number | null {
  const { sex, heightCm, neckCm, waistCm, hipCm } = input;
  if (
    !Number.isFinite(heightCm) ||
    !Number.isFinite(neckCm) ||
    !Number.isFinite(waistCm) ||
    heightCm <= 0 ||
    neckCm <= 0 ||
    waistCm <= 0
  ) {
    return null;
  }

  let denom: number;
  if (sex === 'male') {
    const diff = waistCm - neckCm;
    if (diff <= 0) return null;
    denom = 1.0324 - 0.19077 * Math.log10(diff) + 0.15456 * Math.log10(heightCm);
  } else {
    if (typeof hipCm !== 'number' || !Number.isFinite(hipCm) || hipCm <= 0) {
      return null;
    }
    const diff = waistCm + hipCm - neckCm;
    if (diff <= 0) return null;
    denom = 1.29579 - 0.35004 * Math.log10(diff) + 0.221 * Math.log10(heightCm);
  }

  if (!Number.isFinite(denom) || denom <= 0) return null;
  const raw = 495 / denom - 450;
  if (!Number.isFinite(raw)) return null;
  const clamped = Math.min(60, Math.max(3, raw));
  return Math.round(clamped * 10) / 10;
}

/**
 * Computes Lean Body Mass, Fat Mass, FFMI, and height-normalized FFMI (to 1.8m).
 */
export function calculateBodyComposition(
  weightKg: number,
  heightCm: number,
  bodyFatPct: number
): {
  leanMassKg: number;
  fatMassKg: number;
  ffmi: number;
  normalizedFfmi: number;
} | null {
  if (
    !Number.isFinite(weightKg) ||
    !Number.isFinite(heightCm) ||
    !Number.isFinite(bodyFatPct) ||
    weightKg <= 0 ||
    heightCm <= 0 ||
    bodyFatPct < 0 ||
    bodyFatPct >= 100
  ) {
    return null;
  }
  const fatMassKg = weightKg * (bodyFatPct / 100);
  const leanMassKg = weightKg - fatMassKg;
  const heightM = heightCm / 100;
  const ffmi = leanMassKg / (heightM * heightM);
  const normalizedFfmi = ffmi + 6.1 * (1.8 - heightM);

  return {
    leanMassKg: Math.round(leanMassKg * 10) / 10,
    fatMassKg: Math.round(fatMassKg * 10) / 10,
    ffmi: Math.round(ffmi * 10) / 10,
    normalizedFfmi: Math.round(normalizedFfmi * 10) / 10,
  };
}

/**
 * Projects daily calories, macro grams, weekly weight delta, and weeks to target.
 */
export function calculateMacroPlan(input: {
  tdeeKcal: number;
  calorieDeltaKcal: number;
  weightKg: number;
  leanMassKg?: number;
  proteinPerKg?: number;
  fatShare?: number;
  targetWeightKg?: number | null;
}): {
  targetCalories: number;
  weeklyWeightDeltaKg: number;
  proteinGrams: number;
  fatGrams: number;
  carbGrams: number;
  weeksToTarget: number | null;
  isMacroCapped?: boolean;
} {
  const {
    tdeeKcal,
    calorieDeltaKcal,
    weightKg,
    leanMassKg,
    proteinPerKg = 1.8,
    fatShare = 0.28,
    targetWeightKg,
  } = input;

  const targetCalories = Math.max(1200, Math.round(tdeeKcal + calorieDeltaKcal));
  const effectiveDelta = targetCalories - tdeeKcal;
  const weeklyWeightDeltaKg = Math.round(((effectiveDelta * 7) / 7700) * 100) / 100;

  const referenceMass =
    typeof leanMassKg === 'number' && Number.isFinite(leanMassKg) && leanMassKg > 0
      ? leanMassKg
      : Math.max(0, weightKg);
  let proteinGrams = Math.round(referenceMass * Math.max(0.8, proteinPerKg));
  const clampedFatShare = Math.min(0.5, Math.max(0.15, fatShare));
  let fatGrams = Math.round((targetCalories * clampedFatShare) / 9);
  let isMacroCapped = false;

  if (proteinGrams * 4 + fatGrams * 9 > targetCalories) {
    isMacroCapped = true;
    const remainingAfterProtein = targetCalories - proteinGrams * 4;
    if (remainingAfterProtein >= 0) {
      fatGrams = Math.min(fatGrams, Math.floor(remainingAfterProtein / 9));
    } else {
      proteinGrams = Math.max(0, Math.floor(targetCalories / 4));
      fatGrams = 0;
    }
  }

  const carbCalories = Math.max(0, targetCalories - proteinGrams * 4 - fatGrams * 9);
  const carbGrams = Math.max(
    0,
    isMacroCapped ? Math.floor(carbCalories / 4) : Math.round(carbCalories / 4)
  );

  let weeksToTarget: number | null = null;
  if (
    typeof targetWeightKg === 'number' &&
    Number.isFinite(targetWeightKg) &&
    targetWeightKg > 0 &&
    Number.isFinite(weightKg) &&
    weightKg > 0 &&
    Math.abs(weeklyWeightDeltaKg) > 0.001
  ) {
    const remainingKg = targetWeightKg - weightKg;
    if (remainingKg === 0) {
      weeksToTarget = 0;
    } else if (Math.sign(remainingKg) === Math.sign(weeklyWeightDeltaKg)) {
      weeksToTarget = Math.round((Math.abs(remainingKg) / Math.abs(weeklyWeightDeltaKg)) * 10) / 10;
    }
  }

  return {
    targetCalories,
    weeklyWeightDeltaKg,
    proteinGrams,
    fatGrams,
    carbGrams,
    weeksToTarget,
    isMacroCapped,
  };
}

/**
 * Returns true when an ISO date/time string includes an explicit time component (e.g. `THH:mm`).
 */
export function hasTimeComponent(iso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(iso.trim());
}

/**
 * Parses an ISO calendar date (YYYY-MM-DD) at local midnight, or a local date+time
 * (YYYY-MM-DDTHH:mm[:ss[.sss]]) in local time to avoid UTC day-shift bugs.
 * Falls back to standard Date parsing for full ISO timestamps with timezone (`Z` or offset).
 */
export function parseLocalDateMs(iso: string): number {
  const trimmed = iso.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])).getTime();
  }
  const localDateTime = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(trimmed);
  if (localDateTime) {
    const msPart = localDateTime[7] ? Number(localDateTime[7].padEnd(3, '0')) : 0;
    return new Date(
      Number(localDateTime[1]),
      Number(localDateTime[2]) - 1,
      Number(localDateTime[3]),
      Number(localDateTime[4]),
      Number(localDateTime[5]),
      localDateTime[6] ? Number(localDateTime[6]) : 0,
      msPart
    ).getTime();
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? NaN : parsed.getTime();
}

/**
 * Formats a date or date+time string for display, including time only when present.
 */
export function formatDateTimeLabel(
  iso: string,
  dateOptions: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' }
): string {
  const ms = parseLocalDateMs(iso);
  if (!Number.isFinite(ms)) return iso;
  const d = new Date(ms);
  if (hasTimeComponent(iso)) {
    return d.toLocaleString(undefined, {
      ...dateOptions,
      hour: 'numeric',
      minute: '2-digit',
    });
  }
  return d.toLocaleDateString(undefined, dateOptions);
}

export function sortMeasurementsChronologically(entries: BodyMeasurement[]): BodyMeasurement[] {
  return [...entries].sort((a, b) => {
    const ta = parseLocalDateMs(a.recordedAt);
    const tb = parseLocalDateMs(b.recordedAt);
    if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
    if (a.recordedAt !== b.recordedAt) return a.recordedAt.localeCompare(b.recordedAt);
    return a.id.localeCompare(b.id);
  });
}
