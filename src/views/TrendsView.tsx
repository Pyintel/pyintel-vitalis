import React from 'react';
import { Trash2 } from 'lucide-react';
import { BmiTrendChart } from '../components/BmiTrendChart';
import { useHealth } from '../context/HealthContext';
import { classifyBmi, kgToLbs } from '../utils/bmiMath';

export function TrendsView() {
  const { profile, deleteMeasurement } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';

  return (
    <div className="space-y-6">
      <div className="rounded-[24px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
        <h2 className="text-base font-bold text-on-surface mb-4">BMI History</h2>
        <BmiTrendChart measurements={profile.measurements} unitSystem={profile.unitSystem} />
      </div>

      <div className="rounded-[24px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
        <h3 className="text-sm font-bold text-on-surface mb-4">Recorded Check-Ins</h3>
        {profile.measurements.length === 0 ? (
          <p className="text-xs text-on-surface-variant">No measurements logged yet.</p>
        ) : (
          <div className="divide-y divide-outline-variant/25">
            {[...profile.measurements].reverse().map((m) => (
              <div key={m.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-on-surface font-data">
                    BMI {m.bmi.toFixed(1)} · {classifyBmi(m.bmi)}
                  </p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {m.recordedAt} ·{' '}
                    {isImperial
                      ? `${kgToLbs(m.weightKg).toFixed(1)} lb`
                      : `${m.weightKg.toFixed(1)} kg`}
                    {m.restingHrBpm ? ` · ${m.restingHrBpm} bpm` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => deleteMeasurement(m.id)}
                  className="p-2 rounded-xl text-on-surface-variant hover:text-error hover:bg-error-container/40 cursor-pointer"
                  title="Delete entry"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
