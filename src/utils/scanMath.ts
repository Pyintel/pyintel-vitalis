import type { BodyScanRecord, GoalMilestone } from '../types/health.ts';
import { parseLocalDateMs } from './bmiMath.ts';

export interface GoalProgressResult {
  percent: number;
  remaining: number | null;
  daysRemaining: number | null;
  weeklyPace: number | null;
}

export interface ScanDeltaResult {
  days: number;
  weightKg: number | null;
  waistCm: number | null;
  chestCm: number | null;
  hipsCm: number | null;
  bodyFatPct: number | null;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIsoDayMs(iso: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match) {
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? NaN : parsed.getTime();
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Estimates torso circumference from front width and side depth using
 * Ramanujan's first ellipse perimeter approximation:
 * C ≈ π [3(a + b) - sqrt((3a + b)(a + 3b))]
 */
export function estimateEllipseCircumferenceCm(widthCm: number, depthCm: number): number {
  if (!Number.isFinite(widthCm) || !Number.isFinite(depthCm) || widthCm <= 0 || depthCm <= 0) {
    throw new Error('Width and depth must be positive numbers.');
  }
  const a = widthCm / 2;
  const b = depthCm / 2;
  const perimeter = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  return roundTo(perimeter, 1);
}

/**
 * Computes progress for both downward goals (e.g., weight/waist reduction)
 * and upward goals (e.g., strength gain), plus days left and required weekly pace.
 */
export function computeGoalProgress(
  goal: Pick<GoalMilestone, 'startValue' | 'currentValue' | 'targetValue' | 'targetDate'>,
  todayIso?: string
): GoalProgressResult {
  const { startValue, currentValue, targetValue, targetDate } = goal;

  let daysRemaining: number | null = null;
  if (targetDate) {
    const startMs = parseIsoDayMs(todayIso ?? getLocalTodayIso());
    const endMs = parseIsoDayMs(targetDate);
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      daysRemaining = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24));
    }
  }

  const hasCurrent = typeof currentValue === 'number' && Number.isFinite(currentValue);
  const hasStart = typeof startValue === 'number' && Number.isFinite(startValue);

  let percent = 0;
  let remaining: number | null = null;

  if (!hasStart || startValue === targetValue) {
    percent = hasCurrent && currentValue === targetValue ? 100 : 0;
    if (hasCurrent) {
      remaining = currentValue === targetValue ? 0 : roundTo(Math.abs(targetValue - currentValue), 2);
    }
  } else {
    const isDownward = targetValue < startValue;
    if (hasCurrent) {
      const totalSpan = Math.abs(startValue - targetValue);
      const completed = isDownward ? startValue - currentValue : currentValue - startValue;
      const rawPct = (completed / totalSpan) * 100;
      percent = Math.min(100, Math.max(0, roundTo(rawPct, 1)));

      const rawRemaining = isDownward ? currentValue - targetValue : targetValue - currentValue;
      remaining = rawRemaining <= 0 ? 0 : roundTo(rawRemaining, 2);
    } else {
      percent = 0;
      remaining = roundTo(Math.abs(targetValue - startValue), 2);
    }
  }

  const weeklyPace =
    daysRemaining !== null && daysRemaining > 0 && remaining !== null
      ? roundTo(remaining / (daysRemaining / 7), 2)
      : null;

  return { percent, remaining, daysRemaining, weeklyPace };
}

function diffOptional(a?: number, b?: number, decimals = 1): number | null {
  if (typeof a !== 'number' || typeof b !== 'number' || !Number.isFinite(a) || !Number.isFinite(b)) {
    return null;
  }
  return roundTo(b - a, decimals);
}

export function computeScanDeltas(a: BodyScanRecord, b: BodyScanRecord): ScanDeltaResult {
  const aMs = parseIsoDayMs(a.recordedAt);
  const bMs = parseIsoDayMs(b.recordedAt);
  const days =
    Number.isFinite(aMs) && Number.isFinite(bMs)
      ? Math.round((bMs - aMs) / (1000 * 60 * 60 * 24))
      : 0;

  return {
    days,
    weightKg: diffOptional(a.weightKg, b.weightKg, 2),
    waistCm: diffOptional(a.waistCm, b.waistCm, 1),
    chestCm: diffOptional(a.chestCm, b.chestCm, 1),
    hipsCm: diffOptional(a.hipsCm, b.hipsCm, 1),
    bodyFatPct: diffOptional(a.bodyFatPct, b.bodyFatPct, 1),
  };
}

/**
 * Computes personal tape-anchor calibration factor k = actualTape / opticalEstimate.
 * Clamped to [0.7, 1.35] to guard against extreme typo inputs.
 */
export function computeCalibrationFactor(
  actualTapeCm: number,
  opticalEstimateCm: number
): number | null {
  if (
    !Number.isFinite(actualTapeCm) ||
    !Number.isFinite(opticalEstimateCm) ||
    actualTapeCm <= 0 ||
    opticalEstimateCm <= 0
  ) {
    return null;
  }
  const raw = actualTapeCm / opticalEstimateCm;
  const clamped = Math.min(1.35, Math.max(0.7, raw));
  return roundTo(clamped, 3);
}

export function applyCalibrationFactor(
  opticalEstimateCm: number | null,
  factor?: number
): number | null {
  if (opticalEstimateCm === null || !Number.isFinite(opticalEstimateCm) || opticalEstimateCm <= 0) {
    return null;
  }
  const k = typeof factor === 'number' && Number.isFinite(factor) && factor > 0 ? factor : 1;
  return roundTo(opticalEstimateCm * k, 1);
}

export interface RollingTrendPoint {
  date: string;
  raw: number;
  smoothed: number;
}

export interface RollingTrendResult {
  series: RollingTrendPoint[];
  weeklySlope: number | null;
  totalDelta: number | null;
}

/**
 * Computes a rolling window moving average (e.g., 7-day or 28-day) plus
 * linear regression rate-of-change in units/week using local date parsing.
 */
export function computeRollingTrend(
  points: Array<{ date: string; value: number }>,
  windowDays = 7
): RollingTrendResult {
  const valid = points
    .map((p) => ({ date: p.date, value: p.value, ms: parseLocalDateMs(p.date) }))
    .filter((p) => Number.isFinite(p.value) && Number.isFinite(p.ms))
    .sort((a, b) => a.ms - b.ms);

  if (valid.length === 0) {
    return { series: [], weeklySlope: null, totalDelta: null };
  }

  const effectiveWindowDays = Math.max(1, windowDays);
  const windowMs = (effectiveWindowDays - 1) * 24 * 60 * 60 * 1000;

  const series: RollingTrendPoint[] = valid.map((point, idx) => {
    const startMs = point.ms - windowMs;
    let sum = 0;
    let count = 0;
    for (let j = idx; j >= 0; j -= 1) {
      if (valid[j].ms < startMs) break;
      sum += valid[j].value;
      count += 1;
    }
    return {
      date: point.date,
      raw: roundTo(point.value, 2),
      smoothed: roundTo(sum / count, 2),
    };
  });

  if (valid.length < 2) {
    return { series, weeklySlope: null, totalDelta: null };
  }

  const totalDelta = roundTo(valid[valid.length - 1].value - valid[0].value, 2);

  // Linear regression slope (units/day -> units/week)
  const t0 = valid[0].ms;
  const msPerDay = 24 * 60 * 60 * 1000;
  const xs = valid.map((p) => (p.ms - t0) / msPerDay);
  const ys = valid.map((p) => p.value);
  const n = valid.length;
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    num += dx * (ys[i] - meanY);
    den += dx * dx;
  }

  const weeklySlope = den > 0 ? roundTo((num / den) * 7, 2) : null;
  return { series, weeklySlope, totalDelta };
}
