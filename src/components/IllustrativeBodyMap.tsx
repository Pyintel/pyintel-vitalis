import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import anatomicalFigureImg from '../assets/images/anatomical-figure.png';
import type {
  BodyMeasurement,
  BodyRegionId,
  BodyViewSelection,
  RegionalBiometrics,
  UnitSystem,
  WorkoutSetEntry,
} from '../types/health';
import { cmToFeetInches, cmToInches, kgToLbs } from '../utils/bmiMath';

interface IllustrativeBodyMapProps {
  latest: BodyMeasurement | null;
  regional?: RegionalBiometrics;
  workouts: WorkoutSetEntry[];
  unitSystem: UnitSystem;
  selectedRegion: BodyViewSelection;
  onSelectRegion: (region: BodyViewSelection) => void;
  variant?: 'stage' | 'card';
}

const HOTSPOT_NODES: Array<{
  id: BodyRegionId;
  shortLabel: string;
  fullLabel: string;
  pinX: number;
  pinY: number;
  auraY: string;
}> = [
  {
    id: 'head',
    shortLabel: 'Head',
    fullLabel: 'Head, Neck & Recovery',
    pinX: 50,
    pinY: 8.5,
    auraY: '14%',
  },
  {
    id: 'chest',
    shortLabel: 'Chest',
    fullLabel: 'Chest & Cardiopulmonary',
    pinX: 56,
    pinY: 23.5,
    auraY: '27%',
  },
  {
    id: 'core',
    shortLabel: 'Core',
    fullLabel: 'Core, Waist & Metabolic',
    pinX: 50,
    pinY: 36.5,
    auraY: '41%',
  },
  {
    id: 'arms',
    shortLabel: 'Arms',
    fullLabel: 'Arms, Delts & Grip',
    pinX: 19,
    pinY: 33.5,
    auraY: '37%',
  },
  {
    id: 'legs',
    shortLabel: 'Legs',
    fullLabel: 'Legs & Lower Chain',
    pinX: 38.5,
    pinY: 60,
    auraY: '62%',
  },
];

const TAB_ITEMS: Array<{ id: BodyViewSelection; label: string }> = [
  { id: 'full', label: 'All' },
  { id: 'head', label: 'Head' },
  { id: 'chest', label: 'Chest' },
  { id: 'core', label: 'Core' },
  { id: 'arms', label: 'Arms' },
  { id: 'legs', label: 'Legs' },
];

export function IllustrativeBodyMap({
  latest,
  regional,
  workouts,
  unitSystem,
  selectedRegion,
  onSelectRegion,
}: IllustrativeBodyMapProps) {
  const isImperial = unitSystem === 'imperial';

  const setsByZone = useMemo(() => {
    const counts: Record<BodyRegionId, number> = {
      head: 0,
      chest: 0,
      core: 0,
      arms: 0,
      legs: 0,
    };
    for (const w of workouts) {
      counts[w.zone] += w.sets;
    }
    return counts;
  }, [workouts]);

  const activeNode = HOTSPOT_NODES.find((n) => n.id === selectedRegion) || null;
  const headerTitle = activeNode ? activeNode.fullLabel : 'Full-Body Overview';
  const auraTop = activeNode ? activeNode.auraY : '40%';

  const formatLen = (cm?: number) => {
    if (!cm || cm <= 0) return null;
    return isImperial ? `${cmToInches(cm).toFixed(1)}"` : `${cm.toFixed(1)} cm`;
  };

  const activeReadout = useMemo(() => {
    if (selectedRegion === 'full') {
      if (!latest) return 'BMI --';
      return `BMI ${latest.bmi.toFixed(1)}`;
    }
    if (selectedRegion === 'head') {
      const neck = formatLen(regional?.neckCm);
      if (neck) return `Neck ${neck}`;
      if (!latest) return 'Height --';
      if (isImperial) {
        const { feet, inches } = cmToFeetInches(latest.heightCm);
        return `${feet}' ${inches}"`;
      }
      return `${latest.heightCm.toFixed(0)} cm`;
    }
    if (selectedRegion === 'chest') {
      const chest = formatLen(regional?.chestCm);
      if (chest) return `Chest ${chest}`;
      return latest?.restingHrBpm ? `${latest.restingHrBpm} bpm` : 'HR --';
    }
    if (selectedRegion === 'core') {
      const waist = formatLen(latest?.waistCm);
      if (waist) return `Waist ${waist}`;
      if (latest) {
        return isImperial
          ? `${kgToLbs(latest.weightKg).toFixed(1)} lb`
          : `${latest.weightKg.toFixed(1)} kg`;
      }
      return 'Waist --';
    }
    if (selectedRegion === 'arms') {
      const bicep = formatLen(regional?.bicepRightCm ?? regional?.bicepLeftCm);
      if (bicep) return `Bicep ${bicep}`;
      return setsByZone.arms > 0 ? `${setsByZone.arms} sets` : 'Arms --';
    }
    const thigh = formatLen(regional?.thighCm);
    if (thigh) return `Thigh ${thigh}`;
    return setsByZone.legs > 0 ? `${setsByZone.legs} sets` : 'Legs --';
  }, [selectedRegion, latest, regional, isImperial, setsByZone]);

  function handleNodeClick(id: BodyRegionId) {
    onSelectRegion(selectedRegion === id ? 'full' : id);
  }

  return (
    <div className="relative h-full flex flex-col justify-between px-2 py-1">
      {/* Unclipped Ambient Emerald Aura directly on the open canvas */}
      <motion.div
        aria-hidden="true"
        animate={{ top: auraTop }}
        transition={{ type: 'spring', stiffness: 120, damping: 22 }}
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 rounded-full bg-logo-green/15 dark:bg-primary/14 blur-3xl"
      />

      {/* Quiet Open-Canvas Region Label */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-1">
        <h2 className="text-sm font-bold text-on-surface truncate">{headerTitle}</h2>
        <span className="px-2.5 py-1 rounded-full bg-surface-container-lowest/85 dark:bg-surface-container/85 shadow-xs text-primary font-data text-[11px] font-semibold whitespace-nowrap shrink-0">
          {activeReadout}
        </span>
      </div>

      {/* Free-Standing 3D Sculpture (No Card Container) */}
      <div className="relative z-10 flex-1 flex items-center justify-center py-2">
        <div className="relative w-full max-w-[225px] sm:max-w-[242px] aspect-[414/1064] select-none">
          {/* Natural Floor Contact Shadow directly on canvas */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 w-40 h-5 rounded-full bg-[#14331a]/14 dark:bg-black/60 blur-md"
          />

          <img
            src={anatomicalFigureImg}
            alt="3D sculptural body model showing anatomical muscle contours"
            className="w-full h-full object-contain drop-shadow-[0_18px_32px_rgba(20,52,26,0.13)] dark:brightness-[0.88] dark:contrast-[1.04] pointer-events-none"
          />

          {/* Glowing Tactile Biometric Nodes */}
          {HOTSPOT_NODES.map((zone) => {
            const active = selectedRegion === zone.id;
            return (
              <button
                key={zone.id}
                type="button"
                onClick={() => handleNodeClick(zone.id)}
                aria-label={`Inspect ${zone.fullLabel}`}
                style={{ left: `${zone.pinX}%`, top: `${zone.pinY}%` }}
                className="group absolute -translate-x-1/2 -translate-y-1/2 w-11 h-11 rounded-full flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {active && (
                  <motion.span
                    layoutId="activeBodyPulse"
                    className="absolute w-7 h-7 rounded-full bg-logo-green/35 dark:bg-primary/40 animate-ping"
                  />
                )}
                <span
                  className={`relative rounded-full transition-all duration-200 ${
                    active
                      ? 'w-3.5 h-3.5 bg-primary ring-4 ring-white dark:ring-[#152018] shadow-md scale-110'
                      : 'w-2.5 h-2.5 bg-white/95 dark:bg-[#d8ebd6] ring-2 ring-primary/45 group-hover:scale-125 group-hover:bg-primary'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Floating Segmented Zone Pill Bar beneath the figure */}
      <div
        className="relative z-10 grid grid-cols-6 gap-1 rounded-full bg-surface-container-lowest/90 dark:bg-surface-container-low/90 backdrop-blur-md shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/30 p-1 max-w-[330px] w-full mx-auto"
        role="tablist"
        aria-label="Anatomical zones"
      >
        {TAB_ITEMS.map((item) => {
          const active = selectedRegion === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectRegion(item.id)}
              className={`py-1.5 rounded-full text-[11px] font-semibold transition-all cursor-pointer text-center whitespace-nowrap ${
                active
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
