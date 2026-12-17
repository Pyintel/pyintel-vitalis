import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthUser } from '../types/health';

const PYINTEL_AUTH_URL = 'https://auth.pyintel.cc';
const TOKEN_STORAGE_KEY = 'vitalis_session_token';

interface AuthContextValue {
  user: AuthUser | null;
  authenticated: boolean;
  loading: boolean;
  authError: string | null;
  signInWithPyIntel: () => void;
  signInWithToken: (token: string) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const verifySession = useCallback(async (token?: string | null) => {
    setLoading(true);
    setAuthError(null);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token) {
        if (token.startsWith('pyk_live_')) headers['X-API-Key'] = token;
        else headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch(`${PYINTEL_AUTH_URL}/api/auth/me`, {
        method: 'GET',
        credentials: 'include',
        headers,
      });

      if (res.ok) {
        const data = (await res.json()) as { authenticated?: boolean; user?: AuthUser | null };
        if (data.authenticated && data.user?.sub) {
          setUser(data.user);
          setLoading(false);
          return true;
        }
      }
      setUser(null);
      setLoading(false);
      return false;
    } catch {
      setUser(null);
      setLoading(false);
      return false;
    }
  }, []);

  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = window.sessionStorage.getItem(TOKEN_STORAGE_KEY);
    } catch {
      saved = null;
    }
    void verifySession(saved);
  }, [verifySession]);

  const signInWithPyIntel = useCallback(() => {
    const returnTo = encodeURIComponent(window.location.href);
    window.location.assign(`${PYINTEL_AUTH_URL}/login?redirect_uri=${returnTo}`);
  }, []);

  const signInWithToken = useCallback(
    async (rawToken: string): Promise<{ ok: boolean; error?: string }> => {
      const token = rawToken.trim();
      if (!token) return { ok: false, error: 'Enter a valid PyIntel session token or API key.' };
      const ok = await verifySession(token);
      if (!ok) {
        const msg = 'Could not verify token with auth.pyintel.cc.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }
      try {
        window.sessionStorage.setItem(TOKEN_STORAGE_KEY, token);
      } catch {
        // Ignore session storage errors
      }
      return { ok: true };
    },
    [verifySession]
  );

  const signOut = useCallback(() => {
    try {
      window.sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // Ignore
    }
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authenticated: Boolean(user),
        loading,
        authError,
        signInWithPyIntel,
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
