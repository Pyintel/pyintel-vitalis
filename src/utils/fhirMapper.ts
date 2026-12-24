import type {
  BodyMeasurement,
  LabFlag,
  LabMarkerResult,
  LabReportRecord,
  RegionalBiometrics,
  RegionalBiometricsEntry,
} from '../types/health.ts';
import { calculateBmi, parseLocalDateMs } from './bmiMath.ts';

export interface FhirCoding {
  system: string;
  code: string;
  display: string;
}

export interface FhirQuantity {
  value: number;
  unit?: string;
  system?: string;
  code?: string;
}

export interface FhirObservationComponent {
  code: {
    coding: FhirCoding[];
    text: string;
  };
  valueQuantity: FhirQuantity;
}

export interface FhirObservation {
  resourceType: 'Observation';
  id: string;
  status: 'final';
  category: Array<{
    coding: FhirCoding[];
  }>;
  code: {
    coding: FhirCoding[];
    text: string;
  };
  subject: {
    reference: string;
  };
  effectiveDateTime: string;
  valueQuantity?: FhirQuantity;
  component?: FhirObservationComponent[];
  interpretation?: Array<{
    coding: FhirCoding[];
  }>;
  referenceRange?: Array<{
    low?: { value: number; unit?: string };
    high?: { value: number; unit?: string };
    text?: string;
  }>;
}

export interface FhirBundle {
  resourceType: 'Bundle';
  id: string;
  type: 'collection';
  timestamp: string;
  entry: Array<{
    fullUrl: string;
    resource: FhirObservation;
  }>;
}

export const LOINC_OBSERVATION_CODES = {
  weight: { code: '29463-7', display: 'Body weight', unit: 'kg', ucum: 'kg' },
  height: { code: '8302-2', display: 'Body height', unit: 'cm', ucum: 'cm' },
  bmi: { code: '39156-5', display: 'Body mass index (BMI)', unit: 'kg/m2', ucum: 'kg/m2' },
  heartRate: { code: '8867-4', display: 'Heart rate', unit: 'beats/minute', ucum: '/min' },
  waist: { code: '8280-0', display: 'Waist circumference', unit: 'cm', ucum: 'cm' },
  bodyFat: { code: '41982-0', display: 'Body fat [Mass] Percentage', unit: '%', ucum: '%' },
  bloodPressurePanel: {
    code: '85354-9',
    display: 'Blood pressure panel with all children optional',
    unit: 'mm[Hg]',
    ucum: 'mm[Hg]',
  },
  systolicBp: {
    code: '8480-6',
    display: 'Systolic blood pressure',
    unit: 'mm[Hg]',
    ucum: 'mm[Hg]',
  },
  diastolicBp: {
    code: '8462-4',
    display: 'Diastolic blood pressure',
    unit: 'mm[Hg]',
    ucum: 'mm[Hg]',
  },
} as const;

const UCUM_BY_UNIT_KEY: Record<string, string> = {
  kg: 'kg',
  g: 'g',
  mg: 'mg',
  cm: 'cm',
  m: 'm',
  mm: 'mm',
  '%': '%',
  'mmol/l': 'mmol/L',
  'mg/dl': 'mg/dL',
  'mg/l': 'mg/L',
  'g/dl': 'g/dL',
  'g/l': 'g/L',
  'u/l': 'U/L',
  'iu/l': 'IU/L',
  'miu/l': 'mIU/L',
  'uiu/ml': 'uIU/mL',
  'ng/ml': 'ng/mL',
  'ng/dl': 'ng/dL',
  'pg/ml': 'pg/mL',
  'ug/dl': 'ug/dL',
  'mcg/dl': 'ug/dL',
  'meq/l': 'mEq/L',
  'beats/minute': '/min',
  '/min': '/min',
  bpm: '/min',
  'kg/m2': 'kg/m2',
  'mm[hg]': 'mm[Hg]',
  mmhg: 'mm[Hg]',
  fl: 'fL',
  pg: 'pg',
  s: 's',
  ratio: '1',
  '1': '1',
  'ml/min/1.73 m2': 'mL/min/{1.73_m2}',
  'ml/min/1.73m2': 'mL/min/{1.73_m2}',
  'x10*12/l': '10*12/L',
  '10*12/l': '10*12/L',
  'm/ul': '10*12/L',
  'x10*9/l': '10*9/L',
  '10*9/l': '10*9/L',
  'k/ul': '10*9/L',
  'x10*3/ul': '10*3/uL',
  '10*3/ul': '10*3/uL',
  'x10*6/ul': '10*6/uL',
  '10*6/ul': '10*6/uL',
};

export function toUcumCode(unit?: string | null): string | null {
  if (!unit) return null;
  const key = unit.trim().toLowerCase().replace(/\s+/g, ' ');
  return UCUM_BY_UNIT_KEY[key] ?? null;
}

export function sanitizeFhirId(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[^A-Za-z0-9\-\.]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 64);
  return cleaned || 'vitalis-user';
}

function makeUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function buildObservation(
  id: string,
  subjectId: string,
  effectiveDateTime: string,
  spec: { code: string; display: string; unit: string; ucum: string },
  value: number
): FhirObservation {
  return {
    resourceType: 'Observation',
    id: sanitizeFhirId(id),
    status: 'final',
    category: [
      {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/observation-category',
            code: 'vital-signs',
            display: 'Vital Signs',
          },
        ],
      },
    ],
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: spec.code,
          display: spec.display,
        },
      ],
      text: spec.display,
    },
    subject: {
      reference: `Patient/${subjectId}`,
    },
    effectiveDateTime,
    valueQuantity: {
      value,
      unit: spec.unit,
      system: 'http://unitsofmeasure.org',
      code: spec.ucum,
    },
  };
}

function buildBloodPressureObservation(
  id: string,
  subjectId: string,
  effectiveDateTime: string,
  systolic?: number,
  diastolic?: number
): FhirObservation | null {
  const components: FhirObservationComponent[] = [];
  if (typeof systolic === 'number' && Number.isFinite(systolic) && systolic > 0) {
    components.push({
      code: {
        coding: [
          {
            system: 'http://loinc.org',
            code: LOINC_OBSERVATION_CODES.systolicBp.code,
            display: LOINC_OBSERVATION_CODES.systolicBp.display,
          },
        ],
        text: LOINC_OBSERVATION_CODES.systolicBp.display,
      },
      valueQuantity: {
        value: systolic,
        unit: LOINC_OBSERVATION_CODES.systolicBp.unit,
        system: 'http://unitsofmeasure.org',
        code: LOINC_OBSERVATION_CODES.systolicBp.ucum,
      },
    });
  }
  if (typeof diastolic === 'number' && Number.isFinite(diastolic) && diastolic > 0) {
    components.push({
      code: {
        coding: [
          {
            system: 'http://loinc.org',
            code: LOINC_OBSERVATION_CODES.diastolicBp.code,
            display: LOINC_OBSERVATION_CODES.diastolicBp.display,
          },
        ],
        text: LOINC_OBSERVATION_CODES.diastolicBp.display,
      },
      valueQuantity: {
        value: diastolic,
        unit: LOINC_OBSERVATION_CODES.diastolicBp.unit,
        system: 'http://unitsofmeasure.org',
        code: LOINC_OBSERVATION_CODES.diastolicBp.ucum,
      },
    });
  }
  if (components.length === 0) return null;

  return {
    resourceType: 'Observation',
    id: sanitizeFhirId(id),
    status: 'final',
    category: [
      {
        coding: [
          {
            system: 'http://terminology.hl7.org/CodeSystem/observation-category',
            code: 'vital-signs',
            display: 'Vital Signs',
          },
        ],
      },
    ],
    code: {
      coding: [
        {
          system: 'http://loinc.org',
          code: LOINC_OBSERVATION_CODES.bloodPressurePanel.code,
          display: LOINC_OBSERVATION_CODES.bloodPressurePanel.display,
        },
      ],
      text: 'Blood pressure panel',
    },
    subject: {
      reference: `Patient/${subjectId}`,
    },
    effectiveDateTime,
    component: components,
  };
}

export function measurementsToFhirBundle(
  measurements: BodyMeasurement[],
  subjectId = 'vitalis-user',
  labReports: LabReportRecord[] = [],
  regional?: RegionalBiometrics,
  regionalHistory?: RegionalBiometricsEntry[]
): FhirBundle {
  const safeSubjectId = sanitizeFhirId(subjectId);
  const entries: FhirBundle['entry'] = [];

  for (const m of measurements) {
    const pushObs = (
      suffix: string,
      spec: { code: string; display: string; unit: string; ucum: string },
      val: number
    ) => {
      const obsId = `${m.id}-${suffix}`;
      entries.push({
        fullUrl: `urn:uuid:${makeUuid()}`,
        resource: buildObservation(obsId, safeSubjectId, m.recordedAt, spec, val),
      });
    };

    pushObs('weight', LOINC_OBSERVATION_CODES.weight, m.weightKg);
    pushObs('height', LOINC_OBSERVATION_CODES.height, m.heightCm);
    pushObs('bmi', LOINC_OBSERVATION_CODES.bmi, m.bmi);
    if (typeof m.restingHrBpm === 'number') {
      pushObs('hr', LOINC_OBSERVATION_CODES.heartRate, m.restingHrBpm);
    }
    if (typeof m.waistCm === 'number') {
      pushObs('waist', LOINC_OBSERVATION_CODES.waist, m.waistCm);
    }
    if (typeof m.bodyFatPct === 'number') {
      pushObs('bodyfat', LOINC_OBSERVATION_CODES.bodyFat, m.bodyFatPct);
    }
  }

  // Export latest blood pressure panel (from regionalHistory if present, otherwise regional)
  const bpHistoryEntries = (regionalHistory ?? []).filter(
    (entry) =>
      (typeof entry.values.systolicBp === 'number' && Number.isFinite(entry.values.systolicBp) && entry.values.systolicBp > 0) ||
      (typeof entry.values.diastolicBp === 'number' && Number.isFinite(entry.values.diastolicBp) && entry.values.diastolicBp > 0)
  );
  if (bpHistoryEntries.length > 0) {
    const latestBp = [...bpHistoryEntries].sort((a, b) => {
      const ta = parseLocalDateMs(a.recordedAt);
      const tb = parseLocalDateMs(b.recordedAt);
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
      return b.recordedAt.localeCompare(a.recordedAt);
    })[0];
    const bpObs = buildBloodPressureObservation(
      `${latestBp.id}-bp`,
      safeSubjectId,
      latestBp.recordedAt,
      latestBp.values.systolicBp,
      latestBp.values.diastolicBp
    );
    if (bpObs) {
      entries.push({ fullUrl: `urn:uuid:${makeUuid()}`, resource: bpObs });
    }
  } else if (regional) {
    const bpObs = buildBloodPressureObservation(
      'regional-bp',
      safeSubjectId,
      regional.updatedAt || getLocalTodayIso(),
      regional.systolicBp,
      regional.diastolicBp
    );
    if (bpObs) {
      entries.push({ fullUrl: `urn:uuid:${makeUuid()}`, resource: bpObs });
    }
  }

  for (const report of labReports) {
    for (const marker of report.markers) {
      if (marker.value === null) continue;
      const obsId = sanitizeFhirId(marker.id);
      const interpCode =
        marker.flag === 'low'
          ? 'L'
          : marker.flag === 'high'
            ? 'H'
            : marker.flag === 'normal'
              ? 'N'
              : null;
      const interpDisplay =
        marker.flag === 'low'
          ? 'Low'
          : marker.flag === 'high'
            ? 'High'
            : marker.flag === 'normal'
              ? 'Normal'
              : null;

      const ucum = toUcumCode(marker.unit);
      const rawUnit = marker.unit?.trim();
      const valueQuantity: FhirObservation['valueQuantity'] = {
        value: marker.value,
        ...(rawUnit ? { unit: rawUnit } : {}),
        ...(ucum ? { system: 'http://unitsofmeasure.org', code: ucum } : {}),
      };

      const obs: FhirObservation = {
        resourceType: 'Observation',
        id: obsId,
        status: 'final',
        category: [
          {
            coding: [
              {
                system: 'http://terminology.hl7.org/CodeSystem/observation-category',
                code: 'laboratory',
                display: 'Laboratory',
              },
            ],
          },
        ],
        code: {
          coding: marker.loincCode
            ? [{ system: 'http://loinc.org', code: marker.loincCode, display: marker.name }]
            : [],
          text: marker.name,
        },
        subject: { reference: `Patient/${safeSubjectId}` },
        effectiveDateTime: marker.collectedAt,
        valueQuantity,
        ...(interpCode && interpDisplay
          ? {
              interpretation: [
                {
                  coding: [
                    {
                      system: 'http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation',
                      code: interpCode,
                      display: interpDisplay,
                    },
                  ],
                },
              ],
            }
          : {}),
        ...(marker.refLow !== undefined || marker.refHigh !== undefined || marker.refText
          ? {
              referenceRange: [
                {
                  ...(marker.refLow !== undefined
                    ? { low: { value: marker.refLow, ...(rawUnit ? { unit: rawUnit } : {}) } }
                    : {}),
                  ...(marker.refHigh !== undefined
                    ? { high: { value: marker.refHigh, ...(rawUnit ? { unit: rawUnit } : {}) } }
                    : {}),
                  ...(marker.refText ? { text: marker.refText } : {}),
                },
              ],
            }
          : {}),
      };

      entries.push({ fullUrl: `urn:uuid:${makeUuid()}`, resource: obs });
    }
  }

  return {
    resourceType: 'Bundle',
    id: `vitalis-fhir-${getLocalTodayIso()}`,
    type: 'collection',
    timestamp: new Date().toISOString(),
    entry: entries,
  };
}

export interface ParsedFhirMeasurement {
  recordedAt: string;
  weightKg: number;
  heightCm: number;
  restingHrBpm?: number;
  waistCm?: number;
  bodyFatPct?: number;
}

function extractLoincCoding(res: Record<string, unknown>): { code: string; display?: string } | null {
  const codeObj = res.code as
    | { coding?: Array<{ system?: string; code?: string; display?: string }>; text?: string }
    | undefined;
  const codings = Array.isArray(codeObj?.coding) ? codeObj.coding : [];
  for (const c of codings) {
    if (
      c &&
      typeof c.code === 'string' &&
      c.code.trim() &&
      typeof c.system === 'string' &&
      c.system.replace(/\/+$/, '').toLowerCase() === 'http://loinc.org'
    ) {
      return { code: c.code.trim(), display: c.display ?? codeObj?.text };
    }
  }
  // Fallback only if codings omit system
  for (const c of codings) {
    if (c && !c.system && typeof c.code === 'string' && c.code.trim()) {
      return { code: c.code.trim(), display: c.display ?? codeObj?.text };
    }
  }
  return null;
}

function isLabObservation(res: Record<string, unknown>): boolean {
  const categories = Array.isArray(res.category) ? res.category : [];
  for (const cat of categories) {
    const codings =
      cat && typeof cat === 'object' && Array.isArray((cat as { coding?: unknown }).coding)
        ? ((cat as { coding: Array<{ code?: string }> }).coding)
        : [];
    if (codings.some((c) => c?.code?.toLowerCase() === 'laboratory')) return true;
  }
  return false;
}

function parseLabFlagFromFhir(res: Record<string, unknown>): LabFlag {
  const interps = Array.isArray(res.interpretation) ? res.interpretation : [];
  for (const interp of interps) {
    const codings =
      interp && typeof interp === 'object' && Array.isArray((interp as { coding?: unknown }).coding)
        ? ((interp as { coding: Array<{ code?: string }> }).coding)
        : [];
    for (const c of codings) {
      const code = c?.code?.toUpperCase();
      if (code === 'L' || code === 'LL') return 'low';
      if (code === 'H' || code === 'HH') return 'high';
      if (code === 'N') return 'normal';
    }
  }
  return 'unknown';
}

export function parseFhirBundleJson(
  rawJson: string,
  fallbackHeightCm: number | null
): { items: ParsedFhirMeasurement[]; labReports?: LabReportRecord[]; error?: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { items: [], error: 'Invalid JSON syntax.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { items: [], error: 'Expected a FHIR R4 Bundle or Observation object.' };
  }

  const root = parsed as Record<string, unknown>;
  const rawResources: Record<string, unknown>[] = [];

  if (root.resourceType === 'Bundle' && Array.isArray(root.entry)) {
    for (const item of root.entry) {
      if (item && typeof item === 'object' && 'resource' in item) {
        const res = (item as { resource?: unknown }).resource;
        if (res && typeof res === 'object') rawResources.push(res as Record<string, unknown>);
      }
    }
  } else if (root.resourceType === 'Observation') {
    rawResources.push(root);
  } else {
    return { items: [], error: 'JSON must be a FHIR R4 Bundle or Observation resource.' };
  }

  const byDate = new Map<
    string,
    {
      weightKg?: number;
      heightCm?: number;
      restingHrBpm?: number;
      waistCm?: number;
      bodyFatPct?: number;
    }
  >();
  const labMarkersByDate = new Map<string, LabMarkerResult[]>();

  const localToday = getLocalTodayIso();

  for (const res of rawResources) {
    if (res.resourceType !== 'Observation') continue;
    const loincEntry = extractLoincCoding(res);
    const valObj = res.valueQuantity as { value?: unknown; unit?: string; code?: string } | undefined;
    const val = typeof valObj?.value === 'number' ? valObj.value : Number(valObj?.value);
    if (!Number.isFinite(val)) continue;

    const rawDate =
      typeof res.effectiveDateTime === 'string' && res.effectiveDateTime.length >= 10
        ? res.effectiveDateTime.slice(0, 10)
        : localToday;

    if (isLabObservation(res)) {
      const codeObj = res.code as { text?: string } | undefined;
      const name = loincEntry?.display || codeObj?.text || loincEntry?.code || 'Lab Observation';
      const refArr = Array.isArray(res.referenceRange) ? res.referenceRange : [];
      const ref = (refArr[0] && typeof refArr[0] === 'object'
        ? refArr[0]
        : null) as { low?: { value?: number }; high?: { value?: number }; text?: string } | null;
      const refLow = typeof ref?.low?.value === 'number' ? ref.low.value : undefined;
      const refHigh = typeof ref?.high?.value === 'number' ? ref.high.value : undefined;
      const unit = (valObj?.unit || valObj?.code || '').trim();
      const canonicalKey = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || makeUuid();

      const marker: LabMarkerResult = {
        id: typeof res.id === 'string' && res.id.trim() ? res.id.trim() : `lm_${makeUuid()}`,
        name,
        canonicalKey,
        category: 'other',
        value: val,
        unit,
        refLow,
        refHigh,
        refText: typeof ref?.text === 'string' ? ref.text : undefined,
        flag: parseLabFlagFromFhir(res),
        loincCode: loincEntry?.code,
        panelName: `FHIR Import (${rawDate})`,
        collectedAt: rawDate,
      };
      const list = labMarkersByDate.get(rawDate) ?? [];
      list.push(marker);
      labMarkersByDate.set(rawDate, list);
      continue;
    }

    if (val <= 0 || !loincEntry) continue;
    const loinc = loincEntry.code;
    const bucket = byDate.get(rawDate) || {};
    const unit = (valObj?.code || valObj?.unit || '').toLowerCase();

    if (loinc === '29463-7') {
      bucket.weightKg = unit.includes('lb') ? val / 2.20462262185 : val;
    } else if (loinc === '8302-2') {
      bucket.heightCm = unit === 'm' ? val * 100 : unit.includes('in') ? val * 2.54 : val;
    } else if (loinc === '8867-4') {
      bucket.restingHrBpm = Math.round(val);
    } else if (loinc === '8280-0') {
      bucket.waistCm = unit.includes('in') ? val * 2.54 : val;
    } else if (loinc === '41982-0') {
      bucket.bodyFatPct = Math.round(val * 10) / 10;
    }
    byDate.set(rawDate, bucket);
  }

  const items: ParsedFhirMeasurement[] = [];
  for (const [recordedAt, vals] of byDate.entries()) {
    const heightCm = vals.heightCm ?? fallbackHeightCm ?? undefined;
    if (vals.weightKg && heightCm && heightCm > 0) {
      calculateBmi(vals.weightKg, heightCm);
      items.push({
        recordedAt,
        weightKg: Math.round(vals.weightKg * 100) / 100,
        heightCm: Math.round(heightCm * 10) / 10,
        restingHrBpm: vals.restingHrBpm,
        waistCm: vals.waistCm ? Math.round(vals.waistCm * 10) / 10 : undefined,
        bodyFatPct: vals.bodyFatPct,
      });
    }
  }

  const labReports: LabReportRecord[] = [];
  for (const [collectedAt, markers] of labMarkersByDate.entries()) {
    labReports.push({
      id: `lr_${makeUuid()}`,
      panelName: `FHIR Import (${collectedAt})`,
      collectedAt,
      sourceFileName: `fhir-import-${collectedAt}.json`,
      importedAt: new Date().toISOString(),
      markers,
    });
  }

  if (items.length === 0 && labReports.length === 0) {
    return {
      items: [],
      error:
        'No complete weight (29463-7) + height (8302-2) observations or laboratory results found. Log or include height to import.',
    };
  }

  return labReports.length > 0 ? { items, labReports } : { items };
}
