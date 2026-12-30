import type { AuthUser, ScanStorageMode, VitalisProfile } from '../types/health';

export const DEFAULT_CLOUD_API_URL = 'https://vitalis.pyintel.cc';

export function resolveVitalisApiBase(): string {
  if (typeof window !== 'undefined') {
    const host = window.location.hostname.toLowerCase();
    const isDev = Boolean(
      (import.meta as ImportMeta & { env?: Record<string, unknown> }).env?.DEV
    );
    if (
      host === 'pyintel.cc' ||
      host.endsWith('.pyintel.cc') ||
      host.endsWith('.workers.dev') ||
      (isDev && (host === 'localhost' || host === '127.0.0.1'))
    ) {
      return '';
    }
  }
  const envUrl = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_VITALIS_API_URL;
  return (envUrl?.trim() || DEFAULT_CLOUD_API_URL).replace(/\/+$/, '');
}

function credentialsFor(base: string): RequestCredentials {
  return base === '' ? 'include' : 'omit';
}

function headersWithToken(
  token?: string | null,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(extra ?? {}),
  };
  if (token) {
    if (token.startsWith('pyk_live_')) headers['X-API-Key'] = token;
    else headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export interface AuthMeResponse {
  authenticated: boolean;
  user: AuthUser | null;
  issuer?: string;
  oidcConfigured?: boolean;
  authSetupHint?: string | null;
}

export async function fetchAuthMe(token?: string | null): Promise<AuthMeResponse> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/auth/me`, {
    method: 'GET',
    credentials: credentialsFor(base),
    headers: headersWithToken(token),
  });
  if (!res.ok) {
    return { authenticated: false, user: null };
  }
  return (await res.json()) as AuthMeResponse;
}

export async function loginWithCredentials(
  username: string,
  password: string,
  totp?: string
): Promise<{ ok: boolean; sessionToken?: string; user?: AuthUser; error?: string }> {
  const base = resolveVitalisApiBase();
  const payload: { username: string; password: string; totp?: string } = { username, password };
  if (totp?.trim()) payload.totp = totp.trim();
  const res = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    credentials: credentialsFor(base),
    headers: headersWithToken(),
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sessionToken?: string;
    user?: AuthUser;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.sessionToken || !data.user) {
    return { ok: false, error: data.error || `HTTP ${res.status} from Vitalis auth API.` };
  }
  return { ok: true, sessionToken: data.sessionToken, user: data.user };
}

export async function createTokenSession(
  token: string
): Promise<{ ok: boolean; sessionToken?: string; user?: AuthUser; error?: string }> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/auth/token-session`, {
    method: 'POST',
    credentials: credentialsFor(base),
    headers: headersWithToken(),
    body: JSON.stringify({ token }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sessionToken?: string;
    user?: AuthUser;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.sessionToken || !data.user) {
    return { ok: false, error: data.error || 'Could not verify token with auth.pyintel.cc.' };
  }
  return { ok: true, sessionToken: data.sessionToken, user: data.user };
}

export async function fetchOidcAuthUrl(): Promise<{
  ok: boolean;
  url?: string;
  error?: string;
}> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/auth/url?platform=web`, {
    method: 'GET',
    credentials: credentialsFor(base),
    headers: headersWithToken(),
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !data.url) {
    return { ok: false, error: data.error || 'OIDC sign-in is not configured yet.' };
  }
  return { ok: true, url: data.url };
}

export async function exchangeOAuthCode(
  exchangeCode: string
): Promise<{ ok: boolean; sessionToken?: string; user?: AuthUser; error?: string }> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/auth/exchange`, {
    method: 'POST',
    credentials: credentialsFor(base),
    headers: headersWithToken(),
    body: JSON.stringify({ exchangeCode }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    sessionToken?: string;
    user?: AuthUser;
    error?: string;
  };
  if (!res.ok || !data.ok || !data.sessionToken || !data.user) {
    return { ok: false, error: data.error || 'OAuth exchange failed.' };
  }
  return { ok: true, sessionToken: data.sessionToken, user: data.user };
}

export async function logoutSession(token?: string | null): Promise<void> {
  const base = resolveVitalisApiBase();
  try {
    await fetch(`${base}/api/auth/logout`, {
      method: 'POST',
      credentials: credentialsFor(base),
      headers: headersWithToken(token),
      body: '{}',
    });
  } catch {
    // Best effort
  }
}

export interface FetchCloudProfileResponse {
  exists: boolean;
  profile: Partial<VitalisProfile> | null;
  updatedAt: string | null;
  version: number | null;
}

export async function fetchCloudProfile(token?: string | null): Promise<FetchCloudProfileResponse> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/profile`, {
    method: 'GET',
    credentials: credentialsFor(base),
    headers: headersWithToken(token),
  });
  if (!res.ok) throw new Error(`Cloud pull failed (HTTP ${res.status})`);
  const data = (await res.json()) as Partial<FetchCloudProfileResponse>;
  return {
    exists: Boolean(data.exists),
    profile: data.profile ?? null,
    updatedAt: data.updatedAt ?? null,
    version: typeof data.version === 'number' ? data.version : null,
  };
}

export type PushCloudProfileResult =
  | { ok: true; updatedAt: string; version: number }
  | {
      ok: false;
      conflict: true;
      updatedAt: string;
      version: number;
      profile: Partial<VitalisProfile>;
    };

export async function pushCloudProfile(
  token: string | null | undefined,
  profile: VitalisProfile,
  baseVersion?: number | null,
  keepalive?: boolean
): Promise<PushCloudProfileResult> {
  const base = resolveVitalisApiBase();
  const extraHeaders: Record<string, string> = {};
  if (typeof baseVersion === 'number' && Number.isInteger(baseVersion) && baseVersion >= 0) {
    extraHeaders['X-Base-Version'] = String(baseVersion);
  }
  const res = await fetch(`${base}/api/profile`, {
    method: 'PUT',
    credentials: credentialsFor(base),
    headers: headersWithToken(token, extraHeaders),
    body: JSON.stringify(profile),
    ...(keepalive ? { keepalive: true } : {}),
  });
  if (res.status === 409) {
    const conflictData = (await res.json().catch(() => ({}))) as {
      updatedAt?: string;
      version?: number;
      profile?: Partial<VitalisProfile> | null;
    };
    return {
      ok: false,
      conflict: true,
      updatedAt: conflictData.updatedAt ?? '',
      version: typeof conflictData.version === 'number' ? conflictData.version : 0,
      profile: conflictData.profile ?? {},
    };
  }
  if (!res.ok) throw new Error(`Cloud push failed (HTTP ${res.status})`);
  const data = (await res.json()) as { ok?: boolean; updatedAt?: string; version?: number };
  return {
    ok: true,
    updatedAt: data.updatedAt ?? new Date().toISOString(),
    version: typeof data.version === 'number' ? data.version : (baseVersion ?? 0) + 1,
  };
}

function authOnlyHeaders(
  token?: string | null,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (token) {
    if (token.startsWith('pyk_live_')) headers['X-API-Key'] = token;
    else headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export interface CloudScanStatusResponse {
  ok: boolean;
  enabled: boolean;
  provider: string;
  modes: ScanStorageMode[];
}

export interface UploadCloudScanOptions {
  encrypted?: boolean;
  mime?: string;
  cutout?: boolean;
}

export interface UploadCloudScanResponse {
  ok: boolean;
  id: string;
  size: number;
  encrypted: boolean;
  updatedAt: string;
}

export interface FetchCloudScanImageResponse {
  bytes: Uint8Array;
  encrypted: boolean;
  mime: string;
  cutout: boolean;
}

export async function fetchCloudScanStatus(
  token?: string | null
): Promise<CloudScanStatusResponse> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/scans/status`, {
    method: 'GET',
    credentials: credentialsFor(base),
    headers: headersWithToken(token),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Failed to check cloud scan status (HTTP ${res.status})`);
  }
  return (await res.json()) as CloudScanStatusResponse;
}

export async function uploadCloudScanImage(
  token: string | null | undefined,
  scanId: string,
  bytes: Uint8Array,
  opts: UploadCloudScanOptions = {}
): Promise<UploadCloudScanResponse> {
  const base = resolveVitalisApiBase();
  const encrypted = Boolean(opts.encrypted);
  const mime = (opts.mime || 'image/webp').toLowerCase();
  const cutout = Boolean(opts.cutout);

  const bodyCopy = new Uint8Array(bytes.byteLength);
  bodyCopy.set(bytes);

  const res = await fetch(`${base}/api/scans/${encodeURIComponent(scanId)}/image`, {
    method: 'PUT',
    credentials: credentialsFor(base),
    headers: authOnlyHeaders(token, {
      Accept: 'application/json',
      'Content-Type': encrypted ? 'application/octet-stream' : mime,
      'X-Vitalis-E2EE': encrypted ? '1' : '0',
      'X-Vitalis-Mime': mime,
      'X-Vitalis-Cutout': cutout ? '1' : '0',
    }),
    body: bodyCopy,
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Cloud scan upload failed (HTTP ${res.status})`);
  }
  return (await res.json()) as UploadCloudScanResponse;
}

export async function fetchCloudScanImage(
  token: string | null | undefined,
  scanId: string
): Promise<FetchCloudScanImageResponse> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/scans/${encodeURIComponent(scanId)}/image`, {
    method: 'GET',
    credentials: credentialsFor(base),
    headers: authOnlyHeaders(token),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Cloud scan download failed (HTTP ${res.status})`);
  }
  const buf = await res.arrayBuffer();
  return {
    bytes: new Uint8Array(buf),
    encrypted: res.headers.get('x-vitalis-e2ee') === '1',
    mime: (res.headers.get('x-vitalis-mime') || 'image/webp').toLowerCase(),
    cutout: res.headers.get('x-vitalis-cutout') === '1',
  };
}

export async function deleteCloudScanImage(
  token: string | null | undefined,
  scanId: string
): Promise<{ ok: boolean; id: string }> {
  const base = resolveVitalisApiBase();
  const res = await fetch(`${base}/api/scans/${encodeURIComponent(scanId)}/image`, {
    method: 'DELETE',
    credentials: credentialsFor(base),
    headers: authOnlyHeaders(token, { Accept: 'application/json' }),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Cloud scan delete failed (HTTP ${res.status})`);
  }
  return (await res.json()) as { ok: boolean; id: string };
}
