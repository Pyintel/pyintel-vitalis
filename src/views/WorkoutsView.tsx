import React, { useMemo, useState } from 'react';
import { Dumbbell, Plus, Trash2, Trophy } from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import type { BodyRegionId } from '../types/health';
import { estimateOneRepMaxKg, kgToLbs, lbsToKg } from '../utils/bmiMath';

const ZONE_OPTIONS: Array<{ id: BodyRegionId; label: string }> = [
  { id: 'chest', label: 'Chest / Push' },
  { id: 'legs', label: 'Legs / Lower' },
  { id: 'core', label: 'Core / Metabolic' },
  { id: 'arms', label: 'Arms / Pull' },
  { id: 'head', label: 'Conditioning' },
];

const QUICK_EXERCISES: Array<{ name: string; zone: BodyRegionId }> = [
  { name: 'Barbell Bench Press', zone: 'chest' },
  { name: 'Back Squat', zone: 'legs' },
  { name: 'Romanian Deadlift', zone: 'legs' },
  { name: 'Pull-Ups', zone: 'arms' },
  { name: 'Overhead Press', zone: 'chest' },
  { name: 'Hanging Leg Raise', zone: 'core' },
];

function getLocalDateIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function WorkoutsView() {
  const { profile, addWorkoutSet, deleteWorkoutSet } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';

  const [date, setDate] = useState(getLocalDateIso);
  const [exercise, setExercise] = useState('');
  const [zone, setZone] = useState<BodyRegionId>('chest');
  const [loadInput, setLoadInput] = useState('');
  const [reps, setReps] = useState('8');
  const [sets, setSets] = useState('3');
  const [rpe, setRpe] = useState('');

  const totalSets = useMemo(
    () => profile.workouts.reduce((acc, w) => acc + w.sets, 0),
    [profile.workouts]
  );

  const totalVolumeKg = useMemo(
    () => profile.workouts.reduce((acc, w) => acc + w.weightKg * w.reps * w.sets, 0),
    [profile.workouts]
  );

  const topOneRmKg = useMemo(() => {
    let best = 0;
    for (const w of profile.workouts) {
      const est = estimateOneRepMaxKg(w.weightKg, w.reps);
      if (est > best) best = est;
    }
    return best;
  }, [profile.workouts]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!exercise.trim()) return;
    const rawLoad = loadInput.trim() ? Number(loadInput) : 0;
    const parsedReps = Number(reps);
    const parsedSets = Number(sets);
    if (!Number.isFinite(rawLoad) || rawLoad < 0 || parsedReps <= 0 || parsedSets <= 0) return;

    const weightKg = isImperial ? lbsToKg(rawLoad) : rawLoad;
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
    setLoadInput('');
    setRpe('');
  }

  return (
    <div className="flex flex-col gap-7">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">
          Training &amp; Progressive Overload
        </p>
        <h1 className="text-3xl font-bold text-on-surface tracking-tight mt-1">
          Gym &amp; Strength Log
        </h1>
        <p className="text-sm text-on-surface-variant mt-1">
          Log working sets mapped to anatomical zones. Volume and estimated 1-Rep Max update from
          your actual entries.
        </p>
      </div>

      {/* 3 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20">
          <span className="text-xs font-semibold text-on-surface-variant">Total Sets Logged</span>
          <p className="font-data text-[28px] font-bold text-on-surface mt-2">
            {totalSets > 0 ? totalSets : '--'}
          </p>
        </div>

        <div className="bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20">
          <span className="text-xs font-semibold text-on-surface-variant">Cumulative Volume</span>
          <p className="font-data text-[28px] font-bold text-primary mt-2">
            {profile.workouts.length > 0
              ? isImperial
                ? `${Math.round(kgToLbs(totalVolumeKg)).toLocaleString()} lb`
                : `${Math.round(totalVolumeKg).toLocaleString()} kg`
              : '--'}
          </p>
        </div>

        <div className="bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-on-surface-variant">Peak Est. 1RM</span>
            <Trophy className="w-4 h-4 text-secondary" />
          </div>
          <p className="font-data text-[28px] font-bold text-on-surface mt-2">
            {topOneRmKg > 0
              ? isImperial
                ? `${kgToLbs(topOneRmKg).toFixed(1)} lb`
                : `${topOneRmKg.toFixed(1)} kg`
              : '--'}
          </p>
        </div>
      </div>

      {/* Main Split: Set Logger (5 cols) + Workout History Ledger (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-on-surface">Log Working Set</h2>
            <Dumbbell className="w-4 h-4 text-secondary" />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {QUICK_EXERCISES.map((preset) => (
              <button
                key={preset.name}
                type="button"
                onClick={() => {
                  setExercise(preset.name);
                  setZone(preset.zone);
                }}
                className="px-3 py-1 rounded-full bg-surface-container-low hover:bg-surface-container text-[11px] font-semibold text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
              >
                {preset.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-on-surface-variant">Date</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2.5 text-sm font-data text-on-surface"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-on-surface-variant">Muscle Zone</span>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value as BodyRegionId)}
                className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3 py-2.5 text-sm font-semibold text-on-surface truncate"
              >
                {ZONE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-on-surface-variant">Exercise</span>
            <input
              type="text"
              required
              value={exercise}
              onChange={(e) => setExercise(e.target.value)}
              placeholder="Barbell Bench Press"
              className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-4 py-2.5 text-sm text-on-surface"
            />
          </label>

          <div className="grid grid-cols-4 gap-2.5">
            <label className="block space-y-1 col-span-2 sm:col-span-1">
              <span className="text-xs font-semibold text-on-surface-variant">
                Load ({isImperial ? 'lb' : 'kg'})
              </span>
              <input
                type="number"
                step="0.5"
                min="0"
                value={loadInput}
                onChange={(e) => setLoadInput(e.target.value)}
                placeholder="0"
                className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3 py-2.5 text-sm font-data text-on-surface"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-on-surface-variant">Reps</span>
              <input
                type="number"
                min="1"
                required
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3 py-2.5 text-sm font-data text-on-surface"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-on-surface-variant">Sets</span>
              <input
                type="number"
                min="1"
                required
                value={sets}
                onChange={(e) => setSets(e.target.value)}
                className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3 py-2.5 text-sm font-data text-on-surface"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-semibold text-on-surface-variant">RPE</span>
              <input
                type="number"
                step="0.5"
                min="1"
                max="10"
                value={rpe}
                onChange={(e) => setRpe(e.target.value)}
                placeholder="8"
                className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3 py-2.5 text-sm font-data text-on-surface"
              />
            </label>
          </div>

          <button
            type="submit"
            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-secondary hover:bg-primary py-3 text-sm font-semibold text-on-secondary shadow-[var(--shadow-cta)] transition-all cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Set to Session</span>
          </button>
        </form>

        <div className="lg:col-span-7 bg-surface-container-lowest p-6 rounded-[24px] shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-on-surface">Logged Sets</h2>
            <span className="font-data text-xs text-on-surface-variant">
              {profile.workouts.length} entries
            </span>
          </div>

          {profile.workouts.length === 0 ? (
            <div className="py-12 text-center rounded-2xl bg-surface-container-low/60 border border-dashed border-outline-variant/50 px-6">
              <p className="text-sm font-semibold text-on-surface">No sets logged yet</p>
              <p className="text-xs text-on-surface-variant mt-1">
                Pick an exercise preset or type your movement to start tracking volume and 1RM.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[520px]">
                <thead>
                  <tr className="bg-surface-container text-on-surface-variant text-[11px] font-semibold uppercase tracking-wider">
                    <th className="py-2.5 px-4 rounded-l-xl">Exercise</th>
                    <th className="py-2.5 px-4">Zone</th>
                    <th className="py-2.5 px-4 text-right">Load</th>
                    <th className="py-2.5 px-4 text-right">Volume</th>
                    <th className="py-2.5 px-4 text-right rounded-r-xl">Action</th>
                  </tr>
                </thead>
                <tbody className="text-sm divide-y divide-surface-container">
                  {[...profile.workouts].reverse().map((w) => {
                    const loadDisplay = isImperial ? kgToLbs(w.weightKg) : w.weightKg;
                    const volDisplay = loadDisplay * w.reps * w.sets;
                    const unitLabel = isImperial ? 'lb' : 'kg';
                    return (
                      <tr key={w.id} className="hover:bg-surface-container-low/50 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-on-surface">{w.exercise}</div>
                          <div className="font-data text-[11px] text-on-surface-variant">
                            {w.recordedAt} · {w.sets} × {w.reps}
                            {w.rpe ? ` · RPE ${w.rpe}` : ''}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex rounded-full bg-surface-container-low px-2.5 py-0.5 text-[11px] font-semibold capitalize text-primary">
                            {w.zone}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-data text-xs font-semibold text-on-surface">
                          {w.weightKg > 0 ? `${loadDisplay.toFixed(1)} ${unitLabel}` : 'BW'}
                        </td>
                        <td className="py-3 px-4 text-right font-data text-xs font-bold text-secondary">
                          {w.weightKg > 0 ? `${Math.round(volDisplay)} ${unitLabel}` : `${w.sets * w.reps} reps`}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => deleteWorkoutSet(w.id)}
                            title="Remove set"
                            className="p-1.5 rounded-xl text-on-surface-variant hover:text-error hover:bg-error-container/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
