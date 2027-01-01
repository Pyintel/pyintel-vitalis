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
    subtitle: 'PDF bloodwork, doctor messages, care plans & FHIR R4 export',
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
      <header className="w-full max-w-[1360px] mx-auto px-4 sm:px-7 py-3.5 flex items-center justify-between gap-4 border-b border-outline-variant/60">
        {/* Top-Left Brand Mark + View Context */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate('body-overview')}
            className="w-9 h-9 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0 hover:bg-secondary transition-colors cursor-pointer"
            title="PyIntel Vitalis Body Overview"
          >
            <VitalisEmblem className="w-[18px] h-[18px]" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[15px] sm:text-base font-semibold tracking-tight text-on-surface whitespace-nowrap">
                <span className="hidden md:inline">PyIntel </span>Vitalis
              </span>
              <span className="hidden sm:inline text-outline-variant text-sm" aria-hidden="true">
                /
              </span>
              <span className="hidden sm:inline text-sm font-medium text-on-surface-variant truncate">
                {currentNav.label}
              </span>
            </div>
            <p className="text-[11px] text-on-surface-variant/85 truncate hidden sm:block">
              {currentNav.subtitle}
            </p>
          </div>
        </div>

        {/* Top-Right Quiet Controls + Primary CTA */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Segmented Unit Switch */}
          <div
            className="hidden sm:inline-flex items-center rounded-lg bg-surface-container-low p-0.5 border border-outline-variant/70"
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
                  className={`px-2.5 py-1 rounded-md text-[11px] font-data font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-surface-container-lowest text-on-surface shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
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
            className="w-9 h-9 rounded-lg bg-surface-container-lowest text-on-surface-variant hover:text-on-surface border border-outline-variant/70 flex items-center justify-center transition-colors cursor-pointer"
          >
            <ThemeIcon className="w-4 h-4" />
          </button>

          {/* Primary Log CTA */}
          <button
            type="button"
            onClick={onOpenLogModal}
            className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-secondary text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span className="sm:hidden">Log</span>
            <span className="hidden sm:inline">Log Check-In</span>
          </button>
        </div>
      </header>

      {/* Main Workspace Stage + Anchored Right Vertical Dock */}
      <div className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-7 py-5 pb-28 lg:pb-8 flex items-stretch gap-5">
        <main className="flex-1 min-w-0 flex flex-col justify-center">{children}</main>

        {/* Desktop Right Vertical Dock */}
        <aside
          aria-label="Primary navigation dock"
          className="hidden lg:flex flex-col justify-start shrink-0"
        >
          <div className="sticky top-8 flex flex-col items-center gap-1 rounded-xl bg-surface-container-lowest p-1.5 border border-outline-variant/70 shadow-[var(--shadow-card)]">
            <button
              type="button"
              onClick={onOpenLogModal}
              aria-label="Log Body Stats or Gym Set"
              className="group relative w-9 h-9 rounded-lg bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary transition-colors flex items-center justify-center cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.4]" />
              <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-12 px-2.5 py-1 rounded-md bg-inverse-surface text-inverse-on-surface text-[11px] font-medium whitespace-nowrap shadow-sm z-50">
                Log Entry
              </span>
            </button>

            <div className="w-5 h-px bg-outline-variant/60 my-1" aria-hidden="true" />

            <nav className="flex flex-col items-center gap-1">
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
                    className={`group relative w-9 h-9 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
                    }`}
                  >
                    <Icon className="w-[17px] h-[17px]" />
                    <span className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity absolute right-12 px-2.5 py-1 rounded-md bg-inverse-surface text-inverse-on-surface text-[11px] font-medium whitespace-nowrap shadow-sm z-50">
                      {item.label}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>
        </aside>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface-container-lowest/96 backdrop-blur-md border-t border-outline-variant/70 px-1.5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-0.5 overflow-x-auto no-scrollbar"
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
              className={`flex-1 flex flex-col items-center justify-center min-w-[44px] min-h-[44px] px-1 py-1.5 rounded-lg text-[9px] font-semibold transition-colors cursor-pointer shrink-0 ${
                active ? 'bg-secondary-container text-on-secondary-container' : 'text-on-surface-variant'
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
          className="fixed bottom-[max(4.75rem,calc(env(safe-area-inset-bottom)+4.25rem))] lg:bottom-6 right-4 sm:right-20 z-50 max-w-sm rounded-lg bg-inverse-surface text-inverse-on-surface px-4 py-2.5 shadow-md flex items-center gap-3 text-xs font-medium"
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
