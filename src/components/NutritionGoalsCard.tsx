import React from 'react';
import { Utensils } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { todayIso } from '../utils/nutrition';

/** Read-only daily nutrition targets (from the AI-imported profile) shown alongside body goals. */
export function NutritionGoalsCard() {
  const { profile } = useHealth();
  const config = profile.nutrition?.config ?? null;
  const entries = profile.nutrition?.entries ?? [];
  const today = entries.filter((e) => e.date === todayIso());
  const sum = (k: 'calories' | 'proteinG' | 'carbsG' | 'fatG') => today.reduce((a, e) => a + e[k], 0);
  const t = config?.targets;
  const rows: Array<[string, number, number | undefined, string]> = [
    ['Calories', sum('calories'), t?.calories, 'kcal'],
    ['Protein', sum('proteinG'), t?.proteinG, 'g'],
    ['Carbs', sum('carbsG'), t?.carbsG, 'g'],
    ['Fat', sum('fatG'), t?.fatG, 'g'],
  ];
  return (
    <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-3">
      <div className="flex items-center gap-2.5">
        <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center">
          <Utensils className="w-[18px] h-[18px]" />
        </span>
        <div>
          <h2 className="text-base font-bold text-on-surface">Daily Nutrition Goals</h2>
          <p className="text-xs text-on-surface-variant">
            {config
              ? `${config.goal.replace(/_/g, ' ')} plan from your AI profile`
              : 'No nutrition profile yet. Open the Food tab and import one from your AI agent.'}
          </p>
        </div>
      </div>
      {config &&
        rows
          .filter((r) => r[2])
          .map(([label, v, target, unit]) => (
            <div key={label}>
              <div className="flex justify-between text-xs font-semibold text-on-surface-variant">
                <span>{label}</span>
                <span className="font-data">
                  {Math.round(v)} / {Math.round(target!)} {unit}
                </span>
              </div>
              <div className="h-2 rounded-full bg-surface-container-low mt-1 overflow-hidden">
                <div className="h-full bg-primary" style={{ width: `${Math.min(100, (v / target!) * 100)}%` }} />
              </div>
            </div>
          ))}
    </section>
  );
}
