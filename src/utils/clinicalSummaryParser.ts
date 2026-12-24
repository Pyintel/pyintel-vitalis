import type { LabCategory, LabMarkerResult, LabReportRecord } from '../types/health.ts';

export interface ParsedDemographics {
  birthDate?: string; // YYYY-MM-DD
  ageYears?: number;
  biologicalSex?: 'male' | 'female';
  heightCm?: number;
}

export interface ParsedVitalMeasurement {
  recordedAt: string; // YYYY-MM-DD
  weightKg: number;
  heightCm: number;
  restingHrBpm?: number;
  notes?: string;
}

export interface ParsedBpEntry {
  recordedAt: string; // YYYY-MM-DD
  systolicBp: number;
  diastolicBp: number;
  source: string;
}

export interface ParsedClinicalSummary {
  isClinicalSummary: boolean;
  sourceFileName: string;
  demographics: ParsedDemographics;
  measurements: ParsedVitalMeasurement[];
  bpEntries: ParsedBpEntry[];
  labReport: LabReportRecord | null;
}

const MONTH_MAP: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

interface KnownMarkerSpec {
  canonicalKey: string;
  displayName: string;
  category: LabCategory;
  loincCode?: string;
  match: RegExp;
}

const KNOWN_MARKERS: KnownMarkerSpec[] = [
  { canonicalKey: 'vitamin_d', displayName: 'Vitamin D, 25-Hydroxy', category: 'vitamins_iron', loincCode: '1989-3', match: /vitamin d[,\s]*25[\s-]*hydroxy/i },
  { canonicalKey: 'egfr', displayName: 'eGFR', category: 'metabolic', loincCode: '98979-8', match: /^egfr$/i },
  { canonicalKey: 'ast', displayName: 'AST (Aspartate Aminotransferase)', category: 'metabolic', loincCode: '1920-8', match: /aspartate\s*aminotransf/i },
  { canonicalKey: 'alt', displayName: 'ALT (Alanine Aminotransferase)', category: 'metabolic', loincCode: '1742-6', match: /alanine\s*aminotransf/i },
  { canonicalKey: 'alk_phos', displayName: 'Alkaline Phosphatase', category: 'metabolic', loincCode: '6768-6', match: /alkaline\s*phosphatase/i },
  { canonicalKey: 'bilirubin_total', displayName: 'Bilirubin Total', category: 'metabolic', loincCode: '1975-2', match: /bilirubin\s*total/i },
  { canonicalKey: 'ag_ratio', displayName: 'Albumin/Globulin Ratio', category: 'metabolic', loincCode: '1759-0', match: /albumin\/glo/i },
  { canonicalKey: 'globulin', displayName: 'Globulin', category: 'metabolic', loincCode: '10834-0', match: /^globulin$/i },
  { canonicalKey: 'albumin', displayName: 'Albumin', category: 'metabolic', loincCode: '1751-7', match: /^albumin$/i },
  { canonicalKey: 'protein_total', displayName: 'Protein Total', category: 'metabolic', loincCode: '2885-2', match: /protein\s*total/i },
  { canonicalKey: 'calcium', displayName: 'Calcium', category: 'metabolic', loincCode: '17861-6', match: /^calcium$/i },
  { canonicalKey: 'creatinine', displayName: 'Creatinine', category: 'metabolic', loincCode: '2160-0', match: /^creatinine$/i },
  { canonicalKey: 'bun', displayName: 'Blood Urea Nitrogen (BUN)', category: 'metabolic', loincCode: '3094-0', match: /blood\s*urea\s*nitrogen/i },
  { canonicalKey: 'glucose', displayName: 'Glucose', category: 'metabolic', loincCode: '2345-7', match: /^glucose$/i },
  { canonicalKey: 'anion_gap', displayName: 'Anion Gap', category: 'metabolic', loincCode: '33037-3', match: /anion\s*gap/i },
  { canonicalKey: 'co2', displayName: 'Carbon Dioxide (CO2)', category: 'metabolic', loincCode: '2028-9', match: /bicarbonate|carbon\s*dioxide|\bco2\b/i },
  { canonicalKey: 'chloride', displayName: 'Chloride', category: 'metabolic', loincCode: '2075-0', match: /^chloride$/i },
  { canonicalKey: 'potassium', displayName: 'Potassium', category: 'metabolic', loincCode: '2823-3', match: /^potassium$/i },
  { canonicalKey: 'sodium', displayName: 'Sodium', category: 'metabolic', loincCode: '2951-2', match: /^sodium$/i },
  { canonicalKey: 'chol_hdl_ratio', displayName: 'Chol/HDL Ratio', category: 'lipids', loincCode: '9830-1', match: /chol\/hdl\s*ratio/i },
  { canonicalKey: 'non_hdl', displayName: 'Non-HDL Cholesterol', category: 'lipids', loincCode: '43396-1', match: /non-hdl\s*cholesterol/i },
  { canonicalKey: 'triglycerides', displayName: 'Triglyceride', category: 'lipids', loincCode: '2571-8', match: /triglyceride/i },
  { canonicalKey: 'ldl', displayName: 'LDL Cholesterol', category: 'lipids', loincCode: '13457-7', match: /ldl\s*cholesterol/i },
  { canonicalKey: 'hdl', displayName: 'HDL Cholesterol', category: 'lipids', loincCode: '2085-9', match: /hdl\s*cholesterol/i },
  { canonicalKey: 'chol_total', displayName: 'Cholesterol Total', category: 'lipids', loincCode: '2093-3', match: /cholesterol\s*total/i },
  { canonicalKey: 'nrbc', displayName: 'Nucleated RBC %', category: 'cbc', loincCode: '58413-6', match: /nucleated\s*red\s*blood/i },
  { canonicalKey: 'imm_gran_abs', displayName: 'Immature Granulocyte Absolute', category: 'cbc', loincCode: '53115-2', match: /immature\s*granulocyte.*absolute/i },
  { canonicalKey: 'imm_gran_pct', displayName: 'Immature Granulocyte %', category: 'cbc', loincCode: '38518-7', match: /immature\s*granulocyte/i },
  { canonicalKey: 'basophil_abs', displayName: 'Basophil Absolute', category: 'cbc', loincCode: '704-7', match: /basophil.*absolute/i },
  { canonicalKey: 'eosinophil_abs', displayName: 'Eosinophil Absolute', category: 'cbc', loincCode: '711-2', match: /eosinophil.*absolute/i },
  { canonicalKey: 'monocyte_abs', displayName: 'Monocyte Absolute', category: 'cbc', loincCode: '742-7', match: /monocyte.*absolute/i },
  { canonicalKey: 'lymphocyte_abs', displayName: 'Lymphocyte Absolute', category: 'cbc', loincCode: '731-0', match: /lymphocyte.*absolute/i },
  { canonicalKey: 'neutrophil_abs', displayName: 'Neutrophil Absolute', category: 'cbc', loincCode: '751-8', match: /neutrophil.*absolute/i },
  { canonicalKey: 'mpv', displayName: 'Mean Platelet Volume (MPV)', category: 'cbc', loincCode: '32623-1', match: /mean\s*platelet\s*volume/i },
  { canonicalKey: 'platelets', displayName: 'Platelet', category: 'cbc', loincCode: '777-3', match: /^platelets?$/i },
  { canonicalKey: 'rdw', displayName: 'RDW', category: 'cbc', loincCode: '788-0', match: /red\s*cell\s*distribution\s*width/i },
  { canonicalKey: 'mchc', displayName: 'MCHC', category: 'cbc', loincCode: '786-4', match: /mean\s*cell\s*hemoglobin\s*concentrat/i },
  { canonicalKey: 'mch', displayName: 'Mean Cell Hemoglobin (MCH)', category: 'cbc', loincCode: '785-6', match: /mean\s*cell\s*hemoglobin/i },
  { canonicalKey: 'mcv', displayName: 'Mean Cell Volume (MCV)', category: 'cbc', loincCode: '787-2', match: /mean\s*cell\s*volume/i },
  { canonicalKey: 'hematocrit', displayName: 'Hematocrit', category: 'cbc', loincCode: '4544-3', match: /^hematocrit$/i },
  { canonicalKey: 'hemoglobin', displayName: 'Hemoglobin', category: 'cbc', loincCode: '718-7', match: /^hemoglobin$/i },
  { canonicalKey: 'rbc', displayName: 'Red Blood Cell', category: 'cbc', loincCode: '789-8', match: /red\s*blood\s*cell/i },
  { canonicalKey: 'wbc', displayName: 'White Blood Cell', category: 'cbc', loincCode: '6690-2', match: /white\s*blood\s*cell/i },
  { canonicalKey: 'ferritin', displayName: 'Ferritin', category: 'vitamins_iron', loincCode: '2276-4', match: /^ferritin$/i },
  { canonicalKey: 'tsh', displayName: 'TSH', category: 'thyroid', loincCode: '3016-3', match: /\btsh\b/i },
  { canonicalKey: 'hba1c', displayName: 'Hemoglobin A1c', category: 'metabolic', loincCode: '4548-4', match: /hemoglobin\s*a1c|\bhba1c\b/i },
  { canonicalKey: 'insulin', displayName: 'Fasting Insulin', category: 'metabolic', loincCode: '20448-7', match: /^insulin/i },
];

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
}

function makeId(prefix: string, seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(36)}`;
}

function normalizeDob(raw: string): string | undefined {
  const s = raw.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const dmy = /^(\d{1,2})[-/\s]([A-Za-z]+)[-/\s](\d{4})$/.exec(s);
  if (dmy) {
    const m = MONTH_MAP[dmy[2].toLowerCase()];
    if (m) return `${dmy[3]}-${m}-${dmy[1].padStart(2, '0')}`;
  }

  const mdyWord = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (mdyWord) {
    const m = MONTH_MAP[mdyWord[1].toLowerCase()];
    if (m) return `${mdyWord[3]}-${m}-${mdyWord[2].padStart(2, '0')}`;
  }

  const mdySlash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (mdySlash) {
    return `${mdySlash[3]}-${mdySlash[1].padStart(2, '0')}-${mdySlash[2].padStart(2, '0')}`;
  }
  return undefined;
}

function computeAgeYears(birthDateIso: string, refDate = new Date()): number | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDateIso);
  if (!match) return undefined;
  const by = Number(match[1]);
  const bm = Number(match[2]);
  const bd = Number(match[3]);
  let age = refDate.getFullYear() - by;
  const currM = refDate.getMonth() + 1;
  const currD = refDate.getDate();
  if (currM < bm || (currM === bm && currD < bd)) {
    age -= 1;
  }
  return age >= 1 && age <= 120 ? age : undefined;
}

function extractSection(text: string, startHeadingRe: RegExp, endHeadingRe: RegExp): string {
  const lines = text.split(/\r?\n/);
  let startIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (startHeadingRe.test(lines[i].trim())) {
      startIdx = i + 1;
      break;
    }
  }
  if (startIdx < 0) return '';
  const out: string[] = [];
  for (let i = startIdx; i < lines.length; i += 1) {
    if (endHeadingRe.test(lines[i].trim())) break;
    out.push(lines[i]);
  }
  return out.join('\n');
}

function parseDemographics(text: string): ParsedDemographics {
  const out: ParsedDemographics = {};

  const dobPatterns = [
    /Date of Birth:\s*([A-Za-z0-9,/\-\s]+?)(?:\r?\n|$)/i,
    /([A-Za-z]+\s+\d{1,2},\s+\d{4})\s*\r?\n\s*Date of Birth/i,
    /(\d{1,2}-[A-Za-z]{3,9}-\d{4})/,
  ];
  for (const re of dobPatterns) {
    const m = re.exec(text);
    if (m) {
      const iso = normalizeDob(m[1]);
      if (iso) {
        out.birthDate = iso;
        out.ageYears = computeAgeYears(iso);
        break;
      }
    }
  }

  const sexMatch =
    /(?:^|\n)\s*Sex:\s*(Male|Female)\b/i.exec(text) ||
    /(?:^|\n)\s*Gender Identity:\s*(Male|Female)\b/i.exec(text) ||
    /(Male|Female)\s*\r?\n\s*Sex\b/i.exec(text);
  if (sexMatch) {
    out.biologicalSex = sexMatch[1].toLowerCase() === 'female' ? 'female' : 'male';
  }

  return out;
}

function parseVitalSigns(section: string): {
  measurements: ParsedVitalMeasurement[];
  bpEntries: ParsedBpEntry[];
  latestHeightCm?: number;
} {
  if (!section.trim()) {
    return { measurements: [], bpEntries: [] };
  }

  const byDate = new Map<
    string,
    {
      weightKg?: number;
      heightCm?: number;
      pulse?: number;
      systolicBp?: number;
      diastolicBp?: number;
    }
  >();

  const ensure = (date: string) => {
    let row = byDate.get(date);
    if (!row) {
      row = {};
      byDate.set(date, row);
    }
    return row;
  };

  // Match lines like:
  //   Pulse 2026-12-16 90 /min ...
  //   Systolic BP 2026-12-16 140 mm[Hg] ...
  //   Diastolic BP 2026-12-16 80 mm[Hg] ...
  //   Height 2026-12-16 175.26 cm ...
  //   Weight 2026-12-16 98.97 kg ...
  const rowRe =
    /(Pulse|Systolic BP|Diastolic BP|Height|Weight)\s+(\d{4}-\d{2}-\d{2})\s+(\d+(?:\.\d+)?)\s*(kg|lbs?|lb|cm|in|\/min|bpm|mm\[?Hg\]?)/gi;

  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(section)) !== null) {
    const label = m[1].toLowerCase();
    const date = m[2];
    const value = Number(m[3]);
    const unit = m[4].toLowerCase();
    if (!Number.isFinite(value) || value <= 0) continue;

    const bucket = ensure(date);
    if (label === 'pulse' && value >= 25 && value <= 240) {
      bucket.pulse = Math.round(value);
    } else if (label === 'systolic bp' && value >= 50 && value <= 300) {
      bucket.systolicBp = Math.round(value);
    } else if (label === 'diastolic bp' && value >= 30 && value <= 200) {
      bucket.diastolicBp = Math.round(value);
    } else if (label === 'height') {
      const cm = unit === 'in' ? value * 2.54 : value;
      if (cm >= 60 && cm <= 260) bucket.heightCm = Math.round(cm * 100) / 100;
    } else if (label === 'weight') {
      const kg = unit.startsWith('lb') ? value * 0.45359237 : value;
      if (kg >= 10 && kg <= 400) bucket.weightKg = Math.round(kg * 100) / 100;
    }
  }

  const datesAsc = Array.from(byDate.keys()).sort();
  let latestHeightCm: number | undefined;
  for (let i = datesAsc.length - 1; i >= 0; i -= 1) {
    const h = byDate.get(datesAsc[i])?.heightCm;
    if (h !== undefined) {
      latestHeightCm = h;
      break;
    }
  }

  const measurements: ParsedVitalMeasurement[] = [];
  const bpEntries: ParsedBpEntry[] = [];

  for (const date of datesAsc) {
    const b = byDate.get(date)!;
    const h = b.heightCm ?? latestHeightCm;
    if (b.weightKg !== undefined && h !== undefined) {
      measurements.push({
        recordedAt: date,
        weightKg: b.weightKg,
        heightCm: h,
        ...(b.pulse !== undefined ? { restingHrBpm: b.pulse } : {}),
        notes: 'Imported from Clinical Summary',
      });
    }
    if (b.systolicBp !== undefined && b.diastolicBp !== undefined) {
      bpEntries.push({
        recordedAt: date,
        systolicBp: b.systolicBp,
        diastolicBp: b.diastolicBp,
        source: 'Clinical Summary Import',
      });
    }
  }

  return { measurements, bpEntries, latestHeightCm };
}

function matchMarkerSpec(rawName: string): KnownMarkerSpec | null {
  const cleaned = rawName.replace(/\s+/g, ' ').trim();
  for (const spec of KNOWN_MARKERS) {
    if (spec.match.test(cleaned)) return spec;
  }
  return null;
}

function parseResultsSection(
  section: string,
  sourceFileName: string
): LabReportRecord | null {
  if (!section.trim()) return null;

  // Match CCD Results table rows:
  //   <Marker Name (may wrap slightly)> <Value> <Unit?> <YYYY-MM-DD> Final ...
  // Example: "Vitamin D, 25 Hydroxy 11 ng/mL 2025-12-21 Final Beaumont Laboratory"
  const lines = section
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const markers: LabMarkerResult[] = [];
  const seenKeys = new Set<string>();
  let collectedAt = '';
  let labName: string | undefined;

  const rowDateRe = /^(.*?)\s+(-?\d+(?:\.\d+)?)\s+([A-Za-z0-9/*%^]+)?\s*(\d{4}-\d{2}-\d{2})\s+(Final|Preliminary|Corrected)\b(.*)$/i;

  for (let i = 0; i < lines.length; i += 1) {
    const m = rowDateRe.exec(lines[i]);
    if (!m) continue;

    let rawName = m[1].trim();
    const val = Number(m[2]);
    const unit = (m[3] ?? '').trim();
    const date = m[4];
    const tail = m[6].trim();

    if (!Number.isFinite(val)) continue;
    // If name wrapped to the previous line (common in Veradigm PDFs), peek backwards up to 2 short lines
    if (
      !matchMarkerSpec(rawName) &&
      i > 0 &&
      lines[i - 1].length <= 36 &&
      !/\d{4}-\d{2}-\d{2}|Final|Laboratory|Associates|Mile Road|^\(same/i.test(lines[i - 1])
    ) {
      const joined = `${lines[i - 1]} ${rawName}`;
      if (matchMarkerSpec(joined)) {
        rawName = joined;
      } else if (
        i > 1 &&
        lines[i - 2].length <= 36 &&
        !/\d{4}-\d{2}-\d{2}|Final|Laboratory|Associates|Mile Road|^\(same/i.test(lines[i - 2])
      ) {
        const joined2 = `${lines[i - 2]} ${lines[i - 1]} ${rawName}`;
        if (matchMarkerSpec(joined2)) rawName = joined2;
      }
    }

    // Handle split word like "Aspartate Aminotransfe" + value + next line "rase (AST)"
    const spec = matchMarkerSpec(rawName);
    const canonicalKey = spec ? spec.canonicalKey : slugify(rawName);
    if (!canonicalKey) continue;
    const dedupeKey = `${canonicalKey}__${date}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);

    if (!collectedAt || date > collectedAt) collectedAt = date;
    if (!labName && tail && /lab/i.test(tail)) {
      labName = tail.split(/\d{3,}/)[0].trim();
    }

    markers.push({
      id: makeId('labm', `${sourceFileName}:${date}:${canonicalKey}`),
      name: spec ? spec.displayName : rawName,
      canonicalKey,
      category: spec ? spec.category : 'other',
      value: val,
      unit,
      flag: 'unknown',
      ...(spec?.loincCode ? { loincCode: spec.loincCode } : {}),
      panelName: 'Clinical Summary Labs',
      collectedAt: date,
    });
  }

  if (markers.length === 0) return null;

  return {
    id: makeId('labr', `${sourceFileName}:${collectedAt}:${markers.length}`),
    panelName: 'Clinical Summary Labs',
    collectedAt: collectedAt || new Date().toISOString().slice(0, 10),
    sourceFileName,
    ...(labName ? { labName } : {}),
    status: 'Final',
    importedAt: new Date().toISOString(),
    markers,
  };
}

/**
 * Parses a FollowMyHealth / Veradigm CCD Clinical Summary PDF/TXT into
 * demographics, longitudinal weight/HR measurements, blood pressure history, and lab markers.
 * Runs 100% client-side; no personal data leaves the device.
 */
export function parseClinicalSummaryText(
  text: string,
  sourceFileName = 'clinical-summary.pdf'
): ParsedClinicalSummary {
  const isClinicalSummary =
    /FollowMyHealth|Veradigm|PHR Ambulatory Summary/i.test(text) ||
    (/Vital Signs/i.test(text) && /Systolic BP/i.test(text) && /Diastolic BP/i.test(text));

  if (!isClinicalSummary) {
    return {
      isClinicalSummary: false,
      sourceFileName,
      demographics: {},
      measurements: [],
      bpEntries: [],
      labReport: null,
    };
  }

  const demographics = extractDemographicsSafe(text);
  const vitalsSection = extractSection(
    text,
    /^Vital Signs$/i,
    /^(Goals|Health Concerns|Health Care Providers|Document Details|Patient Contacts)$/i
  );
  const resultsSection = extractSection(
    text,
    /^Results$/i,
    /^(Social History|Vital Signs|Goals|Health Concerns)$/i
  );

  const { measurements, bpEntries, latestHeightCm } = parseVitalSigns(vitalsSection);
  if (latestHeightCm !== undefined) {
    demographics.heightCm = latestHeightCm;
  }

  const labReport = parseResultsSection(resultsSection, sourceFileName);

  return {
    isClinicalSummary: true,
    sourceFileName,
    demographics,
    measurements,
    bpEntries,
    labReport,
  };
}

function extractDemographicsSafe(text: string): ParsedDemographics {
  return parseDemographics(text);
}
