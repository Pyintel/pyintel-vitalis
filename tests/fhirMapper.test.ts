import assert from 'node:assert/strict';
import test from 'node:test';
import {
  measurementsToFhirBundle,
  parseFhirBundleJson,
  sanitizeFhirId,
  toUcumCode,
} from '../src/utils/fhirMapper.ts';

const UUID_REGEX = /^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

test('measurementsToFhirBundle generates valid R4 collection without total, RFC 4122 UUIDs, and round-trips', () => {
  const bundle = measurementsToFhirBundle(
    [
      {
        id: 'm1',
        recordedAt: '2026-12-16',
        weightKg: 72.5,
        heightCm: 178,
        bmi: 22.9,
        restingHrBpm: 58,
        waistCm: 79,
        bodyFatPct: 16.4,
      },
    ],
    'user/123@example.com'
  );

  assert.equal(bundle.resourceType, 'Bundle');
  assert.equal(bundle.type, 'collection');
  assert.equal('total' in bundle, false);
  assert.equal(bundle.entry.length, 6);
  for (const entry of bundle.entry) {
    assert.match(entry.fullUrl, UUID_REGEX);
    assert.match(entry.resource.subject.reference, /^Patient\/[A-Za-z0-9\-.]{1,64}$/);
  }
  assert.equal(bundle.entry[0].resource.code.coding[0].code, '29463-7');

  const parsed = parseFhirBundleJson(JSON.stringify(bundle), null);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].weightKg, 72.5);
  assert.equal(parsed.items[0].heightCm, 178);
  assert.equal(parsed.items[0].restingHrBpm, 58);
  assert.equal(parsed.items[0].waistCm, 79);
  assert.equal(parsed.items[0].bodyFatPct, 16.4);
});

test('sanitizeFhirId and toUcumCode validate FHIR IDs and UCUM units', () => {
  assert.equal(sanitizeFhirId('user/123@pyintel.cc'), 'user-123-pyintel.cc');
  assert.ok(sanitizeFhirId('a'.repeat(100)).length <= 64);
  assert.equal(toUcumCode('mg/dL'), 'mg/dL');
  assert.equal(toUcumCode('mL/min/1.73 m2'), 'mL/min/{1.73_m2}');
  assert.equal(toUcumCode('x10*12/L'), '10*12/L');
  assert.equal(toUcumCode('weird custom unit'), null);
});

test('measurementsToFhirBundle omits UCUM system/code on unmapped units and round-trips labReports', () => {
  const bundle = measurementsToFhirBundle(
    [],
    'vitalis-user',
    [
      {
        id: 'lr1',
        panelName: 'CMP',
        collectedAt: '2026-06-01',
        sourceFileName: 'cmp.pdf',
        importedAt: '2026-06-01T00:00:00.000Z',
        markers: [
          {
            id: 'lm1',
            name: 'Glucose',
            canonicalKey: 'glucose',
            category: 'metabolic',
            value: 92,
            unit: 'mg/dL',
            refLow: 70,
            refHigh: 99,
            flag: 'normal',
            loincCode: '2345-7',
            panelName: 'CMP',
            collectedAt: '2026-06-01',
          },
          {
            id: 'lm2',
            name: 'Custom Index',
            canonicalKey: 'custom_index',
            category: 'other',
            value: 4.2,
            unit: 'arbUnits',
            flag: 'high',
            panelName: 'CMP',
            collectedAt: '2026-06-01',
          },
        ],
      },
    ]
  );

  assert.equal(bundle.entry.length, 2);
  assert.equal(bundle.entry[0].resource.valueQuantity?.system, 'http://unitsofmeasure.org');
  assert.equal(bundle.entry[0].resource.valueQuantity?.code, 'mg/dL');
  assert.equal(bundle.entry[1].resource.valueQuantity?.system, undefined);
  assert.equal(bundle.entry[1].resource.valueQuantity?.code, undefined);
  assert.equal(bundle.entry[1].resource.valueQuantity?.unit, 'arbUnits');

  const parsed = parseFhirBundleJson(JSON.stringify(bundle), null);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.labReports?.length, 1);
  assert.equal(parsed.labReports?.[0].markers.length, 2);
  assert.equal(parsed.labReports?.[0].markers[0].loincCode, '2345-7');
  assert.equal(parsed.labReports?.[0].markers[1].flag, 'high');
});

test('parseFhirBundleJson scans all coding[] entries for http://loinc.org', () => {
  const bundle = {
    resourceType: 'Bundle',
    type: 'collection',
    entry: [
      {
        resource: {
          resourceType: 'Observation',
          effectiveDateTime: '2026-12-01',
          code: {
            coding: [
              { system: 'http://snomed.info/sct', code: '27113001', display: 'Body weight' },
              { system: 'http://loinc.org', code: '29463-7', display: 'Body weight' },
            ],
          },
          valueQuantity: { value: 75, code: 'kg' },
        },
      },
      {
        resource: {
          resourceType: 'Observation',
          effectiveDateTime: '2026-12-01',
          code: {
            coding: [
              { system: 'http://local.hospital/codes', code: 'HT01' },
              { system: 'http://loinc.org', code: '8302-2', display: 'Height' },
            ],
          },
          valueQuantity: { value: 180, code: 'cm' },
        },
      },
    ],
  };

  const parsed = parseFhirBundleJson(JSON.stringify(bundle), null);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].weightKg, 75);
  assert.equal(parsed.items[0].heightCm, 180);
});

test('measurementsToFhirBundle exports blood pressure panel from regional or latest regionalHistory entry', () => {
  // Fallback to regional when no history BP entries exist
  const fromRegional = measurementsToFhirBundle(
    [],
    'vitalis-user',
    [],
    { systolicBp: 118, diastolicBp: 76, updatedAt: '2026-12-20T08:15' }
  );
  assert.equal(fromRegional.entry.length, 1);
  const regObs = fromRegional.entry[0].resource;
  assert.equal(regObs.code.coding[0].code, '85354-9');
  assert.equal(regObs.effectiveDateTime, '2026-12-20T08:15');
  assert.equal(regObs.component?.length, 2);
  assert.equal(regObs.component?.[0].code.coding[0].code, '8480-6');
  assert.equal(regObs.component?.[0].valueQuantity.value, 118);
  assert.equal(regObs.component?.[0].valueQuantity.unit, 'mm[Hg]');
  assert.equal(regObs.component?.[1].code.coding[0].code, '8462-4');
  assert.equal(regObs.component?.[1].valueQuantity.value, 76);
  assert.equal(regObs.component?.[1].valueQuantity.unit, 'mm[Hg]');

  // Prefers latest BP entry from regionalHistory by timestamp
  const fromHistory = measurementsToFhirBundle(
    [],
    'vitalis-user',
    [],
    { systolicBp: 118, diastolicBp: 76 },
    [
      {
        id: 'rh-old',
        recordedAt: '2026-12-19T09:00',
        values: { systolicBp: 125, diastolicBp: 82 },
      },
      {
        id: 'rh-new',
        recordedAt: '2026-12-21T19:30',
        values: { systolicBp: 116, diastolicBp: 74 },
      },
      {
        id: 'rh-nobp',
        recordedAt: '2026-12-22T07:00',
        values: { sleepHours: 7.5 },
      },
    ]
  );
  assert.equal(fromHistory.entry.length, 1);
  const histObs = fromHistory.entry[0].resource;
  assert.equal(histObs.code.coding[0].code, '85354-9');
  assert.equal(histObs.effectiveDateTime, '2026-12-21T19:30');
  assert.equal(histObs.component?.[0].valueQuantity.value, 116);
  assert.equal(histObs.component?.[1].valueQuantity.value, 74);
});
