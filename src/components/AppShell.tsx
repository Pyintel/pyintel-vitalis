import React from 'react';
import {
  Activity,
  Calculator,
  Dumbbell,
  FileCode2,
  Monitor,
  Moon,
  Plus,
  Utensils,
  ScanLine,
  Settings,
  Sun,
  TrendingUp,
  X,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { useTheme } from '../context/ThemeContext';
import type { ActiveView } from '../types/health';
import { VitalisEmblem } from './VitalisLogo';

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  shortLabel: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'body-overview',
    label: 'Body Overview',
    shortLabel: 'Body',
    subtitle: 'Full-body biometrics, composition & muscle symmetry',
    icon: Activity,
  },
  {
    id: 'body-scan',
    label: 'Body Scan',
    shortLabel: 'Scan',
    subtitle: 'On-device progress scans, contour comparison & goals',
    icon: ScanLine,
  },
  {
    id: 'workouts',
    label: 'Strength & Gym',
    shortLabel: 'Gym',
    subtitle: 'Working sets, regional volume & 1-Rep Max tracking',
    icon: Dumbbell,
  },
  {
    id: 'nutrition',
    label: 'Nutrition',
    shortLabel: 'Food',
    subtitle: 'Calories, macros & AI-personalized diet targets',
    icon: Utensils,
  },
  {
    id: 'trends',
    label: 'BMI & Trends',
    shortLabel: 'Trends',
    subtitle: 'Longitudinal weight & BMI trajectory',
    icon: TrendingUp,
  },
  {
    id: 'fhir-vault',
    label: 'Labs & FHIR Vault',
    shortLabel: 'Labs',
    subtitle: 'PDF bloodwork extraction, biomarker trends & FHIR R4 export',
    icon: FileCode2,
  },
  {
    id: 'health-tools',
    label: 'Calculators',
    shortLabel: 'Tools',
    subtitle: 'BMI, Waist-to-Height, 1RM & daily energy calculators',
    icon: Calculator,
  },
  {
    id: 'settings',
    label: 'Preferences',
    shortLabel: 'Prefs',
    subtitle: 'Units, appearance, backup & PyIntel Auth status',
    icon: Settings,
  },
];

interface AppShellProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onOpenLogModal: () => void;
  children: React.ReactNode;
}

export function AppShell({ activeView, onNavigate, onOpenLogModal, children }: AppShellProps) {
  const { profile, setUnitSystem, toast, dismissToast } = useHealth();
  const { theme, setTheme } = useTheme();

  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) || NAV_ITEMS[0];

  function cycleTheme() {
    const next = theme === 'light' ? 'dark' : theme === 'dark' ? 'auto' : 'light';
    setTheme(next);
  }

  const ThemeIcon = theme === 'dark' ? Moon : theme === 'light' ? Sun : Monitor;

  return (
    <div className="min-h-screen bg-surface vitalis-canvas text-on-surface relative flex flex-col">
      {/* Unified Single-Row Top Bar */}
      <header className="w-full max-w-[1360px] mx-auto px-4 sm:px-7 pt-5 pb-2 flex items-center justify-between gap-4">
        {/* Top-Left Brand Orb + View Context */}
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('body-overview')}
            className="w-11 h-11 rounded-full bg-primary text-on-primary shadow-[var(--shadow-cta)] flex items-center justify-center shrink-0 hover:scale-105 active:scale-95 transition-transform cursor-pointer"
            title="PyIntel Vitalis Body Overview"
          >
            <VitalisEmblem className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-base sm:text-lg font-bold tracking-tight text-on-surface whitespace-nowrap">
                <span className="hidden md:inline">PyIntel </span>Vitalis
              </span>
              <span className="hidden sm:inline text-outline-variant/70 text-sm" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline text-sm font-semibold text-secondary truncate">
                {currentNav.label}
              </span>
            </div>
            <p className="text-xs text-on-surface-variant truncate hidden sm:block">
              {currentNav.subtitle}
            </p>
          </div>
        </div>

        {/* Top-Right Quiet Controls + Primary Pill CTA */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Segmented Unit Switch */}
          <div
            className="hidden sm:inline-flex items-center rounded-full bg-surface-container-lowest p-1 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/30"
            role="group"
            aria-label="Unit system"
          >
            {(['imperial', 'metric'] as const).map((u) => {
              const active = profile.unitSystem === u;
              return (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUnitSystem(u)}
                  className={`px-3 py-1 rounded-full text-xs font-data font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-surface-container-low text-primary'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {u === 'imperial' ? 'lb · ft' : 'kg · cm'}
                </button>
              );
            })}
          </div>

          {/* Theme Button */}
          <button
            type="button"
            onClick={cycleTheme}
            title={`Theme: ${theme}`}
            aria-label={`Switch theme (current: ${theme})`}
            className="w-10 h-10 rounded-full bg-surface-container-lowest text-on-surface-variant hover:text-primary shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/30 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ThemeIcon className="w-4 h-4" />
          </button>

          {/* Primary Log CTA */}
          <button
            type="button"
            onClick={onOpenLogModal}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-4 sm:px-5 py-2.5 rounded-full bg-primary text-on-primary hover:bg-secondary text-xs font-semibold shadow-[var(--shadow-cta)] hover:scale-[1.02] active:scale-[0.98] transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.4]" />
            <span className="sm:hidden">Log</span>
            <span className="hidden sm:inline">Log Check-In</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Stage + Anchored Right Vertical Porcelain Dock */}
      <div className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-7 py-4 pb-28 lg:pb-8 flex items-stretch gap-5">
        <main className="flex-1 min-w-0 flex flex-col justify-center">{children}</main>

        {/* Desktop Right Vertical Porcelain Dock (Anchored beside stage, stays pinned inside viewport) */}
        <aside
          aria-label="Primary navigation dock"
          className="hidden lg:flex flex-col justify-start shrink-0"
        >
          <div className="sticky top-12 flex flex-col items-center gap-1.5 rounded-full bg-surface-container-lowest/92 backdrop-blur-xl p-2 shadow-[0_18px_40px_-10px_rgba(20,44,24,0.1)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.6)] border border-outline-variant/35">
            <button
              type="button"
              onClick={onOpenLogModal}
              aria-label="Log Body Stats or Gym Set"
              className="group relative w-11 h-11 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary transition-colors flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-5 h-5 stroke-[2.2]" />
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-14 px-3 py-1.5 rounded-full bg-inverse-surface text-inverse-on-surface text-xs font-semibold whitespace-nowrap shadow-md z-50">
                Log Entry
              </span>
            </button>

            <div className="w-5 h-px bg-outline-variant/40 my-1" aria-hidden="true" />

            <nav className="flex flex-col items-center gap-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    aria-current={active ? 'page' : undefined}
                    aria-label={item.label}
                    className={`group relative w-11 h-11 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary text-on-primary shadow-[var(--shadow-cta)]'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px]" />
                    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-14 px-3 py-1.5 rounded-full bg-inverse-surface text-inverse-on-surface text-xs font-semibold whitespace-nowrap shadow-md z-50">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>
      </div>

      {/* Mobile Floating Pill Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-2 right-2 z-40 bg-surface-container-lowest/94 backdrop-blur-xl rounded-full px-1.5 py-1 shadow-[0_10px_30px_rgba(20,44,24,0.14)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.6)] border border-outline-variant/35 flex items-center justify-between gap-0.5 overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center min-w-[44px] min-h-[44px] px-1 py-1.5 rounded-full text-[9px] font-semibold transition-colors cursor-pointer shrink-0 ${
                active ? 'bg-primary text-on-primary' : 'text-on-surface-variant'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="mt-0.5 truncate max-w-full leading-none">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-[max(5.25rem,calc(env(safe-area-inset-bottom)+4.5rem))] lg:bottom-6 right-4 sm:right-24 z-50 max-w-sm rounded-full bg-inverse-surface text-inverse-on-surface px-5 py-3 shadow-lg flex items-center gap-3 text-xs font-medium"
        >
          <span className="flex-1">{toast}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="text-inverse-on-surface/70 hover:text-inverse-on-surface cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
