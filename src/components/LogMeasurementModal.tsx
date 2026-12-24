import React, { useEffect, useRef, useState } from 'react';
import { Activity, Dumbbell, ScanLine, X } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import type { BodyRegionId, RegionalBiometrics } from '../types/health';
import {
  cmToFeetInches,
  cmToInches,
  feetInchesToCm,
  inchesToCm,
  kgToLbs,
  lbsToKg,
} from '../utils/bmiMath';
import { Modal } from './Modal';

export type LogModalTab = 'body' | 'regional' | 'gym';

interface LogMeasurementModalProps {
  open: boolean;
  initialTab?: LogModalTab;
  initialRegion?: BodyRegionId;
  onClose: () => void;
}

const ZONES: Array<{ id: BodyRegionId; label: string }> = [
  { id: 'chest', label: 'Chest & Cardio' },
  { id: 'core', label: 'Core & Metabolic' },
  { id: 'arms', label: 'Arms & Shoulders' },
  { id: 'legs', label: 'Legs & Lower' },
  { id: 'head', label: 'Head, Neck & Recovery' },
];

function getLocalDateIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalTimeStr(): string {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function combineLocalDateTime(dateStr: string, timeStr: string): string {
  const d = dateStr.trim() || getLocalDateIso();
  const t = timeStr.trim() || getLocalTimeStr();
  return `${d}T${t}`;
}

export function LogMeasurementModal({
  open,
  initialTab = 'body',
  initialRegion = 'chest',
  onClose,
}: LogMeasurementModalProps) {
  const {
    profile,
    latestMeasurement,
    addMeasurement,
    updateRegionalBiometrics,
    addWorkoutSet,
  } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';
  const lenUnit = isImperial ? 'in' : 'cm';
  const wtUnit = isImperial ? 'lb' : 'kg';

  const [tab, setTab] = useState<LogModalTab>(initialTab);
  const [region, setRegion] = useState<BodyRegionId>(initialRegion);
  const [date, setDate] = useState(getLocalDateIso);
  const [time, setTime] = useState(getLocalTimeStr);

  // Body check-in state
  const [weightInput, setWeightInput] = useState('');
  const [feetInput, setFeetInput] = useState('');
  const [inchesInput, setInchesInput] = useState('');
  const [cmInput, setCmInput] = useState('');
  const [hrInput, setHrInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [bodyFatCheckInInput, setBodyFatCheckInInput] = useState('');

  // Regional stats state
  const [chestTape, setChestTape] = useState('');
  const [chestBreadth, setChestBreadth] = useState('');
  const [shoulderTape, setShoulderTape] = useState('');
  const [systolicBp, setSystolicBp] = useState('');
  const [diastolicBp, setDiastolicBp] = useState('');
  const [spo2, setSpo2] = useState('');
  const [respiration, setRespiration] = useState('');

  const [bodyFat, setBodyFat] = useState('');
  const [hipsTape, setHipsTape] = useState('');

  const [bicepR, setBicepR] = useState('');
  const [bicepL, setBicepL] = useState('');
  const [forearmTape, setForearmTape] = useState('');
  const [gripInput, setGripInput] = useState('');

  const [thighTape, setThighTape] = useState('');
  const [calfTape, setCalfTape] = useState('');
  const [stepsInput, setStepsInput] = useState('');

  const [neckTape, setNeckTape] = useState('');
  const [sleepHrs, setSleepHrs] = useState('');
  const [hrvInput, setHrvInput] = useState('');
  const [hydrationInput, setHydrationInput] = useState('');

  // Gym set state
  const [exercise, setExercise] = useState('');
  const [zone, setZone] = useState<BodyRegionId>(initialRegion);
  const [liftLoad, setLiftLoad] = useState('');
  const [reps, setReps] = useState('8');
  const [sets, setSets] = useState('3');
  const [rpe, setRpe] = useState('');

  const [error, setError] = useState<string | null>(null);

  const fmtCm = (cm?: number) => {
    if (!cm || cm <= 0) return '';
    return isImperial ? cmToInches(cm).toFixed(1) : cm.toFixed(1);
  };

  // Only initialize/reset fields when modal transitions open: false -> true
  // so background cloud sync never wipes what the user is actively typing.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;

    setTab(initialTab);
    setRegion(initialRegion);
    setZone(initialRegion);
    setError(null);
    setDate(getLocalDateIso());
    setTime(getLocalTimeStr());

    if (profile.heightCm) {
      if (isImperial) {
        const fi = cmToFeetInches(profile.heightCm);
        setFeetInput(String(fi.feet));
        setInchesInput(String(fi.inches));
      } else {
        setCmInput(String(Math.round(profile.heightCm * 10) / 10));
      }
    } else {
      setFeetInput('');
      setInchesInput('');
      setCmInput('');
    }
    if (latestMeasurement) {
      setWeightInput(
        isImperial
          ? kgToLbs(latestMeasurement.weightKg).toFixed(1)
          : latestMeasurement.weightKg.toFixed(1)
      );
      setHrInput(latestMeasurement.restingHrBpm ? String(latestMeasurement.restingHrBpm) : '');
      setWaistInput(fmtCm(latestMeasurement.waistCm));
      setBodyFatCheckInInput(
        latestMeasurement.bodyFatPct !== undefined ? String(latestMeasurement.bodyFatPct) : ''
      );
    } else {
      setWeightInput('');
      setHrInput('');
      setWaistInput('');
      setBodyFatCheckInInput('');
    }

    const r = profile.regional;
    setChestTape(fmtCm(r.chestCm));
    setChestBreadth(fmtCm(r.chestBreadthCm));
    setShoulderTape(fmtCm(r.shoulderCm));
    setSystolicBp(r.systolicBp ? String(r.systolicBp) : '');
    setDiastolicBp(r.diastolicBp ? String(r.diastolicBp) : '');
    setSpo2(r.spo2Pct ? String(r.spo2Pct) : '');
    setRespiration(r.respirationBpm ? String(r.respirationBpm) : '');

    setBodyFat(r.bodyFatPct ? String(r.bodyFatPct) : '');
    setHipsTape(fmtCm(r.hipsCm));

    setBicepR(fmtCm(r.bicepRightCm));
    setBicepL(fmtCm(r.bicepLeftCm));
    setForearmTape(fmtCm(r.forearmCm));
    setGripInput(
      r.gripStrengthKg
        ? isImperial
          ? kgToLbs(r.gripStrengthKg).toFixed(0)
          : r.gripStrengthKg.toFixed(1)
        : ''
    );

    setThighTape(fmtCm(r.thighCm));
    setCalfTape(fmtCm(r.calfCm));
    setStepsInput(r.dailySteps ? String(r.dailySteps) : '');

    setNeckTape(fmtCm(r.neckCm));
    setSleepHrs(r.sleepHours ? String(r.sleepHours) : '');
    setHrvInput(r.hrvMs ? String(r.hrvMs) : '');
    setHydrationInput(
      r.hydrationLiters
        ? isImperial
          ? Math.round(r.hydrationLiters * 33.814).toString()
          : r.hydrationLiters.toFixed(1)
        : ''
    );
  });

  if (!open) return null;

  const parseLenToCmOrNull = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const v = Number(raw);
    if (!Number.isFinite(v) || v <= 0) return null;
    const cm = isImperial ? inchesToCm(v) : v;
    return Math.round(cm * 10) / 10;
  };

  const parseLenToCm = (raw: string): number | undefined => {
    const val = parseLenToCmOrNull(raw);
    return val === null ? undefined : val;
  };

  const parsePosNumOrNull = (raw: string): number | null => {
    if (!raw.trim()) return null;
    const v = Number(raw);
    if (!Number.isFinite(v) || v <= 0) return null;
    return v;
  };

  const parsePosNum = (raw: string): number | undefined => {
    const val = parsePosNumOrNull(raw);
    return val === null ? undefined : val;
  };

  function handleBodySubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsedWeight = Number(weightInput);
    if (!Number.isFinite(parsedWeight) || parsedWeight <= 0) {
      setError('Enter a valid positive weight.');
      return;
    }

    let heightCm = 0;
    if (isImperial) {
      const feet = Number(feetInput || '0');
      const inches = Number(inchesInput || '0');
      heightCm = feetInchesToCm(feet, inches);
    } else {
      heightCm = Number(cmInput);
    }

    if (!Number.isFinite(heightCm) || heightCm <= 0) {
      setError('Enter a valid positive height.');
      return;
    }

    const weightKg = isImperial ? lbsToKg(parsedWeight) : parsedWeight;
    const hr = parsePosNum(hrInput);
    const waist = parseLenToCm(waistInput);
    const bf = parsePosNum(bodyFatCheckInInput);

    addMeasurement({
      recordedAt: combineLocalDateTime(date, time),
      weightKg,
      heightCm,
      restingHrBpm: hr ? Math.round(hr) : undefined,
      waistCm: waist,
      bodyFatPct: bf && bf < 80 ? Math.round(bf * 10) / 10 : undefined,
    });
    onClose();
  }

  function handleRegionalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const patch: { [K in keyof RegionalBiometrics]?: RegionalBiometrics[K] | null } = {};
    const label = ZONES.find((z) => z.id === region)?.label || 'Region stats';

    if (region === 'chest') {
      patch.chestCm = parseLenToCmOrNull(chestTape);
      patch.chestBreadthCm = parseLenToCmOrNull(chestBreadth);
      patch.shoulderCm = parseLenToCmOrNull(shoulderTape);
      const sys = parsePosNumOrNull(systolicBp);
      patch.systolicBp = sys === null ? null : Math.round(sys);
      const dia = parsePosNumOrNull(diastolicBp);
      patch.diastolicBp = dia === null ? null : Math.round(dia);
      const ox = parsePosNumOrNull(spo2);
      patch.spo2Pct = ox === null ? null : Math.min(100, Math.round(ox * 10) / 10);
      const resp = parsePosNumOrNull(respiration);
      patch.respirationBpm = resp === null ? null : Math.round(resp * 10) / 10;
    } else if (region === 'core') {
      const bf = parsePosNumOrNull(bodyFat);
      patch.bodyFatPct = bf === null ? null : Math.round(bf * 10) / 10;
      patch.hipsCm = parseLenToCmOrNull(hipsTape);
    } else if (region === 'arms') {
      patch.bicepRightCm = parseLenToCmOrNull(bicepR);
      patch.bicepLeftCm = parseLenToCmOrNull(bicepL);
      patch.forearmCm = parseLenToCmOrNull(forearmTape);
      patch.shoulderCm = parseLenToCmOrNull(shoulderTape);
      const g = parsePosNumOrNull(gripInput);
      patch.gripStrengthKg =
        g === null ? null : Math.round((isImperial ? lbsToKg(g) : g) * 10) / 10;
    } else if (region === 'legs') {
      patch.thighCm = parseLenToCmOrNull(thighTape);
      patch.calfCm = parseLenToCmOrNull(calfTape);
      patch.hipsCm = parseLenToCmOrNull(hipsTape);
      const st = parsePosNumOrNull(stepsInput);
      patch.dailySteps = st === null ? null : Math.round(st);
    } else if (region === 'head') {
      patch.neckCm = parseLenToCmOrNull(neckTape);
      const sl = parsePosNumOrNull(sleepHrs);
      patch.sleepHours = sl === null ? null : Math.round(sl * 10) / 10;
      const hv = parsePosNumOrNull(hrvInput);
      patch.hrvMs = hv === null ? null : Math.round(hv);
      const hy = parsePosNumOrNull(hydrationInput);
      patch.hydrationLiters =
        hy === null ? null : Math.round((isImperial ? hy / 33.814 : hy) * 100) / 100;
    }

    updateRegionalBiometrics(patch, label, combineLocalDateTime(date, time));
    onClose();
  }

  function handleGymSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!exercise.trim()) {
      setError('Enter an exercise name.');
      return;
    }

    const parsedLoad = liftLoad.trim() ? Number(liftLoad) : 0;
    const parsedReps = Number(reps);
    const parsedSets = Number(sets);
    if (!Number.isFinite(parsedLoad) || parsedLoad < 0) {
      setError('Enter a valid load (0 for bodyweight).');
      return;
    }
    if (!Number.isFinite(parsedReps) || parsedReps <= 0 || !Number.isFinite(parsedSets) || parsedSets <= 0) {
      setError('Reps and sets must be positive.');
      return;
    }

    const weightKg = isImperial ? lbsToKg(parsedLoad) : parsedLoad;
    const parsedRpe = rpe.trim() ? Number(rpe) : undefined;

    addWorkoutSet({
      recordedAt: date,
      exercise,
      zone,
      weightKg,
      reps: parsedReps,
      sets: parsedSets,
      rpe: parsedRpe && Number.isFinite(parsedRpe) ? parsedRpe : undefined,
    });
    setExercise('');
    setLiftLoad('');
    setRpe('');
    onClose();
  }

  const inputClass =
    'w-full rounded-2xl bg-surface-container-low border border-outline-variant/55 px-3.5 py-2.5 text-sm font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <Modal
      open={open}
      onClose={onClose}
      ariaLabel={
        tab === 'body' ? 'Log Body Check-In' : tab === 'regional' ? 'Log Region Metrics' : 'Log Gym Set'
      }
      overlayClassName="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4"
      contentClassName="w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-surface-container-lowest p-6 shadow-2xl dark:border dark:border-outline-variant/25 max-h-[92vh] overflow-y-auto"
    >
        <div className="flex items-center justify-between mb-4">
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-on-surface-variant block">
              Vitalis Telemetry Logger
            </span>
            <h2 className="text-lg font-bold text-on-surface">
              {tab === 'body'
                ? 'Log Body Check-In'
                : tab === 'regional'
                  ? `Log ${ZONES.find((z) => z.id === region)?.label}`
                  : 'Log Gym Set'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-full text-on-surface-variant hover:bg-surface-container cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Way Mode Switcher */}
        <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-surface-container-low mb-5">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setTab('body');
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              tab === 'body'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Body</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setTab('regional');
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              tab === 'regional'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" />
            <span>Region</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setTab('gym');
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              tab === 'gym'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Dumbbell className="w-3.5 h-3.5" />
            <span>Gym Set</span>
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-2xl bg-error-container px-4 py-2.5 text-xs font-medium text-on-error-container">
            {error}
          </div>
        )}

        {tab === 'body' && (
          <form onSubmit={handleBodySubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Time
                </label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Weight ({wtUnit})
              </label>
              <input
                type="number"
                step="0.1"
                value={weightInput}
                onChange={(e) => setWeightInput(e.target.value)}
                placeholder={isImperial ? '162.5' : '73.7'}
                required
                className={inputClass}
              />
            </div>

            {isImperial ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                    Height (ft)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="8"
                    value={feetInput}
                    onChange={(e) => setFeetInput(e.target.value)}
                    placeholder="5"
                    required
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                    Height (in)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="11"
                    value={inchesInput}
                    onChange={(e) => setInchesInput(e.target.value)}
                    placeholder="10"
                    required
                    className={inputClass}
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Height (cm)
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={cmInput}
                  onChange={(e) => setCmInput(e.target.value)}
                  placeholder="178"
                  required
                  className={inputClass}
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Resting HR (bpm)
                </label>
                <input
                  type="number"
                  value={hrInput}
                  onChange={(e) => setHrInput(e.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Waist ({lenUnit})
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={waistInput}
                  onChange={(e) => setWaistInput(e.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Body Fat (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="2"
                  max="75"
                  value={bodyFatCheckInInput}
                  onChange={(e) => setBodyFatCheckInInput(e.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full rounded-full bg-primary hover:bg-secondary py-3 text-sm font-semibold text-on-primary shadow-[var(--shadow-cta)] transition-all cursor-pointer"
            >
              Save Body Check-In
            </button>
          </form>
        )}

        {tab === 'regional' && (
          <form onSubmit={handleRegionalSubmit} className="space-y-4">
            {/* Region Pill Switcher */}
            <div className="flex flex-wrap gap-1.5">
              {ZONES.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  onClick={() => setRegion(z.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                    region === z.id
                      ? 'bg-secondary-container text-on-secondary-container'
                      : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {z.label}
                </button>
              ))}
            </div>

            {/* Date & Time */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Time
                </label>
                <input
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            {region === 'chest' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Chest Circumference ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={chestTape}
                    onChange={(e) => setChestTape(e.target.value)}
                    placeholder={isImperial ? '41.0' : '104.0'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Chest Width / Span ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={chestBreadth}
                    onChange={(e) => setChestBreadth(e.target.value)}
                    placeholder={isImperial ? '14.5' : '37.0'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Shoulder Span ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={shoulderTape}
                    onChange={(e) => setShoulderTape(e.target.value)}
                    placeholder={isImperial ? '47.5' : '120.5'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Blood Oxygen SpO₂ (%)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    min="70"
                    max="100"
                    value={spo2}
                    onChange={(e) => setSpo2(e.target.value)}
                    placeholder="98"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Systolic BP (mmHg)
                  </span>
                  <input
                    type="number"
                    value={systolicBp}
                    onChange={(e) => setSystolicBp(e.target.value)}
                    placeholder="118"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Diastolic BP (mmHg)
                  </span>
                  <input
                    type="number"
                    value={diastolicBp}
                    onChange={(e) => setDiastolicBp(e.target.value)}
                    placeholder="76"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1 col-span-2">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Resting Respiration (breaths/min)
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    value={respiration}
                    onChange={(e) => setRespiration(e.target.value)}
                    placeholder="14"
                    className={inputClass}
                  />
                </label>
              </div>
            )}

            {region === 'core' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Body Fat (%)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={bodyFat}
                    onChange={(e) => setBodyFat(e.target.value)}
                    placeholder="15.5"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Hip Circumference ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={hipsTape}
                    onChange={(e) => setHipsTape(e.target.value)}
                    placeholder={isImperial ? '38.0' : '96.5'}
                    className={inputClass}
                  />
                </label>
              </div>
            )}

            {region === 'arms' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Right Bicep ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={bicepR}
                    onChange={(e) => setBicepR(e.target.value)}
                    placeholder={isImperial ? '15.0' : '38.0'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Left Bicep ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={bicepL}
                    onChange={(e) => setBicepL(e.target.value)}
                    placeholder={isImperial ? '14.9' : '37.8'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Forearm ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={forearmTape}
                    onChange={(e) => setForearmTape(e.target.value)}
                    placeholder={isImperial ? '11.8' : '30.0'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Grip Strength ({wtUnit})
                  </span>
                  <input
                    type="number"
                    step="0.5"
                    value={gripInput}
                    onChange={(e) => setGripInput(e.target.value)}
                    placeholder={isImperial ? '115' : '52'}
                    className={inputClass}
                  />
                </label>
              </div>
            )}

            {region === 'legs' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Mid-Thigh ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={thighTape}
                    onChange={(e) => setThighTape(e.target.value)}
                    placeholder={isImperial ? '23.0' : '58.5'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Calf ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={calfTape}
                    onChange={(e) => setCalfTape(e.target.value)}
                    placeholder={isImperial ? '15.2' : '38.5'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Hips / Glutes ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={hipsTape}
                    onChange={(e) => setHipsTape(e.target.value)}
                    placeholder={isImperial ? '38.0' : '96.5'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Daily Steps
                  </span>
                  <input
                    type="number"
                    value={stepsInput}
                    onChange={(e) => setStepsInput(e.target.value)}
                    placeholder="8500"
                    className={inputClass}
                  />
                </label>
              </div>
            )}

            {region === 'head' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Neck Circumference ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={neckTape}
                    onChange={(e) => setNeckTape(e.target.value)}
                    placeholder={isImperial ? '15.5' : '39.5'}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Sleep Duration (hrs)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={sleepHrs}
                    onChange={(e) => setSleepHrs(e.target.value)}
                    placeholder="7.8"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    HRV (ms RMSSD)
                  </span>
                  <input
                    type="number"
                    value={hrvInput}
                    onChange={(e) => setHrvInput(e.target.value)}
                    placeholder="64"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-semibold text-on-surface-variant">
                    Hydration ({isImperial ? 'oz' : 'L'})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={hydrationInput}
                    onChange={(e) => setHydrationInput(e.target.value)}
                    placeholder={isImperial ? '84' : '2.5'}
                    className={inputClass}
                  />
                </label>
              </div>
            )}

            <button
              type="submit"
              className="w-full rounded-full bg-primary hover:bg-secondary py-3 text-sm font-semibold text-on-primary shadow-[var(--shadow-cta)] transition-all cursor-pointer"
            >
              Save Region Metrics
            </button>
          </form>
        )}

        {tab === 'gym' && (
          <form onSubmit={handleGymSubmit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Date
                </label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Anatomical Zone
                </label>
                <select
                  value={zone}
                  onChange={(e) => setZone(e.target.value as BodyRegionId)}
                  className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/55 px-3 py-2.5 text-sm font-semibold text-on-surface"
                >
                  {ZONES.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                Exercise Name
              </label>
              <input
                type="text"
                value={exercise}
                onChange={(e) => setExercise(e.target.value)}
                placeholder="e.g. Barbell Bench Press"
                required
                className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/55 px-3.5 py-2.5 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Load ({wtUnit})
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={liftLoad}
                  onChange={(e) => setLiftLoad(e.target.value)}
                  placeholder="0"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Reps
                </label>
                <input
                  type="number"
                  min="1"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                  Sets
                </label>
                <input
                  type="number"
                  min="1"
                  value={sets}
                  onChange={(e) => setSets(e.target.value)}
                  required
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-on-surface-variant mb-1.5">
                RPE (optional, 1–10)
              </label>
              <input
                type="number"
                step="0.5"
                min="1"
                max="10"
                value={rpe}
                onChange={(e) => setRpe(e.target.value)}
                placeholder="8.0"
                className={inputClass}
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-full bg-primary hover:bg-secondary py-3 text-sm font-semibold text-on-primary shadow-[var(--shadow-cta)] transition-all cursor-pointer"
            >
              Save Workout Set
            </button>
          </form>
        )}
    </Modal>
  );
}
