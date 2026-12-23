import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Brain,
  Droplets,
  Dumbbell,
  Footprints,
  Gauge,
  HeartPulse,
  Moon,
  Plus,
  Ruler,
  Scale,
  ScanLine,
  TrendingUp,
  Wind,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { getChartPalette } from '../components/chartTheme';
import { IllustrativeBodyMap } from '../components/IllustrativeBodyMap';
import type { LogModalTab } from '../components/LogMeasurementModal';
import { useHealth } from '../context/HealthContext';
import { useTheme } from '../context/ThemeContext';
import type { ActiveView, BodyRegionId, BodyViewSelection } from '../types/health';
import {
  calculateBmrMifflinStJeor,
  calculateHealthyMidpointKg,
  calculatePonderalIndex,
  calculateWaistToHeightRatio,
  cmToFeetInches,
  cmToInches,
  estimateOneRepMaxKg,
  getBmiSummary,
  kgToLbs,
} from '../utils/bmiMath';

interface BodyOverviewViewProps {
  onNavigate: (view: ActiveView) => void;
  onOpenLogModal: (tab?: LogModalTab, region?: BodyRegionId) => void;
}

const ALL_ZONES: BodyRegionId[] = ['head', 'chest', 'core', 'arms', 'legs'];

export function BodyOverviewView({ onNavigate, onOpenLogModal }: BodyOverviewViewProps) {
  const { profile, latestMeasurement, previousMeasurement } = useHealth();
  const { resolvedTheme } = useTheme();
  const palette = getChartPalette(resolvedTheme);

  const [selectedRegion, setSelectedRegion] = useState<BodyViewSelection>('full');
  const isImperial = profile.unitSystem === 'imperial';
  const unitWeight = isImperial ? 'lb' : 'kg';
  const unitLen = isImperial ? 'in' : 'cm';
  const reg = profile.regional;

  const fmtLenVal = (cm?: number) => {
    if (!cm || cm <= 0) return '--';
    return isImperial ? cmToInches(cm).toFixed(1) : cm.toFixed(1);
  };

  const fmtWtVal = (kg?: number, decimals = 1) => {
    if (!kg || kg <= 0) return '--';
    return isImperial ? kgToLbs(kg).toFixed(decimals) : kg.toFixed(decimals);
  };

  const summary = latestMeasurement
    ? getBmiSummary(latestMeasurement.weightKg, latestMeasurement.heightCm)
    : null;

  // Piecewise linear mapping matching the 4 equal-width clinical BMI bar segments:
  // Seg 1 (<18.5): 4..24% | Seg 2 (18.5..25): 26..49% | Seg 3 (25..30): 51..74% | Seg 4 (30+): 76..96%
  const bmiMarkerPct = useMemo(() => {
    if (!summary) return null;
    const b = summary.bmi;
    if (b < 18.5) {
      const t = Math.max(0, Math.min(1, (b - 14) / (18.5 - 14)));
      return 4 + t * 20;
    }
    if (b < 25) {
      const t = (b - 18.5) / (25 - 18.5);
      return 26 + t * 23;
    }
    if (b < 30) {
      const t = (b - 25) / (30 - 25);
      return 51 + t * 23;
    }
    const t = Math.max(0, Math.min(1, (b - 30) / (40 - 30)));
    return 76 + t * 20;
  }, [summary]);

  const weightText = latestMeasurement ? fmtWtVal(latestMeasurement.weightKg, 1) : '--';

  const weightDeltaKg =
    latestMeasurement && previousMeasurement
      ? latestMeasurement.weightKg - previousMeasurement.weightKg
      : null;

  const weightDeltaText =
    weightDeltaKg !== null
      ? `${weightDeltaKg >= 0 ? '+' : ''}${(isImperial
          ? kgToLbs(weightDeltaKg)
          : weightDeltaKg
        ).toFixed(1)} ${unitWeight}`
      : null;

  const heightText = latestMeasurement
    ? isImperial
      ? (() => {
          const { feet, inches } = cmToFeetInches(latestMeasurement.heightCm);
          return `${feet}' ${inches}"`;
        })()
      : `${latestMeasurement.heightCm.toFixed(0)} cm`
    : '--';

  const rangeText = summary
    ? isImperial
      ? `${kgToLbs(summary.healthyWeightRangeKg[0]).toFixed(0)}–${kgToLbs(
          summary.healthyWeightRangeKg[1]
        ).toFixed(0)} lb`
      : `${summary.healthyWeightRangeKg[0].toFixed(1)}–${summary.healthyWeightRangeKg[1].toFixed(1)} kg`
    : '--';

  const weightWindowPct = useMemo(() => {
    if (!latestMeasurement || !summary) return null;
    const [minKg, maxKg] = summary.healthyWeightRangeKg;
    const span = Math.max(1, maxKg - minKg);
    const low = minKg - span * 0.35;
    const high = maxKg + span * 0.35;
    return Math.min(96, Math.max(4, ((latestMeasurement.weightKg - low) / (high - low)) * 100));
  }, [latestMeasurement, summary]);

  const midpointKg = latestMeasurement
    ? calculateHealthyMidpointKg(latestMeasurement.heightCm)
    : null;

  const midpointText = midpointKg
    ? isImperial
      ? `${kgToLbs(midpointKg).toFixed(0)} lb`
      : `${midpointKg.toFixed(1)} kg`
    : '--';

  const rhr = latestMeasurement?.restingHrBpm ?? null;
  const rhrTier =
    rhr === null
      ? 'Not logged'
      : rhr < 55
        ? 'Athletic'
        : rhr <= 68
          ? 'Optimal'
          : rhr <= 82
            ? 'Normal'
            : 'Elevated';

  const waistValueText = fmtLenVal(latestMeasurement?.waistCm);

  const whtr =
    latestMeasurement?.waistCm && latestMeasurement?.heightCm
      ? calculateWaistToHeightRatio(latestMeasurement.waistCm, latestMeasurement.heightCm)
      : null;

  const ponderal = latestMeasurement
    ? calculatePonderalIndex(latestMeasurement.weightKg, latestMeasurement.heightCm)
    : null;

  const setsByZone = useMemo(() => {
    const map: Record<BodyRegionId, number> = {
      head: 0,
      chest: 0,
      core: 0,
      arms: 0,
      legs: 0,
    };
    for (const w of profile.workouts) {
      map[w.zone] += w.sets;
    }
    return map;
  }, [profile.workouts]);

  const totalSets = useMemo(
    () => Object.values(setsByZone).reduce((a, b) => a + b, 0),
    [setsByZone]
  );

  const maxZoneSets = Math.max(1, ...Object.values(setsByZone));

  const zoneStats = (z: BodyRegionId) => {
    const list = profile.workouts.filter((w) => w.zone === z);
    const sets = list.reduce((a, w) => a + w.sets, 0);
    const volKg = list.reduce((a, w) => a + w.weightKg * w.reps * w.sets, 0);
    let best1RmKg = 0;
    for (const w of list) {
      const est = estimateOneRepMaxKg(w.weightKg, w.reps);
      if (est > best1RmKg) best1RmKg = est;
    }
    return {
      sets,
      volText:
        volKg > 0
          ? isImperial
            ? `${Math.round(kgToLbs(volKg)).toLocaleString()} lb`
            : `${Math.round(volKg).toLocaleString()} kg`
          : '--',
      best1RmKg,
      best1RmText:
        best1RmKg > 0
          ? isImperial
            ? `${kgToLbs(best1RmKg).toFixed(0)} lb`
            : `${best1RmKg.toFixed(1)} kg`
          : '--',
      latestEx: list.length > 0 ? list[list.length - 1].exercise : null,
    };
  };

  const sparklineData = useMemo(
    () =>
      profile.measurements.map((m) => {
        const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(m.recordedAt);
        const d = iso
          ? new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]))
          : new Date(m.recordedAt);
        return {
          label: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
          bmi: m.bmi,
        };
      }),
    [profile.measurements]
  );

  // Derived Regional Ratios
  const chestToWaist =
    reg.chestCm && latestMeasurement?.waistCm
      ? (reg.chestCm / latestMeasurement.waistCm).toFixed(2)
      : null;

  const shoulderToWaist =
    reg.shoulderCm && latestMeasurement?.waistCm
      ? (reg.shoulderCm / latestMeasurement.waistCm).toFixed(2)
      : null;

  const waistToHip =
    latestMeasurement?.waistCm && reg.hipsCm
      ? (latestMeasurement.waistCm / reg.hipsCm).toFixed(2)
      : null;

  const bodyFatPct = reg.bodyFatPct ?? latestMeasurement?.bodyFatPct;
  const leanMassKg =
    latestMeasurement && bodyFatPct && bodyFatPct > 0 && bodyFatPct < 75
      ? latestMeasurement.weightKg * (1 - bodyFatPct / 100)
      : null;

  const estBmr =
    latestMeasurement && profile.ageYears && profile.biologicalSex
      ? calculateBmrMifflinStJeor(
          latestMeasurement.weightKg,
          latestMeasurement.heightCm,
          profile.ageYears,
          profile.biologicalSex
        )
      : null;

  const whrTargetLabel =
    profile.biologicalSex === 'female'
      ? 'Target < 0.85'
      : profile.biologicalSex === 'male'
        ? 'Target < 0.90'
        : 'Target < 0.85 / 0.90';

  const bpLabel = useMemo(() => {
    if (!reg.systolicBp || !reg.diastolicBp) return 'Not logged';
    if (reg.systolicBp < 120 && reg.diastolicBp < 80) return 'Normal';
    if (reg.systolicBp < 130 && reg.diastolicBp < 80) return 'Elevated';
    return 'High BP';
  }, [reg.systolicBp, reg.diastolicBp]);

  const armDiffCm =
    reg.bicepRightCm && reg.bicepLeftCm
      ? Math.abs(reg.bicepRightCm - reg.bicepLeftCm)
      : null;

  const cardShell =
    'rounded-[28px] bg-surface-container-lowest p-5 xl:p-6 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] transition-shadow flex flex-col justify-between gap-4';

  const pulseWaveSvg = (
    <div className="pt-1">
      <svg viewBox="0 0 260 38" className="w-full h-9 overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="pulseWaveGrad" x1="0" y1="0" x2="1" y2="0">
            <stop
              offset="0%"
              stopColor={rhr !== null ? palette.tertiary : palette.refLine}
              stopOpacity="0.18"
            />
            <stop
              offset="50%"
              stopColor={rhr !== null ? palette.tertiary : palette.refLine}
              stopOpacity="0.9"
            />
            <stop
              offset="100%"
              stopColor={rhr !== null ? palette.tertiary : palette.refLine}
              stopOpacity="0.18"
            />
          </linearGradient>
        </defs>
        <path
          d="M2 24 H54 L66 17 L76 28 L88 6 L100 33 L112 20 L122 24 H172 L182 12 L192 30 L202 22 L212 24 H258"
          fill="none"
          stroke="url(#pulseWaveGrad)"
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );

  function renderChestBento() {
    const cs = zoneStats('chest');
    return (
      <>
        {/* 1. Chest Circumference & Width */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Ruler className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Chest &amp; Width
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold whitespace-nowrap shrink-0">
              Span {fmtLenVal(reg.chestBreadthCm)} {reg.chestBreadthCm ? unitLen : ''}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.chestCm)}
            </span>
            {reg.chestCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant">Chest-to-Waist Taper</span>
            <span className="font-data font-bold text-on-surface">
              {chestToWaist ? `${chestToWaist}×` : '--'}
            </span>
          </div>
        </article>

        {/* 2. Resting Heart Rate */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-tertiary-fixed/65 dark:bg-tertiary-container/45 text-tertiary flex items-center justify-center shrink-0">
                <HeartPulse className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">Heart Rate</span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-[11px] font-semibold whitespace-nowrap shrink-0">
              {rhrTier}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {rhr ?? '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">bpm</span>
          </div>
          {pulseWaveSvg}
        </article>

        {/* 3. Blood Pressure */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Gauge className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Blood Pressure
              </span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                bpLabel === 'Normal'
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              {bpLabel}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-3xl xl:text-4xl font-bold tracking-tight text-on-surface">
              {reg.systolicBp && reg.diastolicBp
                ? `${reg.systolicBp}/${reg.diastolicBp}`
                : '-- / --'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">mmHg</span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Optimal target</span>
            <span className="font-data font-semibold text-secondary">&lt; 120 / 80 mmHg</span>
          </div>
        </article>

        {/* 4. Oxygen SpO2 & Respiration */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Wind className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Oxygen &amp; Breath
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold whitespace-nowrap shrink-0">
              96–100% SpO₂
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {reg.spo2Pct ? `${reg.spo2Pct}` : '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">% SpO₂</span>
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant">Respiration Rate</span>
            <span className="font-data font-bold text-on-surface">
              {reg.respirationBpm ? `${reg.respirationBpm} br/min` : '--'}
            </span>
          </div>
        </article>

        {/* 5. Chest Push Strength */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Dumbbell className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Chest Push Load
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogModal('gym', 'chest')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Set</span>
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-data text-3xl font-bold text-on-surface">{cs.sets}</span>
              <span className="text-xs text-on-surface-variant">sets</span>
            </div>
            <span className="font-data text-xs font-semibold text-secondary">
              Peak 1RM: {cs.best1RmText}
            </span>
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant truncate">
              {cs.latestEx || 'Cumulative Push Volume'}
            </span>
            <span className="font-data font-bold text-on-surface shrink-0">{cs.volText}</span>
          </div>
        </article>

        {/* 6. Shoulder Span & Quick Chest Logger */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Shoulder Span
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold whitespace-nowrap shrink-0">
              V-Taper {shoulderToWaist ? `${shoulderToWaist}×` : '--'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.shoulderCm)}
            </span>
            {reg.shoulderCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => onOpenLogModal('regional', 'chest')}
            className="w-full py-2.5 px-4 rounded-full bg-primary text-on-primary hover:bg-secondary text-xs font-semibold shadow-[var(--shadow-cta)] transition-colors cursor-pointer"
          >
            + Update Chest &amp; Cardio Stats
          </button>
        </article>
      </>
    );
  }

  function renderCoreBento() {
    const crs = zoneStats('core');
    return (
      <>
        {/* 1. Waist Circumference */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Ruler className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Waistline
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogModal('body', 'core')}
              className="px-2.5 py-1 rounded-full bg-surface-container-low hover:bg-secondary-container text-primary text-[11px] font-semibold cursor-pointer"
            >
              Edit
            </button>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {waistValueText}
            </span>
            {latestMeasurement?.waistCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Central adiposity marker</span>
            <span className="font-data font-semibold text-secondary">LOINC 8280-0</span>
          </div>
        </article>

        {/* 2. Waist-to-Height Ratio */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Waist-to-Height
              </span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                whtr !== null && whtr < 0.5
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              {whtr !== null ? (whtr < 0.5 ? 'Optimal' : 'Elevated') : 'Target < 0.50'}
            </span>
          </div>
          <div className="font-data text-4xl font-bold tracking-tight text-on-surface">
            {whtr !== null ? whtr.toFixed(2) : '--'}
          </div>
          <div className="h-2.5 w-full rounded-full bg-surface-container-low overflow-hidden">
            <div
              style={{ width: whtr ? `${Math.min(100, Math.max(12, whtr * 100))}%` : '0%' }}
              className="h-full rounded-full bg-primary transition-all"
            />
          </div>
        </article>

        {/* 3. Body Fat & Lean Mass */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Body Fat &amp; Lean
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              Composition
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {bodyFatPct ? bodyFatPct.toFixed(1) : '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">% fat</span>
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant">Lean Body Mass</span>
            <span className="font-data font-bold text-on-surface">
              {leanMassKg ? `${fmtWtVal(leanMassKg, 1)} ${unitWeight}` : '--'}
            </span>
          </div>
        </article>

        {/* 4. Hips & Waist-to-Hip Ratio */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Hips &amp; WHR
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              WHR {waistToHip ?? '--'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.hipsCm)}
            </span>
            {reg.hipsCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Waist ÷ Hip distribution</span>
            <span className="font-data font-semibold text-on-surface">{whrTargetLabel}</span>
          </div>
        </article>

        {/* 5. Core & Abdominals Training */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Dumbbell className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Core &amp; Abs
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogModal('gym', 'core')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Set</span>
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-data text-3xl font-bold text-on-surface">{crs.sets}</span>
              <span className="text-xs text-on-surface-variant">sets</span>
            </div>
            <span className="font-data text-xs font-semibold text-secondary">{crs.volText}</span>
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant truncate">
              {crs.latestEx || 'Trunk & rotational stability'}
            </span>
          </div>
        </article>

        {/* 6. Resting Metabolic Burn & Core Update */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Resting Burn
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              Est. BMR
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-3xl xl:text-4xl font-bold tracking-tight text-on-surface">
              {estBmr ? estBmr.toLocaleString() : '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">kcal/day</span>
          </div>
          {!profile.ageYears || !profile.biologicalSex ? (
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="w-full py-2.5 px-4 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors cursor-pointer"
            >
              Set age &amp; sex in Preferences
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenLogModal('regional', 'core')}
              className="w-full py-2.5 px-4 rounded-full bg-primary text-on-primary hover:bg-secondary text-xs font-semibold shadow-[var(--shadow-cta)] transition-colors cursor-pointer"
            >
              + Update Core &amp; Body Fat
            </button>
          )}
        </article>
      </>
    );
  }

  function renderArmsBento() {
    const as = zoneStats('arms');
    const peakBicepCm = Math.max(reg.bicepRightCm ?? 0, reg.bicepLeftCm ?? 0);
    const forearmRatio =
      reg.forearmCm && peakBicepCm > 0 ? (reg.forearmCm / peakBicepCm).toFixed(2) : null;

    return (
      <>
        {/* 1. Bicep Circumference */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Ruler className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Bicep Size
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              Upper Arm
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {peakBicepCm > 0 ? fmtLenVal(peakBicepCm) : '--'}
            </span>
            {peakBicepCm > 0 && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Flexed peak circumference</span>
            <span className="font-data font-semibold text-on-surface">
              {latestMeasurement?.heightCm && peakBicepCm > 0
                ? `${((peakBicepCm / latestMeasurement.heightCm) * 100).toFixed(1)}% stature`
                : '--'}
            </span>
          </div>
        </article>

        {/* 2. Left vs Right Symmetry */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                L / R Symmetry
              </span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                armDiffCm !== null && armDiffCm <= 0.6
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              {armDiffCm !== null
                ? armDiffCm <= 0.6
                  ? 'Balanced'
                  : `Δ ${fmtLenVal(armDiffCm)} ${unitLen}`
                : 'Unmeasured'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-2.5 my-1">
            <div className="rounded-2xl bg-surface-container-low/80 p-3">
              <span className="text-[11px] text-on-surface-variant block">Left Arm</span>
              <span className="font-data text-lg font-bold text-on-surface">
                {fmtLenVal(reg.bicepLeftCm)} {reg.bicepLeftCm ? unitLen : ''}
              </span>
            </div>
            <div className="rounded-2xl bg-surface-container-low/80 p-3">
              <span className="text-[11px] text-on-surface-variant block">Right Arm</span>
              <span className="font-data text-lg font-bold text-on-surface">
                {fmtLenVal(reg.bicepRightCm)} {reg.bicepRightCm ? unitLen : ''}
              </span>
            </div>
          </div>
        </article>

        {/* 3. Forearm Frame */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Forearm Size
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              Ratio {forearmRatio ?? '--'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.forearmCm)}
            </span>
            {reg.forearmCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Forearm-to-Bicep balance</span>
            <span className="font-data font-semibold text-secondary">Target ~0.78</span>
          </div>
        </article>

        {/* 4. Grip Strength */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Gauge className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Grip Strength
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              Longevity
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtWtVal(reg.gripStrengthKg, 0)}
            </span>
            {reg.gripStrengthKg && (
              <span className="text-xs font-medium text-on-surface-variant">{unitWeight}</span>
            )}
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant">Relative Grip</span>
            <span className="font-data font-bold text-on-surface">
              {reg.gripStrengthKg && latestMeasurement
                ? `${(reg.gripStrengthKg / latestMeasurement.weightKg).toFixed(2)}× BW`
                : '--'}
            </span>
          </div>
        </article>

        {/* 5. Arms & Pull Training */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Dumbbell className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Arms &amp; Pull
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogModal('gym', 'arms')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Set</span>
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-data text-3xl font-bold text-on-surface">{as.sets}</span>
              <span className="text-xs text-on-surface-variant">sets</span>
            </div>
            <span className="font-data text-xs font-semibold text-secondary">
              1RM: {as.best1RmText}
            </span>
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant truncate">{as.latestEx || 'Pull Volume'}</span>
            <span className="font-data font-bold text-on-surface">{as.volText}</span>
          </div>
        </article>

        {/* 6. Update Arm Metrics CTA */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Delts &amp; Frame
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              V-Taper {shoulderToWaist ? `${shoulderToWaist}×` : '--'}
            </span>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Track left/right bicep symmetry, forearm thickness, and grip force over time.
          </p>
          <button
            type="button"
            onClick={() => onOpenLogModal('regional', 'arms')}
            className="w-full py-2.5 px-4 rounded-full bg-primary text-on-primary hover:bg-secondary text-xs font-semibold shadow-[var(--shadow-cta)] transition-colors cursor-pointer"
          >
            + Update Arm &amp; Grip Stats
          </button>
        </article>
      </>
    );
  }

  function renderLegsBento() {
    const ls = zoneStats('legs');
    const calfToThigh =
      reg.calfCm && reg.thighCm ? (reg.calfCm / reg.thighCm).toFixed(2) : null;
    const stepGoalPct = reg.dailySteps ? Math.min(100, Math.round((reg.dailySteps / 10000) * 100)) : 0;

    return (
      <>
        {/* 1. Mid-Thigh Size */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Ruler className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Mid-Thigh
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              Quad &amp; Ham
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.thighCm)}
            </span>
            {reg.thighCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Thigh-to-Waist ratio</span>
            <span className="font-data font-semibold text-on-surface">
              {reg.thighCm && latestMeasurement?.waistCm
                ? `${(reg.thighCm / latestMeasurement.waistCm).toFixed(2)}×`
                : '--'}
            </span>
          </div>
        </article>

        {/* 2. Calf Circumference */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Calf Size
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              Calf/Thigh {calfToThigh ?? '--'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.calfCm)}
            </span>
            {reg.calfCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Lower-leg symmetry</span>
            <span className="font-data font-semibold text-secondary">Target ~0.66</span>
          </div>
        </article>

        {/* 3. Hips & Glute Base */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Hips &amp; Glutes
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              Posterior
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.hipsCm)}
            </span>
            {reg.hipsCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Pelvic power base</span>
            <span className="font-data font-semibold text-on-surface">
              {waistToHip ? `WHR ${waistToHip}` : '--'}
            </span>
          </div>
        </article>

        {/* 4. Daily Steps & Mobility */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Footprints className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Daily Steps
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              Goal 10k
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-3xl xl:text-4xl font-bold tracking-tight text-on-surface">
              {reg.dailySteps ? reg.dailySteps.toLocaleString() : '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">steps</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-surface-container-low overflow-hidden">
            <div
              style={{ width: `${stepGoalPct}%` }}
              className="h-full rounded-full bg-primary transition-all"
            />
          </div>
        </article>

        {/* 5. Squat & Hinge Tonnage */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Dumbbell className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Squat &amp; Hinge
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogModal('gym', 'legs')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Set</span>
            </button>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-data text-3xl font-bold text-on-surface">{ls.sets}</span>
              <span className="text-xs text-on-surface-variant">sets</span>
            </div>
            <span className="font-data text-xs font-semibold text-secondary">
              1RM: {ls.best1RmText}
            </span>
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant truncate">{ls.latestEx || 'Leg Volume'}</span>
            <span className="font-data font-bold text-on-surface">{ls.volText}</span>
          </div>
        </article>

        {/* 6. Relative Lower Strength + Logger */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Gauge className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Relative Power
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              Strength / BW
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {ls.best1RmKg > 0 && latestMeasurement
                ? `${(ls.best1RmKg / latestMeasurement.weightKg).toFixed(2)}×`
                : '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">bodyweight</span>
          </div>
          <button
            type="button"
            onClick={() => onOpenLogModal('regional', 'legs')}
            className="w-full py-2.5 px-4 rounded-full bg-primary text-on-primary hover:bg-secondary text-xs font-semibold shadow-[var(--shadow-cta)] transition-colors cursor-pointer"
          >
            + Update Leg &amp; Step Stats
          </button>
        </article>
      </>
    );
  }

  function renderHeadBento() {
    const hs = zoneStats('head');
    const sleepPct = reg.sleepHours ? Math.min(100, Math.round((reg.sleepHours / 8) * 100)) : 0;
    const hydrationDisplay = reg.hydrationLiters
      ? isImperial
        ? `${Math.round(reg.hydrationLiters * 33.814)}`
        : reg.hydrationLiters.toFixed(1)
      : '--';

    return (
      <>
        {/* 1. Stature / Standing Height */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Ruler className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Standing Height
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold">
              LOINC 8302-2
            </span>
          </div>
          <div className="font-data text-4xl font-bold tracking-tight text-on-surface">
            {heightText}
          </div>
          <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between text-xs">
            <span className="text-on-surface-variant">Ponderal Index</span>
            <span className="font-data font-bold text-on-surface">
              {ponderal !== null ? `${ponderal.toFixed(1)} kg/m³` : '--'}
            </span>
          </div>
        </article>

        {/* 2. Neck Circumference */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Neck Size
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              Cervical
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {fmtLenVal(reg.neckCm)}
            </span>
            {reg.neckCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Airway &amp; posture baseline</span>
            <span className="font-data font-semibold text-on-surface">
              {reg.neckCm && latestMeasurement?.heightCm
                ? `${((reg.neckCm / latestMeasurement.heightCm) * 100).toFixed(1)}% stature`
                : '--'}
            </span>
          </div>
        </article>

        {/* 3. Sleep Duration */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Moon className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Restorative Sleep
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              Target 8.0h
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {reg.sleepHours ? reg.sleepHours.toFixed(1) : '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">hrs</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-surface-container-low overflow-hidden">
            <div
              style={{ width: `${sleepPct}%` }}
              className="h-full rounded-full bg-primary transition-all"
            />
          </div>
        </article>

        {/* 4. HRV Neural Readiness */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-tertiary-fixed/65 dark:bg-tertiary-container/45 text-tertiary flex items-center justify-center shrink-0">
                <Brain className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                HRV Recovery
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-[11px] font-semibold">
              {reg.hrvMs ? (reg.hrvMs >= 60 ? 'Recovered' : 'Moderate') : 'Autonomic'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {reg.hrvMs ?? '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">ms RMSSD</span>
          </div>
          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>Parasympathetic readiness</span>
            <span className="font-data font-semibold text-secondary">Higher = Ready</span>
          </div>
        </article>

        {/* 5. Daily Hydration */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Droplets className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Hydration
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold">
              {isImperial ? 'Target 96 oz' : 'Target 2.8 L'}
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {hydrationDisplay}
            </span>
            {reg.hydrationLiters && (
              <span className="text-xs font-medium text-on-surface-variant">
                {isImperial ? 'oz' : 'L'}
              </span>
            )}
          </div>
          <div className="text-[11px] text-on-surface-variant">
            Conditioning sets logged: <strong className="font-data text-on-surface">{hs.sets}</strong>
          </div>
        </article>

        {/* 6. Update Recovery & Neck CTA */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Recovery Log
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogModal('gym', 'head')}
              className="text-xs font-semibold text-secondary hover:text-primary cursor-pointer"
            >
              + Conditioning
            </button>
          </div>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Record neck tape, sleep hours, HRV readiness, and daily water intake.
          </p>
          <button
            type="button"
            onClick={() => onOpenLogModal('regional', 'head')}
            className="w-full py-2.5 px-4 rounded-full bg-primary text-on-primary hover:bg-secondary text-xs font-semibold shadow-[var(--shadow-cta)] transition-colors cursor-pointer"
          >
            + Update Neck &amp; Recovery
          </button>
        </article>
      </>
    );
  }

  function renderFullBodyBento() {
    return (
      <>
        {/* CARD 1: BMI Score */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Activity className="w-4 h-4 xl:w-[18px] xl:h-[18px]" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">BMI Score</span>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                summary
                  ? summary.category === 'Healthy Weight'
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'bg-tertiary-fixed text-on-tertiary-fixed-variant dark:bg-tertiary-container/60 dark:text-on-tertiary-container'
                  : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              {summary ? summary.category : 'Not logged'}
            </span>
          </div>

          <div className="flex items-baseline gap-2">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {summary ? summary.bmi.toFixed(1) : '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">kg/m²</span>
          </div>

          <div className="space-y-2">
            <div className="relative h-2.5 w-full grid grid-cols-4 gap-1 rounded-full">
              <div className="rounded-l-full bg-surface-container-high" />
              <div className="bg-logo-green/65 dark:bg-primary/65" />
              <div className="bg-surface-container-high" />
              <div className="rounded-r-full bg-tertiary-fixed dark:bg-tertiary-container/70" />
              {bmiMarkerPct !== null && (
                <span
                  style={{ left: `${bmiMarkerPct}%` }}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-primary ring-3 ring-surface-container-lowest shadow-sm transition-all"
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] font-data text-on-surface-variant">
              <span>18.5</span>
              <span className="text-secondary font-semibold">Healthy 18.5–24.9</span>
              <span>30+</span>
            </div>
          </div>
        </article>

        {/* CARD 2: Body Weight */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4 xl:w-[18px] xl:h-[18px]" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Body Weight
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant font-data text-[11px] font-semibold whitespace-nowrap shrink-0">
              Height {heightText}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1.5">
              <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
                {weightText}
              </span>
              {latestMeasurement && (
                <span className="text-xs font-medium text-on-surface-variant">{unitWeight}</span>
              )}
            </div>

            {weightDeltaText !== null && weightDeltaKg !== null && (
              <span
                className={`inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full font-data text-xs font-semibold ${
                  weightDeltaKg <= 0
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'bg-surface-container-low text-on-surface'
                }`}
              >
                {weightDeltaKg <= 0 ? (
                  <ArrowDownRight className="w-3.5 h-3.5" />
                ) : (
                  <ArrowUpRight className="w-3.5 h-3.5" />
                )}
                {weightDeltaText}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="relative h-2.5 w-full rounded-full bg-surface-container-low overflow-hidden">
              <div className="absolute inset-y-0 left-[20%] right-[20%] rounded-full bg-secondary-container dark:bg-primary/25" />
              {weightWindowPct !== null && (
                <span
                  style={{ left: `${weightWindowPct}%` }}
                  className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-primary ring-2 ring-surface-container-lowest"
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
              <span>
                Healthy range: <strong className="font-data text-on-surface">{rangeText}</strong>
              </span>
              <span className="font-data">Mid {midpointText}</span>
            </div>
          </div>
        </article>

        {/* CARD 3: Heart Rate */}
        <article
          role="button"
          tabIndex={0}
          aria-label="Inspect chest and heart rate metrics"
          onClick={() => setSelectedRegion('chest')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSelectedRegion('chest');
            }
          }}
          className={`${cardShell} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-tertiary-fixed/65 dark:bg-tertiary-container/45 text-tertiary flex items-center justify-center shrink-0">
                <HeartPulse className="w-4 h-4 xl:w-[18px] xl:h-[18px]" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">Heart Rate</span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-on-surface-variant text-[11px] font-semibold whitespace-nowrap shrink-0">
              {rhrTier}
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {rhr ?? '--'}
            </span>
            <span className="text-xs font-medium text-on-surface-variant">bpm</span>
          </div>

          {pulseWaveSvg}
        </article>

        {/* CARD 4: Waist & Core */}
        <article
          role="button"
          tabIndex={0}
          aria-label="Inspect waist and core metrics"
          onClick={() => setSelectedRegion('core')}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              setSelectedRegion('core');
            }
          }}
          className={`${cardShell} cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Ruler className="w-4 h-4 xl:w-[18px] xl:h-[18px]" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Waist &amp; Core
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-surface-container-low text-secondary font-data text-[11px] font-semibold whitespace-nowrap shrink-0">
              WHtR &lt; 0.50
            </span>
          </div>

          <div className="flex items-baseline gap-1.5">
            <span className="font-data text-4xl font-bold tracking-tight text-on-surface">
              {waistValueText}
            </span>
            {latestMeasurement?.waistCm && (
              <span className="text-xs font-medium text-on-surface-variant">{unitLen}</span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-on-surface-variant">Waist/Height</span>
              <span className="font-data text-xs font-bold text-on-surface">
                {whtr !== null ? whtr.toFixed(2) : '--'}
              </span>
            </div>
            <div className="rounded-2xl bg-surface-container-low/80 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-on-surface-variant">Ponderal</span>
              <span className="font-data text-xs font-bold text-on-surface">
                {ponderal !== null ? ponderal.toFixed(1) : '--'}
              </span>
            </div>
          </div>
        </article>

        {/* CARD 5: Regional Zoom & Muscle Balance */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <Dumbbell className="w-4 h-4 xl:w-[18px] xl:h-[18px]" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                Muscle Zones
              </span>
            </div>
            <button
              type="button"
              onClick={() => onOpenLogModal('gym', 'chest')}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Set</span>
            </button>
          </div>

          <div className="flex items-baseline justify-between gap-3">
            <div className="flex items-baseline gap-1.5 shrink-0 whitespace-nowrap">
              <span className="font-data text-3xl font-bold tracking-tight text-on-surface">
                {totalSets}
              </span>
              <span className="text-xs font-medium text-on-surface-variant">
                total set{totalSets === 1 ? '' : 's'}
              </span>
            </div>
            <span className="text-xs font-semibold text-secondary truncate">
              Select a zone to inspect
            </span>
          </div>

          <div className="grid grid-cols-5 gap-2 pt-1">
            {ALL_ZONES.map((z) => {
              const count = setsByZone[z];
              const pct = count > 0 ? Math.max(24, Math.round((count / maxZoneSets) * 100)) : 20;
              return (
                <button
                  key={z}
                  type="button"
                  onClick={() => setSelectedRegion(z)}
                  className="group flex flex-col items-center gap-1.5 cursor-pointer"
                >
                  <div className="w-full h-7 rounded-xl bg-surface-container-low group-hover:bg-secondary-container/70 flex items-end p-1 overflow-hidden transition-colors">
                    <div
                      style={{ height: `${pct}%` }}
                      className={`w-full rounded-md transition-all ${
                        count > 0
                          ? 'bg-primary'
                          : 'bg-outline-variant/45 group-hover:bg-primary/65'
                      }`}
                    />
                  </div>
                  <span className="text-[10px] font-semibold capitalize text-on-surface-variant group-hover:text-primary">
                    {z}
                  </span>
                </button>
              );
            })}
          </div>
        </article>

        {/* CARD 6: BMI Trajectory */}
        <article className={cardShell}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 xl:w-9 xl:h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
                <TrendingUp className="w-4 h-4 xl:w-[18px] xl:h-[18px]" />
              </span>
              <span className="text-sm font-bold text-on-surface whitespace-nowrap">
                BMI Trajectory
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('trends')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-secondary hover:text-primary transition-colors cursor-pointer"
            >
              <span>History</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {sparklineData.length >= 2 ? (
            <div className="h-[108px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={sparklineData} margin={{ top: 8, right: 6, left: 6, bottom: 0 }}>
                  <defs>
                    <linearGradient id="homeBmiSpark" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={palette.primary} stopOpacity={0.26} />
                      <stop offset="95%" stopColor={palette.primary} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <YAxis domain={['auto', 'auto']} hide />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      borderRadius: '14px',
                      color: palette.tooltipText,
                      fontSize: '12px',
                      fontFamily: 'JetBrains Mono',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="bmi"
                    name="BMI"
                    stroke={palette.primary}
                    strokeWidth={2.4}
                    fill="url(#homeBmiSpark)"
                    dot={{ r: 3.5, fill: palette.primary, stroke: palette.dotStroke, strokeWidth: 2 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : sparklineData.length === 1 && latestMeasurement ? (
            <div className="rounded-2xl bg-surface-container-low/75 px-4 py-3.5 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-on-surface">
                  Baseline logged ·{' '}
                  <span className="font-data text-primary">
                    BMI {latestMeasurement.bmi.toFixed(1)}
                  </span>
                </p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Log one more check-in to plot your trajectory curve.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenLogModal('body')}
                className="px-3.5 py-2 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                + Next Entry
              </button>
            </div>
          ) : (
            <div className="rounded-2xl bg-surface-container-low/75 px-4 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-on-surface">Start your timeline</p>
                <p className="text-[11px] text-on-surface-variant mt-0.5">
                  Log height &amp; weight to plot your curve.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenLogModal('body')}
                className="px-3.5 py-2 rounded-full bg-primary text-on-primary hover:bg-secondary text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
              >
                + Check-In
              </button>
            </div>
          )}

          <div className="flex items-center justify-between text-[11px] text-on-surface-variant">
            <span>
              {profile.measurements.length} check-in{profile.measurements.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={() => onNavigate('fhir-vault')}
              className="font-semibold text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
            >
              HL7 FHIR R4 Export →
            </button>
          </div>
        </article>
      </>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
      {/* Left Column (4 cols): 3D Zoom & Rotation Sculptural Body Stage */}
      <section className="lg:col-span-4 min-h-[540px] lg:min-h-[610px]">
        <IllustrativeBodyMap
          latest={latestMeasurement}
          regional={reg}
          workouts={profile.workouts}
          unitSystem={profile.unitSystem}
          selectedRegion={selectedRegion}
          onSelectRegion={setSelectedRegion}
        />
      </section>

      {/* Center / Right Column (8 cols): Dynamic Contextual 2×3 Bento Grid */}
      <section className="lg:col-span-8">
        <AnimatePresence mode="wait">
          <motion.div
            key={selectedRegion}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="h-full grid grid-cols-1 md:grid-cols-2 gap-5"
          >
            {selectedRegion === 'full' && renderFullBodyBento()}
            {selectedRegion === 'chest' && renderChestBento()}
            {selectedRegion === 'core' && renderCoreBento()}
            {selectedRegion === 'arms' && renderArmsBento()}
            {selectedRegion === 'legs' && renderLegsBento()}
            {selectedRegion === 'head' && renderHeadBento()}
          </motion.div>
        </AnimatePresence>
      </section>
    </div>
  );
}
