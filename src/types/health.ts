export type ThemeMode = 'light' | 'dark' | 'auto';
export type UnitSystem = 'imperial' | 'metric';
export type ActiveView =
  | 'body-overview'
  | 'body-scan'
  | 'workouts'
  | 'nutrition'
  | 'trends'
  | 'fhir-vault'
  | 'health-tools'
  | 'settings';
export type BodyRegionId = 'head' | 'chest' | 'core' | 'arms' | 'legs';
export type BodyViewSelection = 'full' | BodyRegionId;
export type BodyLayerMode = 'all' | 'cardio' | 'muscular' | 'metabolic';
export type ScanAngle = 'front' | 'side' | 'back';
export type ScanStorageMode = 'local_only' | 'private_r2' | 'e2ee_r2';
export type ScanBgModel = 'play_services' | 'tflite';

export interface ScanCalibration {
  chestFactor?: number;
  waistFactor?: number;
  hipFactor?: number;
  updatedAt?: string;
}

export interface HabitDayLog {
  date: string; // Local ISO date YYYY-MM-DD
  weighedIn?: boolean;
  trained?: boolean;
  scanned?: boolean;
  hydrated?: boolean;
  stepsHit?: boolean;
}

export interface BodyScanRecord {
  id: string;
  recordedAt: string; // ISO date YYYY-MM-DD
  angle: ScanAngle;
  imageDataUrl: string; // Compressed local data URL (stays on-device unless user enables R2 sync)
  cloudStored?: boolean;
  cloudEncrypted?: boolean;
  cutoutRemoved?: boolean;
  imageMime?: string;
  weightKg?: number;
  waistCm?: number;
  chestCm?: number;
  hipsCm?: number;
  bodyFatPct?: number;
  notes?: string;
}

export interface GoalMilestone {
  id: string;
  title: string;
  metric: 'weight' | 'waist' | 'bodyFat' | 'strength' | 'custom';
  startValue?: number;
  targetValue: number;
  currentValue?: number;
  unit: string;
  targetDate?: string; // ISO date YYYY-MM-DD
  notes?: string;
}

export interface AuthUser {
  sub: string;
  name?: string;
  email?: string;
  authMethod?: 'pyintel_sso' | 'api_key' | 'local_preview';
}

export interface BodyMeasurement {
  id: string;
  recordedAt: string; // ISO date YYYY-MM-DD
  weightKg: number;
  heightCm: number;
  bmi: number;
  restingHrBpm?: number;
  waistCm?: number;
  bodyFatPct?: number;
  notes?: string;
}

export interface RegionalBiometrics {
  updatedAt?: string;
  // Head, Stature & Recovery
  neckCm?: number;
  sleepHours?: number;
  hrvMs?: number;
  hydrationLiters?: number;
  // Chest & Cardiopulmonary
  chestCm?: number;
  chestBreadthCm?: number;
  shoulderCm?: number;
  systolicBp?: number;
  diastolicBp?: number;
  spo2Pct?: number;
  respirationBpm?: number;
  // Core & Metabolic
  hipsCm?: number;
  bodyFatPct?: number;
  // Arms & Upper Frame
  bicepRightCm?: number;
  bicepLeftCm?: number;
  forearmCm?: number;
  gripStrengthKg?: number;
  // Legs & Lower Kinetic Chain
  thighCm?: number;
  calfCm?: number;
  dailySteps?: number;
}

export interface RegionalBiometricsEntry {
  id: string;
  recordedAt: string; // Full ISO timestamp
  source?: string; // e.g. 'Chest & Cardio', 'Head & Recovery', 'Caliper Lab'
  values: Omit<RegionalBiometrics, 'updatedAt'>;
}

export interface WorkoutSetEntry {
  id: string;
  recordedAt: string; // ISO date YYYY-MM-DD
  exercise: string;
  zone: BodyRegionId;
  weightKg: number; // 0 for bodyweight
  reps: number;
  sets: number;
  rpe?: number;
  notes?: string;
}

export type LabFlag = 'normal' | 'low' | 'high' | 'unknown';
export type LabCategory =
  | 'metabolic'
  | 'lipids'
  | 'cbc'
  | 'vitamins_iron'
  | 'thyroid'
  | 'other';

export interface LabMarkerResult {
  id: string;
  name: string;
  canonicalKey: string;
  category: LabCategory;
  value: number | null;
  valueText?: string;
  qualifier?: '<' | '>' | '<=' | '>=';
  unit: string;
  refLow?: number;
  refHigh?: number;
  refText?: string;
  flag: LabFlag;
  loincCode?: string;
  panelName: string;
  collectedAt: string; // Local ISO YYYY-MM-DD
  notes?: string;
}

export interface LabReportRecord {
  id: string;
  panelName: string;
  collectedAt: string; // Local ISO YYYY-MM-DD
  dateEstimated?: boolean;
  sourceFileName: string;
  provider?: string;
  labName?: string;
  specimen?: string;
  status?: string;
  importedAt: string;
  markers: LabMarkerResult[];
}

export interface NutritionTargets {
  calories: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  waterMl?: number;
  /** Any extra tracked nutrient, e.g. { sodiumMg: 2300 } */
  custom?: Record<string, number>;
}

export interface NutritionConfig {
  schemaVersion: number;
  goal: string; // e.g. fat_loss | maintenance | muscle_gain | custom text
  dietStyle?: string;
  restrictions?: string[];
  targets: NutritionTargets;
  meals: string[]; // meal slot names
  notes?: string;
}

export interface FoodEntry {
  id: string;
  date: string; // YYYY-MM-DD
  meal: string;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  /** Optional ISO timestamp when the food was logged/eaten. */
  loggedAt?: string;
  /** Nutrients the data source did not provide (logged as 0, never estimated). */
  missing?: string[];
  source?: string;
}

export interface NutritionProfileState {
  config?: NutritionConfig | null;
  entries?: FoodEntry[];
  updatedAt?: string;
}

export interface CareMedication {
  id: string;
  name: string;
  dose: string;
  frequency: 'daily' | 'twice_daily' | 'weekly' | 'as_needed' | 'custom';
  frequencyLabel?: string;
  durationText?: string;
  endDate?: string; // ISO date YYYY-MM-DD
  instructions?: string;
  interactions?: string; // e.g. "Avoid dairy 1–2h before/after"
  stepDownPlan?: string; // e.g. "Switch to 1,000 IU daily after 4 months"
  takenDates?: string[]; // Local ISO dates YYYY-MM-DD when user marked taken
}

export interface CareFollowUp {
  id: string;
  title: string;
  dueDate?: string; // ISO date YYYY-MM-DD
  timeframeText?: string; // e.g. "After 3 months"
  category: 'appointment' | 'lab' | 'action' | 'other';
  notes?: string;
  completed?: boolean;
  completedAt?: string;
}

export interface CareLabMention {
  name: string;
  value: number | null;
  valueText?: string;
  unit?: string;
  flag: LabFlag;
  category: LabCategory;
  note?: string;
}

export interface CarePlanRecord {
  id: string;
  sourceTitle: string; // e.g. "Blood Test Results - Abnormal"
  provider?: string; // e.g. "Dr. Alex Rivera, MD"
  messageDate: string; // Local ISO date YYYY-MM-DD
  importedAt: string; // Full ISO timestamp
  summary?: string;
  medications: CareMedication[];
  followUps: CareFollowUp[];
  lifestyleGuidance: string[];
  labMentions?: CareLabMention[];
  dietNotes?: string;
  rawNotes?: string;
}

export interface DeletedIds {
  measurements?: string[];
  workouts?: string[];
  scans?: string[];
  goals?: string[];
  labReports?: string[];
  regionalHistory?: string[];
  nutritionEntries?: string[];
  carePlans?: string[];
}

export interface VitalisProfile {
  unitSystem: UnitSystem;
  heightCm: number | null;
  targetWeightKg: number | null;
  ageYears?: number | null;
  biologicalSex?: 'male' | 'female' | null;
  activityMultiplier?: number | null;
  measurements: BodyMeasurement[];
  workouts: WorkoutSetEntry[];
  regional: RegionalBiometrics;
  regionalHistory?: RegionalBiometricsEntry[];
  nutrition?: NutritionProfileState;
  scans: BodyScanRecord[];
  goals: GoalMilestone[];
  labReports?: LabReportRecord[];
  carePlans?: CarePlanRecord[];
  calibration?: ScanCalibration;
  privacyPinHash?: string | null;
  scanStorageMode?: ScanStorageMode;
  scanBgModel?: ScanBgModel;
  habits?: HabitDayLog[];
  deletedIds?: DeletedIds;
  updatedAt?: string;
}

export type BmiCategory = 'Underweight' | 'Healthy Weight' | 'Overweight' | 'Obesity';

export interface BmiSummary {
  bmi: number;
  category: BmiCategory;
  healthyWeightRangeKg: [number, number];
}
