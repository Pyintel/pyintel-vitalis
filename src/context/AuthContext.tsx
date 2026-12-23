import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { AuthUser } from '../types/health';
import {
  createTokenSession,
  exchangeOAuthCode,
  fetchAuthMe,
  fetchOidcAuthUrl,
  loginWithCredentials,
  logoutSession,
  resolveVitalisApiBase,
} from '../utils/vitalisApi';

const PYINTEL_AUTH_URL = 'https://auth.pyintel.cc';
const TOKEN_STORAGE_KEY = 'vitalis_session_token';

interface AuthContextValue {
  user: AuthUser | null;
  authToken: string | null;
  authenticated: boolean;
  isLocalPreview: boolean;
  oidcConfigured: boolean;
  loading: boolean;
  isSigningIn: boolean;
  authError: string | null;
  fallbackAuthUrl: string | null;
  showSignInPage: boolean;
  showLandingPage: boolean;
  setShowSignInPage: (open: boolean) => void;
  setShowLandingPage: (open: boolean) => void;
  clearAuthError: () => void;
  signInWithPyIntel: () => void;
  signInWithOidc: () => Promise<{ ok: boolean; error?: string }>;
  signInWithCredentials: (
    username: string,
    password: string,
    totp?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  signInWithToken: (token: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function saveToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function loadToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [oidcConfigured, setOidcConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [fallbackAuthUrl, setFallbackAuthUrl] = useState<string | null>(null);
  const [showSignInPage, setShowSignInPage] = useState(false);
  const [showLandingPage, setShowLandingPage] = useState(false);
  const popupWatchRef = useRef<number | null>(null);
  const popupRef = useRef<Window | null>(null);

  const clearPopupWatcher = useCallback(() => {
    if (popupWatchRef.current !== null) {
      window.clearInterval(popupWatchRef.current);
      popupWatchRef.current = null;
    }
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setFallbackAuthUrl(null);
  }, []);

  // Bootstrap saved session + OAuth redirect code + server OIDC status
  useEffect(() => {
    let cancelled = false;
    const saved = loadToken();
    const params = new URLSearchParams(window.location.search);
    const oauthCode = params.get('oauth_code');
    const oauthError = params.get('oauth_error');

    const init = async () => {
      if (oauthError) {
        window.history.replaceState({}, '', window.location.pathname);
        if (!cancelled) {
          setAuthError(`Sign-in error: ${oauthError}`);
          setShowSignInPage(true);
          setLoading(false);
        }
        return;
      }

      if (oauthCode) {
        const exchanged = await exchangeOAuthCode(oauthCode).catch(() => ({
          ok: false as const,
          error: 'OAuth exchange failed.',
        }));
        window.history.replaceState({}, '', window.location.pathname);
        if (!cancelled) {
          if (exchanged.ok && exchanged.sessionToken && exchanged.user) {
            saveToken(exchanged.sessionToken);
            setAuthToken(exchanged.sessionToken);
            setUser(exchanged.user);
            setOidcConfigured(true);
            setAuthError(null);
            setLoading(false);
            return;
          }
          setAuthError(exchanged.error || 'OAuth sign-in failed.');
          setShowSignInPage(true);
          setLoading(false);
          return;
        }
      }

      try {
        const me = await fetchAuthMe(saved);
        if (cancelled) return;
        setOidcConfigured(Boolean(me.oidcConfigured));
        if (me.authenticated && me.user?.sub) {
          setAuthToken(saved);
          setUser(me.user);
        } else {
          if (saved) saveToken(null);
          setAuthToken(null);
          setUser(null);
        }
      } catch {
        if (!cancelled) {
          setAuthToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for OAuth popup completion or error
  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const apiBase = resolveVitalisApiBase();
      let expectedOrigin = window.location.origin;
      if (apiBase) {
        try {
          expectedOrigin = new URL(apiBase).origin;
        } catch {
          expectedOrigin = window.location.origin;
        }
      }
      if (event.origin !== window.location.origin && event.origin !== expectedOrigin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as { type?: string; exchangeCode?: string; error?: string } | null;
      if (!data || typeof data !== 'object') return;

      if (data.type === 'OAUTH_AUTH_ERROR') {
        clearPopupWatcher();
        popupRef.current = null;
        setIsSigningIn(false);
        setAuthError(data.error || 'Sign-in could not be completed with PyIntel Auth.');
        return;
      }

      if (data.type !== 'OAUTH_AUTH_SUCCESS' || !data.exchangeCode) return;
      clearPopupWatcher();
      popupRef.current = null;
      setLoading(true);
      try {
        const exchanged = await exchangeOAuthCode(data.exchangeCode);
        if (exchanged.ok && exchanged.sessionToken && exchanged.user) {
          saveToken(exchanged.sessionToken);
          setAuthToken(exchanged.sessionToken);
          setUser(exchanged.user);
          setAuthError(null);
          setFallbackAuthUrl(null);
          setShowSignInPage(false);
          setShowLandingPage(false);
        } else {
          setAuthError(exchanged.error || 'OAuth sign-in failed.');
        }
      } finally {
        setIsSigningIn(false);
        setLoading(false);
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      clearPopupWatcher();
      popupRef.current = null;
    };
  }, [clearPopupWatcher]);

  const signInWithPyIntel = useCallback(() => {
    const returnTo = encodeURIComponent(window.location.href);
    window.location.assign(`${PYINTEL_AUTH_URL}/login?redirect_uri=${returnTo}`);
  }, []);

  const signInWithOidc = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    setAuthError(null);
    setFallbackAuthUrl(null);
    setIsSigningIn(true);
    clearPopupWatcher();
    try {
      const res = await fetchOidcAuthUrl().catch(() => ({
        ok: false as const,
        error: 'Unable to reach Vitalis sync server.',
      }));
      if (!res.ok || !res.url) {
        setIsSigningIn(false);
        setAuthError(res.error || 'OIDC sign-in unavailable.');
        return { ok: false, error: res.error };
      }
      const popup = window.open(
        res.url,
        'vitalis_oauth_popup',
        'width=600,height=720,scrollbars=yes,resizable=yes'
      );
      if (!popup || popup.closed) {
        setIsSigningIn(false);
        setFallbackAuthUrl(res.url);
        setAuthError(
          'Your browser blocked the sign-in popup. Use the button below to open PyIntel sign-in directly.'
        );
        return { ok: false, error: 'Popup blocked.' };
      }
      popupRef.current = popup;
      popupWatchRef.current = window.setInterval(() => {
        if (popup.closed) {
          clearPopupWatcher();
          popupRef.current = null;
          setIsSigningIn(false);
        }
      }, 500);
      return { ok: true };
    } catch {
      setIsSigningIn(false);
      setAuthError('Unable to start PyIntel SSO.');
      return { ok: false, error: 'Unable to start PyIntel SSO.' };
    }
  }, [clearPopupWatcher]);

  const signInWithCredentials = useCallback(
    async (
      username: string,
      password: string,
      totp?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      setLoading(true);
      setAuthError(null);
      try {
        const res = await loginWithCredentials(username, password, totp);
        if (!res.ok || !res.sessionToken || !res.user) {
          const msg = res.error || 'Invalid credentials.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        saveToken(res.sessionToken);
        setAuthToken(res.sessionToken);
        setUser(res.user);
        setShowSignInPage(false);
        setShowLandingPage(false);
        return { ok: true };
      } catch {
        const msg = 'Network error reaching Vitalis auth server.';
        setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const signInWithToken = useCallback(
    async (rawToken: string): Promise<{ ok: boolean; error?: string }> => {
      const token = rawToken.trim();
      if (!token) return { ok: false, error: 'Enter a valid PyIntel session token or API key.' };
      setLoading(true);
      setAuthError(null);
      try {
        const res = await createTokenSession(token);
        if (!res.ok || !res.sessionToken || !res.user) {
          const msg = res.error || 'Could not verify token with auth.pyintel.cc.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }
        saveToken(res.sessionToken);
        setAuthToken(res.sessionToken);
        setUser(res.user);
        setShowSignInPage(false);
        setShowLandingPage(false);
        return { ok: true };
      } catch {
        const msg = 'Network error reaching Vitalis auth server.';
        setAuthError(msg);
        return { ok: false, error: msg };
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const signOut = useCallback(() => {
    void logoutSession(authToken);
    saveToken(null);
    setAuthToken(null);
    setUser(null);
    setAuthError(null);
    setFallbackAuthUrl(null);
    setShowSignInPage(false);
    setShowLandingPage(false);
  }, [authToken]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authToken,
        authenticated: Boolean(user),
        isLocalPreview: !user,
        oidcConfigured,
        loading,
        isSigningIn,
        authError,
        fallbackAuthUrl,
        showSignInPage,
        showLandingPage,
        setShowSignInPage,
        setShowLandingPage,
        clearAuthError,
        signInWithPyIntel,
        signInWithOidc,
        signInWithCredentials,
        signInWithToken,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
