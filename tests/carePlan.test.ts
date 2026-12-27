import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCarePlanPrompt,
  carePlanToLabReport,
  isMedicationTakenForPeriod,
  parseCarePlanJson,
} from '../src/utils/carePlan.ts';
import { EMPTY_PROFILE, mergeProfiles } from '../src/utils/profileMerge.ts';

const SAMPLE_AI_OUTPUT = `Here is the structured care plan from Dr. Rivera's message:

\`\`\`json
{
  "schemaVersion": 1,
  "sourceTitle": "Blood Test Results - Abnormal",
  "provider": "Dr. Alex Rivera, MD",
  "messageDate": "2026-12-27",
  "summary": "Iron deficiency (low hemoglobin and ferritin), low Vitamin D, low HDL, and elevated insulin indicating a pre-diabetic state.",
  "medications": [
    {
      "name": "Ferrous Sulfate (Iron)",
      "dose": "325 mg (65 mg elemental iron)",
      "frequency": "daily",
      "durationText": "3 months",
      "endDate": "2027-03-27",
      "interactions": "Do not take with milk/dairy products; space 1-2 hours before or after. Avoid excess milk overall."
    },
    {
      "name": "Vitamin D3",
      "dose": "50,000 IU",
      "frequency": "weekly",
      "frequencyLabel": "Once a week",
      "durationText": "4 months",
      "endDate": "2027-04-27",
      "stepDownPlan": "Switch to 1,000 IU daily to maintain levels."
    }
  ],
  "followUps": [
    {
      "title": "Schedule 3-month follow-up to recheck Hemoglobin",
      "dueDate": "2027-03-27",
      "timeframeText": "After 3 months",
      "category": "appointment"
    }
  ],
  "lifestyleGuidance": [
    "Focus on iron-rich foods",
    "Avoid excess milk/dairy intake overall",
    "Healthy diet, portion control, and daily exercise",
    "Weight loss to help lower fasting insulin"
  ],
  "dietNotes": "Prioritize iron-rich foods, limit excess milk/dairy, and avoid dairy 1-2h around iron tablet.",
  "labMentions": [
    { "name": "Hemoglobin", "value": 11, "flag": "low", "category": "cbc" },
    { "name": "Ferritin", "value": 4, "flag": "low", "category": "vitamins_iron" },
    { "name": "Vitamin D, 25-Hydroxy", "value": 12, "unit": "ng/mL", "flag": "low", "category": "vitamins_iron" },
    { "name": "Insulin", "value": 26.4, "flag": "high", "category": "metabolic", "note": "Pre-diabetic range" },
    { "name": "HDL Cholesterol", "value": null, "flag": "low", "category": "lipids" }
  ]
}
\`\`\``;

test('buildCarePlanPrompt includes schema and optional doctor message', () => {
  const bare = buildCarePlanPrompt();
  assert.match(bare, /schemaVersion/);
  assert.match(bare, /Paste the doctor's message/);

  const withMsg = buildCarePlanPrompt('Start Ferrous Sulfate 325 mg daily for 3 months.');
  assert.match(withMsg, /DOCTOR MESSAGE \/ THREAD/);
  assert.match(withMsg, /Start Ferrous Sulfate 325 mg daily for 3 months\./);
});

test('parseCarePlanJson extracts medications, warnings, step-down, follow-ups, and labs', () => {
  const res = parseCarePlanJson(SAMPLE_AI_OUTPUT, '2026-12-27T18:30:00.000Z');
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.plan.sourceTitle, 'Blood Test Results - Abnormal');
  assert.equal(res.plan.provider, 'Dr. Alex Rivera, MD');
  assert.equal(res.plan.messageDate, '2026-12-27');
  assert.equal(res.plan.medications.length, 2);
  assert.equal(res.plan.medications[0].frequency, 'daily');
  assert.match(res.plan.medications[0].interactions ?? '', /1-2 hours/);
  assert.equal(res.plan.medications[1].frequency, 'weekly');
  assert.match(res.plan.medications[1].stepDownPlan ?? '', /1,000 IU daily/);
  assert.equal(res.plan.followUps.length, 1);
  assert.equal(res.plan.followUps[0].dueDate, '2027-03-27');
  assert.equal(res.plan.lifestyleGuidance.length, 4);
  assert.equal(res.plan.labMentions?.length, 5);

  const report = carePlanToLabReport(res.plan);
  assert.ok(report);
  assert.equal(report.markers.length, 5);
  assert.equal(report.dateEstimated, true);
  assert.equal(report.markers[2].value, 12);
  assert.equal(report.markers[2].unit, 'ng/mL');
  assert.equal(report.markers[4].value, null);
});

test('parseCarePlanJson rejects invalid JSON, newer schema, and empty care plans', () => {
  assert.equal(parseCarePlanJson('not json').ok, false);
  assert.equal(parseCarePlanJson('{"schemaVersion": 99}').ok, false);
  assert.equal(parseCarePlanJson('{"schemaVersion": 1, "sourceTitle": "Empty"}').ok, false);
});

test('isMedicationTakenForPeriod distinguishes daily vs weekly ISO week checks', () => {
  const daily = { id: 'm1', name: 'Iron', dose: '325 mg', frequency: 'daily' as const, takenDates: ['2026-12-26'] };
  assert.equal(isMedicationTakenForPeriod(daily, '2026-12-26'), true);
  assert.equal(isMedicationTakenForPeriod(daily, '2026-12-27'), false);

  // 2026-12-21 (Mon) and 2026-12-27 (Sun) are in the same ISO week (2026-W52)
  const weekly = { id: 'm2', name: 'Vitamin D3', dose: '50,000 IU', frequency: 'weekly' as const, takenDates: ['2026-12-21'] };
  assert.equal(isMedicationTakenForPeriod(weekly, '2026-12-27'), true);
  assert.equal(isMedicationTakenForPeriod(weekly, '2026-12-28'), false);
});

test('mergeProfiles unions care plan dose logs and completed follow-ups and respects tombstones', () => {
  const parsed = parseCarePlanJson(SAMPLE_AI_OUTPUT, '2026-12-27T18:30:00.000Z');
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  const plan = parsed.plan;
  const remotePlan = {
    ...plan,
    medications: plan.medications.map((m, i) =>
      i === 0 ? { ...m, takenDates: ['2026-12-26'] } : m
    ),
    followUps: plan.followUps.map((f) => ({ ...f, completed: false })),
  };
  const localPlan = {
    ...plan,
    medications: plan.medications.map((m, i) =>
      i === 0 ? { ...m, takenDates: ['2026-12-27'] } : m
    ),
    followUps: plan.followUps.map((f) => ({
      ...f,
      completed: true,
      completedAt: '2026-12-27T19:00:00.000Z',
    })),
  };

  const merged = mergeProfiles(
    { ...EMPTY_PROFILE, updatedAt: '2026-12-27T18:00:00.000Z', carePlans: [remotePlan] },
    { ...EMPTY_PROFILE, updatedAt: '2026-12-27T18:05:00.000Z', carePlans: [localPlan] }
  );

  assert.equal(merged.carePlans?.length, 1);
  assert.deepEqual(merged.carePlans?.[0].medications[0].takenDates, ['2026-12-26', '2026-12-27']);
  assert.equal(merged.carePlans?.[0].followUps[0].completed, true);

  const deleted = mergeProfiles(
    { ...EMPTY_PROFILE, carePlans: [remotePlan] },
    { ...EMPTY_PROFILE, carePlans: [], deletedIds: { carePlans: [plan.id] } }
  );
  assert.equal(deleted.carePlans?.length, 0);
});
