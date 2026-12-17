import React from 'react';
import { useHealth } from '../context/HealthContext';

export function SettingsView() {
  const { profile, setUnitSystem, clearAllData } = useHealth();

  return (
    <div className="max-w-xl space-y-6">
      <div className="rounded-[24px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-4">
        <h2 className="text-base font-bold text-on-surface">Measurement Units</h2>
        <div className="grid grid-cols-2 gap-3">
          {(['imperial', 'metric'] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              onClick={() => setUnitSystem(unit)}
              className={`rounded-2xl py-3 px-4 text-sm font-semibold capitalize border transition-colors cursor-pointer ${
                profile.unitSystem === unit
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container-low text-on-surface-variant border-outline-variant'
              }`}
            >
              {unit === 'imperial' ? 'Imperial (lb, ft/in)' : 'Metric (kg, cm)'}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-[24px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-3">
        <h2 className="text-base font-bold text-on-surface">Data Reset</h2>
        <p className="text-xs text-on-surface-variant">
          Remove all locally stored body measurements for this account.
        </p>
        <button
          type="button"
          onClick={clearAllData}
          className="rounded-xl bg-error-container px-4 py-2 text-xs font-semibold text-on-error-container cursor-pointer"
        >
          Clear Logged Measurements
        </button>
      </div>
    </div>
  );
}
