import React, { useEffect, useMemo, useState } from 'react';
import { Download, FileText, Printer, Trash2, TrendingDown, TrendingUp, X } from 'lucide-react';
import { BmiTrendChart, type TrendMetricKey } from '../components/BmiTrendChart';
import { CyclePhaseCard } from '../components/CyclePhaseCard';
import { VitalsHistoryCard } from '../components/VitalsHistoryCard';
import { Modal } from '../components/Modal';
import { useHealth } from '../context/HealthContext';
import {
  classifyBmi,
  cmToInches,
  formatDateTimeLabel,
  kgToLbs,
  parseLocalDateMs,
} from '../utils/bmiMath';
import { computeRollingTrend } from '../utils/scanMath';

type TimeframeKey = '1M' | '3M' | 'YTD' | '1Y' | 'ALL';
type SmoothOption = 0 | 7 | 28;

const TIMEFRAMES: TimeframeKey[] = ['1M', '3M', 'YTD', '1Y', 'ALL'];

const METRICS: Array<{ id: TrendMetricKey; label: string }> = [
  { id: 'weight', label: 'Weight' },
  { id: 'bmi', label: 'BMI' },
  { id: 'waist', label: 'Waist' },
  { id: 'hr', label: 'Resting HR' },
  { id: 'bodyFat', label: 'Body Fat %' },
  { id: 'systolicBp', label: 'Systolic BP' },
  { id: 'diastolicBp', label: 'Diastolic BP' },
  { id: 'spo2Pct', label: 'SpO₂' },
  { id: 'respirationBpm', label: 'Resp. Rate' },
  { id: 'hrvMs', label: 'HRV' },
  { id: 'sleepHours', label: 'Sleep' },
  { id: 'hydrationLiters', label: 'Hydration' },
  { id: 'dailySteps', label: 'Steps' },
];

const MEASUREMENT_METRICS = new Set<TrendMetricKey>(['weight', 'bmi', 'waist', 'hr', 'bodyFat']);

export function TrendsView() {
  const { profile, latestMeasurement, deleteMeasurement } = useHealth();
  const [timeframe, setTimeframe] = useState<TimeframeKey>('ALL');
  const [metric, setMetric] = useState<TrendMetricKey>('weight');
  const [smoothWindow, setSmoothWindow] = useState<SmoothOption>(7);
  const [reportOpen, setReportOpen] = useState(false);
  const [showAllCheckIns, setShowAllCheckIns] = useState(false);

  const isImperial = profile.unitSystem === 'imperial';
  const wtUnit = isImperial ? 'lb' : 'kg';
  const lenUnit = isImperial ? 'in' : 'cm';

  useEffect(() => {
    document.body.classList.toggle('printing-report', reportOpen);
    return () => {
      document.body.classList.remove('printing-report');
    };
  }, [reportOpen]);

  const filteredMeasurements = useMemo(() => {
    if (timeframe === 'ALL') return profile.measurements;
    const now = new Date();
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (timeframe === '1M') cutoff.setMonth(cutoff.getMonth() - 1);
    else if (timeframe === '3M') cutoff.setMonth(cutoff.getMonth() - 3);
    else if (timeframe === 'YTD') cutoff.setMonth(0, 1);
    else if (timeframe === '1Y') cutoff.setFullYear(cutoff.getFullYear() - 1);
    const cutoffMs = cutoff.getTime();

    return profile.measurements.filter((m) => parseLocalDateMs(m.recordedAt) >= cutoffMs);
  }, [profile.measurements, timeframe]);

  const filteredRegionalHistory = useMemo(() => {
    const list = profile.regionalHistory ?? [];
    if (timeframe === 'ALL') return list;
    const now = new Date();
    const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (timeframe === '1M') cutoff.setMonth(cutoff.getMonth() - 1);
    else if (timeframe === '3M') cutoff.setMonth(cutoff.getMonth() - 3);
    else if (timeframe === 'YTD') cutoff.setMonth(0, 1);
    else if (timeframe === '1Y') cutoff.setFullYear(cutoff.getFullYear() - 1);
    const cutoffMs = cutoff.getTime();
    return list.filter((e) => parseLocalDateMs(e.recordedAt) >= cutoffMs);
  }, [profile.regionalHistory, timeframe]);

  const metricPoints = useMemo(() => {
    const out: Array<{ date: string; value: number }> = [];
    if (MEASUREMENT_METRICS.has(metric)) {
      for (const m of filteredMeasurements) {
        let val: number | undefined;
        if (metric === 'bmi') val = m.bmi;
        else if (metric === 'weight') val = isImperial ? kgToLbs(m.weightKg) : m.weightKg;
        else if (metric === 'waist' && m.waistCm !== undefined)
          val = isImperial ? cmToInches(m.waistCm) : m.waistCm;
        else if (metric === 'hr' && m.restingHrBpm !== undefined) val = m.restingHrBpm;
        else if (metric === 'bodyFat' && m.bodyFatPct !== undefined) val = m.bodyFatPct;
        if (typeof val === 'number' && Number.isFinite(val)) {
          out.push({ date: m.recordedAt, value: val });
        }
      }
      return out;
    }
    for (const e of filteredRegionalHistory) {
      const raw = (e.values as Record<string, number | undefined>)[metric];
      if (typeof raw !== 'number' || !Number.isFinite(raw)) continue;
      const val =
        metric === 'hydrationLiters' && isImperial ? Math.round(raw * 33.814 * 10) / 10 : raw;
      out.push({ date: e.recordedAt, value: val });
    }
    return out;
  }, [filteredMeasurements, filteredRegionalHistory, metric, isImperial]);

  const trendStats = useMemo(
    () => computeRollingTrend(metricPoints, smoothWindow > 0 ? smoothWindow : 1),
    [metricPoints, smoothWindow]
  );

  const activeUnit =
    metric === 'weight'
      ? wtUnit
      : metric === 'waist'
        ? lenUnit
        : metric === 'hr'
          ? 'bpm'
          : metric === 'bodyFat' || metric === 'spo2Pct'
            ? '%'
            : metric === 'systolicBp' || metric === 'diastolicBp'
              ? 'mmHg'
              : metric === 'respirationBpm'
                ? 'br/min'
                : metric === 'hrvMs'
                  ? 'ms'
                  : metric === 'sleepHours'
                    ? 'hr'
                    : metric === 'hydrationLiters'
                      ? isImperial
                        ? 'oz'
                        : 'L'
                      : metric === 'dailySteps'
                        ? 'steps'
                        : '';

  const latestSmoothed =
    trendStats.series.length > 0 ? trendStats.series[trendStats.series.length - 1].smoothed : null;

  const targetEtaWeeks = useMemo(() => {
    if (
      metric !== 'weight' ||
      !profile.targetWeightKg ||
      !latestMeasurement ||
      !trendStats.weeklySlope ||
      Math.abs(trendStats.weeklySlope) < 0.05
    ) {
      return null;
    }
    const curr = isImperial ? kgToLbs(latestMeasurement.weightKg) : latestMeasurement.weightKg;
    const target = isImperial ? kgToLbs(profile.targetWeightKg) : profile.targetWeightKg;
    const remaining = target - curr;
    if (remaining === 0) return 0;
    if (Math.sign(remaining) !== Math.sign(trendStats.weeklySlope)) return null;
    return Math.round((Math.abs(remaining) / Math.abs(trendStats.weeklySlope)) * 10) / 10;
  }, [metric, profile.targetWeightKg, latestMeasurement, trendStats.weeklySlope, isImperial]);

  const totalWorkoutVolumeKg = useMemo(
    () => profile.workouts.reduce((acc, w) => acc + w.weightKg * w.reps * w.sets, 0),
    [profile.workouts]
  );

  function buildMarkdownReport(): string {
    const lines: string[] = [
      '# PyIntel Vitalis — Vitals & Transformation Summary',
      `Generated: ${new Date().toLocaleDateString()}`,
      '',
      '## Latest Biometrics',
      `- Weight: ${latestMeasurement ? `${(isImperial ? kgToLbs(latestMeasurement.weightKg) : latestMeasurement.weightKg).toFixed(1)} ${wtUnit}` : '--'}`,
      `- BMI: ${latestMeasurement ? `${latestMeasurement.bmi.toFixed(1)} (${classifyBmi(latestMeasurement.bmi)})` : '--'}`,
      `- Waist: ${latestMeasurement?.waistCm ? `${(isImperial ? cmToInches(latestMeasurement.waistCm) : latestMeasurement.waistCm).toFixed(1)} ${lenUnit}` : '--'}`,
      `- Resting HR: ${latestMeasurement?.restingHrBpm ? `${latestMeasurement.restingHrBpm} bpm` : '--'}`,
      `- Blood Pressure: ${profile.regional.systolicBp && profile.regional.diastolicBp ? `${profile.regional.systolicBp}/${profile.regional.diastolicBp} mmHg` : '--'}`,
      `- SpO2: ${profile.regional.spo2Pct !== undefined ? `${profile.regional.spo2Pct}%` : '--'}`,
      `- HRV: ${profile.regional.hrvMs !== undefined ? `${profile.regional.hrvMs} ms` : '--'}`,
      `- Respiration: ${profile.regional.respirationBpm !== undefined ? `${profile.regional.respirationBpm} br/min` : '--'}`,
      `- Body Fat %: ${profile.regional.bodyFatPct ?? latestMeasurement?.bodyFatPct ?? '--'}%`,
      '',
      '## Training Summary',
      `- Total Logged Sets: ${profile.workouts.length}`,
      `- Total Volume: ${(isImperial ? kgToLbs(totalWorkoutVolumeKg) : totalWorkoutVolumeKg).toFixed(0)} ${wtUnit}`,
      `- Body Scans Stored Locally: ${profile.scans.length}`,
      '',
      '## Active Goals',
    ];
    if (profile.goals.length === 0) {
      lines.push('- None defined yet.');
    } else {
      for (const g of profile.goals) {
        lines.push(`- ${g.title}: ${g.currentValue ?? '--'} → ${g.targetValue} ${g.unit}${g.targetDate ? ` (by ${g.targetDate})` : ''}`);
      }
    }
    return lines.join('\n');
  }

  function handleDownloadReport() {
    const blob = new Blob([buildMarkdownReport()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vitalis-vitals-report-${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 print-hide-on-report">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">
            Longitudinal Biometrics
          </p>
          <h1 className="text-3xl font-bold text-on-surface tracking-tight mt-1">
            Trends &amp; Velocity
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Rolling moving averages filter daily water-weight noise across all tracked vitals.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setReportOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-surface-container-lowest text-primary hover:bg-secondary-container shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 text-xs font-semibold self-start sm:self-auto cursor-pointer"
        >
          <FileText className="w-4 h-4" />
          <span>Vitals Report</span>
        </button>
      </div>

      {/* 90-Day Phase & Step-Ramp Tracker */}
      <CyclePhaseCard />

      {/* Velocity & Projection Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 print-hide-on-report">
        <div className="rounded-xl bg-surface-container-lowest p-4 border border-outline-variant/60">
          <span className="text-xs font-medium text-on-surface-variant">
            {smoothWindow > 0 ? `Latest ${smoothWindow}d Avg` : 'Latest Value'}
          </span>
          <p className="font-data text-2xl font-bold text-primary mt-1">
            {latestSmoothed !== null ? `${latestSmoothed.toFixed(1)} ${activeUnit}`.trim() : '--'}
          </p>
          <span className="text-[11px] text-on-surface-variant">
            {metricPoints.length} point{metricPoints.length === 1 ? '' : 's'} in range
          </span>
        </div>

        <div className="rounded-xl bg-surface-container-lowest p-4 border border-outline-variant/60">
          <span className="text-xs font-medium text-on-surface-variant">Rolling Weekly Rate</span>
          <div className="flex items-center gap-1.5 mt-1">
            {trendStats.weeklySlope !== null && trendStats.weeklySlope < 0 ? (
              <TrendingDown className="w-5 h-5 text-secondary" />
            ) : trendStats.weeklySlope !== null && trendStats.weeklySlope > 0 ? (
              <TrendingUp className="w-5 h-5 text-tertiary" />
            ) : null}
            <p className="font-data text-2xl font-bold text-on-surface">
              {trendStats.weeklySlope !== null
                ? `${trendStats.weeklySlope > 0 ? '+' : ''}${trendStats.weeklySlope.toFixed(2)} ${activeUnit}/wk`
                : '--'}
            </p>
          </div>
          <span className="text-[11px] text-on-surface-variant">
            {trendStats.totalDelta !== null
              ? `Net: ${trendStats.totalDelta > 0 ? '+' : ''}${trendStats.totalDelta.toFixed(1)} ${activeUnit}`
              : 'Log 2+ check-ins for slope'}
          </span>
        </div>

        <div className="rounded-xl bg-surface-container-lowest p-4 border border-outline-variant/60">
          <span className="text-xs font-medium text-on-surface-variant">Target ETA</span>
          <p className="font-data text-2xl font-bold text-on-surface mt-1">
            {targetEtaWeeks !== null ? `${targetEtaWeeks} wks` : '--'}
          </p>
          <span className="text-[11px] text-on-surface-variant">
            {metric !== 'weight'
              ? 'Switch to Weight for ETA'
              : !profile.targetWeightKg
                ? 'Set target weight in Settings'
                : 'Based on current trend slope'}
          </span>
        </div>
      </div>

      {/* Chart Card */}
      <div className="rounded-xl bg-surface-container-lowest p-5 border border-outline-variant/60 space-y-4 print-hide-on-report">
        <div className="flex flex-col gap-3">
          {/* Metric Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {METRICS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMetric(item.id)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                    metric === item.id
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center bg-surface-container-low p-0.5 rounded-lg border border-outline-variant/50 self-start sm:self-auto">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    timeframe === tf
                      ? 'bg-surface-container-lowest text-on-surface shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>

          {/* Smoothing Toggle */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-on-surface-variant font-medium mr-1">Smoothing:</span>
            {([0, 7, 28] as SmoothOption[]).map((win) => (
              <button
                key={win}
                type="button"
                onClick={() => setSmoothWindow(win)}
                className={`px-2 py-0.5 rounded-md font-data text-[11px] font-medium cursor-pointer ${
                  smoothWindow === win
                    ? 'bg-secondary-container text-on-secondary-container'
                    : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                }`}
              >
                {win === 0 ? 'Off' : `${win}d Avg`}
              </button>
            ))}
          </div>
        </div>

        <BmiTrendChart
          measurements={filteredMeasurements}
          unitSystem={profile.unitSystem}
          metric={metric}
          smoothWindowDays={smoothWindow}
          points={metricPoints}
        />
      </div>

      {/* Recorded Check-Ins */}
      <div className="rounded-xl bg-surface-container-lowest p-5 border border-outline-variant/60 space-y-3 print-hide-on-report">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-on-surface">Recorded Check-Ins</h3>
          <span className="font-data text-xs text-on-surface-variant">
            {profile.measurements.length} total
          </span>
        </div>

        {profile.measurements.length === 0 ? (
          <div className="py-8 text-center rounded-lg bg-surface-container-low/60 border border-dashed border-outline-variant/60">
            <p className="text-sm font-semibold text-on-surface">No measurements logged yet</p>
            <p className="text-xs text-on-surface-variant mt-1">
              Click Log Check-In in the top bar to record your first body check-in.
            </p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-outline-variant/40">
              {[...profile.measurements]
                .sort((a, b) => {
                  const ta = parseLocalDateMs(a.recordedAt);
                  const tb = parseLocalDateMs(b.recordedAt);
                  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
                  return b.recordedAt.localeCompare(a.recordedAt);
                })
                .slice(0, showAllCheckIns ? undefined : 8)
                .map((m) => (
                  <div key={m.id} className="py-2.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="text-sm font-semibold text-on-surface font-data">
                          {isImperial
                            ? `${kgToLbs(m.weightKg).toFixed(1)} lb`
                            : `${m.weightKg.toFixed(1)} kg`}
                        </span>
                        <span className="text-xs text-on-surface-variant font-data">
                          BMI {m.bmi.toFixed(1)} · {classifyBmi(m.bmi)}
                        </span>
                      </div>
                      <p className="text-[11px] text-on-surface-variant/85 mt-0.5 font-data">
                        {formatDateTimeLabel(m.recordedAt)}
                        {m.restingHrBpm ? ` · ${m.restingHrBpm} bpm` : ''}
                        {m.waistCm
                          ? ` · Waist ${
                              isImperial
                                ? `${cmToInches(m.waistCm).toFixed(1)} in`
                                : `${m.waistCm.toFixed(1)} cm`
                            }`
                          : ''}
                        {m.bodyFatPct ? ` · BF ${m.bodyFatPct.toFixed(1)}%` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => deleteMeasurement(m.id)}
                      className="p-1.5 rounded-md text-on-surface-variant hover:text-error hover:bg-error-container/40 cursor-pointer shrink-0"
                      title="Delete entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
            </div>
            {profile.measurements.length > 8 && (
              <button
                type="button"
                onClick={() => setShowAllCheckIns((prev) => !prev)}
                className="w-full py-2 rounded-lg text-xs font-medium text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low border border-outline-variant/50 transition-colors cursor-pointer"
              >
                {showAllCheckIns
                  ? 'Show recent 8'
                  : `Show all ${profile.measurements.length} check-ins`}
              </button>
            )}
          </>
        )}
      </div>

      {/* Printable / Exportable Vitals Report Modal */}
      <Modal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        ariaLabel="Clinical & Transformation Vitals Report"
        overlayClassName="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4 print-report-active"
        contentClassName="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-[28px] bg-surface-container-lowest p-6 sm:p-8 shadow-2xl space-y-5 relative"
      >
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              aria-label="Close report"
              className="absolute top-5 right-5 p-2 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low cursor-pointer print:hidden"
            >
              <X className="w-4 h-4" />
            </button>

            <div>
              <p className="text-[11px] font-semibold uppercase tracking-widest text-secondary">
                PyIntel Vitalis · Local Summary
              </p>
              <h2 className="text-2xl font-bold text-on-surface mt-1">
                Vitals &amp; Transformation Report
              </h2>
              <p className="text-xs text-on-surface-variant mt-0.5 font-data">
                Generated {new Date().toLocaleDateString()} · 100% On-Device Record
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-surface-container-low p-3.5">
                <span className="text-[11px] text-on-surface-variant block">Weight</span>
                <span className="font-data text-base font-bold text-on-surface">
                  {latestMeasurement
                    ? `${(isImperial ? kgToLbs(latestMeasurement.weightKg) : latestMeasurement.weightKg).toFixed(1)} ${wtUnit}`
                    : '--'}
                </span>
              </div>
              <div className="rounded-2xl bg-surface-container-low p-3.5">
                <span className="text-[11px] text-on-surface-variant block">BMI</span>
                <span className="font-data text-base font-bold text-primary">
                  {latestMeasurement ? latestMeasurement.bmi.toFixed(1) : '--'}
                </span>
              </div>
              <div className="rounded-2xl bg-surface-container-low p-3.5">
                <span className="text-[11px] text-on-surface-variant block">Waist</span>
                <span className="font-data text-base font-bold text-on-surface">
                  {latestMeasurement?.waistCm
                    ? `${(isImperial ? cmToInches(latestMeasurement.waistCm) : latestMeasurement.waistCm).toFixed(1)} ${lenUnit}`
                    : '--'}
                </span>
              </div>
              <div className="rounded-2xl bg-surface-container-low p-3.5">
                <span className="text-[11px] text-on-surface-variant block">Resting HR</span>
                <span className="font-data text-base font-bold text-tertiary">
                  {latestMeasurement?.restingHrBpm ? `${latestMeasurement.restingHrBpm} bpm` : '--'}
                </span>
              </div>
              <div className="rounded-2xl bg-surface-container-low p-3.5">
                <span className="text-[11px] text-on-surface-variant block">Body Fat %</span>
                <span className="font-data text-base font-bold text-on-surface">
                  {profile.regional.bodyFatPct ?? latestMeasurement?.bodyFatPct ?? '--'}%
                </span>
              </div>
              <div className="rounded-2xl bg-surface-container-low p-3.5">
                <span className="text-[11px] text-on-surface-variant block">Workout Volume</span>
                <span className="font-data text-base font-bold text-secondary">
                  {(isImperial ? kgToLbs(totalWorkoutVolumeKg) : totalWorkoutVolumeKg).toFixed(0)}{' '}
                  {wtUnit}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-bold text-on-surface">Active Goals</h3>
              {profile.goals.length === 0 ? (
                <p className="text-xs text-on-surface-variant">No goals defined yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {profile.goals.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-xl bg-surface-container-low px-3.5 py-2 flex items-center justify-between text-xs font-data"
                    >
                      <span className="font-sans font-semibold text-on-surface">{g.title}</span>
                      <span className="text-on-surface-variant">
                        {g.currentValue ?? '--'} → {g.targetValue} {g.unit}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-outline-variant/25 print:hidden">
              <button
                type="button"
                onClick={handleDownloadReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-container-low text-primary text-xs font-semibold hover:bg-secondary-container cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Markdown</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print / Save PDF</span>
              </button>
            </div>
      </Modal>

      <VitalsHistoryCard />
    </div>
  );
}
