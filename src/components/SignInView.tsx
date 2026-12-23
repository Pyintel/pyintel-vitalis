import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeSwitcher } from './ThemeSwitcher';
import { VitalisEmblem } from './VitalisLogo';

export function SignInView() {
  const {
    authenticated,
    user,
    oidcConfigured,
    isSigningIn,
    authError,
    fallbackAuthUrl,
    clearAuthError,
    setShowSignInPage,
    signInWithPyIntel,
    signInWithOidc,
    signInWithToken,
    signOut,
  } = useAuth();
  const [showTokenInput, setShowTokenInput] = useState(false);
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleTokenSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setSubmitting(true);
    const res = await signInWithToken(token);
    setSubmitting(false);
    if (!res.ok) {
      setLocalError(res.error || 'Verification failed.');
    } else {
      setToken('');
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden">
      <div className="absolute top-5 right-5 z-20">
        <ThemeSwitcher />
      </div>

      {/* Ambient Botanical Chromatic Orbs */}
      <div
        className="absolute -top-32 -left-20 w-96 h-96 rounded-full bg-secondary-fixed opacity-40 dark:bg-primary/20 dark:opacity-25 blur-3xl pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute -bottom-36 -right-24 w-[32rem] h-[32rem] rounded-full bg-surface-container-high opacity-70 dark:opacity-35 blur-3xl pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[480px] rounded-[28px] bg-surface-container-lowest p-8 sm:p-11 shadow-[0_16px_40px_-6px_rgba(76,175,80,0.12),0_4px_16px_-2px_rgba(23,29,20,0.04)] dark:shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
        <div className="flex items-center justify-between mb-7">
          <button
            type="button"
            onClick={() => {
              clearAuthError();
              setShowSignInPage(false);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{authenticated ? 'Back to Dashboard' : 'Back to Home'}</span>
          </button>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
            PyIntel Ecosystem
          </span>
        </div>

        <div className="flex flex-col items-start gap-4 mb-7">
          <div className="w-13 h-13 p-3 rounded-2xl bg-surface-container-low text-primary shadow-xs flex items-center justify-center">
            <VitalisEmblem className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-on-surface tracking-tight">
              {authenticated ? 'Connected to PyIntel' : 'Sign in to PyIntel Vitalis'}
            </h1>
            <p className="text-sm text-on-surface-variant leading-relaxed">
              {authenticated
                ? `Signed in as ${user?.email || user?.name || user?.sub}. Your vitals sync privately under your PyIntel account.`
                : 'Authenticate via PyIntel Central SSO to unlock your private body telemetry, workout ledger, body scans, and FHIR R4 vault.'}
            </p>
          </div>
        </div>

        {authenticated ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setShowSignInPage(false)}
              className="w-full py-3.5 px-6 rounded-full bg-secondary text-on-secondary text-sm font-semibold hover:bg-primary transition-all shadow-[var(--shadow-cta)] cursor-pointer"
            >
              Return to Vitalis Dashboard
            </button>
            <button
              type="button"
              onClick={signOut}
              className="w-full py-3 px-6 rounded-full bg-surface-container-low text-error hover:bg-error-container/40 text-sm font-semibold transition-colors cursor-pointer"
            >
              Sign Out of PyIntel
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              disabled={isSigningIn}
              onClick={() => {
                if (oidcConfigured) {
                  void signInWithOidc();
                } else {
                  signInWithPyIntel();
                }
              }}
              className="w-full py-3.5 px-6 rounded-full bg-secondary text-on-secondary text-sm font-semibold hover:bg-primary transition-all shadow-[var(--shadow-cta)] hover:scale-[1.01] active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70"
            >
              {isSigningIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Waiting for PyIntel Sign-In…</span>
                </>
              ) : (
                <>
                  <span>Continue with PyIntel SSO</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>

            {authError && (
              <div className="p-3.5 rounded-2xl bg-error-container/45 text-on-error-container text-xs space-y-2">
                <div className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-error" />
                  <span className="leading-relaxed font-medium">{authError}</span>
                </div>
                {fallbackAuthUrl && (
                  <a
                    href={fallbackAuthUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-surface-container-lowest text-primary font-semibold hover:bg-secondary-container transition-colors"
                  >
                    <span>Open PyIntel Sign-In Window</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-outline-variant/20">
              <button
                type="button"
                onClick={() => setShowTokenInput((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-secondary hover:text-primary transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>
                  {showTokenInput
                    ? 'Hide API Key / Bearer Token sign-in'
                    : 'Use PyIntel API Key or Bearer Token'}
                </span>
              </button>

              {showTokenInput && (
                <form onSubmit={handleTokenSubmit} className="mt-3 space-y-2.5">
                  <input
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="pyk_live_… or access token"
                    className="w-full px-4 py-3 rounded-2xl bg-surface text-xs sm:text-sm text-on-surface placeholder:text-outline focus:outline-none focus:ring-2 focus:ring-secondary/60 font-data border border-outline-variant/40"
                  />
                  {localError && <p className="text-xs text-error font-medium">{localError}</p>}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-surface-container px-4 py-2.5 text-xs font-semibold text-primary hover:bg-secondary-container transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{submitting ? 'Verifying with auth.pyintel.cc…' : 'Verify Session Token'}</span>
                  </button>
                </form>
              )}
            </div>
          </div>
        )}

        {/* Footer Strip */}
        <div className="mt-8 bg-surface-container-low/70 -mx-8 -mb-8 sm:-mx-11 sm:-mb-11 p-5 rounded-b-[28px] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-on-surface-variant">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-4 h-4 text-secondary" />
            Per-user isolated storage · vitalis.pyintel.cc
          </span>
          <span className="font-data text-on-surface-variant/80">auth.pyintel.cc</span>
        </div>
      </div>
    </div>
  );
}
