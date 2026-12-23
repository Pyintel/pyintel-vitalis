import type { LabCategory, LabFlag, LabMarkerResult, LabReportRecord } from '../types/health.ts';

interface AnalyteSpec {
  canonicalKey: string;
  displayName: string;
  category: LabCategory;
  loincCode?: string;
  aliases: string[];
}

const ANALYTE_CATALOG: AnalyteSpec[] = [
  // Comprehensive Metabolic Panel (CMP)
  { canonicalKey: 'sodium', displayName: 'Sodium', category: 'metabolic', loincCode: '2951-2', aliases: ['sodium', 'na'] },
  { canonicalKey: 'potassium', displayName: 'Potassium', category: 'metabolic', loincCode: '2823-3', aliases: ['potassium', 'k'] },
  { canonicalKey: 'chloride', displayName: 'Chloride', category: 'metabolic', loincCode: '2075-0', aliases: ['chloride', 'cl'] },
  { canonicalKey: 'co2', displayName: 'Carbon Dioxide (CO2)', category: 'metabolic', loincCode: '2028-9', aliases: ['carbon dioxide', 'co2', 'bicarbonate'] },
  { canonicalKey: 'anion_gap', displayName: 'Anion Gap', category: 'metabolic', loincCode: '33037-3', aliases: ['anion gap'] },
  { canonicalKey: 'glucose', displayName: 'Glucose', category: 'metabolic', loincCode: '2345-7', aliases: ['glucose', 'blood glucose', 'fasting glucose'] },
  { canonicalKey: 'bun', displayName: 'Blood Urea Nitrogen (BUN)', category: 'metabolic', loincCode: '3094-0', aliases: ['blood urea nitrogen (bun)', 'blood urea nitrogen', 'bun'] },
  { canonicalKey: 'creatinine', displayName: 'Creatinine', category: 'metabolic', loincCode: '2160-0', aliases: ['creatinine', 'serum creatinine'] },
  { canonicalKey: 'egfr', displayName: 'eGFR', category: 'metabolic', loincCode: '98979-8', aliases: ['egfr', 'estimated gfr', 'glomerular filtration rate'] },
  { canonicalKey: 'calcium', displayName: 'Calcium', category: 'metabolic', loincCode: '17861-6', aliases: ['calcium', 'total calcium'] },
  { canonicalKey: 'protein_total', displayName: 'Protein Total', category: 'metabolic', loincCode: '2885-2', aliases: ['protein total', 'total protein'] },
  { canonicalKey: 'albumin', displayName: 'Albumin', category: 'metabolic', loincCode: '1751-7', aliases: ['albumin'] },
  { canonicalKey: 'globulin', displayName: 'Globulin', category: 'metabolic', loincCode: '10834-0', aliases: ['globulin', 'total globulin'] },
  { canonicalKey: 'ag_ratio', displayName: 'Albumin/Globulin Ratio', category: 'metabolic', loincCode: '1759-0', aliases: ['albumin/globulin ratio', 'a/g ratio'] },
  { canonicalKey: 'bilirubin_total', displayName: 'Bilirubin Total', category: 'metabolic', loincCode: '1975-2', aliases: ['bilirubin total', 'total bilirubin'] },
  { canonicalKey: 'alk_phos', displayName: 'Alkaline Phosphatase', category: 'metabolic', loincCode: '6768-6', aliases: ['alkaline phosphatase', 'alp'] },
  { canonicalKey: 'alt', displayName: 'ALT (Alanine Aminotransferase)', category: 'metabolic', loincCode: '1742-6', aliases: ['alanine aminotransferase (alt)', 'alanine aminotransferase', 'alt', 'sgpt'] },
  { canonicalKey: 'ast', displayName: 'AST (Aspartate Aminotransferase)', category: 'metabolic', loincCode: '1920-8', aliases: ['aspartate aminotransferase (ast)', 'aspartate aminotransferase', 'ast', 'sgot'] },
  { canonicalKey: 'hba1c', displayName: 'Hemoglobin A1c', category: 'metabolic', loincCode: '4548-4', aliases: ['hemoglobin a1c', 'hba1c', 'a1c'] },
  { canonicalKey: 'insulin', displayName: 'Fasting Insulin', category: 'metabolic', loincCode: '20448-7', aliases: ['insulin', 'fasting insulin'] },

  // Lipid Panel
  { canonicalKey: 'chol_total', displayName: 'Cholesterol Total', category: 'lipids', loincCode: '2093-3', aliases: ['cholesterol total', 'total cholesterol'] },
  { canonicalKey: 'hdl', displayName: 'HDL Cholesterol', category: 'lipids', loincCode: '2085-9', aliases: ['hdl cholesterol', 'hdl'] },
  { canonicalKey: 'ldl', displayName: 'LDL Cholesterol', category: 'lipids', loincCode: '13457-7', aliases: ['ldl cholesterol, calculated', 'ldl cholesterol', 'ldl'] },
  { canonicalKey: 'triglycerides', displayName: 'Triglyceride', category: 'lipids', loincCode: '2571-8', aliases: ['triglyceride', 'triglycerides'] },
  { canonicalKey: 'non_hdl', displayName: 'Non-HDL Cholesterol', category: 'lipids', loincCode: '43396-1', aliases: ['non-hdl cholesterol, calculated', 'non-hdl cholesterol', 'non hdl cholesterol'] },
  { canonicalKey: 'chol_hdl_ratio', displayName: 'Chol/HDL Ratio', category: 'lipids', loincCode: '9830-1', aliases: ['chol/hdl ratio', 'cholesterol/hdl ratio'] },
  { canonicalKey: 'apob', displayName: 'ApoB', category: 'lipids', loincCode: '1884-6', aliases: ['apolipoprotein b', 'apob'] },

  // CBC with Differential
  { canonicalKey: 'wbc', displayName: 'White Blood Cell', category: 'cbc', loincCode: '6690-2', aliases: ['white blood cell', 'wbc', 'leukocytes'] },
  { canonicalKey: 'rbc', displayName: 'Red Blood Cell', category: 'cbc', loincCode: '789-8', aliases: ['red blood cell', 'rbc', 'erythrocytes'] },
  { canonicalKey: 'hemoglobin', displayName: 'Hemoglobin', category: 'cbc', loincCode: '718-7', aliases: ['hemoglobin', 'hgb', 'hb'] },
  { canonicalKey: 'hematocrit', displayName: 'Hematocrit', category: 'cbc', loincCode: '4544-3', aliases: ['hematocrit', 'hct'] },
  { canonicalKey: 'mcv', displayName: 'Mean Cell Volume (MCV)', category: 'cbc', loincCode: '787-2', aliases: ['mean cell volume', 'mean corpuscular volume', 'mcv'] },
  { canonicalKey: 'mch', displayName: 'Mean Cell Hemoglobin (MCH)', category: 'cbc', loincCode: '785-6', aliases: ['mean cell hemoglobin', 'mean corpuscular hemoglobin', 'mch'] },
  { canonicalKey: 'mchc', displayName: 'MCHC', category: 'cbc', loincCode: '786-4', aliases: ['mean cell hemoglobin concentration', 'mean corpuscular hemoglobin concentration', 'mchc'] },
  { canonicalKey: 'rdw', displayName: 'RDW', category: 'cbc', loincCode: '788-0', aliases: ['red cell distribution width', 'rdw'] },
  { canonicalKey: 'platelets', displayName: 'Platelet', category: 'cbc', loincCode: '777-3', aliases: ['platelet', 'platelets', 'plt'] },
  { canonicalKey: 'mpv', displayName: 'Mean Platelet Volume (MPV)', category: 'cbc', loincCode: '32623-1', aliases: ['mean platelet volume', 'mpv'] },
  { canonicalKey: 'neutrophil_abs', displayName: 'Neutrophil Absolute', category: 'cbc', loincCode: '751-8', aliases: ['neutrophil automated absolute', 'neutrophils absolute', 'neutrophil absolute', 'anc'] },
  { canonicalKey: 'lymphocyte_abs', displayName: 'Lymphocyte Absolute', category: 'cbc', loincCode: '731-0', aliases: ['lymphocyte automated absolute', 'lymphocytes absolute', 'lymphocyte absolute'] },
  { canonicalKey: 'monocyte_abs', displayName: 'Monocyte Absolute', category: 'cbc', loincCode: '742-7', aliases: ['monocyte automated absolute', 'monocytes absolute', 'monocyte absolute'] },
  { canonicalKey: 'eosinophil_abs', displayName: 'Eosinophil Absolute', category: 'cbc', loincCode: '711-2', aliases: ['eosinophil automated absolute', 'eosinophils absolute', 'eosinophil absolute'] },
  { canonicalKey: 'basophil_abs', displayName: 'Basophil Absolute', category: 'cbc', loincCode: '704-7', aliases: ['basophil automated absolute', 'basophils absolute', 'basophil absolute'] },
  { canonicalKey: 'imm_gran_abs', displayName: 'Immature Granulocyte Absolute', category: 'cbc', loincCode: '53115-2', aliases: ['immature granulocyte automated absolute', 'immature granulocyte absolute'] },
  { canonicalKey: 'imm_gran_pct', displayName: 'Immature Granulocyte %', category: 'cbc', loincCode: '38518-7', aliases: ['immature granulocyte automated', 'immature granulocyte %'] },
  { canonicalKey: 'nrbc', displayName: 'Nucleated RBC %', category: 'cbc', loincCode: '58413-6', aliases: ['nucleated red blood cells automated', 'nucleated red blood cells', 'nrbc'] },

  // Vitamins, Iron & Inflammation
  { canonicalKey: 'vitamin_d', displayName: 'Vitamin D, 25-Hydroxy', category: 'vitamins_iron', loincCode: '1989-3', aliases: ['vitamin d, 25 hydroxy', 'vitamin d 25 hydroxy', '25-hydroxy vitamin d', 'vitamin d'] },
  { canonicalKey: 'ferritin', displayName: 'Ferritin', category: 'vitamins_iron', loincCode: '2276-4', aliases: ['ferritin'] },
  { canonicalKey: 'iron', displayName: 'Iron', category: 'vitamins_iron', loincCode: '2498-4', aliases: ['iron', 'serum iron'] },
  { canonicalKey: 'tibc', displayName: 'TIBC', category: 'vitamins_iron', loincCode: '2500-7', aliases: ['tibc', 'total iron binding capacity'] },
  { canonicalKey: 'vitamin_b12', displayName: 'Vitamin B12', category: 'vitamins_iron', loincCode: '2132-9', aliases: ['vitamin b12', 'b12'] },
  { canonicalKey: 'folate', displayName: 'Folate', category: 'vitamins_iron', loincCode: '2284-8', aliases: ['folate', 'folic acid'] },
  { canonicalKey: 'crp', displayName: 'CRP', category: 'vitamins_iron', loincCode: '1988-5', aliases: ['c-reactive protein', 'hs-crp', 'crp'] },

  // Thyroid
  { canonicalKey: 'tsh', displayName: 'TSH', category: 'thyroid', loincCode: '3016-3', aliases: ['thyroid stimulating hormone', 'tsh', 'tsh reflex'] },
  { canonicalKey: 'free_t4', displayName: 'Free T4', category: 'thyroid', loincCode: '3024-7', aliases: ['free t4', 'free thyroxine', 't4 free'] },
  { canonicalKey: 'free_t3', displayName: 'Free T3', category: 'thyroid', loincCode: '3051-0', aliases: ['free t3', 't3 free'] },

  // Hormones
  { canonicalKey: 'testosterone_total', displayName: 'Testosterone Total', category: 'other', loincCode: '2986-8', aliases: ['testosterone total', 'total testosterone', 'testosterone'] },
];

const ALIAS_LOOKUP = new Map<string, AnalyteSpec>();
for (const spec of ANALYTE_CATALOG) {
  for (const alias of spec.aliases) {
    ALIAS_LOOKUP.set(alias.toLowerCase(), spec);
  }
}

const MONTH_MAP: Record<string, string> = {
  jan: '01', january: '01',
  feb: '02', february: '02',
  mar: '03', march: '03',
  apr: '04', april: '04',
  may: '05',
  jun: '06', june: '06',
  jul: '07', july: '07',
  aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  oct: '10', october: '10',
  nov: '11', november: '11',
  dec: '12', december: '12',
};

function makeLocalId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function getLocalTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function normalizeLabDate(raw: string): string | null {
  const cleaned = raw.trim();
  // Dec 21, 2025 or December 21 2025
  const wordMatch = /^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/.exec(cleaned);
  if (wordMatch) {
    const mm = MONTH_MAP[wordMatch[1].toLowerCase()];
    if (mm) return `${wordMatch[3]}-${mm}-${wordMatch[2].padStart(2, '0')}`;
  }
  // 2025-12-21
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(cleaned);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  // 12/21/2025
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(cleaned);
  if (slashMatch) {
    return `${slashMatch[3]}-${slashMatch[1].padStart(2, '0')}-${slashMatch[2].padStart(2, '0')}`;
  }
  return null;
}

function normalizeNameKey(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[*:]+$/g, '')
    .trim();
}

export function lookupAnalyteSpec(rawName: string): AnalyteSpec | null {
  const norm = normalizeNameKey(rawName);
  if (ALIAS_LOOKUP.has(norm)) return ALIAS_LOOKUP.get(norm)!;
  const noParens = norm.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (ALIAS_LOOKUP.has(noParens)) return ALIAS_LOOKUP.get(noParens)!;
  return null;
}

interface ParsedRange {
  refLow?: number;
  refHigh?: number;
  unit: string;
  refText: string;
}

export function parseReferenceRange(raw: string): ParsedRange {
  const cleaned = raw
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/>\s*or\s*=/gi, '>=')
    .replace(/<\s*or\s*=/gi, '<=');

  // Pattern 1: "135 - 145 mmol/L" or "2.0 - 4.8"
  const between = /^(\d+(?:\.\d+)?)\s*[-–—]\s*(\d+(?:\.\d+)?)(?:\s+(.+))?$/.exec(cleaned);
  if (between) {
    return {
      refLow: Number(between[1]),
      refHigh: Number(between[2]),
      unit: (between[3] || '').trim(),
      refText: cleaned,
    };
  }

  // Pattern 2: "60 mL/min/1.73 m2 or above" / "40 mg/dL or above"
  const orAbove = /^(\d+(?:\.\d+)?)(?:\s+(.+?))?\s+or\s+above$/i.exec(cleaned);
  if (orAbove) {
    return {
      refLow: Number(orAbove[1]),
      unit: (orAbove[2] || '').trim(),
      refText: cleaned,
    };
  }

  // Pattern 3: "0.0 % or below"
  const orBelow = /^(\d+(?:\.\d+)?)(?:\s+(.+?))?\s+or\s+below$/i.exec(cleaned);
  if (orBelow) {
    return {
      refHigh: Number(orBelow[1]),
      unit: (orBelow[2] || '').trim(),
      refText: cleaned,
    };
  }

  // Pattern 4: "below 35 U/L" / "< 170 mg/dL" / "<= 20 ng/mL"
  const below = /^(?:below|<=?|<)\s*(\d+(?:\.\d+)?)(?:\s+(.+))?$/i.exec(cleaned);
  if (below) {
    return {
      refHigh: Number(below[1]),
      unit: (below[2] || '').trim(),
      refText: cleaned,
    };
  }

  // Pattern 5: "above 45 mg/dL" / "> 45 mg/dL" / ">= 60"
  const above = /^(?:above|>=?|>)\s*(\d+(?:\.\d+)?)(?:\s+(.+))?$/i.exec(cleaned);
  if (above) {
    return {
      refLow: Number(above[1]),
      unit: (above[2] || '').trim(),
      refText: cleaned,
    };
  }

  return { unit: '', refText: cleaned };
}

function isIgnoredLine(line: string): boolean {
  const l = line.trim();
  if (!l) return true;
  if (/^name:\s*/i.test(l)) return true;
  if (/,\s*(?:md|do|np|pa-c|pa|rn|phd)\b/i.test(l)) return true;
  if (/^mychart/i.test(l)) return true;
  if (/^results$/i.test(l)) return true;
  if (/^collected on\s+/i.test(l)) return true;
  if (/^not yet reviewed/i.test(l)) return true;
  if (/^ordering provider:/i.test(l)) return true;
  if (/^collection date:/i.test(l)) return true;
  if (/^date collected:/i.test(l)) return true;
  if (/^specimens?:/i.test(l)) return true;
  if (/^result date:/i.test(l)) return true;
  if (/^result status:/i.test(l)) return true;
  if (/^resulting lab:/i.test(l)) return true;
  if (/hospital\s+laboratory|diagnostic\s+lab|quest\s+diagnostics|labcorp/i.test(l)) return true;
  if (/^acceptable:|^borderline:|^optimal:|^abnormal:|^high chd risk:|^near optimal:|^very high chd risk:|^reference range$|^analyte\b.*\breference\b/i.test(l)) return true;
  if (/^[<>]=?\s*\d+/.test(l) && /deficiency|insufficiency|optimal|toxicity/i.test(l)) return true;
  if (/^calculation based on|^ckd-epi|^run by |^tsh result within|^creatinine based egfr/i.test(l)) return true;
  if (/^clia|lab director/i.test(l)) return true;
  if (/^\d{5}$/.test(l)) return false;
  if (/^\d{3}-\d{3}-\d{4}$/.test(l)) return true;
  return false;
}

function numbersClose(a: number, b?: number): boolean {
  if (b === undefined) return false;
  return Math.abs(a - b) < 1e-6;
}

function isAxisTickLine(line: string, range: ParsedRange): boolean {
  // e.g. "135 145" or "3.5 5.2" or "0 0.14"
  const pair = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)$/.exec(line);
  if (pair) {
    const n1 = Number(pair[1]);
    const n2 = Number(pair[2]);
    if (
      (numbersClose(n1, range.refLow) && numbersClose(n2, range.refHigh)) ||
      (numbersClose(n1, range.refHigh) && numbersClose(n2, range.refLow))
    ) {
      return true;
    }
  }
  return false;
}

type LabQualifier = '<' | '>' | '<=' | '>=';

function computeFlag(
  value: number | null,
  flagText: string | null,
  range: ParsedRange,
  censored?: { qualifier: LabQualifier; bound: number }
): LabFlag {
  if (flagText) {
    const f = flagText.toLowerCase().trim();
    if (f === 'l' || f === 'll' || f.includes('low')) return 'low';
    if (f === 'h' || f === 'hh' || f.includes('high')) return 'high';
  }
  if (censored) {
    const { qualifier, bound } = censored;
    if (qualifier === '<' || qualifier === '<=') {
      if (range.refLow !== undefined && bound <= range.refLow) return 'low';
      if (range.refHigh !== undefined && bound <= range.refHigh) return 'normal';
      return 'unknown';
    }
    if (qualifier === '>' || qualifier === '>=') {
      if (range.refHigh !== undefined && bound >= range.refHigh) return 'high';
      if (range.refLow !== undefined && bound >= range.refLow) return 'normal';
      return 'unknown';
    }
  }
  if (value === null) return 'unknown';
  if (range.refLow !== undefined && value < range.refLow) return 'low';
  if (range.refHigh !== undefined && value > range.refHigh) return 'high';
  if (range.refLow !== undefined || range.refHigh !== undefined) return 'normal';
  return 'unknown';
}

function isCensoredToken(line: string): {
  qualifier: LabQualifier;
  bound: number;
  valueText: string;
  flagText: string | null;
} | null {
  const m = /^([<>]=?)\s*(\d+(?:\.\d+)?)(?:\s+(low|high|critical|abnormal|ll|hh|l|h))?$/i.exec(
    line.trim()
  );
  if (!m) return null;
  const qualifier = m[1] as LabQualifier;
  const bound = Number(m[2]);
  if (!Number.isFinite(bound)) return null;
  return {
    qualifier,
    bound,
    valueText: `${qualifier}${m[2]}`,
    flagText: m[3] || null,
  };
}

function isLikelyAnalyteHeader(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 58 || trimmed.length < 2) return false;
  if (isIgnoredLine(trimmed)) return false;
  if (/^normal range:/i.test(trimmed)) return false;
  if (/^value$/i.test(trimmed)) return false;
  if (/^no value$/i.test(trimmed)) return false;
  if (/^[<>]=?\s*\d+(?:\.\d+)?(?:\s+(?:low|high|critical|abnormal|l|h))?$/i.test(trimmed)) {
    return false;
  }
  if (/^-?\d+(?:\.\d+)?(?:\s+(?:low|high|critical|abnormal|l|h))?$/i.test(trimmed)) return false;
  if (/^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(trimmed)) return false;
  if (trimmed.includes('|') || trimmed.includes(':') || trimmed.endsWith('.')) return false;
  if (lookupAnalyteSpec(trimmed)) return true;
  // Also accept clean Title Case lines only when followed directly by Normal range:/Value
  return /^[A-Za-z][A-Za-z0-9(),/%\-\s]+$/.test(trimmed);
}

function isHeaderContinuationLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 42) return false;
  if (isIgnoredLine(trimmed)) return false;
  if (/^normal range:/i.test(trimmed)) return false;
  if (/^value$/i.test(trimmed)) return false;
  if (/^no value$/i.test(trimmed)) return false;
  if (/^[<>]=?\s*\d/.test(trimmed)) return false;
  if (/^-?\d+(?:\.\d+)?(?:\s+(?:low|high|critical|abnormal|l|h))?$/i.test(trimmed)) return false;
  if (/^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(trimmed)) return false;
  if (trimmed.includes('|') || trimmed.includes(':') || trimmed.endsWith('.')) return false;
  return /^[A-Za-z(][A-Za-z0-9(),/%\-\s]*$/.test(trimmed);
}

function isRangeContinuationLine(currentRange: string, nextLine: string): boolean {
  const next = nextLine.trim();
  if (!next || next.length > 36) return false;
  if (isIgnoredLine(next)) return false;
  if (/^normal range:/i.test(next)) return false;
  if (/^value$/i.test(next)) return false;
  if (/^no value$/i.test(next)) return false;
  if (/^[<>]=?\s*\d+(?:\.\d+)?(?:\s+(?:low|high|critical|abnormal|l|h))?$/i.test(next)) {
    return false;
  }
  if (/^-?\d+(?:\.\d+)?(?:\s+(?:low|high|critical|abnormal|l|h))?$/i.test(next)) return false;
  if (/^\d+(?:\.\d+)?\s+\d+(?:\.\d+)?$/.test(next)) return false;
  if (lookupAnalyteSpec(next)) return false;

  const cur = currentRange.trim();
  if (/[-–—/]$|\bor$/i.test(cur)) return true;
  if (/^(?:or\s+above|or\s+below|m2\s+or\s+above|%\s+or\s+below)$/i.test(next)) return true;
  if (
    /^(?:mmol\/L|mg\/dL|mg\/L|g\/dL|g\/L|U\/L|IU\/L|mIU\/L|uIU\/mL|ng\/mL|ng\/dL|pg\/mL|ug\/dL|mcg\/dL|mEq\/L|fL|pg|%|ratio|x?10\*?\d+\/[Lu]L|[KM]\/uL|mL\/min\/1\.73\s*m2(?:\s+or\s+above)?)$/i.test(
      next
    )
  ) {
    return true;
  }
  return false;
}

const TABULAR_RANGE_REGEX =
  /(?:(?:\d+(?:\.\d+)?)\s*[-–—]\s*(?:\d+(?:\.\d+)?)|(?:>=|<=|>|<|below|above|>\s*or\s*=|<\s*or\s*=)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?(?:\s+[^\s]+)?\s+or\s+(?:above|below))/i;

function splitRangeAndUnit(rest: string): ParsedRange | null {
  const cleaned = rest
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/>\s*or\s*=/gi, '>=')
    .replace(/<\s*or\s*=/gi, '<=');
  if (!cleaned) return null;

  // Order A: range first, optional unit after
  const direct = parseReferenceRange(cleaned);
  if (direct.refLow !== undefined || direct.refHigh !== undefined) {
    return direct;
  }

  // Order B: unit first, range after (e.g., "mmol/L 135-145" or "mL/min/1.73m2 >=60")
  const match = TABULAR_RANGE_REGEX.exec(cleaned);
  if (match && match.index > 0) {
    const leadingUnit = cleaned.slice(0, match.index).trim();
    const rangePart = cleaned.slice(match.index).trim();
    const parsed = parseReferenceRange(rangePart);
    if (parsed.refLow !== undefined || parsed.refHigh !== undefined) {
      return {
        ...parsed,
        unit: parsed.unit || leadingUnit,
        refText: `${rangePart}${parsed.unit || !leadingUnit ? '' : ` ${leadingUnit}`}`.trim(),
      };
    }
  }

  return null;
}

function parseTabularLine(
  line: string,
  panelName: string,
  effectiveDate: string
): LabMarkerResult | null {
  const trimmed = line.trim();
  if (!trimmed || isIgnoredLine(trimmed)) return null;
  if (/^normal range:|^value$|^no value$/i.test(trimmed)) return null;
  if (trimmed.length > 140) return null;

  // Scan candidate value tokens preceded and followed by whitespace
  const valTokenRegex = /(?:^|\s)([<>]=?\s*\d+(?:\.\d+)?|-?\d+(?:\.\d+)?)(?=\s|$)/g;
  let match: RegExpExecArray | null;
  while ((match = valTokenRegex.exec(trimmed)) !== null) {
    const tokenStart = match.index + (match[0].length - match[1].length);
    const tokenEnd = tokenStart + match[1].length;
    const rawName = trimmed.slice(0, tokenStart).replace(/\s+/g, ' ').trim();
    const afterVal = trimmed.slice(tokenEnd).trim();

    if (rawName.length < 2 || rawName.length > 56) continue;
    if (!/^[A-Za-z]/.test(rawName)) continue;
    if (rawName.includes(':') || rawName.endsWith('.')) continue;
    if (!afterVal) continue;

    // Strip optional flag token immediately after value
    let flagText: string | null = null;
    let rest = afterVal;
    const flagMatch = /^(LL|HH|L|H|Low|High|Critical|Abnormal|A)\s+(.+)$/i.exec(afterVal);
    if (flagMatch) {
      flagText = flagMatch[1];
      rest = flagMatch[2];
    } else {
      // Handle flag placed after unit, e.g. "138 mg/dL H 0-99"
      const unitFlagMatch = /^([A-Za-z%/^0-9*.]+)\s+(LL|HH|L|H|Low|High|Critical|Abnormal|A)\s+(.+)$/i.exec(
        afterVal
      );
      if (unitFlagMatch && TABULAR_RANGE_REGEX.test(unitFlagMatch[3])) {
        flagText = unitFlagMatch[2];
        rest = `${unitFlagMatch[1]} ${unitFlagMatch[3]}`;
      }
    }

    const rangeInfo = splitRangeAndUnit(rest);
    if (!rangeInfo) continue;

    const spec = lookupAnalyteSpec(rawName);
    // Avoid false positives: require a recognized analyte OR explicit range with a clear unit
    if (!spec && !rangeInfo.unit) continue;

    const valueToken = match[1].trim();
    const censored = isCensoredToken(valueToken);
    let parsedValue: number | null = null;
    let valueText: string | undefined;
    let qualifier: LabQualifier | undefined;

    if (censored) {
      qualifier = censored.qualifier;
      valueText = censored.valueText;
    } else {
      const n = Number(valueToken);
      if (!Number.isFinite(n)) continue;
      parsedValue = n;
    }

    const canonicalKey =
      spec?.canonicalKey ??
      normalizeNameKey(rawName)
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');
    if (!canonicalKey) continue;

    return {
      id: makeLocalId('lm'),
      name: spec?.displayName ?? rawName,
      canonicalKey,
      category: spec?.category ?? 'other',
      value: parsedValue,
      ...(valueText ? { valueText } : {}),
      ...(qualifier ? { qualifier } : {}),
      unit: rangeInfo.unit,
      refLow: rangeInfo.refLow,
      refHigh: rangeInfo.refHigh,
      refText: rangeInfo.refText || undefined,
      flag: computeFlag(parsedValue, flagText, rangeInfo, censored ?? undefined),
      loincCode: spec?.loincCode,
      panelName,
      collectedAt: effectiveDate,
    };
  }

  return null;
}

/**
 * Parses extracted lab report text (single-column, card-reordered 2-column MyChart PDFs,
 * or tabular Quest Diagnostics / LabCorp reports) into a structured LabReportRecord.
 */
export function parseLabReportText(rawText: string, sourceFileName = 'lab-report.pdf'): LabReportRecord {
  const lines = rawText
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // Extract report metadata
  let collectedAt: string | null = null;
  let panelName = '';
  let provider: string | undefined;
  let labName: string | undefined;
  let specimen: string | undefined;
  let status: string | undefined;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];

    if (!collectedAt) {
      const mCollected = /^(?:collected on|collection date:|date collected:|collected:)\s*(.+)$/i.exec(line);
      if (mCollected) {
        collectedAt = normalizeLabDate(mCollected[1]);
        // Often panel name is the line right above "Collected on ..."
        if (!panelName && i > 0 && !/name:|legal name:|mychart/i.test(lines[i - 1])) {
          panelName = lines[i - 1].replace(/\s+/g, ' ').trim();
        }
      }
    }

    if (!provider) {
      const mProv = /^ordering provider:\s*(.+)$/i.exec(line);
      if (mProv) provider = mProv[1].trim();
    }
    if (!specimen) {
      const mSpec = /^specimens?:\s*(.+)$/i.exec(line);
      if (mSpec) specimen = mSpec[1].trim();
    }
    if (!status) {
      const mStat = /^result status:\s*(.+)$/i.exec(line);
      if (mStat) status = mStat[1].trim();
    }
    if (!labName) {
      const mLabInline = /^resulting lab:\s*(.+)$/i.exec(line);
      if (mLabInline) {
        labName = mLabInline[1].trim();
      } else if (/^resulting lab:\s*$/i.test(line) && i + 1 < lines.length) {
        labName = lines[i + 1].trim();
      }
    }
  }

  if (!panelName) {
    panelName = sourceFileName
      .replace(/\.[^.]+$/, '')
      .replace(/[_-]+/g, ' ')
      .trim() || 'Lab Panel';
  }
  const dateEstimated = !collectedAt;
  const effectiveDate = collectedAt || getLocalTodayIso();

  // Extract individual biomarker cards (MyChart format)
  const markers: LabMarkerResult[] = [];
  const seenKeys = new Set<string>();

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!isLikelyAnalyteHeader(line)) continue;

    // Look ahead for "Normal range: ..." or "Value" within the next 4 lines,
    // stitching multi-line wrapped analyte headers if present.
    let markerKind: 'range' | 'valueOnly' | null = null;
    let rangeIdx = -1;
    let rangeEndIdx = -1;
    let rangeInfo: ParsedRange = { unit: '', refText: '' };
    const headerParts: string[] = [line];

    for (let k = i + 1; k < Math.min(lines.length, i + 4); k += 1) {
      const look = lines[k];
      const mRange = /^normal range:\s*(.+)$/i.exec(look);
      if (mRange) {
        markerKind = 'range';
        rangeIdx = k;
        rangeEndIdx = k;
        let combinedRange = mRange[1].trim();
        while (
          rangeEndIdx + 1 < lines.length &&
          rangeEndIdx - k < 2 &&
          isRangeContinuationLine(combinedRange, lines[rangeEndIdx + 1])
        ) {
          rangeEndIdx += 1;
          combinedRange = `${combinedRange} ${lines[rangeEndIdx].trim()}`;
        }
        rangeInfo = parseReferenceRange(combinedRange);
        break;
      }
      if (/^value$/i.test(look)) {
        markerKind = 'valueOnly';
        rangeIdx = k;
        rangeEndIdx = k;
        break;
      }
      // If we bump into another known analyte before finding range/value, abort this header
      if (
        lookupAnalyteSpec(look) &&
        k + 1 < lines.length &&
        (/^normal range:/i.test(lines[k + 1]) || /^value$/i.test(lines[k + 1]))
      ) {
        break;
      }
      if (isHeaderContinuationLine(look) && headerParts.join(' ').length + look.length <= 80) {
        headerParts.push(look);
        continue;
      }
      break;
    }

    if (!markerKind || rangeIdx === -1) continue;

    const headerName = headerParts.join(' ').replace(/\s+/g, ' ').trim();

    // Scan forward within this card until the next analyte header or metadata section
    let cardEnd = Math.min(lines.length, rangeEndIdx + 18);
    for (let k = rangeEndIdx + 1; k < cardEnd; k += 1) {
      const look = lines[k];
      if (
        /^ordering provider:|^collection date:|^resulting lab:|^mychart/i.test(look) ||
        (lookupAnalyteSpec(look) &&
          k + 1 < lines.length &&
          (/^normal range:/i.test(lines[k + 1]) || /^value$/i.test(lines[k + 1])))
      ) {
        cardEnd = k;
        break;
      }
      // Also stop if a wrapped 2-line header starts here
      if (
        k + 2 < lines.length &&
        isHeaderContinuationLine(look) &&
        isHeaderContinuationLine(lines[k + 1]) &&
        lookupAnalyteSpec(`${look} ${lines[k + 1]}`) &&
        (/^normal range:/i.test(lines[k + 2]) || /^value$/i.test(lines[k + 2]))
      ) {
        cardEnd = k;
        break;
      }
    }

    const bodyLines = lines.slice(rangeEndIdx + 1, cardEnd);
    let parsedValue: number | null = null;
    let valueText: string | undefined;
    let qualifier: LabQualifier | undefined;
    let censoredParsed: { qualifier: LabQualifier; bound: number } | undefined;
    let explicitFlag: string | null = null;
    const singleAxisFallback: number[] = [];

    for (const b of bodyLines) {
      if (isIgnoredLine(b)) continue;
      if (/^no value$/i.test(b)) {
        parsedValue = null;
        valueText = 'No value';
        break;
      }
      if (markerKind === 'range' && isAxisTickLine(b, rangeInfo)) {
        continue;
      }
      const censored = isCensoredToken(b);
      if (censored) {
        parsedValue = null;
        valueText = censored.valueText;
        qualifier = censored.qualifier;
        censoredParsed = { qualifier: censored.qualifier, bound: censored.bound };
        explicitFlag = censored.flagText;
        break;
      }
      const mValFlag = /^(-?\d+(?:\.\d+)?)\s+(low|high|critical|abnormal)$/i.exec(b);
      if (mValFlag) {
        parsedValue = Number(mValFlag[1]);
        explicitFlag = mValFlag[2];
        break;
      }
      const mNumOnly = /^(-?\d+(?:\.\d+)?)$/.exec(b);
      if (mNumOnly) {
        const num = Number(mNumOnly[1]);
        // On single-bound MyChart cards (e.g., "below 170"), the axis tick "170" prints right before "155"
        const matchesSingleBound =
          (rangeInfo.refLow === undefined && numbersClose(num, rangeInfo.refHigh)) ||
          (rangeInfo.refHigh === undefined && numbersClose(num, rangeInfo.refLow));
        if (matchesSingleBound && markerKind === 'range') {
          singleAxisFallback.push(num);
          continue;
        }
        parsedValue = num;
        break;
      }
    }

    if (parsedValue === null && !valueText && singleAxisFallback.length > 0) {
      parsedValue = singleAxisFallback[singleAxisFallback.length - 1];
    }

    // Skip cards that yielded neither a number nor an explicit text/censored value
    if (parsedValue === null && !valueText) {
      i = cardEnd - 1;
      continue;
    }

    const spec = lookupAnalyteSpec(headerName) ?? lookupAnalyteSpec(line);
    const canonicalKey =
      spec?.canonicalKey ??
      normalizeNameKey(headerName)
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '');

    if (seenKeys.has(canonicalKey)) {
      i = cardEnd - 1;
      continue;
    }
    seenKeys.add(canonicalKey);

    markers.push({
      id: makeLocalId('lm'),
      name: spec?.displayName ?? headerName,
      canonicalKey,
      category: spec?.category ?? 'other',
      value: parsedValue,
      ...(valueText ? { valueText } : {}),
      ...(qualifier ? { qualifier } : {}),
      unit: rangeInfo.unit,
      refLow: rangeInfo.refLow,
      refHigh: rangeInfo.refHigh,
      refText: rangeInfo.refText || undefined,
      flag: computeFlag(parsedValue, explicitFlag, rangeInfo, censoredParsed),
      loincCode: spec?.loincCode,
      panelName,
      collectedAt: effectiveDate,
    });

    i = cardEnd - 1;
  }

  // Tabular fallback for non-MyChart PDFs (Quest Diagnostics / LabCorp)
  if (markers.length === 0) {
    for (const line of lines) {
      const marker = parseTabularLine(line, panelName, effectiveDate);
      if (!marker || seenKeys.has(marker.canonicalKey)) continue;
      seenKeys.add(marker.canonicalKey);
      markers.push(marker);
    }
  }

  return {
    id: makeLocalId('lr'),
    panelName,
    collectedAt: effectiveDate,
    ...(dateEstimated ? { dateEstimated: true } : {}),
    sourceFileName,
    provider,
    labName,
    specimen,
    status,
    importedAt: new Date().toISOString(),
    markers,
  };
}

export interface BiomarkerSeries {
  canonicalKey: string;
  name: string;
  category: LabCategory;
  unit: string;
  loincCode?: string;
  latest: LabMarkerResult;
  previous: LabMarkerResult | null;
  delta: number | null;
  history: LabMarkerResult[];
}

export function buildBiomarkerSeries(reports: LabReportRecord[]): BiomarkerSeries[] {
  const buckets = new Map<string, LabMarkerResult[]>();

  for (const report of reports) {
    for (const marker of report.markers) {
      const hasQualitative =
        typeof marker.valueText === 'string' &&
        marker.valueText.trim().length > 0 &&
        marker.valueText.trim().toLowerCase() !== 'no value';
      if (marker.value === null && !hasQualitative) continue;
      const list = buckets.get(marker.canonicalKey) ?? [];
      list.push(marker);
      buckets.set(marker.canonicalKey, list);
    }
  }

  const out: BiomarkerSeries[] = [];
  for (const [canonicalKey, items] of buckets.entries()) {
    const sorted = [...items].sort((a, b) => a.collectedAt.localeCompare(b.collectedAt));
    const latest = sorted[sorted.length - 1];
    const previous = sorted.length > 1 ? sorted[sorted.length - 2] : null;
    const sameUnits =
      previous !== null &&
      previous.unit.toLowerCase().trim() === latest.unit.toLowerCase().trim();
    const delta =
      sameUnits && previous.value !== null && latest.value !== null
        ? Math.round((latest.value - previous.value) * 100) / 100
        : null;

    out.push({
      canonicalKey,
      name: latest.name,
      category: latest.category,
      unit: latest.unit,
      loincCode: latest.loincCode,
      latest,
      previous,
      delta,
      history: sorted,
    });
  }

  // Put flagged items first, then sort alphabetically
  return out.sort((a, b) => {
    const aFlag = a.latest.flag === 'low' || a.latest.flag === 'high' ? 0 : 1;
    const bFlag = b.latest.flag === 'low' || b.latest.flag === 'high' ? 0 : 1;
    if (aFlag !== bFlag) return aFlag - bFlag;
    return a.name.localeCompare(b.name);
  });
}

export type LabGaugeKind = 'bounded' | 'minOnly' | 'maxOnly';

export interface LabGaugeModel {
  kind: LabGaugeKind;
  markerPct: number; // 4..96, guaranteed inside the visually matching segment
  segments: Array<{ tone: 'low' | 'normal' | 'high'; widthPct: number }>;
  thresholds: Array<{ pct: number; label: string }>;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function mapLinear(value: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  if (inMax <= inMin) return (outMin + outMax) / 2;
  const ratio = (value - inMin) / (inMax - inMin);
  return clamp(outMin + ratio * (outMax - outMin), outMin, outMax);
}

export function computeLabGauge(marker: LabMarkerResult): LabGaugeModel | null {
  if (marker.value === null) return null;
  const { value, refLow, refHigh } = marker;

  // Bounded range: low (24%) | normal (52%) | high (24%)
  if (refLow !== undefined && refHigh !== undefined && refHigh > refLow) {
    const span = refHigh - refLow;
    let markerPct: number;
    if (value < refLow) {
      markerPct = mapLinear(value, refLow - span * 0.6, refLow, 4, 21);
    } else if (value > refHigh) {
      markerPct = mapLinear(value, refHigh, refHigh + span * 0.6, 79, 96);
    } else {
      markerPct = mapLinear(value, refLow, refHigh, 27, 73);
    }
    return {
      kind: 'bounded',
      markerPct,
      segments: [
        { tone: 'low', widthPct: 24 },
        { tone: 'normal', widthPct: 52 },
        { tone: 'high', widthPct: 24 },
      ],
      thresholds: [
        { pct: 24, label: String(refLow) },
        { pct: 76, label: String(refHigh) },
      ],
    };
  }

  // Lower-bound only (e.g., HDL >= 40): low (36%) | normal (64%)
  if (refLow !== undefined && refLow > 0) {
    const markerPct =
      value < refLow
        ? mapLinear(value, 0, refLow, 4, 32)
        : mapLinear(value, refLow, refLow * 2.0, 40, 96);
    return {
      kind: 'minOnly',
      markerPct,
      segments: [
        { tone: 'low', widthPct: 36 },
        { tone: 'normal', widthPct: 64 },
      ],
      thresholds: [{ pct: 36, label: String(refLow) }],
    };
  }

  // Upper-bound only (e.g., Non-HDL <= 120 or NRBC <= 0): normal (64%) | high (36%)
  if (refHigh !== undefined && refHigh >= 0) {
    const upperScale = refHigh > 0 ? refHigh * 0.6 : 1;
    let markerPct: number;
    if (value <= refHigh) {
      markerPct = refHigh === 0 ? 32 : mapLinear(value, 0, refHigh, 4, 60);
    } else {
      markerPct = mapLinear(value, refHigh, refHigh + upperScale, 68, 96);
    }
    return {
      kind: 'maxOnly',
      markerPct,
      segments: [
        { tone: 'normal', widthPct: 64 },
        { tone: 'high', widthPct: 36 },
      ],
      thresholds: [{ pct: 64, label: String(refHigh) }],
    };
  }

  return null;
}

export function getLabDeltaTone(
  flag: LabFlag,
  delta: number
): 'improving' | 'worsening' | 'neutral' {
  if (delta === 0) return 'neutral';
  if (flag === 'low') return delta > 0 ? 'improving' : 'worsening';
  if (flag === 'high') return delta < 0 ? 'improving' : 'worsening';
  return 'neutral';
}
