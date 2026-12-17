import React from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTheme } from '../context/ThemeContext';
import type { BodyMeasurement, UnitSystem } from '../types/health';
import { kgToLbs } from '../utils/bmiMath';
import { getChartPalette } from './chartTheme';

interface BmiTrendChartProps {
  measurements: BodyMeasurement[];
  unitSystem: UnitSystem;
}

export function BmiTrendChart({ measurements, unitSystem }: BmiTrendChartProps) {
  const { resolvedTheme } = useTheme();
  const palette = getChartPalette(resolvedTheme);

  if (measurements.length === 0) {
    return (
      <div className="h-64 rounded-2xl bg-surface-container-low/70 border border-dashed border-outline-variant flex flex-col items-center justify-center text-center px-6">
        <p className="text-sm font-semibold text-on-surface">No BMI history recorded yet</p>
        <p className="text-xs text-on-surface-variant mt-1 max-w-xs">
          Log your height and weight to chart your BMI and weight progression over time.
        </p>
      </div>
    );
  }

  const chartData = measurements.map((m) => ({
    date: new Date(m.recordedAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    bmi: m.bmi,
    weightDisplay:
      unitSystem === 'imperial'
        ? Number(kgToLbs(m.weightKg).toFixed(1))
        : Number(m.weightKg.toFixed(1)),
  }));

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="bmiFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={palette.primary} stopOpacity={0.28} />
              <stop offset="95%" stopColor={palette.primary} stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
          <XAxis dataKey="date" tick={{ fill: palette.tick, fontSize: 11 }} axisLine={false} tickLine={false} />
          <YAxis
            domain={['auto', 'auto']}
            tick={{ fill: palette.tick, fontSize: 11 }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: palette.tooltipBg,
              borderColor: palette.tooltipBorder,
              borderRadius: '14px',
              color: palette.tooltipText,
              fontSize: '12px',
            }}
          />
          <ReferenceLine y={18.5} stroke={palette.refLine} strokeDasharray="4 4" />
          <ReferenceLine y={24.9} stroke={palette.refLine} strokeDasharray="4 4" />
          <Area
            type="monotone"
            dataKey="bmi"
            name="BMI"
            stroke={palette.primary}
            strokeWidth={2.5}
            fill="url(#bmiFill)"
            dot={{ r: 4, fill: palette.primary, stroke: palette.dotStroke, strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
