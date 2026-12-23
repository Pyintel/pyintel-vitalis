import React, { Suspense, useState } from 'react';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LogMeasurementModal, type LogModalTab } from './components/LogMeasurementModal';
import { SignInView } from './components/SignInView';
import { VitalisEmblem } from './components/VitalisLogo';
import { AuthProvider, useAuth } from './context/AuthContext';
import { HealthProvider } from './context/HealthContext';
import { ThemeProvider } from './context/ThemeContext';
import type { ActiveView, BodyRegionId } from './types/health';
import { LandingView } from './views/LandingView';

const BodyOverviewView = React.lazy(() =>
  import('./views/BodyOverviewView').then((m) => ({ default: m.BodyOverviewView }))
);
const BodyScanView = React.lazy(() =>
  import('./views/BodyScanView').then((m) => ({ default: m.BodyScanView }))
);
const WorkoutsView = React.lazy(() =>
  import('./views/WorkoutsView').then((m) => ({ default: m.WorkoutsView }))
);
const NutritionView = React.lazy(() =>
  import('./views/NutritionView').then((m) => ({ default: m.NutritionView }))
);
const TrendsView = React.lazy(() =>
  import('./views/TrendsView').then((m) => ({ default: m.TrendsView }))
);
const FhirVaultView = React.lazy(() =>
  import('./views/FhirVaultView').then((m) => ({ default: m.FhirVaultView }))
);
const HealthToolsView = React.lazy(() =>
  import('./views/HealthToolsView').then((m) => ({ default: m.HealthToolsView }))
);
const SettingsView = React.lazy(() =>
  import('./views/SettingsView').then((m) => ({ default: m.SettingsView }))
);

function ViewSkeleton() {
  return (
    <div
      className="w-full py-12 flex flex-col items-center justify-center gap-3"
      role="status"
      aria-live="polite"
    >
      <div className="w-11 h-11 rounded-2xl bg-surface-container-lowest text-primary flex items-center justify-center shadow-[var(--shadow-card)]">
        <VitalisEmblem className="w-5 h-5 animate-pulse" />
      </div>
      <div className="w-full max-w-3xl grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 px-2">
        <div className="h-32 rounded-[24px] bg-surface-container-low/80 animate-pulse" />
        <div className="h-32 rounded-[24px] bg-surface-container-low/80 animate-pulse" />
      </div>
      <span className="sr-only">Loading view…</span>
    </div>
  );
}

function VitalisWorkspace() {
  const { authenticated, loading, showSignInPage, setShowSignInPage } = useAuth();
  const [activeView, setActiveView] = useState<ActiveView>('body-overview');
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [logModalTab, setLogModalTab] = useState<LogModalTab>('body');
  const [logModalRegion, setLogModalRegion] = useState<BodyRegionId>('chest');

  function openLogModal(tab: LogModalTab = 'body', region: BodyRegionId = 'chest') {
    setLogModalTab(tab);
    setLogModalRegion(region);
    setLogModalOpen(true);
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center gap-4 px-6">
        <div className="w-12 h-12 rounded-2xl bg-surface-container-lowest text-primary flex items-center justify-center shadow-[0_4px_16px_rgba(0,110,28,0.1)]">
          <VitalisEmblem className="w-6 h-6 animate-pulse" />
        </div>
        <p className="text-xs font-semibold text-on-surface-variant">
          Checking PyIntel session…
        </p>
      </div>
    );
  }

  if (showSignInPage) {
    return <SignInView />;
  }

  if (!authenticated) {
    return <LandingView onOpenSignIn={() => setShowSignInPage(true)} />;
  }

  return (
    <>
      <AppShell
        activeView={activeView}
        onNavigate={setActiveView}
        onOpenLogModal={() => openLogModal('body')}
      >
        <ErrorBoundary>
          <Suspense fallback={<ViewSkeleton />}>
            {activeView === 'body-overview' && (
              <BodyOverviewView onNavigate={setActiveView} onOpenLogModal={openLogModal} />
            )}
            {activeView === 'body-scan' && <BodyScanView />}
            {activeView === 'workouts' && <WorkoutsView />}
            {activeView === 'nutrition' && <NutritionView />}
            {activeView === 'trends' && <TrendsView />}
            {activeView === 'fhir-vault' && <FhirVaultView />}
            {activeView === 'health-tools' && <HealthToolsView />}
            {activeView === 'settings' && <SettingsView />}
          </Suspense>
        </ErrorBoundary>
      </AppShell>

      <LogMeasurementModal
        open={logModalOpen}
        initialTab={logModalTab}
        initialRegion={logModalRegion}
        onClose={() => setLogModalOpen(false)}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ThemeProvider>
          <HealthProvider>
            <VitalisWorkspace />
          </HealthProvider>
        </ThemeProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
