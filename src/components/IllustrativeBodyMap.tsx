import React from 'react';
import { motion } from 'motion/react';
import type { BodyMeasurement, BodyRegionId, UnitSystem } from '../types/health';
import { classifyBmi, kgToLbs } from '../utils/bmiMath';

interface IllustrativeBodyMapProps {
  latest: BodyMeasurement | null;
  unitSystem: UnitSystem;
  selectedRegion: BodyRegionId;
  onSelectRegion: (region: BodyRegionId) => void;
}

const REGION_LABELS: Record<BodyRegionId, string> = {
  head: 'Cranial & Height Frame',
  chest: 'Cardiorespiratory & HR',
  core: 'Core Mass & BMI Index',
  arms: 'Upper Frame & Reach',
  legs: 'Lower Frame & Stature',
};

export function IllustrativeBodyMap({
  latest,
  unitSystem,
  selectedRegion,
  onSelectRegion,
}: IllustrativeBodyMapProps) {
  const bmiCategory = latest ? classifyBmi(latest.bmi) : null;
  const formattedWeight = latest
    ? unitSystem === 'imperial'
      ? `${kgToLbs(latest.weightKg).toFixed(1)} lb`
      : `${latest.weightKg.toFixed(1)} kg`
    : '--';

  const regionFill = (id: BodyRegionId) =>
    selectedRegion === id
      ? 'fill-primary/20 stroke-primary'
      : 'fill-surface-container-high/80 stroke-outline-variant hover:fill-primary/10 hover:stroke-secondary';

  return (
    <div className="relative flex flex-col items-center justify-center rounded-[28px] bg-surface-container-lowest p-5 sm:p-8 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 overflow-hidden">
      {/* Subtle botanical radial aura behind silhouette */}
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(76,175,80,0.12),transparent_62%)] dark:bg-[radial-gradient(circle_at_50%_42%,rgba(126,219,123,0.12),transparent_62%)]"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full flex items-center justify-between mb-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-on-surface-variant">
            Full-Body Telemetry
          </span>
          <h2 className="text-base sm:text-lg font-bold text-on-surface">
            {REGION_LABELS[selectedRegion]}
          </h2>
        </div>

        <div className="text-right">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-on-surface-variant block">
            Current BMI
          </span>
          <span className="font-data text-xl sm:text-2xl font-bold text-primary">
            {latest ? latest.bmi.toFixed(1) : '--'}
          </span>
          {bmiCategory && (
            <span className="ml-2 inline-flex items-center rounded-full bg-secondary-container px-2.5 py-0.5 text-[11px] font-semibold text-on-secondary-container">
              {bmiCategory}
            </span>
          )}
        </div>
      </div>

      {/* Responsive Illustrative Human Silhouette */}
      <div className="relative z-10 w-full max-w-[320px] aspect-[3/4] flex items-center justify-center my-2">
        <svg
          viewBox="0 0 300 420"
          className="w-full h-full drop-shadow-sm select-none"
          role="img"
          aria-label="Interactive illustrative full body map for BMI and body metrics"
        >
          <defs>
            <linearGradient id="vitalisScanLine" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="transparent" />
              <stop offset="50%" stopColor="currentColor" stopOpacity="0.45" />
              <stop offset="100%" stopColor="transparent" />
            </linearGradient>
          </defs>

          {/* Reference Vertical Axis */}
          <line
            x1="150"
            y1="20"
            x2="150"
            y2="402"
            className="stroke-outline-variant/45"
            strokeDasharray="4 4"
            strokeWidth="1"
          />

          {/* Head */}
          <g
            onClick={() => onSelectRegion('head')}
            className="cursor-pointer transition-colors duration-200"
          >
            <path
              d="M150 28 C166 28 176 41 176 58 C176 74 166 86 150 86 C134 86 124 74 124 58 C124 41 134 28 150 28 Z"
              strokeWidth="2"
              className={regionFill('head')}
            />
          </g>

          {/* Chest / Shoulders */}
          <g
            onClick={() => onSelectRegion('chest')}
            className="cursor-pointer transition-colors duration-200"
          >
            <path
              d="M136 90 L164 90 L196 106 C202 109 205 117 202 127 L193 166 L107 166 L98 127 C95 117 98 109 104 106 Z"
              strokeWidth="2"
              className={regionFill('chest')}
            />
          </g>

          {/* Core / Abdomen & Hips */}
          <g
            onClick={() => onSelectRegion('core')}
            className="cursor-pointer transition-colors duration-200"
          >
            <path
              d="M108 170 L192 170 L186 218 L194 246 C194 252 189 256 182 256 L118 256 C111 256 106 252 106 246 L114 218 Z"
              strokeWidth="2"
              className={regionFill('core')}
            />
          </g>

          {/* Left & Right Arms */}
          <g
            onClick={() => onSelectRegion('arms')}
            className="cursor-pointer transition-colors duration-200"
          >
            <path
              d="M95 114 L74 176 L62 238 C60 245 66 250 72 248 C77 247 81 242 83 235 L95 182 L104 148 Z"
              strokeWidth="2"
              className={regionFill('arms')}
            />
            <path
              d="M205 114 L226 176 L238 238 C240 245 234 250 228 248 C223 247 219 242 217 235 L205 182 L196 148 Z"
              strokeWidth="2"
              className={regionFill('arms')}
            />
          </g>

          {/* Left & Right Legs */}
          <g
            onClick={() => onSelectRegion('legs')}
            className="cursor-pointer transition-colors duration-200"
          >
            <path
              d="M114 260 L146 260 L140 390 C140 397 134 402 127 402 C121 402 117 397 117 390 L114 320 Z"
              strokeWidth="2"
              className={regionFill('legs')}
            />
            <path
              d="M154 260 L186 260 L186 320 L183 390 C183 397 179 402 173 402 C166 402 160 397 160 390 Z"
              strokeWidth="2"
              className={regionFill('legs')}
            />
          </g>

          {/* Interactive Callout Pins */}
          <g onClick={() => onSelectRegion('chest')} className="cursor-pointer">
            <circle cx="164" cy="130" r="5" className="fill-tertiary" />
            <line x1="169" y1="130" x2="215" y2="112" className="stroke-tertiary/70" strokeWidth="1.5" />
            <text x="219" y="110" className="fill-on-surface-variant text-[10px] font-semibold">
              HR
            </text>
            <text x="219" y="122" className="fill-on-surface text-[11px] font-bold font-data">
              {latest?.restingHrBpm ? `${latest.restingHrBpm} bpm` : '--'}
            </text>
          </g>

          <g onClick={() => onSelectRegion('core')} className="cursor-pointer">
            <circle cx="150" cy="208" r="6" className="fill-primary" />
            <line x1="144" y1="208" x2="86" y2="208" className="stroke-primary/70" strokeWidth="1.5" />
            <text x="12" y="202" className="fill-on-surface-variant text-[10px] font-semibold">
              WEIGHT
            </text>
            <text x="12" y="216" className="fill-primary text-[12px] font-bold font-data">
              {formattedWeight}
            </text>
          </g>

          {/* Ambient Scan Sweep */}
          <motion.rect
            x="40"
            width="220"
            height="3"
            rx="1.5"
            className="text-primary"
            fill="url(#vitalisScanLine)"
            initial={{ y: 34, opacity: 0.2 }}
            animate={{ y: [34, 392, 34], opacity: [0.15, 0.75, 0.15] }}
            transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
          />
        </svg>
      </div>

      {/* Region Selector Pills (Accessible across Touch & Desktop) */}
      <div className="relative z-10 flex flex-wrap justify-center gap-1.5 mt-2">
        {(Object.keys(REGION_LABELS) as BodyRegionId[]).map((id) => {
          const active = selectedRegion === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectRegion(id)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors cursor-pointer ${
                active
                  ? 'bg-primary text-on-primary shadow-sm'
                  : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
              }`}
            >
              {id}
            </button>
          );
        })}
      </div>
    </div>
  );
}
