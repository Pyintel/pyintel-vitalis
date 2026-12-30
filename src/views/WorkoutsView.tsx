import React, { useMemo, useRef, useState } from 'react';
import { PlanAiImporter } from '../components/PlanAiImporter';
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Dumbbell,
  Footprints,
  Luggage,
  Play,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  Trophy,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import type { BodyRegionId, TrainingExercise, TrainingRoutineDay } from '../types/health';
import { estimateOneRepMaxKg, kgToLbs, lbsToKg } from '../utils/bmiMath';
import { getDeloadSafetyStatus, getDoubleProgressionHint } from '../utils/planHelpers';
import {
  buildTrainingPlanPrompt,
  parseTrainingPlanOrBundleJson,
} from '../utils/planImport';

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

function getTodayShortDay(): string {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days[new Date().getDay()] ?? 'Mon';
}

function parseStarterReps(repRange: string): number {
  const rangeMatch = /^(\d+)\s*[-–—]\s*(\d+)$/.exec(repRange.trim());
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    if (Number.isFinite(min) && min > 0) return min;
  }
  const singleMatch = /^(\d+)/.exec(repRange.trim());
  if (singleMatch) {
    const n = Number(singleMatch[1]);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return 10;
}

function findLastWeightKg(
  exercise: TrainingExercise,
  workouts: Array<{ exercise: string; weightKg: number }>
): number {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const names = new Set([exercise.name, ...exercise.substitutes].map(norm));
  for (let i = workouts.length - 1; i >= 0; i -= 1) {
    if (names.has(norm(workouts[i].exercise))) {
      return workouts[i].weightKg;
    }
  }
  return exercise.defaultWeightKg ?? 0;
}

function getDayIcon(day: TrainingRoutineDay) {
  if (day.isTrainingDay) return Dumbbell;
  if (day.day === 'Sun' || day.label.toLowerCase().includes('vitamin d')) return Sun;
  return Footprints;
}

const BODYWEIGHT_TAB_ID = '__bodyweight_backup__';

export function WorkoutsView() {
  const {
    profile,
    addWorkoutSet,
    deleteWorkoutSet,
    updateTrainingPlan,
    updateCyclePlan,
    updateMealTemplates,
    updateNutritionConfig,
  } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';
  const trainingPlan = profile.trainingPlan ?? null;

  const formRef = useRef<HTMLFormElement | null>(null);

  const [date, setDate] = useState(getLocalDateIso);
  const [exercise, setExercise] = useState('');
  const [zone, setZone] = useState<BodyRegionId>('chest');
  const [loadInput, setLoadInput] = useState('');
  const [reps, setReps] = useState('8');
  const [sets, setSets] = useState('3');
  const [rpe, setRpe] = useState('');

  const [dizzyOrFatigued, setDizzyOrFatigued] = useState(false);
  const [templateConfirm, setTemplateConfirm] = useState<string | null>(null);
  const [showPlanNotes, setShowPlanNotes] = useState(false);
  const [expandedExerciseIds, setExpandedExerciseIds] = useState<Record<string, boolean>>({});
  const [selectedDayId, setSelectedDayId] = useState<string>(() => {
    const today = getTodayShortDay();
    const match = profile.trainingPlan?.weeklySchedule.find((d) => d.day === today);
    return match?.id ?? profile.trainingPlan?.weeklySchedule[0]?.id ?? '';
  });

  const activeDay = useMemo(() => {
    if (!trainingPlan || selectedDayId === BODYWEIGHT_TAB_ID) return null;
    return (
      trainingPlan.weeklySchedule.find((d) => d.id === selectedDayId) ??
      trainingPlan.weeklySchedule[0] ??
      null
    );
  }, [selectedDayId, trainingPlan]);

  const isBodyweightTab = Boolean(trainingPlan && selectedDayId === BODYWEIGHT_TAB_ID);

  const displayedExercises = useMemo<TrainingExercise[]>(() => {
    if (!trainingPlan) return [];
    if (isBodyweightTab) return trainingPlan.bodyweightBackup;
    return activeDay?.exercises ?? [];
  }, [activeDay, isBodyweightTab, trainingPlan]);

  const deloadStatus = useMemo(
    () => getDeloadSafetyStatus(profile.workouts, { dizzyOrFatigued }),
    [profile.workouts, dizzyOrFatigued]
  );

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

  const trainingPlanPrompt = useMemo(
    () =>
      buildTrainingPlanPrompt({
        currentPlan: trainingPlan,
        currentCycle: profile.cyclePlan ?? null,
      }),
    [profile.cyclePlan, trainingPlan]
  );

  function handlePreviewTrainingPlan(raw: string) {
    const res = parseTrainingPlanOrBundleJson(raw);
    if (!res.ok) return res;
    const { bundle } = res;
    const parts: string[] = [];
    if (bundle.trainingPlan) {
      parts.push(
        `${bundle.trainingPlan.name} (${bundle.trainingPlan.weeklySchedule.length} days, ${bundle.trainingPlan.bodyweightBackup.length} backup moves)`
      );
    }
    if (bundle.cyclePlan) {
      parts.push(`cycle plan ${bundle.cyclePlan.startDate} → ${bundle.cyclePlan.endDate}`);
    }
    if (bundle.mealTemplates) {
      parts.push(`${bundle.mealTemplates.length} meal templates`);
    }
    return {
      ok: true as const,
      summary: parts.join(' · '),
      onConfirm: () => {
        if (bundle.trainingPlan) {
          updateTrainingPlan(bundle.trainingPlan);
          setSelectedDayId(bundle.trainingPlan.weeklySchedule[0]?.id ?? '');
        }
        if (bundle.cyclePlan) updateCyclePlan(bundle.cyclePlan);
        if (bundle.mealTemplates) updateMealTemplates(bundle.mealTemplates);
        if (bundle.nutritionConfig) updateNutritionConfig(bundle.nutritionConfig);
      },
    };
  }

  function handlePrefillExercise(ex: TrainingExercise, overrideName?: string) {
    const lastKg = findLastWeightKg(ex, profile.workouts);
    const hint = getDoubleProgressionHint(ex, profile.workouts);
    const suggestedKg = hint.ready && hint.incrementKg > 0 ? lastKg + hint.incrementKg : lastKg;
    setExercise(overrideName ?? ex.name);
    setZone(ex.zone);
    setSets(String(ex.targetSets));
    setReps(String(parseStarterReps(ex.repRange)));
    setLoadInput(
      suggestedKg > 0
        ? String(isImperial ? Math.round(kgToLbs(suggestedKg)) : Math.round(suggestedKg * 10) / 10)
        : ''
    );
    setRpe('8');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function handleStartWorkoutFromTemplate() {
    if (displayedExercises.length === 0) return;
    const templateLabel = isBodyweightTab
      ? 'Travel / Bodyweight Backup'
      : activeDay?.label ?? 'Template';

    for (const ex of displayedExercises) {
      const lastKg = isBodyweightTab ? 0 : findLastWeightKg(ex, profile.workouts);
      const hint = getDoubleProgressionHint(ex, profile.workouts);
      const suggestedKg =
        isBodyweightTab || ex.loadType === 'bodyweight'
          ? 0
          : hint.ready && hint.incrementKg > 0
            ? lastKg + hint.incrementKg
            : lastKg;
      addWorkoutSet({
        recordedAt: date,
        exercise: ex.name,
        zone: ex.zone,
        weightKg: suggestedKg,
        reps: parseStarterReps(ex.repRange),
        sets: ex.targetSets,
        notes: `${templateLabel} · ${ex.repRange} · ${ex.rirTarget}`,
      });
    }

    setTemplateConfirm(
      `Added ${displayedExercises.length} exercises from ${templateLabel} to ${date}. Adjust loads or reps in the log below anytime.`
    );
  }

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
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/60">
          <span className="text-xs font-medium text-on-surface-variant">Total Sets Logged</span>
          <p className="font-data text-2xl font-bold text-on-surface mt-1.5">
            {totalSets > 0 ? totalSets : '--'}
          </p>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/60">
          <span className="text-xs font-medium text-on-surface-variant">Cumulative Volume</span>
          <p className="font-data text-2xl font-bold text-primary mt-1.5">
            {profile.workouts.length > 0
              ? isImperial
                ? `${Math.round(kgToLbs(totalVolumeKg)).toLocaleString()} lb`
                : `${Math.round(totalVolumeKg).toLocaleString()} kg`
              : '--'}
          </p>
        </div>

        <div className="bg-surface-container-lowest p-4 rounded-xl border border-outline-variant/60">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-on-surface-variant">Peak Est. 1RM</span>
            <Trophy className="w-4 h-4 text-secondary" />
          </div>
          <p className="font-data text-2xl font-bold text-on-surface mt-1.5">
            {topOneRmKg > 0
              ? isImperial
                ? `${kgToLbs(topOneRmKg).toFixed(1)} lb`
                : `${topOneRmKg.toFixed(1)} kg`
              : '--'}
          </p>
        </div>
      </div>

      {/* Deload / Safety Banner */}
      <div
        className={`rounded-xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
          deloadStatus.severity === 'warning'
            ? 'bg-error-container/40 border-error/40 text-on-surface'
            : deloadStatus.severity === 'caution'
              ? 'bg-amber-500/10 border-amber-500/40 text-on-surface'
              : 'bg-surface-container-lowest border-outline-variant/60'
        }`}
      >
        <div className="flex items-start gap-3">
          <div
            className={`p-2 rounded-2xl shrink-0 ${
              deloadStatus.severity === 'warning'
                ? 'bg-error/15 text-error'
                : deloadStatus.severity === 'caution'
                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  : 'bg-primary/10 text-primary'
            }`}
          >
            {deloadStatus.shouldDeload ? (
              <AlertTriangle className="w-5 h-5" />
            ) : (
              <ShieldCheck className="w-5 h-5" />
            )}
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-on-surface">{deloadStatus.title}</h2>
              {deloadStatus.regressingSessions > 0 && (
                <span className="font-data text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200">
                  {deloadStatus.regressingSessions} regressing session
                  {deloadStatus.regressingSessions === 1 ? '' : 's'}
                </span>
              )}
            </div>
            <p className="text-xs text-on-surface-variant leading-relaxed">{deloadStatus.message}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setDizzyOrFatigued((prev) => !prev)}
          aria-pressed={dizzyOrFatigued}
          className={`shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
            dizzyOrFatigued
              ? 'bg-error text-on-error border-error shadow-sm'
              : 'bg-surface-container-low hover:bg-surface-container text-on-surface border-outline-variant/40'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span>{dizzyOrFatigued ? 'Safety Pause Active' : 'Dizzy / Fatigued?'}</span>
        </button>
      </div>

      {/* Universal AI Training Plan Designer & JSON Importer */}
      <PlanAiImporter
        title="Training Plan — Design with AI & Import JSON"
        subtitle="Copy the prompt into any AI chatbot, decide your split and optional 90-day cycle together, then paste or upload the .json file."
        promptText={trainingPlanPrompt}
        placeholder='Paste JSON returned by your AI chatbot (e.g. { "schemaVersion": 1, "type": "vitalis_training_plan", "trainingPlan": { ... } })'
        exportFilename={trainingPlan ? 'vitalis-training-plan.json' : undefined}
        exportPayload={
          trainingPlan
            ? {
                schemaVersion: 1,
                type: 'vitalis_training_plan',
                trainingPlan,
                ...(profile.cyclePlan ? { cyclePlan: profile.cyclePlan } : {}),
              }
            : undefined
        }
        defaultOpen={!trainingPlan}
        onPreview={handlePreviewTrainingPlan}
      />

      {/* Training Plan / Routine Templates Section */}
      {trainingPlan && (
        <section className="bg-surface-container-lowest p-5 rounded-xl border border-outline-variant/60 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-primary">
                <CalendarDays className="w-3.5 h-3.5" />
                <span>Training Plan</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold text-on-surface">{trainingPlan.name}</h2>
                {trainingPlan.notes && (
                  <button
                    type="button"
                    onClick={() => setShowPlanNotes((prev) => !prev)}
                    className="text-xs font-medium text-on-surface-variant hover:text-primary underline underline-offset-2 cursor-pointer"
                  >
                    {showPlanNotes ? 'Hide notes' : 'Plan notes'}
                  </button>
                )}
              </div>
              {trainingPlan.notes && showPlanNotes && (
                <p className="text-xs text-on-surface-variant leading-relaxed max-w-3xl pt-1">
                  {trainingPlan.notes}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setSelectedDayId(BODYWEIGHT_TAB_ID);
                setTemplateConfirm(null);
              }}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                isBodyweightTab
                  ? 'bg-primary text-on-primary border-primary'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface border-outline-variant/60'
              }`}
            >
              <Luggage className="w-3.5 h-3.5" />
              <span>Travel Backup</span>
            </button>
          </div>

          {/* Mon–Sun Weekly Split Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {trainingPlan.weeklySchedule.map((day) => {
              const Icon = getDayIcon(day);
              const isSelected = !isBodyweightTab && activeDay?.id === day.id;
              const isToday = day.day === getTodayShortDay();
              return (
                <button
                  key={day.id}
                  type="button"
                  onClick={() => {
                    setSelectedDayId(day.id);
                    setTemplateConfirm(null);
                  }}
                  className={`text-left p-3 rounded-2xl border transition-all cursor-pointer flex flex-col gap-1.5 ${
                    isSelected
                      ? 'bg-primary/10 border-primary shadow-sm'
                      : 'bg-surface-container-low/70 hover:bg-surface-container border-outline-variant/30'
                  }`}
                >
                  <div className="flex items-center justify-between w-full">
                    <span className="font-data text-[11px] font-bold uppercase tracking-wider text-on-surface-variant">
                      {day.day}
                      {isToday ? ' · Today' : ''}
                    </span>
                    <Icon
                      className={`w-3.5 h-3.5 ${
                        day.isTrainingDay
                          ? 'text-primary'
                          : day.day === 'Sun'
                            ? 'text-amber-500'
                            : 'text-secondary'
                      }`}
                    />
                  </div>
                  <div className="text-xs font-bold text-on-surface leading-snug">{day.label}</div>
                  <div className="font-data text-[11px] text-on-surface-variant">
                    {day.exercises.length > 0
                      ? `${day.exercises.length} exercises`
                      : day.durationMinutes
                        ? `${day.durationMinutes} min`
                        : 'Recovery'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Routine Day or Travel Backup Detail */}
          <div className="rounded-2xl bg-surface-container-low/60 border border-outline-variant/30 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-on-surface">
                    {isBodyweightTab
                      ? 'Travel / Closed-Gym Bodyweight Backup'
                      : `${activeDay?.day}: ${activeDay?.title}`}
                  </h3>
                  {!isBodyweightTab && activeDay?.durationMinutes && (
                    <span className="font-data text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant">
                      ~{activeDay.durationMinutes} min
                    </span>
                  )}
                </div>
                <p className="text-xs text-on-surface-variant">
                  {isBodyweightTab
                    ? 'Full-body zero-equipment session when traveling or the gym is closed. Maintain clean tempo and 1–2 RIR.'
                    : `${activeDay?.focus ?? ''}${activeDay?.notes ? ` — ${activeDay.notes}` : ''}`}
                </p>
              </div>

              {displayedExercises.length > 0 && (
                <button
                  type="button"
                  onClick={handleStartWorkoutFromTemplate}
                  className="shrink-0 inline-flex items-center justify-center gap-2 rounded-full bg-secondary hover:bg-primary px-5 py-2.5 text-xs font-semibold text-on-secondary shadow-[var(--shadow-cta)] transition-all cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start Workout from Template</span>
                </button>
              )}
            </div>

            {templateConfirm && (
              <div className="flex items-center gap-2 rounded-2xl bg-primary/10 border border-primary/25 px-4 py-2.5 text-xs font-semibold text-primary">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{templateConfirm}</span>
              </div>
            )}

            {displayedExercises.length === 0 ? (
              <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-5 flex items-start gap-3">
                {activeDay?.day === 'Sun' ? (
                  <Sun className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
                ) : (
                  <Footprints className="w-5 h-5 text-secondary shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-on-surface">
                    {activeDay?.label ?? 'Recovery Day'}
                  </p>
                  <p className="text-xs text-on-surface-variant leading-relaxed">
                    {activeDay?.notes ||
                      'Light aerobic movement and mobility to support recovery and daily step targets.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                {displayedExercises.map((ex) => {
                  const hint = getDoubleProgressionHint(ex, profile.workouts);
                  const incrementLabel = isImperial
                    ? `+${hint.incrementLb} lb`
                    : `+${hint.incrementKg} kg`;
                  const isExpanded = Boolean(expandedExerciseIds[ex.id]);
                  return (
                    <div
                      key={ex.id}
                      className="rounded-xl bg-surface-container-lowest border border-outline-variant/60 px-4 py-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-on-surface">{ex.name}</span>
                            {hint.ready && hint.incrementLb > 0 && (
                              <span className="inline-flex items-center gap-0.5 font-data text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                                <ArrowUpRight className="w-3 h-3" />
                                {incrementLabel}
                              </span>
                            )}
                          </div>
                          <div className="font-data text-[11px] text-on-surface-variant">
                            {ex.targetSets}×{ex.repRange} · Rest {ex.restSeconds}s · {ex.rirTarget}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedExerciseIds((prev) => ({
                                ...prev,
                                [ex.id]: !prev[ex.id],
                              }))
                            }
                            className="px-2 py-1 rounded-md text-[11px] font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low cursor-pointer"
                          >
                            {isExpanded ? 'Less' : 'Cue'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePrefillExercise(ex)}
                            className="px-2.5 py-1 rounded-md bg-secondary-container hover:bg-primary hover:text-on-primary text-[11px] font-semibold text-on-secondary-container transition-colors cursor-pointer"
                          >
                            Log
                          </button>
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="pt-2 border-t border-outline-variant/40 space-y-1.5 text-xs text-on-surface-variant">
                          <p>
                            <span className="font-medium text-on-surface">Cue:</span> {ex.formCues}
                          </p>
                          {ex.substitutes.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-medium text-on-surface">Subs:</span>
                              {ex.substitutes.map((subName) => (
                                <button
                                  key={subName}
                                  type="button"
                                  onClick={() => handlePrefillExercise(ex, subName)}
                                  className="px-2 py-0.5 rounded bg-surface-container-low hover:bg-surface-container text-[11px] text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                                >
                                  {subName}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Main Split: Set Logger (5 cols) + Workout History Ledger (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          ref={formRef}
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
