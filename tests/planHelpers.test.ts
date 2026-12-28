import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectPartialHealthConnectSync,
  getCheckpointCountdowns,
  getCyclePhaseStatus,
  getDailySodiumSummary,
  getDeloadSafetyStatus,
  getDoubleProgressionHint,
  getIronDairyTimingWarnings,
  getRollingWeightTrend,
} from '../src/utils/planHelpers.ts';
import {
  applyUserPlanToProfile,
  buildUserCarePlan,
  buildUserCyclePlan,
  buildUserMealTemplates,
  buildUserTrainingPlan,
  PLAN_OWNER_SUB,
} from '../src/utils/userPlanData.ts';
import { EMPTY_PROFILE } from '../src/utils/profileMerge.ts';
import type { WorkoutSetEntry } from '../src/types/health.ts';

test('getDoubleProgressionHint recommends +5 lb upper and +10 lb lower when top reps hit cleanly', () => {
  const workouts: WorkoutSetEntry[] = [
    { id: 'w1', recordedAt: '2027-01-04', exercise: 'Dumbbell Bench Press', zone: 'chest', weightKg: 20, reps: 12, sets: 3 },
    { id: 'w2', recordedAt: '2027-01-04', exercise: 'Goblet Squat', zone: 'legs', weightKg: 25, reps: 12, sets: 3 },
    { id: 'w3', recordedAt: '2027-01-06', exercise: 'Lat Pulldown', zone: 'arms', weightKg: 45, reps: 10, sets: 3 },
  ];

  const upperHint = getDoubleProgressionHint(
    { name: 'Dumbbell Bench Press', targetSets: 3, repRange: '8-12', substitutes: [], loadType: 'upper', zone: 'chest' },
    workouts
  );
  assert.equal(upperHint.ready, true);
  assert.equal(upperHint.status, 'increase');
  assert.equal(upperHint.incrementLb, 5);

  const lowerHint = getDoubleProgressionHint(
    { name: 'Goblet Squat', targetSets: 3, repRange: '8-12', substitutes: [], loadType: 'lower', zone: 'legs' },
    workouts
  );
  assert.equal(lowerHint.ready, true);
  assert.equal(lowerHint.incrementLb, 10);

  const buildHint = getDoubleProgressionHint(
    { name: 'Lat Pulldown', targetSets: 3, repRange: '8-12', substitutes: [], loadType: 'upper', zone: 'arms' },
    workouts
  );
  assert.equal(buildHint.ready, false);
  assert.equal(buildHint.status, 'build');
});

test('getDeloadSafetyStatus detects manual dizzy flag and 2+ regressing sessions with Hemoglobin context', () => {
  const okWorkouts: WorkoutSetEntry[] = [
    { id: 'w1', recordedAt: '2027-01-01', exercise: 'Leg Press', zone: 'legs', weightKg: 80, reps: 10, sets: 3 },
    { id: 'w2', recordedAt: '2027-01-05', exercise: 'Leg Press', zone: 'legs', weightKg: 80, reps: 11, sets: 3 },
  ];
  assert.equal(getDeloadSafetyStatus(okWorkouts).shouldDeload, false);

  const manual = getDeloadSafetyStatus(okWorkouts, { dizzyOrFatigued: true });
  assert.equal(manual.severity, 'warning');
  assert.equal(manual.shouldDeload, true);
  assert.match(manual.message, /Hemoglobin/i);

  const regressing: WorkoutSetEntry[] = [
    { id: 'r1', recordedAt: '2027-01-01', exercise: 'Bench', zone: 'chest', weightKg: 60, reps: 10, sets: 3 },
    { id: 'r2', recordedAt: '2027-01-04', exercise: 'Bench', zone: 'chest', weightKg: 60, reps: 8, sets: 3 },
    { id: 'r3', recordedAt: '2027-01-08', exercise: 'Bench', zone: 'chest', weightKg: 60, reps: 6, sets: 3 },
  ];
  const regStatus = getDeloadSafetyStatus(regressing);
  assert.equal(regStatus.severity, 'caution');
  assert.equal(regStatus.shouldDeload, true);
  assert.ok(regStatus.regressingSessions >= 2);
  assert.match(regStatus.message, /Hemoglobin/i);
});

test('getIronDairyTimingWarnings warns on dairy near Ferrous Sulfate and skips non-dairy alternatives', () => {
  const carePlans = [buildUserCarePlan('2026-12-27T00:00:00.000Z')];
  const entries = [
    {
      id: 'f1',
      date: '2027-01-02',
      meal: 'Meal 1',
      name: 'Greek Yogurt Bowl',
      calories: 200,
      proteinG: 20,
      carbsG: 10,
      fatG: 5,
      loggedAt: '2027-01-02T08:30:00',
    },
    {
      id: 'f2',
      date: '2027-01-02',
      meal: 'Meal 2',
      name: 'Oat Milk Smoothie (Dairy-Free)',
      calories: 250,
      proteinG: 15,
      carbsG: 35,
      fatG: 5,
      loggedAt: '2027-01-02T08:30:00',
    },
    {
      id: 'f3',
      date: '2027-01-02',
      meal: 'Meal 3',
      name: 'Paneer Curry',
      calories: 400,
      proteinG: 22,
      carbsG: 18,
      fatG: 26,
      dairyTagged: true,
      loggedAt: '2027-01-02T19:00:00',
    },
  ];

  const closeWarnings = getIronDairyTimingWarnings(entries, carePlans, '2027-01-02', {
    ironDoseTimeIso: '2027-01-02T08:00:00',
  });
  assert.equal(closeWarnings.length, 1);
  assert.equal(closeWarnings[0].entryId, 'f1');
  assert.equal(closeWarnings[0].severity, 'warning');

  const unknownTimeWarnings = getIronDairyTimingWarnings(entries, carePlans, '2027-01-02');
  assert.equal(unknownTimeWarnings.length, 2);
});

test('getDailySodiumSummary tracks remaining and overage against 2000 mg cap', () => {
  const templates = buildUserMealTemplates();
  const entries = templates.map((t, i) => ({
    id: `e${i}`,
    date: '2027-01-03',
    meal: t.slot,
    name: t.name,
    calories: t.calories,
    proteinG: t.proteinG,
    carbsG: t.carbsG,
    fatG: t.fatG,
    fiberG: t.fiberG,
    sodiumMg: t.sodiumMg,
  }));

  const ok = getDailySodiumSummary(entries, '2027-01-03', 2000);
  assert.equal(ok.totalMg, 730);
  assert.equal(ok.remainingMg, 1270);
  assert.equal(ok.overageMg, 0);
  assert.equal(ok.status, 'ok');

  const over = getDailySodiumSummary(
    [...entries, { id: 'extra', date: '2027-01-03', meal: 'Snack', name: 'Ramen', calories: 500, proteinG: 10, carbsG: 60, fatG: 20, sodiumMg: 1500 }],
    '2027-01-03',
    2000
  );
  assert.equal(over.totalMg, 2230);
  assert.equal(over.overageMg, 230);
  assert.equal(over.status, 'over');
});

test('getCyclePhaseStatus reports week, step ramp phase, and gym start status accurately', () => {
  const cycle = buildUserCyclePlan('2026-12-27T00:00:00.000Z');

  const w1 = getCyclePhaseStatus(cycle, '2026-12-28');
  assert.equal(w1.currentWeek, 1);
  assert.equal(w1.stepTargetMin, 6000);
  assert.equal(w1.gymStarted, false);
  assert.equal(w1.daysUntilGymStart, 4);

  const w3 = getCyclePhaseStatus(cycle, '2027-01-12');
  assert.equal(w3.currentWeek, 3);
  assert.equal(w3.stepTargetMin, 8000);
  assert.equal(w3.gymStarted, true);

  const w6 = getCyclePhaseStatus(cycle, '2027-02-02');
  assert.equal(w6.currentWeek, 6);
  assert.equal(w6.stepTargetMin, 8000);
  assert.equal(w6.stepTargetMax, 10000);
  assert.match(w6.stepTargetLabel, /8,000–10,000/);
});

test('getRollingWeightTrend computes 7-day rolling average and weekly rate vs target range', () => {
  const measurements = [
    { id: 'm1', recordedAt: '2026-12-27', weightKg: 90, heightCm: 178, bmi: 32.1 },
    { id: 'm2', recordedAt: '2026-12-30', weightKg: 101.34, heightCm: 178, bmi: 32.0 },
    { id: 'm3', recordedAt: '2027-01-03', weightKg: 100.94, heightCm: 178, bmi: 31.9 },
    { id: 'm4', recordedAt: '2027-01-06', weightKg: 100.54, heightCm: 178, bmi: 31.7 },
  ];

  const trend = getRollingWeightTrend(measurements, 7);
  assert.equal(trend.latestWeightKg, 100.54);
  assert.ok(trend.rollingAvgKg !== null && trend.rollingAvgKg < 90);
  assert.ok(trend.weeklyChangePct !== null && trend.weeklyChangePct < 0);
  assert.equal(trend.status, 'on_track');
});

test('detectPartialHealthConnectSync flags low sleep and step snapshots', () => {
  assert.equal(detectPartialHealthConnectSync({ sleepHours: 7.2, dailySteps: 8400 }).isPartial, false);
  const partial = detectPartialHealthConnectSync({ sleepHours: 1.1, dailySteps: 220 });
  assert.equal(partial.isPartial, true);
  assert.deepEqual(partial.flags, ['sleep', 'steps']);
  assert.ok(partial.message);
});

test('getCheckpointCountdowns returns Hemoglobin recheck and Vitamin D step-down countdowns', () => {
  const cycle = buildUserCyclePlan('2026-12-27T00:00:00.000Z');
  const carePlans = [buildUserCarePlan('2026-12-27T00:00:00.000Z')];
  const countdowns = getCheckpointCountdowns(carePlans, cycle, '2026-12-27');

  assert.equal(countdowns.length, 2);
  assert.equal(countdowns[0].dueDate, '2027-03-27');
  assert.equal(countdowns[0].daysUntil, 90);
  assert.match(countdowns[0].provider ?? '', /Alex Rivera/i);
  assert.equal(countdowns[1].dueDate, '2027-04-27');
  assert.equal(countdowns[1].daysUntil, 121);
});

test('applyUserPlanToProfile enforces PLAN_OWNER_SUB and preserves existing config and records', () => {
  assert.throws(() => applyUserPlanToProfile(EMPTY_PROFILE, 'some-other-user'));

  const existing = {
    ...EMPTY_PROFILE,
    measurements: [{ id: 'm1', recordedAt: '2026-12-27', weightKg: 90, heightCm: 178, bmi: 32.1 }],
    nutrition: {
      config: {
        schemaVersion: 1,
        goal: 'fat_loss',
        targets: { calories: 2300, proteinG: 150, carbsG: 281, fatG: 64, fiberG: 32, waterMl: 3500 },
        meals: ['Meal 1', 'Meal 2', 'Meal 3', 'Post-Workout'],
      },
      entries: [],
    },
  };

  const updated = applyUserPlanToProfile(existing, PLAN_OWNER_SUB, '2026-12-27T12:00:00.000Z');
  assert.equal(updated.measurements.length, 1);
  assert.equal(updated.nutrition?.config?.targets.calories, 2300);
  assert.equal(updated.nutrition?.config?.targets.custom?.sodiumMg, 2000);
  assert.equal(updated.nutrition?.templates?.length, 4);
  assert.equal(updated.trainingPlan?.weeklySchedule.length, 7);
  assert.ok((updated.trainingPlan?.bodyweightBackup.length ?? 0) >= 4);
  assert.equal(updated.cyclePlan?.startWeightKg, 90);
  assert.equal(updated.carePlans?.length, 1);

  // Idempotent on second call
  const twice = applyUserPlanToProfile(updated, PLAN_OWNER_SUB, '2026-12-27T12:05:00.000Z');
  assert.equal(twice.nutrition?.templates?.length, 4);
  assert.equal(twice.carePlans?.length, 1);
  assert.ok(buildUserTrainingPlan().bodyweightBackup.length >= 4);
});
