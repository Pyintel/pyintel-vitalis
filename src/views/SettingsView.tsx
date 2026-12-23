import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Cloud,
  Download,
  HardDrive,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import { ThemeSwitcher } from '../components/ThemeSwitcher';
import { useAuth } from '../context/AuthContext';
import { useHealth } from '../context/HealthContext';
import type { ScanStorageMode } from '../types/health';
import { kgToLbs, lbsToKg } from '../utils/bmiMath';

export function SettingsView() {
  const {
    authenticated,
    user,
    oidcConfigured,
    authError,
    loading: authLoading,
    signInWithCredentials,
    signInWithToken,
    signInWithOidc,
    signOut,
  } = useAuth();
  const {
    profile,
    setUnitSystem,
    setTargetWeightKg,
    setBiometricProfile,
    setScanStorageMode,
    cloudScanStatus,
    refreshCloudScanStatus,
    isScanEncryptionUnlocked,
    unlockScanEncryption,
    lockScanEncryption,
    clearLocalCache,
    clearAllData,
    syncStatus,
    lastSyncedAt,
    syncNow,
  } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';
  const [confirmMode, setConfirmMode] = useState<'local' | 'cloud' | null>(null);
  const [e2eePassInput, setE2eePassInput] = useState('');
  const [checkingR2, setCheckingR2] = useState(false);
  const scanStorageMode: ScanStorageMode = profile.scanStorageMode ?? 'local_only';
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [totpInput, setTotpInput] = useState('');
  const [tokenInput, setTokenInput] = useState('');
  const [authMsg, setAuthMsg] = useState<string | null>(null);

  const [targetInput, setTargetInput] = useState(() =>
    profile.targetWeightKg
      ? isImperial
        ? kgToLbs(profile.targetWeightKg).toFixed(1)
        : profile.targetWeightKg.toFixed(1)
      : ''
  );

  // Sync targetInput whenever unitSystem or targetWeightKg changes (e.g. unit toggle or cloud pull)
  useEffect(() => {
    setTargetInput(
      profile.targetWeightKg
        ? isImperial
          ? kgToLbs(profile.targetWeightKg).toFixed(1)
          : profile.targetWeightKg.toFixed(1)
        : ''
    );
  }, [profile.unitSystem, profile.targetWeightKg, isImperial]);

  // Biometric profile state (Age, Biological Sex, Activity Level)
  const [ageInput, setAgeInput] = useState(() =>
    profile.ageYears ? String(profile.ageYears) : ''
  );
  const [sexInput, setSexInput] = useState<'male' | 'female' | ''>(
    profile.biologicalSex ?? ''
  );
  const [activityInput, setActivityInput] = useState(() =>
    profile.activityMultiplier ? String(profile.activityMultiplier) : ''
  );
  const [bioSavedNotice, setBioSavedNotice] = useState(false);

  useEffect(() => {
    setAgeInput(profile.ageYears ? String(profile.ageYears) : '');
    setSexInput(profile.biologicalSex ?? '');
    setActivityInput(profile.activityMultiplier ? String(profile.activityMultiplier) : '');
  }, [profile.ageYears, profile.biologicalSex, profile.activityMultiplier]);

  function handleSaveTarget(e: React.FormEvent) {
    e.preventDefault();
    const val = Number(targetInput);
    if (!targetInput.trim() || !Number.isFinite(val) || val <= 0) {
      setTargetWeightKg(null);
      return;
    }
    setTargetWeightKg(isImperial ? lbsToKg(val) : val);
  }

  function handleSaveBiometrics(e: React.FormEvent) {
    e.preventDefault();
    const parsedAge = Number(ageInput);
    const parsedAct = Number(activityInput);
    setBiometricProfile({
      ageYears:
        ageInput.trim() && Number.isFinite(parsedAge) && parsedAge >= 13 && parsedAge <= 120
          ? Math.round(parsedAge)
          : null,
      biologicalSex: sexInput === 'male' || sexInput === 'female' ? sexInput : null,
      activityMultiplier:
        activityInput.trim() && Number.isFinite(parsedAct) && parsedAct >= 1.1 && parsedAct <= 2.5
          ? parsedAct
          : null,
    });
    setBioSavedNotice(true);
    window.setTimeout(() => setBioSavedNotice(false), 2200);
  }

  function handleExportBackup() {
    const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const now = new Date();
    const iso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    a.download = `vitalis-backup-${iso}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const inputClass =
    'w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2.5 text-sm font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <div className="flex flex-col gap-6 max-w-3xl">
      <div className="rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] space-y-4">
        <h2 className="text-base font-bold text-on-surface">Measurement Units</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(['imperial', 'metric'] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              onClick={() => setUnitSystem(unit)}
              className={`rounded-2xl py-3.5 px-4 text-sm font-semibold transition-all cursor-pointer ${
                profile.unitSystem === unit
                  ? 'bg-primary text-on-primary shadow-[var(--shadow-cta)]'
                  : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {unit === 'imperial' ? 'Imperial (lb, ft/in)' : 'Metric (kg, cm)'}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-on-surface">Appearance</h2>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Switch between Light, Dark, or System Auto theme.
          </p>
        </div>
        <ThemeSwitcher />
      </div>

      {/* Biometric Profile Card */}
      <form
        onSubmit={handleSaveBiometrics}
        className="rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] space-y-4"
      >
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-base font-bold text-on-surface">
            <UserCheck className="w-4 h-4 text-secondary" />
            <span>Biometric Profile (Optional)</span>
          </div>
          <p className="text-xs text-on-surface-variant">
            Used for personalized Resting Burn (BMR), sex-specific WHR targets, and calculator
            defaults. Nothing is assumed when left unset.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-on-surface-variant">Age (years)</span>
            <input
              type="number"
              min={13}
              max={120}
              value={ageInput}
              onChange={(e) => setAgeInput(e.target.value)}
              placeholder="Not set"
              className={inputClass}
            />
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-on-surface-variant">Biological Sex</span>
            <select
              value={sexInput}
              onChange={(e) => setSexInput(e.target.value as 'male' | 'female' | '')}
              className={inputClass}
            >
              <option value="">Not set</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-on-surface-variant">Activity Level</span>
            <select
              value={activityInput}
              onChange={(e) => setActivityInput(e.target.value)}
              className={inputClass}
            >
              <option value="">Not set</option>
              <option value="1.2">Sedentary (1.2×)</option>
              <option value="1.375">Lightly Active (1.375×)</option>
              <option value="1.55">Moderately Active (1.55×)</option>
              <option value="1.725">Very Active (1.725×)</option>
              <option value="1.9">Athlete (1.9×)</option>
            </select>
          </label>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="px-5 py-2.5 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer transition-colors"
          >
            {bioSavedNotice ? 'Saved' : 'Save Biometrics'}
          </button>
          {(profile.ageYears || profile.biologicalSex || profile.activityMultiplier) && (
            <button
              type="button"
              onClick={() => {
                setBiometricProfile({
                  ageYears: null,
                  biologicalSex: null,
                  activityMultiplier: null,
                });
              }}
              className="text-xs font-semibold text-on-surface-variant hover:text-error cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </form>

      <form
        onSubmit={handleSaveTarget}
        className="rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] space-y-3"
      >
        <h2 className="text-base font-bold text-on-surface">Target Weight (Optional)</h2>
        <p className="text-xs text-on-surface-variant">
          Set an optional personal target weight ({isImperial ? 'lb' : 'kg'}).
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="number"
            step="0.1"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            placeholder={isImperial ? 'e.g. 160' : 'e.g. 72.5'}
            className="w-48 rounded-2xl bg-surface-container-low border border-outline-variant/50 px-4 py-2.5 text-sm font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer transition-colors"
          >
            Save Goal
          </button>
        </div>
      </form>

      {/* PyIntel Auth & Cloudflare D1 Cross-Device Sync Card */}
      <div className="rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-on-surface">
              <ShieldCheck className="w-4 h-4 text-secondary" />
              <span>PyIntel Account &amp; Cloud Sync</span>
            </div>
            <p className="text-xs text-on-surface-variant">
              {authenticated
                ? `Connected to auth.pyintel.cc as ${user?.email || user?.name || user?.sub}. Syncs metrics, workouts, goals & habits with Android.`
                : 'Sign in with PyIntel (auth.pyintel.cc) to sync your vitals across Web & Android via Cloudflare D1 free tier.'}
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-low font-data text-[11px] font-semibold text-on-surface-variant">
            <Cloud className="w-3.5 h-3.5 text-secondary" />
            <span>
              {authenticated
                ? syncStatus === 'syncing'
                  ? 'Syncing…'
                  : syncStatus === 'synced'
                    ? 'Synced'
                    : syncStatus === 'error'
                      ? 'Sync Error'
                      : 'Connected'
                : 'Local Only'}
            </span>
          </span>
        </div>

        {(authError || authMsg) && (
          <p className="rounded-2xl bg-surface-container-low px-3.5 py-2 text-xs text-on-surface">
            {authError || authMsg}
          </p>
        )}

        {authenticated ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-outline-variant/25">
            <span className="font-data text-[11px] text-on-surface-variant">
              {lastSyncedAt
                ? `Last synced: ${new Date(lastSyncedAt).toLocaleString()}`
                : 'Ready to sync'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={syncStatus === 'syncing'}
                onClick={() => void syncNow()}
                className="inline-flex items-center gap-1.5 rounded-full bg-secondary-container px-4 py-2 text-xs font-semibold text-on-secondary-container hover:bg-primary hover:text-on-primary cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync Now</span>
              </button>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-low px-4 py-2 text-xs font-semibold text-on-surface-variant hover:text-error cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4 pt-2 border-t border-outline-variant/25">
            {oidcConfigured ? (
              <button
                type="button"
                onClick={() => void signInWithOidc()}
                className="w-full py-2.5 px-4 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer"
              >
                Sign In with PyIntel SSO (auth.pyintel.cc)
              </button>
            ) : (
              <p className="rounded-2xl bg-surface-container-low px-3.5 py-2 text-[11px] text-on-surface-variant">
                Full SSO requires registering{' '}
                <code className="font-data">https://vitalis.pyintel.cc/oauth/callback</code> in
                Casdoor and adding <code className="font-data">PYINTEL_CLIENT_ID</code> /{' '}
                <code className="font-data">PYINTEL_CLIENT_SECRET</code> secrets to{' '}
                <code className="font-data">pyintel-vitalis</code>. Password login and token
                sign-in are ready below.
              </p>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthMsg(null);
                const res = await signInWithCredentials(usernameInput, passwordInput, totpInput);
                if (res.ok) {
                  setUsernameInput('');
                  setPasswordInput('');
                  setTotpInput('');
                  setAuthMsg('Signed in & connected.');
                }
              }}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5"
            >
              <input
                type="text"
                value={usernameInput}
                onChange={(e) => setUsernameInput(e.target.value)}
                placeholder="PyIntel username or email"
                className="rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-xs text-on-surface"
              />
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Password"
                className="rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-xs text-on-surface"
              />
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={totpInput}
                onChange={(e) => setTotpInput(e.target.value)}
                placeholder="2FA code (optional)"
                className="rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-xs font-data text-on-surface"
              />
              <button
                type="submit"
                disabled={authLoading || !usernameInput.trim() || !passwordInput}
                className="rounded-full bg-primary hover:bg-secondary text-on-primary px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {authLoading ? 'Signing in…' : 'Sign In'}
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAuthMsg(null);
                const res = await signInWithToken(tokenInput);
                if (res.ok) {
                  setTokenInput('');
                  setAuthMsg('Token verified & synced.');
                }
              }}
              className="flex flex-col sm:flex-row gap-2.5"
            >
              <input
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="pyk_live_… or access token"
                className="flex-1 rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-xs font-data text-on-surface"
              />
              <button
                type="submit"
                disabled={authLoading || !tokenInput.trim()}
                className="rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Connect Key
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Cloud Scan Backup & Privacy Card */}
      <div className="rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-on-surface">
              <Cloud className="w-4 h-4 text-secondary" />
              <span>Cloud Scan Backup &amp; Privacy</span>
            </div>
            <p className="text-xs text-on-surface-variant">
              Choose how body scan photos are stored across Web &amp; Android.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-data text-[11px] font-semibold ${
                cloudScanStatus?.enabled
                  ? 'bg-secondary-container text-on-secondary-container'
                  : 'bg-surface-container-low text-on-surface-variant'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  cloudScanStatus?.enabled ? 'bg-primary' : 'bg-outline'
                }`}
              />
              <span>
                {!authenticated
                  ? 'Sign in required'
                  : cloudScanStatus === null
                    ? 'Status unavailable'
                    : cloudScanStatus.enabled
                      ? 'R2 Connected'
                      : 'R2 Disabled'}
              </span>
            </span>
            {authenticated && (
              <button
                type="button"
                disabled={checkingR2}
                onClick={() => {
                  setCheckingR2(true);
                  void refreshCloudScanStatus().finally(() => setCheckingR2(false));
                }}
                aria-label="Refresh R2 status"
                className="p-1.5 rounded-full bg-surface-container-low text-on-surface-variant hover:text-primary cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingR2 ? 'animate-spin' : ''}`} />
              </button>
            )}
          </div>
        </div>

        {cloudScanStatus && !cloudScanStatus.enabled && (
          <div className="rounded-2xl bg-surface-container-low border border-outline-variant/45 px-4 py-3 text-xs text-on-surface-variant leading-relaxed">
            Enable R2 in Cloudflare Dashboard and create bucket{' '}
            <code className="font-data font-semibold text-on-surface">vitalis-scans</code> to
            activate cloud sync.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              {
                id: 'local_only' as ScanStorageMode,
                title: 'Local Only',
                desc: 'Photos stay strictly on this device in IndexedDB and never upload.',
                icon: HardDrive,
              },
              {
                id: 'private_r2' as ScanStorageMode,
                title: 'Private Auth-Gated R2',
                desc: 'Seamless Web ↔ Android sync behind your PyIntel Auth session.',
                icon: Cloud,
              },
              {
                id: 'e2ee_r2' as ScanStorageMode,
                title: 'Zero-Knowledge E2EE in R2',
                desc: 'Passphrase encrypts cutouts on-device (AES-256-GCM) before upload.',
                icon: Lock,
              },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = scanStorageMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setScanStorageMode(opt.id)}
                className={`text-left rounded-2xl p-4 border transition-all cursor-pointer space-y-1.5 ${
                  active
                    ? 'bg-secondary-container/55 border-primary shadow-xs'
                    : 'bg-surface-container-low border-outline-variant/35 hover:border-outline-variant'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon className={`w-4 h-4 ${active ? 'text-primary' : 'text-secondary'}`} />
                  <span className="text-xs font-bold text-on-surface">{opt.title}</span>
                </div>
                <p className="text-[11px] text-on-surface-variant leading-snug">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {scanStorageMode === 'e2ee_r2' && (
          <div className="pt-3 border-t border-outline-variant/25 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                <KeyRound className="w-3.5 h-3.5 text-primary" />
                <span>Session E2EE Passphrase</span>
              </span>
              <span className="font-data text-[11px] text-on-surface-variant">
                {isScanEncryptionUnlocked ? 'Unlocked (in memory only)' : 'Locked'}
              </span>
            </div>
            {isScanEncryptionUnlocked ? (
              <div className="flex items-center justify-between gap-3 rounded-2xl bg-surface-container-low px-3.5 py-2.5">
                <p className="text-[11px] text-on-surface-variant">
                  Your passphrase stays strictly in memory for this tab session and is never stored
                  in plaintext.
                </p>
                <button
                  type="button"
                  onClick={lockScanEncryption}
                  className="rounded-full bg-surface-container-lowest px-3.5 py-1.5 text-xs font-semibold text-on-surface hover:text-error cursor-pointer shrink-0"
                >
                  Lock
                </button>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!e2eePassInput) return;
                  unlockScanEncryption(e2eePassInput);
                  setE2eePassInput('');
                }}
                className="flex flex-col sm:flex-row gap-2.5"
              >
                <input
                  type="password"
                  value={e2eePassInput}
                  onChange={(e) => setE2eePassInput(e.target.value)}
                  placeholder="Enter passphrase (VTLS v1 AES-256-GCM)"
                  className="flex-1 rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-xs text-on-surface"
                />
                <button
                  type="submit"
                  disabled={!e2eePassInput}
                  className="rounded-full bg-primary hover:bg-secondary text-on-primary px-4 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  Unlock Session
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {/* Backup & Split Destructive Actions */}
      <div className="rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-on-surface">Data Backup &amp; Storage</h2>
            <p className="text-xs text-on-surface-variant mt-0.5">
              Export your profile JSON, clear only this browser&apos;s cache, or permanently delete
              all synced account data.
            </p>
          </div>
          <button
            type="button"
            onClick={handleExportBackup}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-low hover:bg-surface-container px-4 py-2 text-xs font-semibold text-primary cursor-pointer transition-colors self-start sm:self-auto shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export JSON</span>
          </button>
        </div>

        <div className="pt-3 border-t border-outline-variant/25 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => setConfirmMode('local')}
            className="inline-flex items-center gap-1.5 rounded-full bg-surface-container-low hover:bg-surface-container px-4 py-2 text-xs font-semibold text-on-surface cursor-pointer transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Clear Local Cache</span>
          </button>

          <button
            type="button"
            onClick={() => setConfirmMode('cloud')}
            className="inline-flex items-center gap-1.5 rounded-full bg-error-container px-4 py-2 text-xs font-semibold text-on-error-container cursor-pointer hover:opacity-90 transition-opacity"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete All Synced Account Data</span>
          </button>
        </div>
      </div>

      {/* Explicit Confirmation Modal for Destructive Actions */}
      <Modal
        open={confirmMode !== null}
        onClose={() => setConfirmMode(null)}
        ariaLabel={
          confirmMode === 'cloud' ? 'Confirm delete all synced data' : 'Confirm clear local cache'
        }
        contentClassName="w-full max-w-md"
      >
        <div className="rounded-[28px] bg-surface-container-lowest p-6 shadow-2xl border border-outline-variant/30 space-y-4">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </span>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-on-surface">
                {confirmMode === 'cloud'
                  ? 'Delete All Synced Account Data?'
                  : 'Clear Local Browser Cache?'}
              </h3>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                {confirmMode === 'cloud'
                  ? 'This permanently wipes all measurements, workouts, goals, lab reports, and biometric settings from both this device and your synced PyIntel cloud profile. On-device scan photos will also be removed.'
                  : 'This removes cached profile data and on-device scan photos from this browser only. Your synced PyIntel cloud data remains untouched and will re-download when you sync.'}
              </p>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setConfirmMode(null)}
              className="rounded-full bg-surface-container-low px-4 py-2 text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmMode === 'cloud') {
                  clearAllData();
                } else {
                  clearLocalCache();
                }
                setConfirmMode(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-error text-on-error px-4 py-2 text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmMode === 'cloud' ? 'Delete Everything' : 'Clear Local Cache'}</span>
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
