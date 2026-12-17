import type { ResolvedTheme } from '../context/ThemeContext';

export interface ChartPalette {
  grid: string;
  tick: string;
  refLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  tooltipText: string;
  tooltipMuted: string;
  primary: string;
  secondary: string;
  tertiary: string;
  dotStroke: string;
}

const LIGHT_PALETTE: ChartPalette = {
  grid: '#e4eadb',
  tick: '#3f4a3d',
  refLine: '#707a6d',
  tooltipBg: '#ffffff',
  tooltipBorder: '#bfcab9',
  tooltipText: '#171d14',
  tooltipMuted: '#3f4a3d',
  primary: '#005313',
  secondary: '#2a6b2c',
  tertiary: '#a63360',
  dotStroke: '#ffffff',
};

const DARK_PALETTE: ChartPalette = {
  grid: '#263428',
  tick: '#b4c3b0',
  refLine: '#7e8d7b',
  tooltipBg: '#19241b',
  tooltipBorder: '#2d3b2f',
  tooltipText: '#e6efe3',
  tooltipMuted: '#b4c3b0',
  primary: '#7edb7b',
  secondary: '#68cb6f',
  tertiary: '#f493b7',
  dotStroke: '#131c14',
};

export function getChartPalette(theme: ResolvedTheme): ChartPalette {
  return theme === 'dark' ? DARK_PALETTE : LIGHT_PALETTE;
}
