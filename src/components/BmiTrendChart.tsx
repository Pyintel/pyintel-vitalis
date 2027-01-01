import React, { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../context/ThemeContext';
import type { BodyMeasurement, UnitSystem } from '../types/health';
import {
  cmToInches,
  formatDateTimeLabel,
  kgToLbs,
  parseLocalDateMs,
} from '../utils/bmiMath';
import { computeRollingTrend } from '../utils/scanMath';
import { getChartPalette } from './chartTheme';

export type TrendMetricKey =
  | 'bmi'
  | 'weight'
  | 'waist'
  | 'hr'
  | 'bodyFat'
  | 'systolicBp'
  | 'diastolicBp'
  | 'spo2Pct'
  | 'respirationBpm'
  | 'hrvMs'
  | 'sleepHours'
  | 'hydrationLiters'
  | 'dailySteps';

interface BmiTrendChartProps {
  measurements: BodyMeasurement[];
  unitSystem: UnitSystem;
  metric?: TrendMetricKey;
  smoothWindowDays?: 0 | 7 | 28;
  points?: Array<{ date: string; value: number }>;
}

const METRIC_LABELS: Record<TrendMetricKey, string> = {
  bmi: 'BMI',
  weight: 'Weight',
  waist: 'Waist',
  hr: 'Resting HR',
  bodyFat: 'Body Fat %',
  systolicBp: 'Systolic BP',
  diastolicBp: 'Diastolic BP',
  spo2Pct: 'SpO₂',
  respirationBpm: 'Resp. Rate',
  hrvMs: 'HRV',
  sleepHours: 'Sleep',
  hydrationLiters: 'Hydration',
  dailySteps: 'Steps',
};

export function BmiTrendChart({
  measurements,
  unitSystem,
  metric = 'bmi',
  smoothWindowDays = 0,
  points,
}: BmiTrendChartProps) {
  const { resolvedTheme } = useTheme();
  const palette = getChartPalette(resolvedTheme);
  const isImperial = unitSystem === 'imperial';

  const metricPoints = useMemo(() => {
    if (points) return points;
    const raw: Array<{ date: string; value: number }> = [];
    for (const m of measurements) {
      let val: number | undefined;
      if (metric === 'bmi') val = m.bmi;
      else if (metric === 'weight') val = isImperial ? kgToLbs(m.weightKg) : m.weightKg;
      else if (metric === 'waist' && m.waistCm !== undefined)
        val = isImperial ? cmToInches(m.waistCm) : m.waistCm;
      else if (metric === 'hr' && m.restingHrBpm !== undefined) val = m.restingHrBpm;
      else if (metric === 'bodyFat' && m.bodyFatPct !== undefined) val = m.bodyFatPct;

      if (typeof val === 'number' && Number.isFinite(val)) {
        raw.push({ date: m.recordedAt, value: val });
      }
    }
    return raw;
  }, [points, measurements, metric, isImperial]);

  const trend = useMemo(
    () => computeRollingTrend(metricPoints, smoothWindowDays > 0 ? smoothWindowDays : 1),
    [metricPoints, smoothWindowDays]
  );

  if (trend.series.length === 0) {
    return (
      <div className="h-64 rounded-2xl bg-surface-container-low/70 border border-dashed border-outline-variant flex flex-col items-center justify-center text-center px-6">
        <p className="text-sm font-semibold text-on-surface">
          No {METRIC_LABELS[metric]} history recorded yet
        </p>
        <p className="text-xs text-on-surface-variant mt-1 max-w-xs">
          Log check-ins with {METRIC_LABELS[metric].toLowerCase()} values to chart progression and
          rolling averages.
        </p>
      </div>
    );
  }

  const chartData = trend.series.map((pt) => {
    const ms = parseLocalDateMs(pt.date);
    const axisDate = Number.isFinite(ms)
      ? new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : pt.date;
    const tooltipLabel = formatDateTimeLabel(pt.date);
    return {
      date: axisDate,
      fullLabel: tooltipLabel,
      raw: pt.raw,
      smoothed: pt.smoothed,
    };
  });

  const showSmoothed = smoothWindowDays > 0 && trend.series.length >= 2;
  const strokeColor =
    metric === 'hr' || metric === 'systolicBp' || metric === 'diastolicBp'
      ? palette.tertiary
      : palette.primary;

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id={`trendFill-${metric}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={strokeColor} stopOpacity={0.26} />
              <stop offset="95%" stopColor={strokeColor} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
          <XAxis
            dataKey="date"
            minTickGap={48}
            interval="preserveStartEnd"
            tick={{ fill: palette.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            domain={['auto', 'auto']}
            tick={{ fill: palette.tick, fontSize: 11, fontFamily: 'JetBrains Mono' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            labelFormatter={(_, payload) => {
              const first = payload?.[0]?.payload as { fullLabel?: string } | undefined;
              return first?.fullLabel ?? '';
            }}
            contentStyle={{
              backgroundColor: palette.tooltipBg,
              borderColor: palette.tooltipBorder,
              borderRadius: '16px',
              color: palette.tooltipText,
              fontSize: '12px',
              fontFamily: 'JetBrains Mono',
            }}
          />
          {metric === 'bmi' && (
            <>
              <ReferenceLine y={18.5} stroke={palette.refLine} strokeDasharray="4 4" />
              <ReferenceLine y={24.9} stroke={palette.refLine} strokeDasharray="4 4" />
            </>
          )}
          <Area
            type="monotone"
            dataKey="raw"
            name={METRIC_LABELS[metric]}
            stroke={strokeColor}
            strokeOpacity={showSmoothed ? 0.45 : 1}
            strokeWidth={showSmoothed ? 1.5 : 2.5}
            fill={`url(#trendFill-${metric})`}
            dot={{ r: 3.5, fill: strokeColor, stroke: palette.dotStroke, strokeWidth: 1.5 }}
          />
          {showSmoothed && (
            <Line
              type="monotone"
              dataKey="smoothed"
              name={`${smoothWindowDays}-Day Avg`}
              stroke={strokeColor}
              strokeWidth={2.75}
              dot={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
