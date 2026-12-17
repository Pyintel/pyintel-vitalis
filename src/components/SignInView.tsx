import React, { useState } from 'react';
import { Activity, ArrowRight, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ThemeSwitcher } from './ThemeSwitcher';

export function SignInView() {
  const { signInWithPyIntel, signInWithToken, authError } = useAuth();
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
      setLocalError(res.error || 'Authentication failed.');
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col items-center justify-center px-4 py-10 relative overflow-hidden">
      <div className="absolute top-5 right-5 z-20">
        <ThemeSwitcher />
      </div>

      <div
        className="absolute -top-32 -left-24 w-96 h-96 rounded-full bg-secondary-fixed/40 dark:bg-primary/20 blur-3xl pointer-events-none"
        aria-hidden="true"
      />
      <div
        className="absolute -bottom-32 -right-24 w-96 h-96 rounded-full bg-surface-container-high/70 dark:bg-surface-container/40 blur-3xl pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-[460px] rounded-[28px] bg-surface-container-lowest p-8 sm:p-10 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-on-surface-variant block">
              PyIntel Ecosystem
            </span>
            <h1 className="text-xl font-bold text-on-surface">PyIntel Vitalis</h1>
          </div>
        </div>

        <p className="text-sm text-on-surface-variant leading-relaxed mb-6">
          Sign in with your PyIntel account to view your illustrative full-body telemetry, BMI calculation, and personal measurement history across desktop and mobile.
        </p>

        {(authError || localError) && (
          <div className="mb-4 rounded-2xl bg-error-container px-4 py-3 text-xs font-medium text-on-error-container">
            {localError || authError}
          </div>
        )}

        <button
          type="button"
          onClick={signInWithPyIntel}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3.5 text-sm font-semibold text-on-primary shadow-[var(--shadow-cta)] hover:opacity-95 transition-opacity cursor-pointer"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>Sign in with PyIntel Auth</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        <div className="mt-5 pt-5 border-t border-outline-variant/30">
          <button
            type="button"
            onClick={() => setShowTokenInput((v) => !v)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{showTokenInput ? 'Hide API key / token sign-in' : 'Use PyIntel API key or session token'}</span>
          </button>

          {showTokenInput && (
            <form onSubmit={handleTokenSubmit} className="mt-3 space-y-3">
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="pyk_live_... or Bearer token"
                className="w-full rounded-xl bg-surface-container-low border border-outline-variant px-3.5 py-2.5 text-xs font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-surface-container-high px-4 py-2.5 text-xs font-semibold text-on-surface hover:bg-surface-container-highest transition-colors cursor-pointer disabled:opacity-60"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Verify &amp; Continue</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
