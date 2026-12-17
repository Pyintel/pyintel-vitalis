import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateBmi,
  classifyBmi,
  cmToFeetInches,
  feetInchesToCm,
  getBmiSummary,
  kgToLbs,
  lbsToKg,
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
