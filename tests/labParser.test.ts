import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildBiomarkerSeries,
  computeLabGauge,
  getLabDeltaTone,
  normalizeLabDate,
  parseLabReportText,
  parseReferenceRange,
} from '../src/utils/labParser.ts';
import type { LabMarkerResult } from '../src/types/health.ts';

test('normalizeLabDate parses word, slash, and ISO dates', () => {
  assert.equal(normalizeLabDate('Dec 21, 2025 11:13 AM'), '2025-12-21');
  assert.equal(normalizeLabDate('12/22/2026'), '2026-12-22');
  assert.equal(normalizeLabDate('2026-01-05'), '2026-01-05');
});

test('parseReferenceRange handles bounded, below, above, and unitless ranges', () => {
  assert.deepEqual(parseReferenceRange('135 - 145 mmol/L'), {
    refLow: 135,
    refHigh: 145,
    unit: 'mmol/L',
    refText: '135 - 145 mmol/L',
  });
  assert.deepEqual(parseReferenceRange('below 35 U/L'), {
    refHigh: 35,
    unit: 'U/L',
    refText: 'below 35 U/L',
  });
  assert.deepEqual(parseReferenceRange('60 mL/min/1.73 m2 or above'), {
    refLow: 60,
    unit: 'mL/min/1.73 m2',
    refText: '60 mL/min/1.73 m2 or above',
  });
  assert.deepEqual(parseReferenceRange('0.0 % or below'), {
    refHigh: 0,
    unit: '%',
    refText: '0.0 % or below',
  });
  assert.deepEqual(parseReferenceRange('2.0 - 4.8'), {
    refLow: 2,
    refHigh: 4.8,
    unit: '',
    refText: '2.0 - 4.8',
  });
});

test('parseLabReportText parses synthetic MyChart CMP with Value-only and No value cards', () => {
  const sample = `
COMPREHENSIVE METABOLIC PANEL
Collected on Jan 10, 2026 09:00 AM
Results
Sodium
Normal range: 135 - 145 mmol/L
135 145
140
Glucose
Normal range: 70 - 99 mg/dL
70 99
88
Albumin/Globulin Ratio
Value
2.0
eGFR
Value
No value
Aspartate Aminotransferase (AST)
Normal range: below 35 U/L
35
22
Ordering provider: Dr. Sample
Collection date: Jan 10, 2026 09:00 AM
Specimens: Blood (Blood, Venous)
Result status: Final
Resulting lab:
SAMPLE DIAGNOSTIC LAB
`;

  const report = parseLabReportText(sample, 'cmp.pdf');
  assert.equal(report.panelName, 'COMPREHENSIVE METABOLIC PANEL');
  assert.equal(report.collectedAt, '2026-01-10');
  assert.equal(report.provider, 'Dr. Sample');
  assert.equal(report.labName, 'SAMPLE DIAGNOSTIC LAB');

  const na = report.markers.find((m) => m.canonicalKey === 'sodium');
  assert.equal(na?.value, 140);
  assert.equal(na?.flag, 'normal');
  assert.equal(na?.loincCode, '2951-2');

  const ag = report.markers.find((m) => m.canonicalKey === 'ag_ratio');
  assert.equal(ag?.value, 2.0);

  const egfr = report.markers.find((m) => m.canonicalKey === 'egfr');
  assert.equal(egfr?.value, null);
  assert.equal(egfr?.valueText, 'No value');

  const ast = report.markers.find((m) => m.canonicalKey === 'ast');
  assert.equal(ast?.value, 22);
  assert.equal(ast?.refHigh, 35);
});

test('parseLabReportText parses flags, CBC units, and Vitamin D reference tables', () => {
  const lipid = parseLabReportText(
    `
LIPID PANEL
Collected on Feb 14, 2026 08:30 AM
HDL Cholesterol
Normal range: above 45 mg/dL
Acceptable: >45 mg/dL
45
41 Low
Non-HDL Cholesterol, Calculated
Normal range: below 120 mg/dL
120
128 High
Chol/HDL Ratio
Normal range: 2.0 - 4.8
2 4.8
3.7
`,
    'lipid.pdf'
  );
  const hdl = lipid.markers.find((m) => m.canonicalKey === 'hdl');
  assert.equal(hdl?.value, 41);
  assert.equal(hdl?.flag, 'low');

  const nonHdl = lipid.markers.find((m) => m.canonicalKey === 'non_hdl');
  assert.equal(nonHdl?.value, 128);
  assert.equal(nonHdl?.flag, 'high');

  const cbc = parseLabReportText(
    `
CBC WITH DIFFERENTIAL
Collected on Feb 14, 2026 08:30 AM
Red Blood Cell
Normal range: 4.31 - 5.48 x10*12/L
4.31 5.48
5.51 High
Nucleated Red Blood Cells Automated
Normal range: 0.0 % or below
0
`,
    'cbc.pdf'
  );
  assert.equal(cbc.markers.find((m) => m.canonicalKey === 'rbc')?.value, 5.51);
  assert.equal(cbc.markers.find((m) => m.canonicalKey === 'nrbc')?.value, 0);
  assert.equal(cbc.markers.find((m) => m.canonicalKey === 'nrbc')?.flag, 'normal');

  const vitD = parseLabReportText(
    `
VITAMIN D 25 HYDROXY
Collected on Feb 14, 2026 08:30 AM
Vitamin D, 25 Hydroxy
Normal range: 30 - 100 ng/mL
Reference Range
<=20 ng/mL - Deficiency
21 - 29 ng/mL - Insufficiency
30 - 100 ng/mL - Optimal Level
>100 ng/mL - Possible Toxicity
30 100
18 Low
`,
    'vitd.pdf'
  );
  assert.equal(vitD.markers.find((m) => m.canonicalKey === 'vitamin_d')?.value, 18);
  assert.equal(vitD.markers.find((m) => m.canonicalKey === 'vitamin_d')?.flag, 'low');
});

test('buildBiomarkerSeries groups longitudinal draws and puts flagged items first', () => {
  const r1 = parseLabReportText(
    `
FERRITIN
Collected on Jan 01, 2026
Ferritin
Normal range: 22 - 275 ng/mL
22 275
30
Glucose
Normal range: 70 - 99 mg/dL
70 99
85
`,
    'r1.pdf'
  );
  const r2 = parseLabReportText(
    `
FERRITIN
Collected on Jun 01, 2026
Ferritin
Normal range: 22 - 275 ng/mL
22 275
12 Low
Glucose
Normal range: 70 - 99 mg/dL
70 99
90
`,
    'r2.pdf'
  );
  const series = buildBiomarkerSeries([r1, r2]);
  assert.equal(series[0].canonicalKey, 'ferritin'); // flagged comes first
  assert.equal(series[0].latest.value, 12);
  assert.equal(series[0].previous?.value, 30);
  assert.equal(series[0].delta, -18);
  assert.equal(series[1].delta, 5);
});

function makeMarker(overrides: Partial<LabMarkerResult>): LabMarkerResult {
  return {
    id: 'm1',
    name: 'Test Marker',
    canonicalKey: 'test',
    category: 'other',
    value: null,
    unit: 'mg/dL',
    flag: 'unknown',
    panelName: 'Test Panel',
    collectedAt: '2026-01-01',
    ...overrides,
  };
}

test('computeLabGauge keeps marker inside matching segment for minOnly, maxOnly, and bounded ranges', () => {
  // Lower-bound only (>=40): 2 segments [low 36%, normal 64%]
  const hdlLow = computeLabGauge(makeMarker({ value: 38, refLow: 40, flag: 'low' }));
  assert.ok(hdlLow);
  assert.equal(hdlLow.kind, 'minOnly');
  assert.deepEqual(hdlLow.segments, [
    { tone: 'low', widthPct: 36 },
    { tone: 'normal', widthPct: 64 },
  ]);
  assert.deepEqual(hdlLow.thresholds, [{ pct: 36, label: '40' }]);
  assert.ok(hdlLow.markerPct >= 4 && hdlLow.markerPct < 36);

  const hdlNormal = computeLabGauge(makeMarker({ value: 55, refLow: 40, flag: 'normal' }));
  assert.ok(hdlNormal);
  assert.ok(hdlNormal.markerPct > 36 && hdlNormal.markerPct <= 96);

  // Upper-bound only (<=120): 2 segments [normal 64%, high 36%]
  const nonHdlHigh = computeLabGauge(makeMarker({ value: 125, refHigh: 120, flag: 'high' }));
  assert.ok(nonHdlHigh);
  assert.equal(nonHdlHigh.kind, 'maxOnly');
  assert.deepEqual(nonHdlHigh.segments, [
    { tone: 'normal', widthPct: 64 },
    { tone: 'high', widthPct: 36 },
  ]);
  assert.deepEqual(nonHdlHigh.thresholds, [{ pct: 64, label: '120' }]);
  assert.ok(nonHdlHigh.markerPct > 64 && nonHdlHigh.markerPct <= 96);

  const nonHdlNormal = computeLabGauge(makeMarker({ value: 95, refHigh: 120, flag: 'normal' }));
  assert.ok(nonHdlNormal);
  assert.ok(nonHdlNormal.markerPct >= 4 && nonHdlNormal.markerPct < 64);

  // Bounded (4.31-5.48): 3 segments [low 24%, normal 52%, high 24%]
  const rbcHigh = computeLabGauge(makeMarker({ value: 5.49, refLow: 4.31, refHigh: 5.48, flag: 'high' }));
  assert.ok(rbcHigh);
  assert.equal(rbcHigh.kind, 'bounded');
  assert.deepEqual(rbcHigh.segments, [
    { tone: 'low', widthPct: 24 },
    { tone: 'normal', widthPct: 52 },
    { tone: 'high', widthPct: 24 },
  ]);
  assert.deepEqual(rbcHigh.thresholds, [
    { pct: 24, label: '4.31' },
    { pct: 76, label: '5.48' },
  ]);
  assert.ok(rbcHigh.markerPct > 76 && rbcHigh.markerPct <= 96);

  const rbcLow = computeLabGauge(makeMarker({ value: 4.2, refLow: 4.31, refHigh: 5.48, flag: 'low' }));
  assert.ok(rbcLow);
  assert.ok(rbcLow.markerPct >= 4 && rbcLow.markerPct < 24);

  const rbcNormal = computeLabGauge(makeMarker({ value: 4.9, refLow: 4.31, refHigh: 5.48, flag: 'normal' }));
  assert.ok(rbcNormal);
  assert.ok(rbcNormal.markerPct > 24 && rbcNormal.markerPct < 76);

  // Null value and unbounded marker return null
  assert.equal(computeLabGauge(makeMarker({ value: null, refLow: 40 })), null);
  assert.equal(computeLabGauge(makeMarker({ value: 2.0 })), null);
});

test('getLabDeltaTone distinguishes improving vs worsening directions', () => {
  assert.equal(getLabDeltaTone('low', 3), 'improving');
  assert.equal(getLabDeltaTone('low', -3), 'worsening');
  assert.equal(getLabDeltaTone('high', -5), 'improving');
  assert.equal(getLabDeltaTone('high', 5), 'worsening');
  assert.equal(getLabDeltaTone('high', 0), 'neutral');
  assert.equal(getLabDeltaTone('normal', 2), 'neutral');
  assert.equal(getLabDeltaTone('normal', -2), 'neutral');
});

test('parseLabReportText parses censored values, flags, and keeps value null', () => {
  const report = parseLabReportText(
    `
THYROID AND INFLAMMATION
Collected on Mar 01, 2026
TSH
Normal range: 0.40 - 4.50 mIU/L
<0.01 Low
CRP
Normal range: <1.0 mg/L
<0.5
eGFR
Normal range: 60 mL/min/1.73 m2 or above
>=90
Ferritin
Normal range: 22 - 275 ng/mL
<=0.1
Testosterone Total
Normal range: 25 - 100 ng/dL
>100 High
`,
    'censored.pdf'
  );

  const tsh = report.markers.find((m) => m.canonicalKey === 'tsh');
  assert.equal(tsh?.value, null);
  assert.equal(tsh?.valueText, '<0.01');
  assert.equal(tsh?.qualifier, '<');
  assert.equal(tsh?.flag, 'low');

  const crp = report.markers.find((m) => m.canonicalKey === 'crp');
  assert.equal(crp?.value, null);
  assert.equal(crp?.valueText, '<0.5');
  assert.equal(crp?.qualifier, '<');
  assert.equal(crp?.flag, 'normal');

  const egfr = report.markers.find((m) => m.canonicalKey === 'egfr');
  assert.equal(egfr?.value, null);
  assert.equal(egfr?.valueText, '>=90');
  assert.equal(egfr?.qualifier, '>=');
  assert.equal(egfr?.flag, 'normal');

  const ferritin = report.markers.find((m) => m.canonicalKey === 'ferritin');
  assert.equal(ferritin?.value, null);
  assert.equal(ferritin?.qualifier, '<=');
  assert.equal(ferritin?.flag, 'low');

  const testo = report.markers.find((m) => m.canonicalKey === 'testosterone_total');
  assert.equal(testo?.value, null);
  assert.equal(testo?.qualifier, '>');
  assert.equal(testo?.flag, 'high');

  // computeLabGauge must never plot a fake numeric point for censored markers
  assert.equal(computeLabGauge(tsh!), null);
});

test('parseLabReportText stitches wrapped analyte headers and wrapped Normal range continuations', () => {
  const report = parseLabReportText(
    `
METABOLIC PANEL
Collected on Mar 10, 2026
Aspartate Aminotransferase
(AST)
Normal range: below 35
U/L
24
eGFR
Normal range: 60 mL/min/1.73
m2 or above
>60
Resulting lab: Quest Diagnostics
`,
    'wrapped.pdf'
  );

  assert.equal(report.labName, 'Quest Diagnostics');
  assert.equal(report.dateEstimated, undefined);

  const ast = report.markers.find((m) => m.canonicalKey === 'ast');
  assert.equal(ast?.value, 24);
  assert.equal(ast?.unit, 'U/L');
  assert.equal(ast?.refHigh, 35);

  const egfr = report.markers.find((m) => m.canonicalKey === 'egfr');
  assert.equal(egfr?.valueText, '>60');
  assert.equal(egfr?.refLow, 60);
  assert.equal(egfr?.unit, 'mL/min/1.73 m2');
});

test('parseLabReportText falls back to tabular parser for Quest/LabCorp lines and flags dateEstimated', () => {
  const report = parseLabReportText(
    `
Analyte Result Flag Reference Range
Glucose 92 65-99 mg/dL
Sodium 140 mmol/L 135 - 145
LDL Cholesterol 138 H 0-99 mg/dL
TSH <0.01 L 0.40-4.50 mIU/L
HDL Cholesterol 52 > OR = 40 mg/dL
eGFR >60 >=60 mL/min/1.73m2
`,
    'quest-panel.pdf'
  );

  assert.equal(report.dateEstimated, true);
  assert.equal(report.markers.find((m) => m.canonicalKey === 'glucose')?.value, 92);
  assert.equal(report.markers.find((m) => m.canonicalKey === 'sodium')?.value, 140);
  assert.equal(report.markers.find((m) => m.canonicalKey === 'sodium')?.unit, 'mmol/L');
  assert.equal(report.markers.find((m) => m.canonicalKey === 'ldl')?.flag, 'high');
  assert.equal(report.markers.find((m) => m.canonicalKey === 'tsh')?.valueText, '<0.01');
  assert.equal(report.markers.find((m) => m.canonicalKey === 'tsh')?.flag, 'low');
  assert.equal(report.markers.find((m) => m.canonicalKey === 'hdl')?.refLow, 40);
  assert.equal(report.markers.find((m) => m.canonicalKey === 'egfr')?.valueText, '>60');
});

test('buildBiomarkerSeries includes censored markers and returns null delta on unit mismatch', () => {
  const r1 = {
    id: 'r1',
    panelName: 'Panel 1',
    collectedAt: '2026-01-01',
    sourceFileName: 'r1.pdf',
    importedAt: '2026-01-01T00:00:00.000Z',
    markers: [
      makeMarker({ id: 'm1', canonicalKey: 'glucose', name: 'Glucose', value: 5.0, unit: 'mmol/L', collectedAt: '2026-01-01', flag: 'normal' }),
      makeMarker({ id: 'm2', canonicalKey: 'crp', name: 'CRP', value: null, valueText: '<0.5', qualifier: '<', unit: 'mg/L', collectedAt: '2026-01-01', flag: 'normal' }),
      makeMarker({ id: 'm3', canonicalKey: 'egfr', name: 'eGFR', value: null, valueText: 'No value', unit: '', collectedAt: '2026-01-01', flag: 'unknown' }),
    ],
  };
  const r2 = {
    id: 'r2',
    panelName: 'Panel 2',
    collectedAt: '2026-06-01',
    sourceFileName: 'r2.pdf',
    importedAt: '2026-06-01T00:00:00.000Z',
    markers: [
      makeMarker({ id: 'm4', canonicalKey: 'glucose', name: 'Glucose', value: 90, unit: 'mg/dL', collectedAt: '2026-06-01', flag: 'normal' }),
    ],
  };

  const series = buildBiomarkerSeries([r1, r2]);
  const glucose = series.find((s) => s.canonicalKey === 'glucose');
  assert.ok(glucose);
  assert.equal(glucose.delta, null); // mmol/L vs mg/dL must NOT subtract

  const crp = series.find((s) => s.canonicalKey === 'crp');
  assert.ok(crp);
  assert.equal(crp.latest.valueText, '<0.5');

  const egfr = series.find((s) => s.canonicalKey === 'egfr');
  assert.equal(egfr, undefined); // "No value" excluded
});
