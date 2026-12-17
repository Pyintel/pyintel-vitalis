import React, { useState } from 'react';
import { HeartPulse, Plus, Ruler, Scale, Target } from 'lucide-react';
import { BmiTrendChart } from '../components/BmiTrendChart';
import { IllustrativeBodyMap } from '../components/IllustrativeBodyMap';
import { useHealth } from '../context/HealthContext';
import type { BodyRegionId } from '../types/health';
import { cmToFeetInches, getBmiSummary, kgToLbs } from '../utils/bmiMath';

interface BodyOverviewViewProps {
  onOpenLogModal: () => void;
}

const REGION_INSIGHTS: Record<BodyRegionId, string> = {
  head: 'Stature & baseline height anchor used to normalize your Body Mass Index.',
  chest: 'Resting heart rate and cardiorespiratory baseline readouts.',
  core: 'Primary mass center combining weight, waist circumference, and BMI classification.',
  arms: 'Upper-body symmetry and strength-to-weight tracking zone.',
  legs: 'Lower-frame load distribution and stride/mobility baseline.',
};

export function BodyOverviewView({ onOpenLogModal }: BodyOverviewViewProps) {
  const { profile, latestMeasurement } = useHealth();
  const [selectedRegion, setSelectedRegion] = useState<BodyRegionId>('core');
  const isImperial = profile.unitSystem === 'imperial';

  const summary = latestMeasurement
    ? getBmiSummary(latestMeasurement.weightKg, latestMeasurement.heightCm)
    : null;

  const weightText = latestMeasurement
    ? isImperial
      ? `${kgToLbs(latestMeasurement.weightKg).toFixed(1)} lb`
      : `${latestMeasurement.weightKg.toFixed(1)} kg`
    : '--';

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

  return (
    <div className="space-y-6">
      {!latestMeasurement && (
        <div className="rounded-[24px] bg-surface-container-low p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-outline-variant/30">
          <div>
            <h2 className="text-sm font-bold text-on-surface">
              Your full-body telemetry starts empty
            </h2>
            <p className="text-xs text-on-surface-variant mt-1">
              Log your real height and weight to illuminate your BMI, healthy weight range, and full-body markers.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenLogModal}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-2.5 text-xs font-semibold text-on-primary shadow-[var(--shadow-cta)] cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Log First Check-In</span>
          </button>
        </div>
      )}

      {/* Primary Two-Column Desktop / Stacked Mobile Home Screen */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5">
          <IllustrativeBodyMap
            latest={latestMeasurement}
            unitSystem={profile.unitSystem}
            selectedRegion={selectedRegion}
            onSelectRegion={setSelectedRegion}
          />
        </div>

        <div className="lg:col-span-7 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-[24px] bg-surface-container-lowest p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
              <div className="flex items-center gap-2 text-on-surface-variant text-xs font-semibold">
                <Scale className="w-4 h-4 text-primary" />
                <span>Weight</span>
              </div>
              <p className="font-data text-2xl font-bold text-on-surface mt-2">{weightText}</p>
            </div>

            <div className="rounded-[24px] bg-surface-container-lowest p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
              <div className="flex items-center gap-2 text-on-surface-variant text-xs font-semibold">
                <Ruler className="w-4 h-4 text-primary" />
                <span>Height</span>
              </div>
              <p className="font-data text-2xl font-bold text-on-surface mt-2">{heightText}</p>
            </div>

            <div className="rounded-[24px] bg-surface-container-lowest p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
              <div className="flex items-center gap-2 text-on-surface-variant text-xs font-semibold">
                <Target className="w-4 h-4 text-secondary" />
                <span>Healthy Range</span>
              </div>
              <p className="font-data text-xl font-bold text-on-surface mt-2">{rangeText}</p>
            </div>

            <div className="rounded-[24px] bg-surface-container-lowest p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
              <div className="flex items-center gap-2 text-on-surface-variant text-xs font-semibold">
                <HeartPulse className="w-4 h-4 text-tertiary" />
                <span>Resting HR</span>
              </div>
              <p className="font-data text-2xl font-bold text-on-surface mt-2">
                {latestMeasurement?.restingHrBpm ? `${latestMeasurement.restingHrBpm} bpm` : '--'}
              </p>
            </div>
          </div>

          <div className="rounded-[24px] bg-surface-container-lowest p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
              Selected Body Zone: {selectedRegion}
            </span>
            <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
              {REGION_INSIGHTS[selectedRegion]}
            </p>
          </div>

          <div className="rounded-[24px] bg-surface-container-lowest p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-on-surface">BMI Progression</h3>
              <span className="text-[11px] font-data text-on-surface-variant">
                Healthy band: 18.5–24.9
              </span>
            </div>
            <BmiTrendChart measurements={profile.measurements} unitSystem={profile.unitSystem} />
          </div>
        </div>
      </div>
    </div>
  );
}
