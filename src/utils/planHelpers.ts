import type {
  BodyMeasurement,
  CarePlanRecord,
  CycleCheckpoint,
  CyclePlanConfig,
  FoodEntry,
  RegionalBiometrics,
  StepRampPhase,
  TrainingExercise,
  WorkoutSetEntry,
} from '../types/health.ts';
import { estimateOneRepMaxKg, kgToLbs, parseLocalDateMs, sortMeasurementsChronologically } from './bmiMath.ts';

const MS_PER_DAY = 86_400_000;
const LB_TO_KG = 1 / 2.20462262185;

function toLocalIsoDate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeDateKey(iso?: string): string {
  if (!iso) return toLocalIsoDate();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(iso.trim());
  return m ? m[1] : toLocalIsoDate();
}

function dayDiff(fromDateIso: string, toDateIso: string): number {
  const fromMs = parseLocalDateMs(normalizeDateKey(fromDateIso));
  const toMs = parseLocalDateMs(normalizeDateKey(toDateIso));
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return 0;
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

// ---------------------------------------------------------------------------
// 1. Double Progression Hints
// ---------------------------------------------------------------------------

export interface DoubleProgressionHint {
  ready: boolean;
  status: 'increase' | 'build' | 'no_data' | 'hold';
  incrementLb: number;
  incrementKg: number;
  topReps: number | null;
  lastReps: number | null;
  lastWeightKg: number | null;
  lastDate: string | null;
  message: string;
}

function parseRepRange(repRange: string): { min: number; max: number } | null {
  const trimmed = repRange.trim();
  // Skip time-based holds like "30-45s"
  if (/\ds\b|\bsec|\bmin/i.test(trimmed)) return null;
  const rangeMatch = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(trimmed);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && max >= min && max > 0) {
      return { min, max };
    }
  }
  const singleMatch = /^(\d+)$/.exec(trimmed);
  if (singleMatch) {
    const n = Number(singleMatch[1]);
    if (Number.isFinite(n) && n > 0) return { min: n, max: n };
  }
  return null;
}

function normalizeExerciseName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function getDoubleProgressionHint(
  exercise: Pick<TrainingExercise, 'name' | 'targetSets' | 'repRange' | 'substitutes' | 'loadType' | 'zone'>,
  workouts: WorkoutSetEntry[]
): DoubleProgressionHint {
  const parsedRange = parseRepRange(exercise.repRange);
  if (!parsedRange) {
    return {
      ready: false,
      status: 'hold',
      incrementLb: 0,
      incrementKg: 0,
      topReps: null,
      lastReps: null,
      lastWeightKg: null,
      lastDate: null,
      message: `Progress by holding clean form for ${exercise.repRange}.`,
    };
  }

  const candidateNames = new Set(
    [exercise.name, ...(exercise.substitutes ?? [])].map(normalizeExerciseName).filter(Boolean)
  );
  const matching = workouts.filter((w) => candidateNames.has(normalizeExerciseName(w.exercise)));

  if (matching.length === 0) {
    return {
      ready: false,
      status: 'no_data',
      incrementLb: 0,
      incrementKg: 0,
      topReps: parsedRange.max,
      lastReps: null,
      lastWeightKg: null,
      lastDate: null,
      message: `No logged sets yet — start at ${exercise.targetSets} × ${exercise.repRange}.`,
    };
  }

  // Group by most recent date
  const sorted = [...matching].sort((a, b) => {
    const da = parseLocalDateMs(a.recordedAt);
    const db = parseLocalDateMs(b.recordedAt);
    return (Number.isFinite(da) ? da : 0) - (Number.isFinite(db) ? db : 0);
  });
  const lastDate = normalizeDateKey(sorted[sorted.length - 1].recordedAt);
  const latestSession = sorted.filter((w) => normalizeDateKey(w.recordedAt) === lastDate);

  const totalSets = latestSession.reduce((acc, w) => acc + Math.max(1, w.sets || 1), 0);
  const minReps = Math.min(...latestSession.map((w) => w.reps));
  const lastWeightKg = latestSession[latestSession.length - 1].weightKg;
  const hitAllSets = totalSets >= exercise.targetSets && minReps >= parsedRange.max;

  const isLower = exercise.loadType === 'lower' || (!exercise.loadType && exercise.zone === 'legs');
  const isBodyweight = exercise.loadType === 'bodyweight';

  if (hitAllSets) {
    if (isBodyweight) {
      return {
        ready: true,
        status: 'increase',
        incrementLb: 0,
        incrementKg: 0,
        topReps: parsedRange.max,
        lastReps: minReps,
        lastWeightKg,
        lastDate,
        message: `Top of rep range (${parsedRange.max}) hit across ${totalSets} sets — progress tempo, reps, or add light load next session.`,
      };
    }
    const incrementLb = isLower ? 10 : 5;
    const incrementKg = Math.round(incrementLb * LB_TO_KG * 10) / 10;
    const weightNote = lastWeightKg > 0 ? ` (from ${Math.round(kgToLbs(lastWeightKg))} lb)` : '';
    return {
      ready: true,
      status: 'increase',
      incrementLb,
      incrementKg,
      topReps: parsedRange.max,
      lastReps: minReps,
      lastWeightKg,
      lastDate,
      message: `Add +${incrementLb} lb (+${incrementKg} kg)${weightNote} next session — hit ${parsedRange.max} reps cleanly across ${totalSets} sets.`,
    };
  }

  return {
    ready: false,
    status: 'build',
    incrementLb: 0,
    incrementKg: 0,
    topReps: parsedRange.max,
    lastReps: minReps,
    lastWeightKg,
    lastDate,
    message: `Stay at current load and build toward ${exercise.targetSets} × ${parsedRange.max} (last min: ${minReps} reps across ${totalSets} sets).`,
  };
}

// ---------------------------------------------------------------------------
// 2. Deload / Safety Status (Hemoglobin Recovery Context)
// ---------------------------------------------------------------------------

export interface DeloadSafetyStatus {
  severity: 'ok' | 'caution' | 'warning';
  shouldDeload: boolean;
  regressingSessions: number;
  reason: 'none' | 'regression' | 'manual_flag';
  title: string;
  message: string;
}

function sessionScore(entry: WorkoutSetEntry): number {
  if (entry.weightKg > 0) {
    return estimateOneRepMaxKg(entry.weightKg, entry.reps);
  }
  return entry.reps * Math.max(1, entry.sets || 1);
}

export function getDeloadSafetyStatus(
  workouts: WorkoutSetEntry[],
  options?: { dizzyOrFatigued?: boolean; windowSessions?: number }
): DeloadSafetyStatus {
  const dizzyOrFatigued = Boolean(options?.dizzyOrFatigued);
  const windowSessions = Math.max(2, options?.windowSessions ?? 6);

  // Count distinct session dates where at least one exercise regressed vs its previous session
  const byExercise = new Map<string, Map<string, number>>();
  for (const w of workouts) {
    const exKey = normalizeExerciseName(w.exercise);
    const dateKey = normalizeDateKey(w.recordedAt);
    const score = sessionScore(w);
    const exDates = byExercise.get(exKey) ?? new Map<string, number>();
    const prev = exDates.get(dateKey);
    if (prev === undefined || score > prev) {
      exDates.set(dateKey, score);
    }
    byExercise.set(exKey, exDates);
  }

  const regressingDates = new Set<string>();
  for (const dateMap of byExercise.values()) {
    const ordered = Array.from(dateMap.entries()).sort((a, b) => a[0].localeCompare(b[0]));
    const recent = ordered.slice(-windowSessions);
    for (let i = 1; i < recent.length; i++) {
      const prevScore = recent[i - 1][1];
      const currScore = recent[i][1];
      if (prevScore > 0 && currScore < prevScore * 0.98) {
        regressingDates.add(recent[i][0]);
      }
    }
  }

  const regressingSessions = regressingDates.size;

  if (dizzyOrFatigued) {
    return {
      severity: 'warning',
      shouldDeload: true,
      regressingSessions,
      reason: 'manual_flag',
      title: 'Safety Pause — Dizziness / Fatigue Flagged',
      message:
        'Skip heavy top sets today. During Hemoglobin recovery, dizziness or unusual fatigue warrants light mobility/walking, hydration, and rest. Contact your clinician if symptoms persist.',
    };
  }

  if (regressingSessions >= 2) {
    return {
      severity: 'caution',
      shouldDeload: true,
      regressingSessions,
      reason: 'regression',
      title: 'Deload Recommended — Performance Dip Detected',
      message: `${regressingSessions} recent sessions showed regression. Take a 1-week deload (drop volume ~40%, keep 3+ RIR) to support Hemoglobin recovery and protect work capacity.`,
    };
  }

  return {
    severity: 'ok',
    shouldDeload: false,
    regressingSessions,
    reason: 'none',
    title: 'Training Ready',
    message:
      'No regression trend flagged. Stick to 1–2 RIR and stop immediately if dizzy, lightheaded, or unusually short of breath during Hemoglobin recovery.',
  };
}

// ---------------------------------------------------------------------------
// 3. Iron / Dairy Timing Warnings
// ---------------------------------------------------------------------------

export interface IronDairyTimingWarning {
  entryId: string;
  entryName: string;
  date: string;
  loggedAt?: string;
  severity: 'warning' | 'caution';
  reason: 'explicit_tag' | 'keyword_match';
  message: string;
}

const NON_DAIRY_EXCEPTIONS = [
  'dairy-free',
  'dairy free',
  'non-dairy',
  'non dairy',
  'oat milk',
  'almond milk',
  'soy milk',
  'coconut milk',
  'rice milk',
  'cashew milk',
  'pea milk',
  'plant milk',
  'vegan',
];

const DAIRY_KEYWORDS = [
  'milk',
  'yogurt',
  'curd',
  'paneer',
  'cheese',
  'whey',
  'casein',
  'butter',
  'ghee',
  'cream',
  'kefir',
  'lassi',
  'latte',
  'cappuccino',
  'ice cream',
  'ricotta',
  'mozzarella',
  'cheddar',
];

function isDairyFood(entry: FoodEntry): 'explicit_tag' | 'keyword_match' | null {
  if (entry.dairyTagged === true) return 'explicit_tag';
  if (entry.dairyTagged === false) return null;
  const lower = entry.name.toLowerCase();
  for (const ex of NON_DAIRY_EXCEPTIONS) {
    if (lower.includes(ex)) return null;
  }
  for (const kw of DAIRY_KEYWORDS) {
    const re = new RegExp(`\\b${kw}\\b`, 'i');
    if (re.test(lower)) return 'keyword_match';
  }
  return null;
}

function hasActiveIronMedication(carePlans: CarePlanRecord[], refDateIso: string): boolean {
  for (const plan of carePlans) {
    for (const med of plan.medications ?? []) {
      const text = `${med.name} ${med.instructions ?? ''} ${med.interactions ?? ''}`.toLowerCase();
      if (!text.includes('ferrous') && !text.includes('iron')) continue;
      if (med.endDate && normalizeDateKey(med.endDate) < refDateIso) continue;
      return true;
    }
  }
  return false;
}

export function getIronDairyTimingWarnings(
  entries: FoodEntry[],
  carePlans: CarePlanRecord[],
  refDateIso?: string,
  options?: { ironDoseTimeIso?: string }
): IronDairyTimingWarning[] {
  const targetDate = normalizeDateKey(refDateIso);
  if (!hasActiveIronMedication(carePlans, targetDate)) return [];

  const doseMs = options?.ironDoseTimeIso ? parseLocalDateMs(options.ironDoseTimeIso) : NaN;
  const warnings: IronDairyTimingWarning[] = [];

  for (const entry of entries) {
    if (normalizeDateKey(entry.date) !== targetDate) continue;
    const reason = isDairyFood(entry);
    if (!reason) continue;

    if (Number.isFinite(doseMs) && entry.loggedAt) {
      const foodMs = parseLocalDateMs(entry.loggedAt);
      if (Number.isFinite(foodMs)) {
        const diffMinutes = Math.abs(foodMs - doseMs) / 60_000;
        if (diffMinutes <= 120) {
          warnings.push({
            entryId: entry.id,
            entryName: entry.name,
            date: entry.date,
            loggedAt: entry.loggedAt,
            severity: 'warning',
            reason,
            message: `${entry.name} was logged within ${Math.round(diffMinutes)} min of Ferrous Sulfate. Calcium can blunt iron absorption — space dairy 1–2 hrs from your iron dose.`,
          });
        }
        continue;
      }
    }

    // Dose time or food log time unknown: warn on same-day dairy
    warnings.push({
      entryId: entry.id,
      entryName: entry.name,
      date: entry.date,
      loggedAt: entry.loggedAt,
      severity: 'caution',
      reason,
      message: `${entry.name} contains dairy. Keep at least 1–2 hrs between dairy and your daily Ferrous Sulfate dose for best absorption.`,
    });
  }

  return warnings;
}

// ---------------------------------------------------------------------------
// 4. Daily Sodium Summary
// ---------------------------------------------------------------------------

export interface DailySodiumSummary {
  date: string;
  totalMg: number;
  capMg: number;
  remainingMg: number;
  overageMg: number;
  pctOfCap: number;
  status: 'ok' | 'approaching' | 'over';
  entryCount: number;
  trackedCount: number;
}

export function getDailySodiumSummary(
  entries: FoodEntry[],
  refDateIso?: string,
  capMg = 2000
): DailySodiumSummary {
  const date = normalizeDateKey(refDateIso);
  const safeCap = Number.isFinite(capMg) && capMg > 0 ? capMg : 2000;
  const dayEntries = entries.filter((e) => normalizeDateKey(e.date) === date);

  let totalMg = 0;
  let trackedCount = 0;
  for (const e of dayEntries) {
    if (typeof e.sodiumMg === 'number' && Number.isFinite(e.sodiumMg)) {
      totalMg += Math.max(0, e.sodiumMg);
      trackedCount += 1;
    }
  }
  totalMg = Math.round(totalMg);
  const remainingMg = Math.max(0, safeCap - totalMg);
  const overageMg = Math.max(0, totalMg - safeCap);
  const pctOfCap = Math.round((totalMg / safeCap) * 100);
  const status: DailySodiumSummary['status'] =
    totalMg > safeCap ? 'over' : pctOfCap >= 85 ? 'approaching' : 'ok';

  return {
    date,
    totalMg,
    capMg: safeCap,
    remainingMg,
    overageMg,
    pctOfCap,
    status,
    entryCount: dayEntries.length,
    trackedCount,
  };
}

// ---------------------------------------------------------------------------
// 5. 90-Day Cycle Phase & Step-Ramp Status
// ---------------------------------------------------------------------------

export interface CyclePhaseStatus {
  status: 'pre_cycle' | 'active' | 'complete';
  currentDay: number;
  totalDays: number;
  currentWeek: number;
  daysRemaining: number;
  progressPct: number;
  gymStarted: boolean;
  daysUntilGymStart: number;
  activePhase: StepRampPhase | null;
  stepTargetMin: number;
  stepTargetMax: number;
  stepTargetLabel: string;
}

export function getCyclePhaseStatus(
  cyclePlan: CyclePlanConfig,
  refDateIso?: string
): CyclePhaseStatus {
  const refDate = normalizeDateKey(refDateIso);
  const totalDays = Math.max(1, dayDiff(cyclePlan.startDate, cyclePlan.endDate));
  const elapsedDays = dayDiff(cyclePlan.startDate, refDate);
  const daysUntilGymStart = Math.max(0, dayDiff(refDate, cyclePlan.gymStartDate));
  const gymStarted = dayDiff(cyclePlan.gymStartDate, refDate) >= 0;

  let status: CyclePhaseStatus['status'] = 'active';
  if (elapsedDays < 0) status = 'pre_cycle';
  else if (elapsedDays >= totalDays) status = 'complete';

  const currentDay = Math.min(totalDays, Math.max(1, elapsedDays + 1));
  const currentWeek = elapsedDays < 0 ? 1 : Math.min(Math.ceil(totalDays / 7), Math.ceil(currentDay / 7));
  const daysRemaining = Math.max(0, dayDiff(refDate, cyclePlan.endDate));
  const progressPct =
    elapsedDays < 0 ? 0 : Math.min(100, Math.max(0, Math.round(((elapsedDays + 1) / totalDays) * 100)));

  const sortedPhases = [...(cyclePlan.stepRampPhases ?? [])].sort((a, b) => a.startWeek - b.startWeek);
  let activePhase: StepRampPhase | null = null;
  for (const p of sortedPhases) {
    if (currentWeek >= p.startWeek && currentWeek <= p.endWeek) {
      activePhase = p;
      break;
    }
  }
  if (!activePhase && sortedPhases.length > 0) {
    activePhase =
      currentWeek < sortedPhases[0].startWeek
        ? sortedPhases[0]
        : sortedPhases[sortedPhases.length - 1];
  }

  const stepTargetMin = activePhase?.minSteps ?? 6000;
  const stepTargetMax = activePhase?.maxSteps ?? stepTargetMin;
  const stepTargetLabel =
    stepTargetMin === stepTargetMax
      ? `${stepTargetMin.toLocaleString()} steps/day`
      : `${stepTargetMin.toLocaleString()}–${stepTargetMax.toLocaleString()} steps/day`;

  return {
    status,
    currentDay,
    totalDays,
    currentWeek,
    daysRemaining,
    progressPct,
    gymStarted,
    daysUntilGymStart,
    activePhase,
    stepTargetMin,
    stepTargetMax,
    stepTargetLabel,
  };
}

// ---------------------------------------------------------------------------
// 6. 7-Day Rolling Weight Trend
// ---------------------------------------------------------------------------

export interface RollingWeightTrend {
  latestWeightKg: number | null;
  rollingAvgKg: number | null;
  previousRollingAvgKg: number | null;
  weeklyChangeKg: number | null;
  weeklyChangePct: number | null;
  targetMinPct: number;
  targetMaxPct: number;
  status: 'on_track' | 'too_fast' | 'too_slow' | 'gaining' | 'insufficient_data';
  sampleCount: number;
}

export function getRollingWeightTrend(
  measurements: BodyMeasurement[],
  days = 7,
  targetRangePct: { min: number; max: number } = { min: 0.5, max: 1.0 }
): RollingWeightTrend {
  const windowDays = Math.max(2, days);
  const valid = sortMeasurementsChronologically(
    measurements.filter((m) => typeof m.weightKg === 'number' && Number.isFinite(m.weightKg) && m.weightKg > 0)
  );

  if (valid.length === 0) {
    return {
      latestWeightKg: null,
      rollingAvgKg: null,
      previousRollingAvgKg: null,
      weeklyChangeKg: null,
      weeklyChangePct: null,
      targetMinPct: targetRangePct.min,
      targetMaxPct: targetRangePct.max,
      status: 'insufficient_data',
      sampleCount: 0,
    };
  }

  const latest = valid[valid.length - 1];
  const latestDate = normalizeDateKey(latest.recordedAt);

  const currentWindow = valid.filter((m) => {
    const diff = dayDiff(m.recordedAt, latestDate);
    return diff >= 0 && diff < windowDays;
  });
  const previousWindow = valid.filter((m) => {
    const diff = dayDiff(m.recordedAt, latestDate);
    return diff >= windowDays && diff < windowDays * 2;
  });

  const avg = (items: BodyMeasurement[]) =>
    items.reduce((sum, m) => sum + m.weightKg, 0) / items.length;

  const rollingAvgKg = Math.round(avg(currentWindow) * 100) / 100;
  let previousRollingAvgKg: number | null = null;
  let weeklyChangeKg: number | null = null;
  let weeklyChangePct: number | null = null;

  if (previousWindow.length > 0) {
    previousRollingAvgKg = Math.round(avg(previousWindow) * 100) / 100;
    weeklyChangeKg = Math.round((rollingAvgKg - previousRollingAvgKg) * 100) / 100;
    weeklyChangePct = Math.round((weeklyChangeKg / previousRollingAvgKg) * 10000) / 100;
  } else if (valid.length >= 2) {
    const first = valid[0];
    const spanDays = Math.max(1, dayDiff(first.recordedAt, latestDate));
    const deltaKg = latest.weightKg - first.weightKg;
    weeklyChangeKg = Math.round((deltaKg / spanDays) * 7 * 100) / 100;
    weeklyChangePct = Math.round((weeklyChangeKg / first.weightKg) * 10000) / 100;
  }

  let status: RollingWeightTrend['status'] = 'insufficient_data';
  if (weeklyChangePct !== null) {
    const lossRatePct = -weeklyChangePct; // positive = losing weight
    if (weeklyChangePct > 0.1) status = 'gaining';
    else if (lossRatePct > targetRangePct.max) status = 'too_fast';
    else if (lossRatePct < targetRangePct.min) status = 'too_slow';
    else status = 'on_track';
  }

  return {
    latestWeightKg: Math.round(latest.weightKg * 100) / 100,
    rollingAvgKg,
    previousRollingAvgKg,
    weeklyChangeKg,
    weeklyChangePct,
    targetMinPct: targetRangePct.min,
    targetMaxPct: targetRangePct.max,
    status,
    sampleCount: currentWindow.length,
  };
}

// ---------------------------------------------------------------------------
// 7. Partial Health Connect Sync Detection
// ---------------------------------------------------------------------------

export interface PartialSyncStatus {
  isPartial: boolean;
  flags: Array<'sleep' | 'steps'>;
  message: string | null;
}

export function detectPartialHealthConnectSync(
  regional?: RegionalBiometrics | null
): PartialSyncStatus {
  const flags: Array<'sleep' | 'steps'> = [];
  if (
    typeof regional?.sleepHours === 'number' &&
    Number.isFinite(regional.sleepHours) &&
    regional.sleepHours < 2
  ) {
    flags.push('sleep');
  }
  if (
    typeof regional?.dailySteps === 'number' &&
    Number.isFinite(regional.dailySteps) &&
    regional.dailySteps < 500
  ) {
    flags.push('steps');
  }

  if (flags.length === 0) {
    return { isPartial: false, flags, message: null };
  }

  const parts: string[] = [];
  if (flags.includes('sleep')) parts.push(`sleep (${regional?.sleepHours}h)`);
  if (flags.includes('steps')) parts.push(`steps (${regional?.dailySteps})`);

  return {
    isPartial: true,
    flags,
    message: `Partial Health Connect sync detected: ${parts.join(' and ')} look incomplete. Do not treat this snapshot as true resting state.`,
  };
}

// ---------------------------------------------------------------------------
// 8. Checkpoint Countdowns
// ---------------------------------------------------------------------------

export interface CheckpointCountdown {
  id: string;
  title: string;
  dueDate: string; // YYYY-MM-DD
  daysUntil: number;
  status: 'upcoming' | 'today' | 'overdue';
  category: CycleCheckpoint['category'];
  provider?: string;
  notes?: string;
  source: 'cycle' | 'care_plan';
}

export function getCheckpointCountdowns(
  carePlans: CarePlanRecord[],
  cyclePlan?: CyclePlanConfig | null,
  refDateIso?: string
): CheckpointCountdown[] {
  const refDate = normalizeDateKey(refDateIso);
  const byKey = new Map<string, CheckpointCountdown>();

  const makeEntry = (
    id: string,
    title: string,
    dueDateRaw: string,
    category: CycleCheckpoint['category'],
    source: 'cycle' | 'care_plan',
    provider?: string,
    notes?: string
  ): CheckpointCountdown => {
    const dueDate = normalizeDateKey(dueDateRaw);
    const daysUntil = dayDiff(refDate, dueDate);
    const status: CheckpointCountdown['status'] =
      daysUntil > 0 ? 'upcoming' : daysUntil === 0 ? 'today' : 'overdue';
    return { id, title, dueDate, daysUntil, status, category, provider, notes, source };
  };

  for (const cp of cyclePlan?.checkpoints ?? []) {
    if (!cp.dueDate) continue;
    const key = `${normalizeDateKey(cp.dueDate)}__${cp.category}`;
    byKey.set(
      key,
      makeEntry(cp.id, cp.title, cp.dueDate, cp.category, 'cycle', cp.provider, cp.notes)
    );
  }

  for (const plan of carePlans ?? []) {
    for (const fu of plan.followUps ?? []) {
      if (!fu.dueDate || fu.completed) continue;
      const category: CycleCheckpoint['category'] =
        fu.category === 'lab'
          ? 'lab'
          : fu.title.toLowerCase().includes('vitamin d')
            ? 'medication'
            : 'other';
      const key = `${normalizeDateKey(fu.dueDate)}__${category}`;
      const existing = byKey.get(key);
      if (existing) {
        if (!existing.provider && plan.provider) existing.provider = plan.provider;
        if (!existing.notes && fu.notes) existing.notes = fu.notes;
      } else {
        byKey.set(
          key,
          makeEntry(fu.id, fu.title, fu.dueDate, category, 'care_plan', plan.provider, fu.notes)
        );
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
