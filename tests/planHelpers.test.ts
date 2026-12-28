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
import type { CarePlanRecord, CyclePlanConfig, MealTemplate, WorkoutSetEntry } from '../src/types/health.ts';

const SAMPLE_CYCLE: CyclePlanConfig = {
  id: 'cycle-sample-90d',
  startDate: '2026-12-27',
  endDate: '2027-03-27',
  gymStartDate: '2027-01-01',
  startWeightKg: 90,
  milestoneMinKg: 84,
  milestoneMaxKg: 86,
  longTermGoalKg: 78,
  targetWeeklyLossPctMin: 0.5,
  targetWeeklyLossPctMax: 1.0,
  sodiumCapMg: 2000,
  stepRampPhases: [
    { id: 'w1-2', label: 'Weeks 1–2 Base', startWeek: 1, endWeek: 2, minSteps: 6000, maxSteps: 6000 },
    { id: 'w3-4', label: 'Weeks 3–4 Ramp', startWeek: 3, endWeek: 4, minSteps: 8000, maxSteps: 8000 },
    { id: 'w5-12', label: 'Weeks 5–12 Sustain', startWeek: 5, endWeek: 12, minSteps: 8000, maxSteps: 10000 },
  ],
  checkpoints: [
    {
      id: 'cp-hgb',
      title: 'Hemoglobin Recheck',
      dueDate: '2027-03-27',
      category: 'lab',
      provider: 'Dr. Alex Rivera, MD',
    },
    {
      id: 'cp-vitd',
      title: 'Vitamin D Step-Down',
      dueDate: '2027-04-27',
      category: 'medication',
      provider: 'Dr. Alex Rivera, MD',
    },
  ],
};

const SAMPLE_TEMPLATES: MealTemplate[] = [
  { id: 't1', slot: 'Meal 1', name: 'Oats & Eggs', calories: 600, proteinG: 40, carbsG: 60, fatG: 20, fiberG: 12, sodiumMg: 300, items: ['Oats'] },
  { id: 't2', slot: 'Meal 2', name: 'Chicken & Rice', calories: 700, proteinG: 55, carbsG: 75, fatG: 15, fiberG: 10, sodiumMg: 250, items: ['Chicken'] },
  { id: 't3', slot: 'Meal 3', name: 'Salmon & Potatoes', calories: 650, proteinG: 45, carbsG: 60, fatG: 20, fiberG: 8, sodiumMg: 180, items: ['Salmon'] },
];

const SAMPLE_CARE_PLANS: CarePlanRecord[] = [
  {
    id: 'cp-1',
    sourceTitle: 'Sample Care Plan',
    provider: 'Dr. Alex Rivera, MD',
    messageDate: '2026-12-27',
    importedAt: '2026-12-27T00:00:00.000Z',
    medications: [
      {
        id: 'med-iron',
        name: 'Ferrous Sulfate',
        dose: '325 mg',
        frequency: 'daily',
        endDate: '2027-03-27',
        interactions: 'Space 1–2 hours from dairy, tea, or coffee.',
      },
      {
        id: 'med-d3',
        name: 'Vitamin D3',
        dose: '50,000 IU',
        frequency: 'weekly',
        endDate: '2027-04-27',
        stepDownPlan: 'Switch to 1,000 IU daily after end date.',
      },
    ],
    followUps: [
      { id: 'fu-1', title: 'Hemoglobin Recheck', dueDate: '2027-03-27', category: 'lab' },
      { id: 'fu-2', title: 'Vitamin D Step-Down', dueDate: '2027-04-27', category: 'action' },
    ],
    lifestyleGuidance: [],
  },
];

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
});

test('getDeloadSafetyStatus detects manual dizzy flag and 2+ regressing sessions', () => {
  const ok = getDeloadSafetyStatus([
    { id: 'w1', recordedAt: '2027-01-01', exercise: 'Bench Press', zone: 'chest', weightKg: 50, reps: 8, sets: 3 },
    { id: 'w2', recordedAt: '2027-01-05', exercise: 'Bench Press', zone: 'chest', weightKg: 50, reps: 9, sets: 3 },
  ]);
  assert.equal(ok.shouldDeload, false);

  const manual = getDeloadSafetyStatus([], { dizzyOrFatigued: true });
  assert.equal(manual.shouldDeload, true);
  assert.equal(manual.severity, 'warning');
  assert.match(manual.message, /hemoglobin/i);

  const regressed = getDeloadSafetyStatus([
    { id: 'w1', recordedAt: '2027-01-01', exercise: 'Bench Press', zone: 'chest', weightKg: 60, reps: 10, sets: 3 },
    { id: 'w2', recordedAt: '2027-01-04', exercise: 'Bench Press', zone: 'chest', weightKg: 60, reps: 8, sets: 3 },
    { id: 'w3', recordedAt: '2027-01-08', exercise: 'Bench Press', zone: 'chest', weightKg: 55, reps: 7, sets: 3 },
  ]);
  assert.equal(regressed.shouldDeload, true);
  assert.equal(regressed.regressingSessions, 2);
});

test('getIronDairyTimingWarnings flags dairy within 1–2h of Ferrous Sulfate', () => {
  const entries = [
    {
      id: 'f1',
      date: '2027-01-02',
      meal: 'Meal 1',
      name: 'Greek Yogurt',
      calories: 150,
      proteinG: 15,
      carbsG: 8,
      fatG: 4,
      dairyTagged: true,
      loggedAt: '2027-01-02T09:00:00',
    },
    {
      id: 'f2',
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

  const closeWarnings = getIronDairyTimingWarnings(entries, SAMPLE_CARE_PLANS, '2027-01-02', {
    ironDoseTimeIso: '2027-01-02T08:00:00',
  });
  assert.equal(closeWarnings.length, 1);
  assert.equal(closeWarnings[0].entryId, 'f1');
  assert.equal(closeWarnings[0].severity, 'warning');

  const unknownTimeWarnings = getIronDairyTimingWarnings(entries, SAMPLE_CARE_PLANS, '2027-01-02');
  assert.equal(unknownTimeWarnings.length, 2);
});

test('getDailySodiumSummary tracks remaining and overage against 2000 mg cap', () => {
  const entries = SAMPLE_TEMPLATES.map((t, i) => ({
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
  const w1 = getCyclePhaseStatus(SAMPLE_CYCLE, '2026-12-28');
  assert.equal(w1.currentWeek, 1);
  assert.equal(w1.stepTargetMin, 6000);
  assert.equal(w1.gymStarted, false);
  assert.equal(w1.daysUntilGymStart, 4);

  const w3 = getCyclePhaseStatus(SAMPLE_CYCLE, '2027-01-12');
  assert.equal(w3.currentWeek, 3);
  assert.equal(w3.stepTargetMin, 8000);
  assert.equal(w3.gymStarted, true);

  const w6 = getCyclePhaseStatus(SAMPLE_CYCLE, '2027-02-02');
  assert.equal(w6.currentWeek, 6);
  assert.equal(w6.stepTargetMin, 8000);
  assert.equal(w6.stepTargetMax, 10000);
  assert.match(w6.stepTargetLabel, /8,000–10,000/);
});

test('getRollingWeightTrend computes 7-day rolling average and weekly rate vs target range', () => {
  const measurements = [
    { id: 'm1', recordedAt: '2026-12-27', weightKg: 90.0, heightCm: 178, bmi: 28.4 },
    { id: 'm2', recordedAt: '2026-12-30', weightKg: 89.6, heightCm: 178, bmi: 28.3 },
    { id: 'm3', recordedAt: '2027-01-03', weightKg: 89.2, heightCm: 178, bmi: 28.2 },
    { id: 'm4', recordedAt: '2027-01-06', weightKg: 88.8, heightCm: 178, bmi: 28.0 },
  ];

  const trend = getRollingWeightTrend(measurements, 7);
  assert.equal(trend.latestWeightKg, 88.8);
  assert.ok(trend.rollingAvgKg !== null && trend.rollingAvgKg < 90.0);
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
  const countdowns = getCheckpointCountdowns(SAMPLE_CARE_PLANS, SAMPLE_CYCLE, '2026-12-27');

  assert.equal(countdowns.length, 2);
  assert.equal(countdowns[0].dueDate, '2027-03-27');
  assert.equal(countdowns[0].daysUntil, 90);
  assert.match(countdowns[0].provider ?? '', /Alex Rivera/i);
  assert.equal(countdowns[1].dueDate, '2027-04-27');
  assert.equal(countdowns[1].daysUntil, 121);
});
