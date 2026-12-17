import React, { useState } from 'react';
import { Activity } from 'lucide-react';
import { AppShell } from './components/AppShell';
import { LogMeasurementModal } from './components/LogMeasurementModal';
import { SignInView } from './components/SignInView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HealthProvider } from './context/HealthContext';
import { ThemeProvider } from './context/ThemeContext';
import type { ActiveView } from './types/health';
import { BodyOverviewView } from './views/BodyOverviewView';
import { SettingsView } from './views/SettingsView';
import { TrendsView } from './views/TrendsView';

function VitalisWorkspace() {
  const { authenticated, loading } = useAuth();
  const [activeView, setActiveView] = useState<ActiveView>('body-overview');
  const [logModalOpen, setLogModalOpen] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center gap-3 px-6">
        <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
          <Activity className="w-6 h-6 animate-pulse" />
        </div>
        <p className="text-xs font-semibold text-on-surface-variant">
          Checking PyIntel session…
        </p>
      </div>
    );
  }

  if (!authenticated) {
    return <SignInView />;
  }

  return (
    <>
      <AppShell
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenLogModal={() => setLogModalOpen(true)}
      >
        {activeView === 'body-overview' && (
          <BodyOverviewView onOpenLogModal={() => setLogModalOpen(true)} />
        )}
        {activeView === 'trends' && <TrendsView />}
        {activeView === 'settings' && <SettingsView />}
      </AppShell>

      <LogMeasurementModal open={logModalOpen} onClose={() => setLogModalOpen(false)} />
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <HealthProvider>
          <VitalisWorkspace />
        </HealthProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}
