import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyCalibrationFactor,
  computeCalibrationFactor,
  computeGoalProgress,
  computeRollingTrend,
  computeScanDeltas,
  estimateEllipseCircumferenceCm,
} from '../src/utils/scanMath.ts';

test('estimateEllipseCircumferenceCm matches circle and ellipse perimeters', () => {
  assert.equal(estimateEllipseCircumferenceCm(30, 30), 94.2);
  assert.equal(estimateEllipseCircumferenceCm(34, 24), 91.8);
});

test('estimateEllipseCircumferenceCm rejects non-positive inputs', () => {
  assert.throws(() => estimateEllipseCircumferenceCm(0, 24));
  assert.throws(() => estimateEllipseCircumferenceCm(30, -5));
  assert.throws(() => estimateEllipseCircumferenceCm(Number.NaN, 20));
});

test('computeGoalProgress handles downward goals (weight/waist reduction)', () => {
  const res = computeGoalProgress(
    { startValue: 100, currentValue: 90, targetValue: 80, targetDate: '2027-01-29' },
    '2027-01-01'
  );
  assert.equal(res.percent, 50);
  assert.equal(res.remaining, 10);
  assert.equal(res.daysRemaining, 28);
  assert.equal(res.weeklyPace, 2.5);
});

test('computeGoalProgress handles upward goals (strength gain) and completion', () => {
  const mid = computeGoalProgress(
    { startValue: 60, currentValue: 75, targetValue: 100, targetDate: '2027-02-12' },
    '2027-01-01'
  );
  assert.equal(mid.percent, 37.5);
  assert.equal(mid.remaining, 25);
  assert.equal(mid.daysRemaining, 42);
  assert.equal(mid.weeklyPace, 4.17);

  const done = computeGoalProgress(
    { startValue: 60, currentValue: 105, targetValue: 100 },
    '2027-01-01'
  );
  assert.equal(done.percent, 100);
  assert.equal(done.remaining, 0);
});

test('computeGoalProgress handles missing or equal startValue cleanly', () => {
  const noStart = computeGoalProgress(
    { startValue: undefined, currentValue: 85, targetValue: 80 },
    '2027-01-01'
  );
  assert.equal(noStart.percent, 0);
  assert.equal(noStart.remaining, 5);

  const alreadyMet = computeGoalProgress(
    { startValue: undefined, currentValue: 80, targetValue: 80 },
    '2027-01-01'
  );
  assert.equal(alreadyMet.percent, 100);
  assert.equal(alreadyMet.remaining, 0);

  const equalBounds = computeGoalProgress(
    { startValue: 80, currentValue: 80, targetValue: 80 },
    '2027-01-01'
  );
  assert.equal(equalBounds.percent, 100);
});

test('computeScanDeltas calculates deltas and nulls missing optional metrics', () => {
  const delta = computeScanDeltas(
    {
      id: 'a',
      recordedAt: '2027-01-01',
      angle: 'front',
      imageDataUrl: '',
      weightKg: 90.0,
      waistCm: 95.0,
      chestCm: 104.0,
    },
    {
      id: 'b',
      recordedAt: '2027-01-29',
      angle: 'front',
      imageDataUrl: '',
      weightKg: 86.5,
      waistCm: 91.2,
      hipsCm: 99.0,
    }
  );
  assert.equal(delta.days, 28);
  assert.equal(delta.weightKg, -3.5);
  assert.equal(delta.waistCm, -3.8);
  assert.equal(delta.chestCm, null);
  assert.equal(delta.hipsCm, null);
  assert.equal(delta.bodyFatPct, null);
});

test('computeCalibrationFactor and applyCalibrationFactor clamp and apply cleanly', () => {
  assert.equal(computeCalibrationFactor(94.5, 90), 1.05);
  assert.equal(computeCalibrationFactor(200, 90), 1.35);
  assert.equal(computeCalibrationFactor(40, 90), 0.7);
  assert.equal(computeCalibrationFactor(0, 90), null);
  assert.equal(applyCalibrationFactor(90, 1.05), 94.5);
  assert.equal(applyCalibrationFactor(90, undefined), 90);
  assert.equal(applyCalibrationFactor(null, 1.05), null);
});

test('computeRollingTrend smooths daily noise and computes weekly slope', () => {
  const res = computeRollingTrend(
    [
      { date: '2027-01-01', value: 90 },
      { date: '2027-01-04', value: 91 },
      { date: '2027-01-08', value: 89 },
      { date: '2027-01-15', value: 88 },
    ],
    7
  );
  assert.equal(res.series.length, 4);
  assert.equal(res.series[0].smoothed, 90);
  assert.equal(res.series[1].smoothed, 90.5);
  assert.equal(res.series[2].smoothed, 90);
  assert.equal(res.totalDelta, -2);
  assert.ok(res.weeklySlope !== null && res.weeklySlope < 0);
});
