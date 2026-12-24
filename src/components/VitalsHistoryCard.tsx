import React, { useMemo, useState } from 'react';
import { Download, HeartPulse, Trash2 } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import type { RegionalBiometricsEntry } from '../types/health';
import { cmToInches, formatDateTimeLabel, kgToLbs, parseLocalDateMs } from '../utils/bmiMath';

type FilterGroup = 'all' | 'bp' | 'vitals' | 'body' | 'recovery';

const BP_KEYS = new Set(['systolicBp', 'diastolicBp']);
const VITALS_KEYS = new Set(['systolicBp', 'diastolicBp', 'spo2Pct', 'respirationBpm', 'hrvMs']);
const BODY_KEYS = new Set([
  'neckCm',
  'chestCm',
  'chestBreadthCm',
  'shoulderCm',
  'hipsCm',
  'bodyFatPct',
  'bicepRightCm',
  'bicepLeftCm',
  'forearmCm',
  'gripStrengthKg',
  'thighCm',
  'calfCm',
]);
const RECOVERY_KEYS = new Set(['sleepHours', 'hrvMs', 'hydrationLiters', 'dailySteps']);

const LABELS: Record<string, string> = {
  neckCm: 'Neck',
  sleepHours: 'Sleep',
  hrvMs: 'HRV',
  hydrationLiters: 'Hydration',
  chestCm: 'Chest',
  chestBreadthCm: 'Chest breadth',
  shoulderCm: 'Shoulders',
  systolicBp: 'Systolic BP',
  diastolicBp: 'Diastolic BP',
  spo2Pct: 'SpO₂',
  respirationBpm: 'Resp. rate',
  hipsCm: 'Hips',
  bodyFatPct: 'Body fat',
  bicepRightCm: 'Right bicep',
  bicepLeftCm: 'Left bicep',
  forearmCm: 'Forearm',
  gripStrengthKg: 'Grip',
  thighCm: 'Thigh',
  calfCm: 'Calf',
  dailySteps: 'Steps',
};

function fmtVal(key: string, val: number, isImperial: boolean): string {
  if (key.endsWith('Cm')) {
    return isImperial ? `${cmToInches(val).toFixed(1)} in` : `${val.toFixed(1)} cm`;
  }
  if (key === 'gripStrengthKg') {
    return isImperial ? `${kgToLbs(val).toFixed(1)} lb` : `${val.toFixed(1)} kg`;
  }
  if (key === 'hydrationLiters') {
    return isImperial ? `${(val * 33.814).toFixed(0)} oz` : `${val.toFixed(2)} L`;
  }
  if (key === 'sleepHours') return `${val.toFixed(1)} hr`;
  if (key === 'hrvMs') return `${Math.round(val)} ms`;
  if (key === 'systolicBp' || key === 'diastolicBp') return `${Math.round(val)} mmHg`;
  if (key === 'spo2Pct' || key === 'bodyFatPct') return `${val.toFixed(1)}%`;
  if (key === 'respirationBpm') return `${val.toFixed(1)} br/min`;
  if (key === 'dailySteps') return `${Math.round(val).toLocaleString()} steps`;
  return String(val);
}

function summarizeValues(values: RegionalBiometricsEntry['values'], isImperial: boolean): string[] {
  const parts: string[] = [];
  const rec = values as Record<string, number | undefined>;
  if (typeof rec.systolicBp === 'number' && typeof rec.diastolicBp === 'number') {
    parts.push(`BP ${Math.round(rec.systolicBp)}/${Math.round(rec.diastolicBp)} mmHg`);
  }
  for (const [k, v] of Object.entries(rec)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    if (
      (k === 'systolicBp' || k === 'diastolicBp') &&
      typeof rec.systolicBp === 'number' &&
      typeof rec.diastolicBp === 'number'
    ) {
      continue;
    }
    parts.push(`${LABELS[k] ?? k} ${fmtVal(k, v, isImperial)}`);
  }
  return parts;
}

function matchesFilter(entry: RegionalBiometricsEntry, filter: FilterGroup): boolean {
  if (filter === 'all') return true;
  const set =
    filter === 'bp'
      ? BP_KEYS
      : filter === 'vitals'
        ? VITALS_KEYS
        : filter === 'body'
          ? BODY_KEYS
          : RECOVERY_KEYS;
  return Object.keys(entry.values).some((k) => set.has(k));
}

export function VitalsHistoryCard() {
  const { profile, deleteRegionalHistoryEntry } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';
  const [filter, setFilter] = useState<FilterGroup>('all');

  const entries = useMemo(() => {
    const list = [...(profile.regionalHistory ?? [])].sort((a, b) => {
      const ta = parseLocalDateMs(a.recordedAt);
      const tb = parseLocalDateMs(b.recordedAt);
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
      return b.recordedAt.localeCompare(a.recordedAt);
    });
    return list.filter((e) => matchesFilter(e, filter));
  }, [profile.regionalHistory, filter]);

  function exportCsv() {
    const cols = Object.keys(LABELS);
    const header = ['recordedAt', 'source', ...cols].join(',');
    const rows = (profile.regionalHistory ?? []).map((e) => {
      const rec = e.values as Record<string, number | undefined>;
      const src = `"${(e.source ?? '').replace(/"/g, '""')}"`;
      return [e.recordedAt, src, ...cols.map((c) => (rec[c] ?? ''))].join(',');
    });
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vitalis-vitals-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center">
            <HeartPulse className="w-[18px] h-[18px]" />
          </span>
          <div>
            <h2 className="text-base font-bold text-on-surface">Vitals &amp; Logged Metrics History</h2>
            <p className="text-xs text-on-surface-variant">
              Timestamped log of every blood pressure, SpO₂, recovery, and body-tape save.
            </p>
          </div>
        </div>
        {(profile.regionalHistory?.length ?? 0) > 0 && (
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container-low text-primary text-xs font-semibold hover:bg-secondary-container cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['all', 'All'],
            ['bp', 'Blood Pressure'],
            ['vitals', 'Vitals'],
            ['recovery', 'Recovery'],
            ['body', 'Body Tape'],
          ] as Array<[FilterGroup, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
              filter === id
                ? 'bg-primary text-on-primary'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {entries.length === 0 ? (
        <p className="text-sm text-on-surface-variant">
          No entries recorded here yet. Every new reading you save from now on will be appended with a
          timestamp and included in your JSON backup and CSV export.
        </p>
      ) : (
        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="rounded-2xl bg-surface-container-low px-4 py-3 flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                  <span className="font-semibold text-on-surface">{formatDateTimeLabel(entry.recordedAt)}</span>
                  {entry.source && (
                    <span className="text-on-surface-variant">· {entry.source}</span>
                  )}
                </div>
                <p className="font-data text-xs text-on-surface">
                  {summarizeValues(entry.values, isImperial).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                aria-label="Delete metric entry"
                onClick={() => deleteRegionalHistoryEntry(entry.id)}
                className="text-on-surface-variant hover:text-error shrink-0 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
