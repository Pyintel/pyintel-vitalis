import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import type { BodyMeasurement, UnitSystem, VitalisProfile } from '../types/health';
import { calculateBmi, sortMeasurementsChronologically } from '../utils/bmiMath';

interface NewMeasurementInput {
  recordedAt: string;
  weightKg: number;
  heightCm: number;
  restingHrBpm?: number;
  waistCm?: number;
  bodyFatPct?: number;
  notes?: string;
}

interface HealthContextValue {
  profile: VitalisProfile;
  latestMeasurement: BodyMeasurement | null;
  addMeasurement: (input: NewMeasurementInput) => void;
  deleteMeasurement: (id: string) => void;
  setUnitSystem: (unit: UnitSystem) => void;
  setTargetWeightKg: (kg: number | null) => void;
  clearAllData: () => void;
}

const EMPTY_PROFILE: VitalisProfile = {
  unitSystem: 'imperial',
  heightCm: null,
  targetWeightKg: null,
  measurements: [],
};

const HealthContext = createContext<HealthContextValue | null>(null);

function storageKeyForUser(sub: string): string {
  return `vitalis_profile_${sub}`;
}

export function HealthProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState<VitalisProfile>(EMPTY_PROFILE);

  useEffect(() => {
    if (!user?.sub) {
      setProfile(EMPTY_PROFILE);
      return;
    }
    try {
      const raw = window.localStorage.getItem(storageKeyForUser(user.sub));
      if (!raw) {
        setProfile(EMPTY_PROFILE);
        return;
      }
      const parsed = JSON.parse(raw) as VitalisProfile;
      setProfile({
        unitSystem: parsed.unitSystem === 'metric' ? 'metric' : 'imperial',
        heightCm: typeof parsed.heightCm === 'number' ? parsed.heightCm : null,
        targetWeightKg: typeof parsed.targetWeightKg === 'number' ? parsed.targetWeightKg : null,
        measurements: Array.isArray(parsed.measurements)
          ? sortMeasurementsChronologically(parsed.measurements)
          : [],
      });
    } catch {
      setProfile(EMPTY_PROFILE);
    }
  }, [user?.sub]);

  const persist = useCallback(
    (next: VitalisProfile) => {
      setProfile(next);
      if (!user?.sub) return;
      try {
        window.localStorage.setItem(storageKeyForUser(user.sub), JSON.stringify(next));
      } catch {
        // Ignore storage write errors
      }
    },
    [user?.sub]
  );

  const addMeasurement = useCallback(
    (input: NewMeasurementInput) => {
      const bmi = calculateBmi(input.weightKg, input.heightCm);
      const entry: BodyMeasurement = {
        id: crypto.randomUUID(),
        recordedAt: input.recordedAt,
        weightKg: Math.round(input.weightKg * 100) / 100,
        heightCm: Math.round(input.heightCm * 10) / 10,
        bmi,
        restingHrBpm: input.restingHrBpm,
        waistCm: input.waistCm,
        bodyFatPct: input.bodyFatPct,
        notes: input.notes?.trim() || undefined,
      };
      const next: VitalisProfile = {
        ...profile,
        heightCm: entry.heightCm,
        measurements: sortMeasurementsChronologically([...profile.measurements, entry]),
      };
      persist(next);
    },
    [persist, profile]
  );

  const deleteMeasurement = useCallback(
    (id: string) => {
      persist({
        ...profile,
        measurements: profile.measurements.filter((m) => m.id !== id),
      });
    },
    [persist, profile]
  );

  const setUnitSystem = useCallback(
    (unitSystem: UnitSystem) => {
      persist({ ...profile, unitSystem });
    },
    [persist, profile]
  );

  const setTargetWeightKg = useCallback(
    (targetWeightKg: number | null) => {
      persist({ ...profile, targetWeightKg });
    },
    [persist, profile]
  );

  const clearAllData = useCallback(() => {
    persist(EMPTY_PROFILE);
  }, [persist]);

  const latestMeasurement =
    profile.measurements.length > 0
      ? profile.measurements[profile.measurements.length - 1]
      : null;

  return (
    <HealthContext.Provider
      value={{
        profile,
        latestMeasurement,
        addMeasurement,
        deleteMeasurement,
        setUnitSystem,
        setTargetWeightKg,
        clearAllData,
      }}
    >
      {children}
    </HealthContext.Provider>
  );
}

export function useHealth() {
  const ctx = useContext(HealthContext);
  if (!ctx) throw new Error('useHealth must be used inside HealthProvider');
  return ctx;
}
