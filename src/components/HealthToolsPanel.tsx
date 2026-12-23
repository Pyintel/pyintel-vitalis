import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Database,
  Dumbbell,
  Flame,
  HeartPulse,
  Percent,
  Ruler,
  Scale,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import type { HabitDayLog } from '../types/health';
import {
  calculateBmrMifflinStJeor,
  calculateBodyComposition,
  calculateMacroPlan,
  calculateNavyBodyFatPct,
  calculatePonderalIndex,
  calculateWaistToHeightRatio,
  cmToFeetInches,
  cmToInches,
  estimateOneRepMaxKg,
  feetInchesToCm,
  getBmiSummary,
  inchesToCm,
  kgToLbs,
  lbsToKg,
} from '../utils/bmiMath';

type ToolTab = 'bmi' | 'bodyfat' | 'energy' | 'metabolic' | 'strength' | 'habits';

const TOOL_TABS: Array<{
  id: ToolTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'bmi', label: 'BMI & Range', icon: Scale },
  { id: 'bodyfat', label: 'Navy BF% & FFMI', icon: Percent },
  { id: 'energy', label: 'Calorie & Macros', icon: Flame },
  { id: 'metabolic', label: 'WHtR & PI', icon: Ruler },
  { id: 'strength', label: '1RM & Zones', icon: Dumbbell },
  { id: 'habits', label: 'Consistency', icon: CheckCircle2 },
];

const HABIT_KEYS: Array<{
  key: keyof Omit<HabitDayLog, 'date'>;
  label: string;
}> = [
  { key: 'weighedIn', label: 'Weigh-In' },
  { key: 'trained', label: 'Workout' },
  { key: 'scanned', label: 'Body Scan' },
  { key: 'hydrated', label: 'Hydration' },
  { key: 'stepsHit', label: 'Steps' },
];

function formatLocalIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getLast7Days(): Array<{ iso: string; dayLabel: string; numLabel: string }> {
  const days: Array<{ iso: string; dayLabel: string; numLabel: string }> = [];
  const today = new Date();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    days.push({
      iso: formatLocalIso(d),
      dayLabel: d.toLocaleDateString(undefined, { weekday: 'short' }),
      numLabel: String(d.getDate()),
    });
  }
  return days;
}

export function HealthToolsPanel() {
  const { profile, latestMeasurement, updateRegionalBiometrics, toggleHabitForDate } = useHealth();

  const [activeTab, setActiveTab] = useState<ToolTab>('bmi');
  const [unit, setUnit] = useState<'imperial' | 'metric'>(profile.unitSystem);

  // Neutral standard starting values (zero hardcoded personal details)
  // Store internal canonical kg/cm refs to avoid lb<->kg round-trip drift (e.g. 165 -> 164.9 lb)
  const [weightInput, setWeightInput] = useState(unit === 'imperial' ? 165 : 75);
  const weightKgRef = useRef<number>(unit === 'imperial' ? lbsToKg(165) : 75);
  const [heightCmInput, setHeightCmInput] = useState(175);
  const [feetInput, setFeetInput] = useState(5);
  const [inchesInput, setInchesInput] = useState(9);
  const heightCmRef = useRef<number>(unit === 'imperial' ? feetInchesToCm(5, 9) : 175);
  const [waistInput, setWaistInput] = useState(unit === 'imperial' ? 32 : 81);
  const [neckInput, setNeckInput] = useState(unit === 'imperial' ? 15 : 38);
  const [hipInput, setHipInput] = useState(unit === 'imperial' ? 38 : 96);

  // Strength 1RM
  const [liftWeight, setLiftWeight] = useState(unit === 'imperial' ? 135 : 60);
  const liftWeightKgRef = useRef<number>(unit === 'imperial' ? lbsToKg(135) : 60);
  const [liftReps, setLiftReps] = useState(6);

  // BMR / TDEE / Macros
  const [age, setAge] = useState(profile.ageYears ?? 28);
  const [sex, setSex] = useState<'male' | 'female'>(profile.biologicalSex ?? 'male');
  const [activityFactor, setActivityFactor] = useState(profile.activityMultiplier ?? 1.55);
  const [calorieDelta, setCalorieDelta] = useState(-350);
  const [proteinPerKg, setProteinPerKg] = useState(1.8);
  const [targetWeightInput, setTargetWeightInput] = useState('');
  const [savedBfNotice, setSavedBfNotice] = useState(false);

  function switchUnit(next: 'imperial' | 'metric') {
    if (next === unit) return;
    if (next === 'metric') {
      setWeightInput(Math.round(weightKgRef.current * 10) / 10);
      setHeightCmInput(Math.round(heightCmRef.current));
      setWaistInput(Math.round(inchesToCm(waistInput) * 10) / 10);
      setNeckInput(Math.round(inchesToCm(neckInput) * 10) / 10);
      setHipInput(Math.round(inchesToCm(hipInput) * 10) / 10);
      setLiftWeight(Math.round(liftWeightKgRef.current * 10) / 10);
      if (targetWeightInput) {
        const parsed = Number(targetWeightInput);
        if (Number.isFinite(parsed) && parsed > 0) {
          setTargetWeightInput(String(Math.round(lbsToKg(parsed) * 10) / 10));
        }
      }
    } else {
      setWeightInput(Math.round(kgToLbs(weightKgRef.current) * 10) / 10);
      const fi = cmToFeetInches(heightCmRef.current);
      setFeetInput(fi.feet);
      setInchesInput(fi.inches);
      setWaistInput(Math.round(cmToInches(waistInput) * 10) / 10);
      setNeckInput(Math.round(cmToInches(neckInput) * 10) / 10);
      setHipInput(Math.round(cmToInches(hipInput) * 10) / 10);
      setLiftWeight(Math.round(kgToLbs(liftWeightKgRef.current) * 10) / 10);
      if (targetWeightInput) {
        const parsed = Number(targetWeightInput);
        if (Number.isFinite(parsed) && parsed > 0) {
          setTargetWeightInput(String(Math.round(kgToLbs(parsed) * 10) / 10));
        }
      }
    }
    setUnit(next);
  }

  // Sync with global profile.unitSystem whenever it changes
  const prevGlobalUnitRef = useRef(profile.unitSystem);
  useEffect(() => {
    if (prevGlobalUnitRef.current !== profile.unitSystem) {
      prevGlobalUnitRef.current = profile.unitSystem;
      switchUnit(profile.unitSystem);
    }
  });

  // Sync saved biometric profile defaults when loaded/updated
  useEffect(() => {
    if (profile.ageYears) setAge(profile.ageYears);
    if (profile.biologicalSex) setSex(profile.biologicalSex);
    if (profile.activityMultiplier) setActivityFactor(profile.activityMultiplier);
  }, [profile.ageYears, profile.biologicalSex, profile.activityMultiplier]);

  const hasVitals = Boolean(latestMeasurement || profile.heightCm || profile.regional.neckCm);

  function fillFromLatestVitals() {
    if (latestMeasurement) {
      weightKgRef.current = latestMeasurement.weightKg;
      setWeightInput(
        Math.round(
          (unit === 'imperial'
            ? kgToLbs(latestMeasurement.weightKg)
            : latestMeasurement.weightKg) * 10
        ) / 10
      );
      if (latestMeasurement.waistCm) {
        setWaistInput(
          Math.round(
            (unit === 'imperial'
              ? cmToInches(latestMeasurement.waistCm)
              : latestMeasurement.waistCm) * 10
          ) / 10
        );
      }
    }
    const hCm = latestMeasurement?.heightCm ?? profile.heightCm;
    if (hCm) {
      heightCmRef.current = hCm;
      setHeightCmInput(Math.round(hCm));
      const fi = cmToFeetInches(hCm);
      setFeetInput(fi.feet);
      setInchesInput(fi.inches);
    }
    if (profile.regional.neckCm) {
      setNeckInput(
        Math.round(
          (unit === 'imperial'
            ? cmToInches(profile.regional.neckCm)
            : profile.regional.neckCm) * 10
        ) / 10
      );
    }
    if (profile.regional.hipsCm) {
      setHipInput(
        Math.round(
          (unit === 'imperial'
            ? cmToInches(profile.regional.hipsCm)
            : profile.regional.hipsCm) * 10
        ) / 10
      );
    }
    if (profile.targetWeightKg) {
      setTargetWeightInput(
        String(
          Math.round(
            (unit === 'imperial' ? kgToLbs(profile.targetWeightKg) : profile.targetWeightKg) * 10
          ) / 10
        )
      );
    }
  }

  const weightKg = useMemo(
    () => (unit === 'imperial' ? lbsToKg(Math.max(1, weightInput)) : Math.max(1, weightInput)),
    [unit, weightInput]
  );

  const heightCm = useMemo(
    () =>
      unit === 'imperial'
        ? feetInchesToCm(Math.max(1, feetInput), Math.max(0, inchesInput))
        : Math.max(50, heightCmInput),
    [unit, feetInput, inchesInput, heightCmInput]
  );

  const waistCm = useMemo(
    () => (unit === 'imperial' ? inchesToCm(Math.max(10, waistInput)) : Math.max(30, waistInput)),
    [unit, waistInput]
  );
  const neckCm = useMemo(
    () => (unit === 'imperial' ? inchesToCm(Math.max(8, neckInput)) : Math.max(20, neckInput)),
    [unit, neckInput]
  );
  const hipCm = useMemo(
    () => (unit === 'imperial' ? inchesToCm(Math.max(15, hipInput)) : Math.max(40, hipInput)),
    [unit, hipInput]
  );

  const bmiSummary = useMemo(() => getBmiSummary(weightKg, heightCm), [weightKg, heightCm]);
  const whtr = useMemo(() => calculateWaistToHeightRatio(waistCm, heightCm), [waistCm, heightCm]);
  const ponderal = useMemo(
    () => calculatePonderalIndex(weightKg, heightCm),
    [weightKg, heightCm]
  );

  const navyBfPct = useMemo(
    () =>
      calculateNavyBodyFatPct({
        sex,
        heightCm,
        neckCm,
        waistCm,
        hipCm: sex === 'female' ? hipCm : undefined,
      }),
    [sex, heightCm, neckCm, waistCm, hipCm]
  );

  const bodyComp = useMemo(
    () => (navyBfPct !== null ? calculateBodyComposition(weightKg, heightCm, navyBfPct) : null),
    [weightKg, heightCm, navyBfPct]
  );

  const liftWeightKg =
    unit === 'imperial' ? lbsToKg(Math.max(1, liftWeight)) : Math.max(1, liftWeight);
  const oneRmKg = useMemo(
    () => estimateOneRepMaxKg(liftWeightKg, liftReps),
    [liftWeightKg, liftReps]
  );
  const oneRmDisplay = unit === 'imperial' ? kgToLbs(oneRmKg) : oneRmKg;

  const bmr = useMemo(
    () => calculateBmrMifflinStJeor(weightKg, heightCm, age, sex),
    [weightKg, heightCm, age, sex]
  );
  const tdee = Math.round(bmr * activityFactor);

  const targetWeightKg = useMemo(() => {
    const num = Number(targetWeightInput);
    if (!targetWeightInput.trim() || !Number.isFinite(num) || num <= 0) return null;
    return unit === 'imperial' ? lbsToKg(num) : num;
  }, [targetWeightInput, unit]);

  const macroPlan = useMemo(
    () =>
      calculateMacroPlan({
        tdeeKcal: tdee,
        calorieDeltaKcal: calorieDelta,
        weightKg,
        leanMassKg: bodyComp?.leanMassKg,
        proteinPerKg,
        fatShare: 0.28,
        targetWeightKg,
      }),
    [tdee, calorieDelta, weightKg, bodyComp?.leanMassKg, proteinPerKg, targetWeightKg]
  );

  const last7Days = useMemo(() => getLast7Days(), []);
  const habitStats = useMemo(() => {
    const list = profile.habits ?? [];
    const byDate = new Map(list.map((h) => [h.date, h]));
    let totalChecks = 0;
    const possible = last7Days.length * HABIT_KEYS.length;

    for (const d of last7Days) {
      const log = byDate.get(d.iso);
      if (!log) continue;
      for (const hk of HABIT_KEYS) {
        if (log[hk.key]) totalChecks += 1;
      }
    }

    // Active day streak counting backward from today
    let streak = 0;
    for (let i = last7Days.length - 1; i >= 0; i -= 1) {
      const log = byDate.get(last7Days[i].iso);
      const anyDone = log ? HABIT_KEYS.some((hk) => Boolean(log[hk.key])) : false;
      if (anyDone) streak += 1;
      else if (i < last7Days.length - 1) break;
    }

    return {
      byDate,
      totalChecks,
      possible,
      adherencePct: possible > 0 ? Math.round((totalChecks / possible) * 100) : 0,
      streak,
    };
  }, [profile.habits, last7Days]);

  const lenUnit = unit === 'imperial' ? 'in' : 'cm';
  const wtUnit = unit === 'imperial' ? 'lb' : 'kg';
  const inputClass =
    'w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-4 py-2.5 text-sm font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-secondary';

  return (
    <div className="bg-surface-container-lowest rounded-[28px] p-5 sm:p-8 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-6">
      {/* Top Controls: Tool Pills + Fill button + Unit Toggle */}
      <div className="flex flex-col gap-4 pb-5 border-b border-outline-variant/25">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Health calculators">
          {TOOL_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-secondary text-on-secondary shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            disabled={!hasVitals}
            onClick={fillFromLatestVitals}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-container-low text-xs font-semibold text-primary hover:bg-secondary-container transition-colors cursor-pointer disabled:opacity-45"
          >
            <Database className="w-3.5 h-3.5" />
            <span>Fill from My Latest Vitals</span>
          </button>

          <div className="inline-flex items-center bg-surface-container-low p-1 rounded-full">
            {(['imperial', 'metric'] as const).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => switchUnit(u)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  unit === u
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {u === 'imperial' ? 'lb / ft' : 'kg / cm'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* BMI & WHtR/PI */}
      {(activeTab === 'bmi' || activeTab === 'metabolic') && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-on-surface-variant">Weight</span>
                <span className="font-data text-primary">
                  {weightInput} {wtUnit}
                </span>
              </div>
              <input
                type="range"
                min={unit === 'imperial' ? 85 : 40}
                max={unit === 'imperial' ? 350 : 160}
                step={0.5}
                value={weightInput}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  weightKgRef.current = unit === 'imperial' ? lbsToKg(v) : v;
                  setWeightInput(v);
                }}
                className="w-full vitalis-slider"
              />
            </div>

            {unit === 'imperial' ? (
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">Height (ft)</span>
                  <input
                    type="number"
                    min={4}
                    max={7}
                    value={feetInput}
                    onChange={(e) => {
                      const f = Number(e.target.value);
                      heightCmRef.current = feetInchesToCm(f, inchesInput);
                      setFeetInput(f);
                    }}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">Height (in)</span>
                  <input
                    type="number"
                    min={0}
                    max={11}
                    value={inchesInput}
                    onChange={(e) => {
                      const inc = Number(e.target.value);
                      heightCmRef.current = feetInchesToCm(feetInput, inc);
                      setInchesInput(inc);
                    }}
                    className={inputClass}
                  />
                </label>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-on-surface-variant">Height</span>
                  <span className="font-data text-primary">{heightCmInput} cm</span>
                </div>
                <input
                  type="range"
                  min={130}
                  max={220}
                  value={heightCmInput}
                  onChange={(e) => {
                    const cm = Number(e.target.value);
                    heightCmRef.current = cm;
                    setHeightCmInput(cm);
                  }}
                  className="w-full vitalis-slider"
                />
              </div>
            )}

            {activeTab === 'metabolic' && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-semibold">
                  <span className="text-on-surface-variant">Waist Circumference</span>
                  <span className="font-data text-primary">
                    {waistInput} {lenUnit}
                  </span>
                </div>
                <input
                  type="range"
                  min={unit === 'imperial' ? 22 : 55}
                  max={unit === 'imperial' ? 56 : 140}
                  step={0.5}
                  value={waistInput}
                  onChange={(e) => setWaistInput(Number(e.target.value))}
                  className="w-full vitalis-slider"
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-[24px] bg-surface-container-low p-5 flex flex-col justify-between gap-3">
              <span className="text-xs font-semibold text-on-surface-variant">
                {activeTab === 'bmi' ? 'Calculated BMI' : 'Waist-to-Height Ratio'}
              </span>
              <div className="font-data text-3xl font-bold text-primary">
                {activeTab === 'bmi' ? bmiSummary.bmi.toFixed(1) : (whtr?.toFixed(2) ?? '--')}
              </div>
              <span className="inline-flex self-start rounded-full bg-secondary-container px-3 py-1 text-[11px] font-semibold text-on-secondary-container">
                {activeTab === 'bmi'
                  ? bmiSummary.category
                  : whtr !== null && whtr < 0.5
                    ? 'Healthy (< 0.50)'
                    : 'Elevated (≥ 0.50)'}
              </span>
            </div>

            <div className="rounded-[24px] bg-surface-container-low p-5 flex flex-col justify-between gap-3">
              <span className="text-xs font-semibold text-on-surface-variant">
                {activeTab === 'bmi' ? 'Healthy Weight Range' : 'Ponderal Index'}
              </span>
              <div className="font-data text-2xl font-bold text-on-surface">
                {activeTab === 'bmi'
                  ? unit === 'imperial'
                    ? `${kgToLbs(bmiSummary.healthyWeightRangeKg[0]).toFixed(0)}–${kgToLbs(bmiSummary.healthyWeightRangeKg[1]).toFixed(0)} lb`
                    : `${bmiSummary.healthyWeightRangeKg[0].toFixed(1)}–${bmiSummary.healthyWeightRangeKg[1].toFixed(1)} kg`
                  : `${ponderal?.toFixed(1) ?? '--'} kg/m³`}
              </div>
              <span className="text-xs text-on-surface-variant">
                {activeTab === 'bmi' ? 'Based on BMI 18.5–24.9' : 'Reference band: 11–14 kg/m³'}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Navy Body Fat % & FFMI */}
      {activeTab === 'bodyfat' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">Sex</span>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as 'male' | 'female')}
                  className={inputClass}
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Weight ({wtUnit})
                </span>
                <input
                  type="number"
                  step="0.5"
                  value={weightInput}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    weightKgRef.current = unit === 'imperial' ? lbsToKg(v) : v;
                    setWeightInput(v);
                  }}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Neck ({lenUnit})
                </span>
                <input
                  type="number"
                  step="0.2"
                  value={neckInput}
                  onChange={(e) => setNeckInput(Number(e.target.value))}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Waist ({lenUnit})
                </span>
                <input
                  type="number"
                  step="0.2"
                  value={waistInput}
                  onChange={(e) => setWaistInput(Number(e.target.value))}
                  className={inputClass}
                />
              </label>
              {sex === 'female' && (
                <label className="block space-y-1 col-span-2">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Hips ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.2"
                    value={hipInput}
                    onChange={(e) => setHipInput(Number(e.target.value))}
                    className={inputClass}
                  />
                </label>
              )}
            </div>

            <button
              type="button"
              disabled={navyBfPct === null}
              onClick={() => {
                if (navyBfPct === null) return;
                updateRegionalBiometrics(
                  {
                    bodyFatPct: navyBfPct,
                    neckCm: Math.round(neckCm * 10) / 10,
                    ...(sex === 'female' ? { hipsCm: Math.round(hipCm * 10) / 10 } : {}),
                  },
                  'Navy body fat estimate'
                );
                setSavedBfNotice(true);
                window.setTimeout(() => setSavedBfNotice(false), 2500);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] cursor-pointer disabled:opacity-45"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{savedBfNotice ? 'Saved to Profile' : 'Save Body Fat % to Profile'}</span>
            </button>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-4">
            <div className="rounded-[24px] bg-surface-container-low p-5 space-y-2">
              <span className="text-xs font-semibold text-on-surface-variant">
                U.S. Navy Body Fat
              </span>
              <p className="font-data text-3xl font-bold text-primary">
                {navyBfPct !== null ? `${navyBfPct.toFixed(1)}%` : '--'}
              </p>
              <span className="inline-flex rounded-full bg-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-on-secondary-container">
                {navyBfPct === null
                  ? 'Check inputs'
                  : sex === 'male'
                    ? navyBfPct < 14
                      ? 'Athletic'
                      : navyBfPct < 18
                        ? 'Fitness'
                        : navyBfPct < 25
                          ? 'Average'
                          : 'Above Target'
                    : navyBfPct < 21
                      ? 'Athletic'
                      : navyBfPct < 25
                        ? 'Fitness'
                        : navyBfPct < 32
                          ? 'Average'
                          : 'Above Target'}
              </span>
            </div>

            <div className="rounded-[24px] bg-surface-container-low p-5 space-y-2">
              <span className="text-xs font-semibold text-on-surface-variant">
                FFMI (Normalized)
              </span>
              <p className="font-data text-3xl font-bold text-on-surface">
                {bodyComp ? bodyComp.normalizedFfmi.toFixed(1) : '--'}
              </p>
              <span className="text-xs text-on-surface-variant">
                Raw FFMI: {bodyComp ? bodyComp.ffmi.toFixed(1) : '--'}
              </span>
            </div>

            <div className="rounded-[24px] bg-surface-container-low p-5">
              <span className="text-xs font-semibold text-on-surface-variant">Lean Body Mass</span>
              <p className="font-data text-2xl font-bold text-secondary mt-1">
                {bodyComp
                  ? `${(unit === 'imperial' ? kgToLbs(bodyComp.leanMassKg) : bodyComp.leanMassKg).toFixed(1)} ${wtUnit}`
                  : '--'}
              </p>
            </div>

            <div className="rounded-[24px] bg-surface-container-low p-5">
              <span className="text-xs font-semibold text-on-surface-variant">Fat Mass</span>
              <p className="font-data text-2xl font-bold text-tertiary mt-1">
                {bodyComp
                  ? `${(unit === 'imperial' ? kgToLbs(bodyComp.fatMassKg) : bodyComp.fatMassKg).toFixed(1)} ${wtUnit}`
                  : '--'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Calorie & Macro Planner */}
      {activeTab === 'energy' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">Age</span>
                <input
                  type="number"
                  min={14}
                  max={100}
                  value={age}
                  onChange={(e) => setAge(Number(e.target.value))}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">Sex</span>
                <select
                  value={sex}
                  onChange={(e) => setSex(e.target.value as 'male' | 'female')}
                  className={inputClass}
                >
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                </select>
              </label>
              <label className="block space-y-1 col-span-2 sm:col-span-1">
                <span className="text-xs font-semibold text-on-surface-variant">Activity</span>
                <select
                  value={activityFactor}
                  onChange={(e) => setActivityFactor(Number(e.target.value))}
                  className={inputClass}
                >
                  <option value={1.2}>Sedentary</option>
                  <option value={1.375}>Light</option>
                  <option value={1.55}>Moderate</option>
                  <option value={1.725}>Active</option>
                </select>
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-on-surface-variant">Daily Deficit / Surplus</span>
                <span className="font-data text-primary">
                  {calorieDelta > 0 ? `+${calorieDelta}` : calorieDelta} kcal/day
                </span>
              </div>
              <input
                type="range"
                min={-750}
                max={500}
                step={50}
                value={calorieDelta}
                onChange={(e) => setCalorieDelta(Number(e.target.value))}
                className="w-full vitalis-slider"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Protein (g/kg lean)
                </span>
                <input
                  type="number"
                  min={1.0}
                  max={2.6}
                  step={0.1}
                  value={proteinPerKg}
                  onChange={(e) => setProteinPerKg(Number(e.target.value))}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Target Weight ({wtUnit})
                </span>
                <input
                  type="number"
                  step="0.5"
                  value={targetWeightInput}
                  onChange={(e) => setTargetWeightInput(e.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </label>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-[24px] bg-surface-container-low p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-on-surface-variant">
                  <HeartPulse className="w-3.5 h-3.5 text-tertiary" />
                  <span>BMR</span>
                </div>
                <p className="font-data text-xl font-bold text-on-surface mt-1">{bmr}</p>
              </div>
              <div className="rounded-[24px] bg-surface-container-low p-4">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-on-surface-variant">
                  <Flame className="w-3.5 h-3.5 text-secondary" />
                  <span>TDEE</span>
                </div>
                <p className="font-data text-xl font-bold text-on-surface mt-1">{tdee}</p>
              </div>
              <div className="rounded-[24px] bg-secondary-container p-4">
                <span className="text-[11px] font-semibold text-on-secondary-container">
                  Target kcal
                </span>
                <p className="font-data text-xl font-bold text-on-secondary-container mt-1">
                  {macroPlan.targetCalories}
                </p>
              </div>
            </div>

            {/* Macro bar + grams */}
            <div className="rounded-[24px] bg-surface-container-low p-5 space-y-3">
              <div className="flex h-3 w-full rounded-full overflow-hidden bg-surface-container">
                {(() => {
                  const pKcal = Math.max(0, macroPlan.proteinGrams * 4);
                  const cKcal = Math.max(0, macroPlan.carbGrams * 4);
                  const fKcal = Math.max(0, macroPlan.fatGrams * 9);
                  const denom = Math.max(1, macroPlan.targetCalories, pKcal + cKcal + fKcal);
                  return (
                    <>
                      <div
                        style={{ width: `${Math.min(100, Math.round((pKcal / denom) * 100))}%` }}
                        className="bg-primary"
                      />
                      <div
                        style={{ width: `${Math.min(100, Math.round((cKcal / denom) * 100))}%` }}
                        className="bg-secondary"
                      />
                      <div
                        style={{ width: `${Math.min(100, Math.round((fKcal / denom) * 100))}%` }}
                        className="bg-tertiary"
                      />
                    </>
                  );
                })()}
              </div>

              <div className="grid grid-cols-3 gap-2 text-center font-data">
                <div>
                  <span className="block text-[11px] text-on-surface-variant">Protein</span>
                  <span className="text-base font-bold text-primary">
                    {macroPlan.proteinGrams}g
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-on-surface-variant">Carbs</span>
                  <span className="text-base font-bold text-secondary">{macroPlan.carbGrams}g</span>
                </div>
                <div>
                  <span className="block text-[11px] text-on-surface-variant">Fat</span>
                  <span className="text-base font-bold text-tertiary">{macroPlan.fatGrams}g</span>
                </div>
              </div>

              <div className="pt-2 border-t border-outline-variant/25 flex flex-wrap justify-between gap-2 text-xs font-data text-on-surface-variant">
                <span>
                  Projected pace:{' '}
                  <strong className="text-on-surface">
                    {macroPlan.weeklyWeightDeltaKg > 0 ? '+' : ''}
                    {(unit === 'imperial'
                      ? kgToLbs(macroPlan.weeklyWeightDeltaKg)
                      : macroPlan.weeklyWeightDeltaKg
                    ).toFixed(2)}{' '}
                    {wtUnit}/wk
                  </strong>
                </span>
                <span>
                  {macroPlan.weeksToTarget !== null
                    ? `ETA: ~${macroPlan.weeksToTarget} wks`
                    : 'Set target weight for ETA'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Strength 1RM */}
      {activeTab === 'strength' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-on-surface-variant">
                Lift Load ({wtUnit})
              </span>
              <input
                type="number"
                min={1}
                step={2.5}
                value={liftWeight}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  liftWeightKgRef.current = unit === 'imperial' ? lbsToKg(v) : v;
                  setLiftWeight(v);
                }}
                className={inputClass}
              />
            </label>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-semibold">
                <span className="text-on-surface-variant">Completed Reps</span>
                <span className="font-data text-primary">{liftReps} reps</span>
              </div>
              <input
                type="range"
                min={1}
                max={15}
                value={liftReps}
                onChange={(e) => setLiftReps(Number(e.target.value))}
                className="w-full vitalis-slider"
              />
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-[24px] bg-surface-container-low p-5 flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-on-surface-variant block">
                  Estimated 1-Rep Max (Epley)
                </span>
                <span className="text-xs text-on-surface-variant">
                  Training loads scaled automatically
                </span>
              </div>
              <span className="font-data text-3xl font-bold text-primary">
                {oneRmDisplay.toFixed(1)} {wtUnit}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {[0.9, 0.8, 0.7, 0.6].map((pct) => (
                <div key={pct} className="rounded-2xl bg-surface-container-low p-3 text-center">
                  <span className="block font-data text-[11px] font-semibold text-on-surface-variant">
                    {Math.round(pct * 100)}% 1RM
                  </span>
                  <span className="font-data text-sm font-bold text-on-surface mt-1 block">
                    {(oneRmDisplay * pct).toFixed(0)} {wtUnit}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Weekly Consistency & Habit Streak Matrix */}
      {activeTab === 'habits' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-on-surface">
                7-Day Rolling Consistency Matrix
              </h3>
              <p className="text-xs text-on-surface-variant">
                Tap any cell to log your daily check-ins. Stored privately in local profile.
              </p>
            </div>
            <div className="flex items-center gap-2 font-data text-xs">
              <span className="px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container font-semibold">
                {habitStats.adherencePct}% Weekly
              </span>
              <span className="px-3 py-1.5 rounded-full bg-surface-container-low text-on-surface font-semibold">
                {habitStats.streak}d Streak
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <table className="w-full min-w-[460px] border-separate border-spacing-y-2">
              <thead>
                <tr>
                  <th className="text-left text-[11px] font-semibold text-on-surface-variant pr-3">
                    Habit
                  </th>
                  {last7Days.map((d) => (
                    <th key={d.iso} className="text-center pb-1">
                      <span className="block text-[10px] font-semibold text-on-surface-variant">
                        {d.dayLabel}
                      </span>
                      <span className="block font-data text-xs font-bold text-on-surface">
                        {d.numLabel}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {HABIT_KEYS.map((hk) => (
                  <tr key={hk.key}>
                    <td className="text-xs font-semibold text-on-surface pr-3 whitespace-nowrap">
                      {hk.label}
                    </td>
                    {last7Days.map((d) => {
                      const done = Boolean(habitStats.byDate.get(d.iso)?.[hk.key]);
                      return (
                        <td key={d.iso} className="text-center">
                          <button
                            type="button"
                            onClick={() => toggleHabitForDate(d.iso, hk.key)}
                            aria-label={`${hk.label} on ${d.iso}: ${done ? 'done' : 'not done'}`}
                            className={`w-9 h-9 mx-auto rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                              done
                                ? 'bg-primary text-on-primary shadow-xs'
                                : 'bg-surface-container-low text-transparent hover:bg-surface-container'
                            }`}
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
