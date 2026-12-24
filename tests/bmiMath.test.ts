import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateBmi,
  calculateBmrMifflinStJeor,
  calculateBodyComposition,
  calculateHealthyMidpointKg,
  calculateMacroPlan,
  calculateNavyBodyFatPct,
  calculatePonderalIndex,
  calculateWaistToHeightRatio,
  classifyBmi,
  cmToFeetInches,
  estimateOneRepMaxKg,
  feetInchesToCm,
  formatDateTimeLabel,
  getBmiSummary,
  hasTimeComponent,
  kgToLbs,
  lbsToKg,
  parseLocalDateMs,
} from '../src/utils/bmiMath.ts';

test('calculateBmi computes standard CDC/WHO BMI rounded to 1 decimal place', () => {
  assert.equal(calculateBmi(70, 175), 22.9);
  assert.equal(calculateBmi(90, 175), 29.4);
  assert.equal(calculateBmi(52, 175), 17.0);
});

test('calculateBmi rejects non-positive inputs', () => {
  assert.throws(() => calculateBmi(0, 175));
  assert.throws(() => calculateBmi(70, -10));
});

test('classifyBmi maps standard clinical thresholds', () => {
  assert.equal(classifyBmi(18.4), 'Underweight');
  assert.equal(classifyBmi(18.5), 'Healthy Weight');
  assert.equal(classifyBmi(24.9), 'Healthy Weight');
  assert.equal(classifyBmi(25.0), 'Overweight');
  assert.equal(classifyBmi(29.9), 'Overweight');
  assert.equal(classifyBmi(30.0), 'Obesity');
});

test('getBmiSummary computes healthy weight range for height', () => {
  const summary = getBmiSummary(75, 180);
  assert.equal(summary.bmi, 23.1);
  assert.equal(summary.category, 'Healthy Weight');
  assert.deepEqual(summary.healthyWeightRangeKg, [59.9, 80.7]);
});

test('imperial and metric conversions round-trip accurately', () => {
  const cm = feetInchesToCm(5, 10);
  assert.ok(Math.abs(cm - 177.8) < 0.01);
  assert.deepEqual(cmToFeetInches(cm), { feet: 5, inches: 10 });

  const kg = lbsToKg(165);
  assert.ok(Math.abs(kgToLbs(kg) - 165) < 0.01);
});

test('metabolic, strength, and BMR helpers compute accurate values', () => {
  assert.equal(calculateWaistToHeightRatio(80, 175), 0.46);
  assert.equal(calculatePonderalIndex(70, 175), 13.1);
  assert.equal(calculateHealthyMidpointKg(180), 70.3);
  assert.equal(estimateOneRepMaxKg(100, 5), 116.7);
  assert.equal(calculateBmrMifflinStJeor(75, 180, 30, 'male'), 1730);
});

test('calculateNavyBodyFatPct computes male and female values and rejects invalid geometry', () => {
  const maleBf = calculateNavyBodyFatPct({
    sex: 'male',
    heightCm: 178,
    neckCm: 39,
    waistCm: 88,
  });
  assert.ok(maleBf !== null && maleBf > 14 && maleBf < 22, `unexpected male BF%: ${maleBf}`);

  const femaleBf = calculateNavyBodyFatPct({
    sex: 'female',
    heightCm: 165,
    neckCm: 33,
    waistCm: 72,
    hipCm: 96,
  });
  assert.ok(femaleBf !== null && femaleBf > 20 && femaleBf < 32, `unexpected female BF%: ${femaleBf}`);

  assert.equal(
    calculateNavyBodyFatPct({ sex: 'male', heightCm: 178, neckCm: 40, waistCm: 38 }),
    null
  );
  assert.equal(
    calculateNavyBodyFatPct({ sex: 'female', heightCm: 165, neckCm: 33, waistCm: 72 }),
    null
  );
});

test('calculateBodyComposition computes lean/fat mass and FFMI accurately', () => {
  const comp = calculateBodyComposition(80, 180, 20);
  assert.ok(comp !== null);
  assert.equal(comp.fatMassKg, 16);
  assert.equal(comp.leanMassKg, 64);
  assert.equal(comp.ffmi, 19.8);
  assert.equal(comp.normalizedFfmi, 19.8);
  assert.equal(calculateBodyComposition(80, 0, 20), null);
});

test('calculateMacroPlan projects daily target, macros, weekly delta, and ETA', () => {
  const plan = calculateMacroPlan({
    tdeeKcal: 2600,
    calorieDeltaKcal: -500,
    weightKg: 90,
    leanMassKg: 70,
    proteinPerKg: 2.0,
    fatShare: 0.25,
    targetWeightKg: 80,
  });
  assert.equal(plan.targetCalories, 2100);
  assert.equal(plan.proteinGrams, 140);
  assert.equal(plan.fatGrams, 58);
  assert.equal(plan.carbGrams, 255);
  assert.ok(Math.abs(plan.weeklyWeightDeltaKg - -0.45) < 0.02);
  assert.ok(plan.weeksToTarget !== null && plan.weeksToTarget > 20 && plan.weeksToTarget < 24);
  assert.equal(plan.isMacroCapped, false);
});

test('calculateMacroPlan caps macros so macro calories never exceed targetCalories', () => {
  const highWeightLowCal = calculateMacroPlan({
    tdeeKcal: 1700,
    calorieDeltaKcal: -500, // floor 1200 kcal
    weightKg: 150,
    proteinPerKg: 1.8, // 270g = 1080 kcal
    fatShare: 0.3, // 40g = 360 kcal (would exceed 1200)
  });
  assert.equal(highWeightLowCal.targetCalories, 1200);
  assert.equal(highWeightLowCal.isMacroCapped, true);
  const macroKcal =
    highWeightLowCal.proteinGrams * 4 +
    highWeightLowCal.fatGrams * 9 +
    highWeightLowCal.carbGrams * 4;
  assert.ok(macroKcal <= highWeightLowCal.targetCalories);

  const extreme = calculateMacroPlan({
    tdeeKcal: 1200,
    calorieDeltaKcal: -300, // floor 1200 kcal
    weightKg: 200,
    proteinPerKg: 2.0, // 400g = 1600 kcal > 1200
  });
  assert.equal(extreme.isMacroCapped, true);
  assert.equal(extreme.fatGrams, 0);
  assert.equal(extreme.carbGrams, 0);
  assert.ok(extreme.proteinGrams * 4 <= extreme.targetCalories);
});

test('parseLocalDateMs parses YYYY-MM-DD at local midnight without UTC day shift', () => {
  const ms = parseLocalDateMs('2026-06-15');
  const d = new Date(ms);
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 5);
  assert.equal(d.getDate(), 15);
  assert.equal(d.getHours(), 0);
  assert.ok(Number.isNaN(parseLocalDateMs('not-a-date')));
});

test('parseLocalDateMs parses local date+time and full ISO timestamps accurately', () => {
  const morningMs = parseLocalDateMs('2026-06-15T07:30');
  const eveningMs = parseLocalDateMs('2026-06-15T19:45');
  const morning = new Date(morningMs);
  assert.equal(morning.getFullYear(), 2026);
  assert.equal(morning.getMonth(), 5);
  assert.equal(morning.getDate(), 15);
  assert.equal(morning.getHours(), 7);
  assert.equal(morning.getMinutes(), 30);
  assert.ok(eveningMs > morningMs);

  const isoUtcMs = parseLocalDateMs('2026-06-15T12:00:00.000Z');
  assert.equal(isoUtcMs, Date.parse('2026-06-15T12:00:00.000Z'));

  assert.equal(hasTimeComponent('2026-06-15'), false);
  assert.equal(hasTimeComponent('2026-06-15T07:30'), true);
  assert.equal(hasTimeComponent('2026-06-15T12:00:00.000Z'), true);

  const dateOnlyLabel = formatDateTimeLabel('2026-06-15');
  const dateTimeLabel = formatDateTimeLabel('2026-06-15T07:30');
  assert.ok(dateOnlyLabel.includes('2026'));
  assert.ok(dateTimeLabel.length > dateOnlyLabel.length);
  assert.equal(formatDateTimeLabel('not-a-date'), 'not-a-date');
});
