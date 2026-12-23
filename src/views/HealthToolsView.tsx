import React from 'react';
import { HealthToolsPanel } from '../components/HealthToolsPanel';

export function HealthToolsView() {
  return (
    <div className="flex flex-col gap-7">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">
          Interactive Calculators
        </p>
        <h1 className="text-3xl font-bold text-on-surface tracking-tight mt-1">
          Body &amp; Training Tools
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Test BMI bounds, waist-to-height ratios, 1-rep max training percentages, and daily energy
          needs.
        </p>
      </div>

      <HealthToolsPanel />
    </div>
  );
}
