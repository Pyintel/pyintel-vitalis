import assert from 'node:assert/strict';
import test from 'node:test';
import { parseClinicalSummaryText } from '../src/utils/clinicalSummaryParser.ts';

const SYNTHETIC_SUMMARY = `
FollowMyHealth
Name: SAMPLE PATIENT
Date of Birth: 15-May-1995
Gender Identity: Male
PHR Ambulatory Summary

Results
Vitamin D, 25 Hydroxy 28 ng/mL 2025-11-10 Final Example Laboratory
Glucose 88 mg/dL 2025-11-10 Final Example Laboratory
LDL Cholesterol, Calculated 102 mg/dL 2025-11-10 Final Example Laboratory
Hemoglobin 14.1 g/dL 2025-11-10 Final Example Laboratory

Social History
Sex: Male 1995-05-15

Vital Signs
Pulse 2025-11-10 72 /min Example Clinic
Systolic BP 2025-11-10 124 mm[Hg] Example Clinic
Diastolic BP 2025-11-10 78 mm[Hg] Example Clinic
Height 2025-11-10 180.0 cm Example Clinic
Weight 2025-11-10 82.5 kg Example Clinic

Pulse 2024-11-05 70 /min Example Clinic
Systolic BP 2024-11-05 118 mm[Hg] Example Clinic
Diastolic BP 2024-11-05 74 mm[Hg] Example Clinic
Height 2024-11-05 179.5 cm Example Clinic
Weight 2024-11-05 80.0 kg Example Clinic

Goals
No Goals are recorded
`;

test('parseClinicalSummaryText extracts demographics, vitals, BP history, and labs from synthetic FollowMyHealth CCD', () => {
  const parsed = parseClinicalSummaryText(SYNTHETIC_SUMMARY, 'synthetic-summary.pdf');
  assert.equal(parsed.isClinicalSummary, true);
  assert.equal(parsed.demographics.birthDate, '1995-05-15');
  assert.equal(parsed.demographics.biologicalSex, 'male');
  assert.equal(parsed.demographics.heightCm, 180);
  assert.ok(typeof parsed.demographics.ageYears === 'number' && parsed.demographics.ageYears >= 25);

  assert.equal(parsed.measurements.length, 2);
  assert.equal(parsed.measurements[0].recordedAt, '2024-11-05');
  assert.equal(parsed.measurements[0].weightKg, 80);
  assert.equal(parsed.measurements[0].restingHrBpm, 70);
  assert.equal(parsed.measurements[1].recordedAt, '2025-11-10');
  assert.equal(parsed.measurements[1].weightKg, 82.5);
  assert.equal(parsed.measurements[1].restingHrBpm, 72);

  assert.equal(parsed.bpEntries.length, 2);
  assert.deepEqual(parsed.bpEntries[1], {
    recordedAt: '2025-11-10',
    systolicBp: 124,
    diastolicBp: 78,
    source: 'Clinical Summary Import',
  });

  assert.ok(parsed.labReport);
  assert.equal(parsed.labReport.collectedAt, '2025-11-10');
  assert.equal(parsed.labReport.markers.length, 4);
  assert.equal(parsed.labReport.markers[0].canonicalKey, 'vitamin_d');
  assert.equal(parsed.labReport.markers[0].value, 28);
});

test('parseClinicalSummaryText returns isClinicalSummary=false for unrelated text', () => {
  const parsed = parseClinicalSummaryText('Basic Metabolic Panel\nGlucose 90 mg/dL', 'cmp.pdf');
  assert.equal(parsed.isClinicalSummary, false);
  assert.equal(parsed.measurements.length, 0);
  assert.equal(parsed.bpEntries.length, 0);
  assert.equal(parsed.labReport, null);
});
