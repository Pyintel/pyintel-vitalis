import React from 'react';
import { Activity, LogOut, Plus, Settings, TrendingUp, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { ActiveView } from '../types/health';
import { ThemeSwitcher } from './ThemeSwitcher';

const NAV_ITEMS: Array<{
  id: ActiveView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'body-overview', label: 'Full Body', shortLabel: 'Body', icon: UserRound },
  { id: 'trends', label: 'BMI & Trends', shortLabel: 'Trends', icon: TrendingUp },
  { id: 'settings', label: 'Profile & Units', shortLabel: 'Settings', icon: Settings },
];

interface AppShellProps {
  activeView: ActiveView;
  onNavigate: (view: ActiveView) => void;
  onOpenLogModal: () => void;
  children: React.ReactNode;
}

export function AppShell({ activeView, onNavigate, onOpenLogModal, children }: AppShellProps) {
  const { user, signOut } = useAuth();

  return (
    <div className="min-h-screen bg-surface text-on-surface">
      {/* Desktop Sidebar (PC Layout) */}
      <aside className="hidden lg:flex fixed left-0 top-0 bottom-0 w-64 bg-surface-container-low z-40 flex-col justify-between p-6 border-r border-outline-variant/25">
        <div className="flex flex-col gap-8">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-on-surface-variant block">
                PyIntel
              </span>
              <span className="text-base font-bold text-on-surface">Vitalis</span>
            </div>
          </div>

          <nav className="flex flex-col gap-1.5" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  className={`flex items-center gap-3 px-4 py-2.5 rounded-2xl text-sm font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-surface-container-lowest text-primary shadow-sm dark:border dark:border-outline-variant/25'
                      : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-4">
          <button
            type="button"
            onClick={onOpenLogModal}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-on-primary shadow-[var(--shadow-cta)] hover:opacity-95 transition-opacity cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Log Body Stats</span>
          </button>

          <div className="flex items-center justify-between pt-3 border-t border-outline-variant/30">
            <span className="text-xs font-medium text-on-surface-variant truncate max-w-[140px]">
              {user?.name || user?.email || user?.sub}
            </span>
            <button
              type="button"
              onClick={signOut}
              title="Sign out"
              className="p-2 rounded-xl text-on-surface-variant hover:bg-surface-container hover:text-error transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="lg:pl-64 pb-24 lg:pb-10">
        <header className="sticky top-0 z-30 bg-surface/85 backdrop-blur-md border-b border-outline-variant/20 px-4 sm:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:hidden">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Activity className="w-4 h-4" />
            </div>
            <span className="text-sm font-bold text-on-surface">PyIntel Vitalis</span>
          </div>

          <div className="hidden lg:block">
            <h1 className="text-sm font-semibold text-on-surface-variant">
              {NAV_ITEMS.find((i) => i.id === activeView)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <ThemeSwitcher />
            <button
              type="button"
              onClick={onOpenLogModal}
              className="lg:hidden inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-on-primary shadow-sm cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log</span>
            </button>
          </div>
        </header>

        <main className="max-w-6xl mx-auto px-4 sm:px-8 py-6">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-surface-container-low/95 backdrop-blur-md border-t border-outline-variant/25 px-4 py-2 flex items-center justify-around"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center gap-0.5 px-4 py-1.5 rounded-2xl text-[11px] font-semibold cursor-pointer ${
                active ? 'text-primary bg-primary/10' : 'text-on-surface-variant'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
