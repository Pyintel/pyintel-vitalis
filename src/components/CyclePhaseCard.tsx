import React, { useMemo } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  Dumbbell,
  Footprints,
  Scale,
  Target,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { kgToLbs } from '../utils/bmiMath';
import {
  detectPartialHealthConnectSync,
  getCyclePhaseStatus,
  getRollingWeightTrend,
} from '../utils/planHelpers';
import { todayIso } from '../utils/nutrition';

function formatWeight(kg: number, isImperial: boolean): string {
  return isImperial ? `${kgToLbs(kg).toFixed(1)} lb` : `${kg.toFixed(1)} kg`;
}

function trendBadgeClasses(
  status: ReturnType<typeof getRollingWeightTrend>['status']
): { label: string; className: string } {
  switch (status) {
    case 'on_track':
      return {
        label: 'On target pace',
        className: 'bg-secondary-container text-on-secondary-container',
      };
    case 'too_fast':
      return {
        label: 'Faster than target',
        className: 'bg-tertiary-container text-on-tertiary-container',
      };
    case 'too_slow':
      return {
        label: 'Slower than target',
        className: 'bg-surface-container text-on-surface-variant',
      };
    case 'gaining':
      return {
        label: 'Trending up',
        className: 'bg-error-container/70 text-error',
      };
    default:
      return {
        label: 'Need 2+ weigh-ins',
        className: 'bg-surface-container text-on-surface-variant',
      };
  }
}

export function CyclePhaseCard() {
  const { profile } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';
  const today = todayIso();
  const cyclePlan = profile.cyclePlan ?? null;

  const partialSync = useMemo(
    () => detectPartialHealthConnectSync(profile.regional),
    [profile.regional]
  );

  const phaseStatus = useMemo(
    () => (cyclePlan ? getCyclePhaseStatus(cyclePlan, today) : null),
    [cyclePlan, today]
  );

  const rollingTrend = useMemo(
    () =>
      getRollingWeightTrend(profile.measurements, 7, {
        min: cyclePlan?.targetWeeklyLossPctMin ?? 0.5,
        max: cyclePlan?.targetWeeklyLossPctMax ?? 1.0,
      }),
    [profile.measurements, cyclePlan?.targetWeeklyLossPctMin, cyclePlan?.targetWeeklyLossPctMax]
  );

  if (!cyclePlan && !partialSync.isPartial) {
    return null;
  }

  const trendBadge = trendBadgeClasses(rollingTrend.status);
  const currentSteps = profile.regional.dailySteps;
  const stepPct =
    phaseStatus && typeof currentSteps === 'number' && phaseStatus.stepTargetMin > 0
      ? Math.min(100, Math.round((currentSteps / phaseStatus.stepTargetMin) * 100))
      : null;

  return (
    <section className="rounded-[24px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/20 space-y-5 print-hide-on-report">
      {/* Partial Health Connect Sync Warning */}
      {partialSync.isPartial && partialSync.message && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl bg-tertiary-container/70 text-on-tertiary-container px-4 py-3 text-xs font-medium"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-bold">Partial Health Connect Sync</p>
            <p>{partialSync.message}</p>
          </div>
        </div>
      )}

      {cyclePlan && phaseStatus && (
        <>
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center shrink-0">
                <CalendarDays className="w-5 h-5" />
              </span>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">
                  90-Day Phase &amp; Step-Ramp Tracker
                </p>
                <h2 className="text-lg font-bold text-on-surface mt-0.5">
                  {phaseStatus.status === 'pre_cycle'
                    ? `Starts ${cyclePlan.startDate}`
                    : phaseStatus.status === 'complete'
                      ? '90-Day Cycle Complete'
                      : `Day ${phaseStatus.currentDay} of ${phaseStatus.totalDays} · Week ${phaseStatus.currentWeek}`}
                </h2>
                <p className="text-xs text-on-surface-variant font-data mt-0.5">
                  {cyclePlan.startDate} → {cyclePlan.endDate} · {phaseStatus.daysRemaining}d remaining
                </p>
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 self-start px-3 py-1.5 rounded-full text-xs font-semibold font-data ${
                phaseStatus.gymStarted
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              <Dumbbell className="w-3.5 h-3.5" />
              {phaseStatus.gymStarted
                ? `Gym active (since ${cyclePlan.gymStartDate})`
                : `Gym starts ${cyclePlan.gymStartDate} (${phaseStatus.daysUntilGymStart}d)`}
            </span>
          </div>

          {/* Cycle Progress Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between text-[11px] font-semibold text-on-surface-variant font-data">
              <span>Cycle Progress</span>
              <span>{phaseStatus.progressPct}%</span>
            </div>
            <div className="h-2.5 rounded-full bg-surface-container-low overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${phaseStatus.progressPct}%` }}
              />
            </div>
          </div>

          {/* KPI Grid: Step Target + 7d Rolling Weight + Milestones */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Active Step Ramp Target */}
            <div className="rounded-2xl bg-surface-container-low/75 p-4 space-y-2 border border-outline-variant/20">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-on-surface-variant flex items-center gap-1.5">
                  <Footprints className="w-3.5 h-3.5 text-primary" />
                  Daily Step Target
                </span>
                <span className="font-data text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-surface-container-lowest text-on-surface-variant">
                  {phaseStatus.activePhase?.label ?? `Week ${phaseStatus.currentWeek}`}
                </span>
              </div>
              <p className="font-data text-xl font-bold text-on-surface">
                {phaseStatus.stepTargetLabel}
              </p>
              {typeof currentSteps === 'number' ? (
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] font-data text-on-surface-variant">
                    <span>
                      Latest: {currentSteps.toLocaleString()} steps
                      {partialSync.flags.includes('steps') ? ' (partial)' : ''}
                    </span>
                    {stepPct !== null && <span>{stepPct}%</span>}
                  </div>
                  {stepPct !== null && (
                    <div className="h-1.5 rounded-full bg-surface-container-lowest overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          partialSync.flags.includes('steps') ? 'bg-tertiary' : 'bg-primary'
                        }`}
                        style={{ width: `${stepPct}%` }}
                      />
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-on-surface-variant">
                  Sync Health Connect or log daily steps to track ramp progress.
                </p>
              )}
            </div>

            {/* 7-Day Rolling Bodyweight Trend */}
            <div className="rounded-2xl bg-surface-container-low/75 p-4 space-y-2 border border-outline-variant/20">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-on-surface-variant flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5 text-secondary" />
                  7-Day Rolling Weight
                </span>
                <span className={`font-data text-[10px] font-bold px-2 py-0.5 rounded-full ${trendBadge.className}`}>
                  {trendBadge.label}
                </span>
              </div>
              <p className="font-data text-xl font-bold text-on-surface">
                {rollingTrend.rollingAvgKg !== null
                  ? formatWeight(rollingTrend.rollingAvgKg, isImperial)
                  : '--'}
              </p>
              <div className="flex items-center gap-1.5 text-[11px] font-data text-on-surface-variant">
                {rollingTrend.weeklyChangePct !== null ? (
                  <>
                    {rollingTrend.weeklyChangePct <= 0 ? (
                      <TrendingDown className="w-3.5 h-3.5 text-secondary" />
                    ) : (
                      <TrendingUp className="w-3.5 h-3.5 text-tertiary" />
                    )}
                    <span>
                      {rollingTrend.weeklyChangePct > 0 ? '+' : ''}
                      {rollingTrend.weeklyChangePct.toFixed(2)}%/wk
                    </span>
                    <span className="opacity-70">
                      (target -{cyclePlan.targetWeeklyLossPctMin.toFixed(1)}% to -
                      {cyclePlan.targetWeeklyLossPctMax.toFixed(1)}%/wk)
                    </span>
                  </>
                ) : (
                  <span>
                    Target pace: {cyclePlan.targetWeeklyLossPctMin.toFixed(1)}–
                    {cyclePlan.targetWeeklyLossPctMax.toFixed(1)}% / wk
                  </span>
                )}
              </div>
            </div>

            {/* Milestones */}
            <div className="rounded-2xl bg-surface-container-low/75 p-4 space-y-2 border border-outline-variant/20">
              <span className="text-xs font-semibold text-on-surface-variant flex items-center gap-1.5">
                <Target className="w-3.5 h-3.5 text-primary" />
                Weight Milestones
              </span>
              <div className="space-y-1 text-xs font-data">
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Start (Day 1)</span>
                  <span className="font-semibold text-on-surface">
                    {formatWeight(cyclePlan.startWeightKg, isImperial)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">90-Day Target</span>
                  <span className="font-semibold text-primary">
                    {formatWeight(cyclePlan.milestoneMinKg, isImperial)} –{' '}
                    {formatWeight(cyclePlan.milestoneMaxKg, isImperial)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">Long-Term Goal</span>
                  <span className="font-semibold text-on-surface">
                    {formatWeight(cyclePlan.longTermGoalKg, isImperial)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Step-Ramp Phases Strip */}
          {cyclePlan.stepRampPhases.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {cyclePlan.stepRampPhases.map((phase) => {
                const isActive = phaseStatus.activePhase?.id === phase.id;
                const isPast = phaseStatus.currentWeek > phase.endWeek;
                const rangeLabel =
                  phase.minSteps === phase.maxSteps
                    ? `${phase.minSteps.toLocaleString()}/day`
                    : `${phase.minSteps.toLocaleString()}–${phase.maxSteps.toLocaleString()}/day`;
                return (
                  <div
                    key={phase.id}
                    className={`rounded-2xl px-3.5 py-2.5 border text-xs transition-colors ${
                      isActive
                        ? 'bg-secondary-container/40 border-primary/40'
                        : isPast
                          ? 'bg-surface-container-low/40 border-outline-variant/20 opacity-75'
                          : 'bg-surface-container-low/60 border-outline-variant/25'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-on-surface">{phase.label}</span>
                      {isActive && (
                        <span className="text-[10px] font-bold uppercase text-primary">Active</span>
                      )}
                    </div>
                    <p className="font-data text-on-surface-variant mt-0.5">{rangeLabel}</p>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
