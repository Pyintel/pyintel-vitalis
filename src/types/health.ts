export type ThemeMode = 'light' | 'dark' | 'auto';
export type UnitSystem = 'imperial' | 'metric';
export type ActiveView = 'body-overview' | 'trends' | 'settings';
export type BodyRegionId = 'head' | 'chest' | 'core' | 'arms' | 'legs';

export interface AuthUser {
  sub: string;
  name?: string;
  email?: string;
}

export interface BodyMeasurement {
  id: string;
  recordedAt: string; // ISO date or timestamp
  weightKg: number;
  heightCm: number;
  bmi: number;
  restingHrBpm?: number;
  waistCm?: number;
  bodyFatPct?: number;
  notes?: string;
}

export interface VitalisProfile {
  unitSystem: UnitSystem;
  heightCm: number | null;
  targetWeightKg: number | null;
  measurements: BodyMeasurement[];
}

export type BmiCategory = 'Underweight' | 'Healthy Weight' | 'Overweight' | 'Obesity';

export interface BmiSummary {
  bmi: number;
  category: BmiCategory;
  healthyWeightRangeKg: [number, number];
}
