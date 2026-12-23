import React from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[PyIntel Vitalis] Uncaught UI error:', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleClearCacheAndReload = () => {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith('vitalis_')) {
          keysToRemove.push(key);
        }
      }
      for (const key of keysToRemove) {
        localStorage.removeItem(key);
      }
      sessionStorage.clear();
    } catch {
      // Ignore storage errors during emergency recovery
    }
    try {
      if ('caches' in window) {
        void caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n))));
      }
    } catch {
      // Ignore cache deletion errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-surface text-on-surface flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-[28px] bg-surface-container-lowest p-7 shadow-[var(--shadow-card)] border border-outline-variant/30 space-y-5 text-center">
          <span className="mx-auto w-12 h-12 rounded-2xl bg-error-container text-on-error-container flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </span>
          <div className="space-y-2">
            <h1 className="text-lg font-bold text-on-surface">Something went wrong</h1>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              PyIntel Vitalis encountered an unexpected display error. Your synced account data on
              the server is safe.
            </p>
            {this.state.errorMessage && (
              <p className="rounded-2xl bg-surface-container-low px-3.5 py-2 text-[11px] font-data text-on-surface-variant break-words">
                {this.state.errorMessage}
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-primary hover:bg-secondary text-on-primary px-5 py-2.5 text-xs font-semibold shadow-[var(--shadow-cta)] cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload App</span>
            </button>
            <button
              type="button"
              onClick={this.handleClearCacheAndReload}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-error-container text-on-error-container px-4 py-2.5 text-xs font-semibold cursor-pointer hover:opacity-90 transition-opacity"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear Local Cache &amp; Reload</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
