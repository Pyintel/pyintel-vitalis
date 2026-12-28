import {
  buildProtectedResourceMetadata,
  buildWwwAuthenticateHeader,
  handleMcpJsonRpcPayload,
} from './mcp.ts';

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

interface D1ResultMeta {
  changes?: number;
}

interface D1RunResult {
  meta?: D1ResultMeta;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<D1RunResult>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
}

interface ScheduledController {
  cron: string;
  scheduledTime: number;
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

interface ExportedHandler<Env = unknown> {
  fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response>;
  scheduled?(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> | void;
}

interface R2HttpMetadata {
  contentType?: string;
}

interface R2PutOptions {
  httpMetadata?: R2HttpMetadata;
  customMetadata?: Record<string, string>;
}

interface R2ObjectBody {
  body: ReadableStream<Uint8Array> | null;
  size: number;
  httpMetadata?: R2HttpMetadata;
  customMetadata?: Record<string, string>;
}

interface R2Bucket {
  put(key: string, value: ArrayBuffer | ArrayBufferView | ReadableStream | Blob | string | null, options?: R2PutOptions): Promise<unknown>;
  get(key: string): Promise<R2ObjectBody | null>;
  delete(key: string): Promise<void>;
}

interface WorkerEnv {
  ASSETS: Fetcher;
  VITALIS_DB: D1Database;
  VITALIS_SCANS_BUCKET?: R2Bucket;
  APP_URL?: string;
  ALLOW_DEV_CORS?: string;
  PYINTEL_AUTH_ISSUER?: string;
  PYINTEL_CLIENT_ID?: string;
  PYINTEL_CLIENT_SECRET?: string;
  PYINTEL_REDIRECT_URI?: string;
  PYINTEL_CASDOOR_ORG?: string;
  PYINTEL_CASDOOR_APP?: string;
  MCP_ALLOW_API_KEY_WRITE?: string;
}

interface VerifiedUser {
  sub: string;
  email?: string;
  name?: string;
  authMethod: 'pyintel_sso' | 'api_key';
}

interface OidcEndpoints {
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string;
}

interface RateLimitRule {
  limit: number;
  windowMs: number;
}

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const OAUTH_TTL_MS = 10 * 60 * 1000;
const OIDC_CACHE_TTL_MS = 10 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 5000;
const MAX_PROFILE_BYTES = 512 * 1024;
const MAX_MCP_BODY_BYTES = 256 * 1024;
const MAX_SCAN_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_SANITIZE_DEPTH = 24;
const MAX_RATE_LIMIT_KEYS = 4096;
const DEFAULT_APP_URL = 'https://vitalis.pyintel.cc';
const SSO_OPTOUT_COOKIE = 'vitalis_sso_optout';
const SSO_OPTOUT_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;
const SCAN_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const SCAN_IMAGE_ROUTE_RE = /^\/api\/scans\/([^/]+)\/image$/;
const ALLOWED_SCAN_MIMES = new Set<string>(['image/webp', 'image/png', 'image/jpeg']);

const ALLOWED_PROFILE_KEYS = new Set<string>([
  'unitSystem',
  'heightCm',
  'targetWeightKg',
  'ageYears',
  'biologicalSex',
  'activityMultiplier',
  'measurements',
  'workouts',
  'regional',
  'regionalHistory',
  'nutrition',
  'scans',
  'goals',
  'labReports',
  'carePlans',
  'trainingPlan',
  'cyclePlan',
  'calibration',
  'privacyPinHash',
  'scanStorageMode',
  'scanBgModel',
  'habits',
  'deletedIds',
  'updatedAt',
]);

const FORBIDDEN_KEYS = new Set<string>(['__proto__', 'constructor', 'prototype']);

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://static.cloudflareinsights.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://bin.pyintel.cc; connect-src 'self' https://auth.pyintel.cc https://cdn.jsdelivr.net https://storage.googleapis.com https://cloudflareinsights.com https://api.nal.usda.gov https://world.openfoodfacts.org; frame-ancestors 'none'",
};

const RATE_LIMIT_RULES: Record<string, RateLimitRule> = {
  '/api/auth/login': { limit: 10, windowMs: 60_000 },
  '/api/auth/token-session': { limit: 15, windowMs: 60_000 },
  '/api/auth/exchange': { limit: 20, windowMs: 60_000 },
  '/api/auth/url': { limit: 20, windowMs: 60_000 },
  '/api/auth/mobile-start': { limit: 20, windowMs: 60_000 },
  '/api/scans/status': { limit: 60, windowMs: 60_000 },
  '/api/scans/:id/image': { limit: 60, windowMs: 60_000 },
  '/mcp': { limit: 120, windowMs: 60_000 },
};

// Module-scoped caches (isolate lifetime)
const oidcCache = new Map<string, { endpoints: OidcEndpoints; expiresAt: number }>();
const rateLimitBuckets = new Map<string, number[]>();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomHex(byteLen: number): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

function randomBase64Url(byteLen: number): string {
  const arr = new Uint8Array(byteLen);
  crypto.getRandomValues(arr);
  return bytesToBase64Url(arr);
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

function safeIssuer(raw?: string): string {
  const fallback = 'https://auth.pyintel.cc';
  if (!raw) return fallback;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' && (u.hostname === 'auth.pyintel.cc' || u.hostname.endsWith('.pyintel.cc'))) {
      return u.origin;
    }
  } catch {
    // Fallback
  }
  return fallback;
}

function getAppOrigin(env: WorkerEnv): string {
  const raw = env.APP_URL?.trim() || DEFAULT_APP_URL;
  try {
    return new URL(raw).origin;
  } catch {
    return DEFAULT_APP_URL;
  }
}

function isAllowedOrigin(origin: string, env: WorkerEnv): boolean {
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const appOrigin = getAppOrigin(env);
  if (parsed.origin === appOrigin) return true;

  if (env.ALLOW_DEV_CORS === 'true') {
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  }
  return false;
}

function corsHeadersFor(request: Request, env: WorkerEnv): Record<string, string> {
  const origin = request.headers.get('origin') || '';
  if (!isAllowedOrigin(origin, env)) {
    return {};
  }
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-API-Key, Accept, X-Requested-With, X-Base-Version, X-Vitalis-E2EE, X-Vitalis-Mime, X-Vitalis-Cutout',
    'Access-Control-Expose-Headers': 'X-Vitalis-E2EE, X-Vitalis-Mime, X-Vitalis-Cutout',
    Vary: 'Origin',
  };
}

function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(key, value);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(
  request: Request,
  env: WorkerEnv,
  payload: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return applySecurityHeaders(
    new Response(JSON.stringify(payload), {
      status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...corsHeadersFor(request, env),
        ...(extraHeaders ?? {}),
      },
    })
  );
}

function redirectResponse(location: string, status = 302, extraHeaders?: Record<string, string>): Response {
  return applySecurityHeaders(
    new Response(null, {
      status,
      headers: {
        Location: location,
        'Cache-Control': 'no-store',
        ...(extraHeaders ?? {}),
      },
    })
  );
}

function htmlResponse(html: string, status = 200, extraHeaders?: Record<string, string>): Response {
  return applySecurityHeaders(
    new Response(html, {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        ...(extraHeaders ?? {}),
      },
    })
  );
}

function setSsoOptOutCookieHeader(): string {
  return `${SSO_OPTOUT_COOKIE}=1; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SSO_OPTOUT_MAX_AGE_SECONDS}`;
}

function clearSsoOptOutCookieHeader(): string {
  return `${SSO_OPTOUT_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
}

function hasSsoOptOutCookie(cookieHeader: string | null): boolean {
  if (!cookieHeader) return false;
  return cookieHeader
    .split(';')
    .some((part) => part.trim() === `${SSO_OPTOUT_COOKIE}=1`);
}

function passesCsrfCheck(request: Request, env: WorkerEnv): boolean {
  const origin = request.headers.get('origin') || '';
  if (origin) {
    return isAllowedOrigin(origin, env);
  }
  const secFetchSite = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  return secFetchSite === 'same-origin' || secFetchSite === 'same-site';
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff;
  return 'unknown';
}

function checkRateLimit(pathname: string, request: Request): { allowed: boolean; retryAfterSec: number } {
  const rule = RATE_LIMIT_RULES[pathname];
  if (!rule) return { allowed: true, retryAfterSec: 0 };

  const now = Date.now();
  const cutoff = now - rule.windowMs;
  const key = `${pathname}|${getClientIp(request)}`;

  // Prune stale buckets if map grows large
  if (rateLimitBuckets.size > MAX_RATE_LIMIT_KEYS) {
    for (const [k, stamps] of rateLimitBuckets.entries()) {
      const kept = stamps.filter((ts) => ts > now - 60_000);
      if (kept.length === 0) rateLimitBuckets.delete(k);
      else rateLimitBuckets.set(k, kept);
    }
  }

  const existing = rateLimitBuckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);
  if (active.length >= rule.limit) {
    const oldest = active[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
    rateLimitBuckets.set(key, active);
    return { allowed: false, retryAfterSec };
  }

  active.push(now);
  rateLimitBuckets.set(key, active);
  return { allowed: true, retryAfterSec: 0 };
}

function extractToken(request: Request): { token: string; isApiKey: boolean } | null {
  const apiKey = request.headers.get('x-api-key')?.trim();
  if (apiKey) return { token: apiKey, isApiKey: true };
  const auth = request.headers.get('authorization')?.trim();
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const token = auth.slice(7).trim();
    if (token) return { token, isApiKey: token.startsWith('pyk_live_') };
  }
  return null;
}

async function fetchWithTimeout(input: string, init: RequestInit = {}): Promise<Response> {
  return fetch(input, {
    ...init,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
}

async function getOidcEndpoints(issuer: string): Promise<OidcEndpoints> {
  const cached = oidcCache.get(issuer);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.endpoints;
  }

  const defaults: OidcEndpoints = {
    authorizationEndpoint: `${issuer}/login/oauth/authorize`,
    tokenEndpoint: `${issuer}/api/login/oauth/access_token`,
    userinfoEndpoint: `${issuer}/api/userinfo`,
  };
  try {
    const res = await fetchWithTimeout(`${issuer}/.well-known/openid-configuration`, {
      headers: { Accept: 'application/json', 'User-Agent': 'PyIntel-Vitalis/1.0' },
    });
    if (res.ok) {
      const doc = (await res.json()) as Record<string, unknown>;
      const pick = (v: unknown, fb: string) => {
        if (typeof v !== 'string') return fb;
        try {
          const u = new URL(v);
          return u.protocol === 'https:' && u.origin === issuer ? u.toString() : fb;
        } catch {
          return fb;
        }
      };
      const endpoints: OidcEndpoints = {
        authorizationEndpoint: pick(doc.authorization_endpoint, defaults.authorizationEndpoint),
        tokenEndpoint: pick(doc.token_endpoint, defaults.tokenEndpoint),
        userinfoEndpoint: pick(doc.userinfo_endpoint, defaults.userinfoEndpoint),
      };
      oidcCache.set(issuer, { endpoints, expiresAt: Date.now() + OIDC_CACHE_TTL_MS });
      return endpoints;
    }
  } catch {
    // Use Casdoor defaults
  }
  return defaults;
}

function extractIdentity(payload: Record<string, unknown>): Omit<VerifiedUser, 'authMethod'> | null {
  // Casdoor returns HTTP 200 with { status: "error", msg: "..." } on invalid auth
  if (payload.status === 'error') return null;

  const unwrapped =
    payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
      ? (payload.data as Record<string, unknown>)
      : payload.user && typeof payload.user === 'object' && !Array.isArray(payload.user)
        ? (payload.user as Record<string, unknown>)
        : payload;

  if (unwrapped.status === 'error') return null;

  const sub =
    (typeof unwrapped.sub === 'string' && unwrapped.sub.trim()) ||
    (typeof unwrapped.id === 'string' && unwrapped.id.trim()) ||
    (typeof unwrapped.name === 'string' && unwrapped.name.trim()) ||
    '';
  if (!sub) return null;
  const email = typeof unwrapped.email === 'string' && unwrapped.email.trim() ? unwrapped.email.trim() : undefined;
  const name =
    (typeof unwrapped.displayName === 'string' && unwrapped.displayName.trim()) ||
    (typeof unwrapped.name === 'string' && unwrapped.name.trim()) ||
    (typeof unwrapped.preferred_username === 'string' && unwrapped.preferred_username.trim()) ||
    undefined;
  return { sub, email, name };
}

async function verifyExternalToken(
  issuer: string,
  token: string,
  isApiKey: boolean
): Promise<VerifiedUser | null> {
  const oidc = await getOidcEndpoints(issuer);
  const candidates = [oidc.userinfoEndpoint, `${issuer}/api/get-account`, `${issuer}/api/sso/verify`];
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'PyIntel-Vitalis/1.0',
  };
  if (isApiKey) headers['X-API-Key'] = token;
  else headers.Authorization = `Bearer ${token}`;

  for (const url of candidates) {
    try {
      const res = await fetchWithTimeout(url, { method: 'GET', headers });
      if (!res.ok) continue;
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!body || body.status === 'error') continue;
      const id = extractIdentity(body);
      if (id) {
        return { ...id, authMethod: isApiKey ? 'api_key' : 'pyintel_sso' };
      }
    } catch {
      // Try next endpoint
    }
  }
  return null;
}

async function verifySsoCookie(issuer: string, cookieHeader: string | null): Promise<VerifiedUser | null> {
  if (!cookieHeader || hasSsoOptOutCookie(cookieHeader)) return null;
  try {
    const res = await fetchWithTimeout(`${issuer}/api/get-account`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Cookie: cookieHeader,
        'User-Agent': 'PyIntel-Vitalis/1.0',
      },
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || body.status === 'error') return null;
    const id = extractIdentity(body);
    return id ? { ...id, authMethod: 'pyintel_sso' } : null;
  } catch {
    return null;
  }
}

async function cleanupExpiredAuthRows(env: WorkerEnv): Promise<void> {
  const now = Date.now();
  await Promise.all([
    env.VITALIS_DB.prepare('DELETE FROM vitalis_sessions WHERE expires_at < ?').bind(now).run(),
    env.VITALIS_DB.prepare('DELETE FROM vitalis_oauth_states WHERE expires_at < ?').bind(now).run(),
    env.VITALIS_DB.prepare('DELETE FROM vitalis_oauth_codes WHERE expires_at < ?').bind(now).run(),
  ]);
}

function scheduleOpportunisticCleanup(env: WorkerEnv, ctx?: ExecutionContext): void {
  const task = cleanupExpiredAuthRows(env).catch((err) => {
    console.warn(
      JSON.stringify({
        message: 'vitalis_cleanup_warn',
        error: err instanceof Error ? err.message : String(err),
      })
    );
  });
  if (ctx) {
    ctx.waitUntil(task);
  }
}

async function mintSession(
  env: WorkerEnv,
  user: Omit<VerifiedUser, 'authMethod'>,
  ctx?: ExecutionContext
): Promise<string> {
  const token = `vsess_${randomHex(32)}`;
  const hash = await sha256Hex(token);
  const now = Date.now();
  await env.VITALIS_DB.prepare(
    'INSERT INTO vitalis_sessions (sid_hash, sub, email, name, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  )
    .bind(hash, user.sub, user.email ?? null, user.name ?? null, now + SESSION_TTL_MS, new Date(now).toISOString())
    .run();
  scheduleOpportunisticCleanup(env, ctx);
  return token;
}

async function authenticateRequest(request: Request, env: WorkerEnv, issuer: string): Promise<VerifiedUser | null> {
  const extracted = extractToken(request);
  if (!extracted) {
    const reqHost = new URL(request.url).hostname.toLowerCase();
    if (reqHost === 'pyintel.cc' || reqHost.endsWith('.pyintel.cc')) {
      return verifySsoCookie(issuer, request.headers.get('cookie'));
    }
    return null;
  }

  if (extracted.token.startsWith('vsess_')) {
    const hash = await sha256Hex(extracted.token);
    const row = await env.VITALIS_DB.prepare(
      'SELECT sub, email, name, expires_at FROM vitalis_sessions WHERE sid_hash = ?'
    )
      .bind(hash)
      .first<{ sub: string; email: string | null; name: string | null; expires_at: number }>();
    if (!row || row.expires_at < Date.now()) return null;
    return {
      sub: row.sub,
      email: row.email ?? undefined,
      name: row.name ?? undefined,
      authMethod: 'pyintel_sso',
    };
  }

  return verifyExternalToken(issuer, extracted.token, extracted.isApiKey);
}

function containsDataImage(value: string): boolean {
  return /data:image\//i.test(value);
}

function stripDataImagesRecursive(value: unknown, depth = 0): unknown {
  if (depth > MAX_SANITIZE_DEPTH) return undefined;
  if (typeof value === 'string') {
    return containsDataImage(value) ? '' : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripDataImagesRecursive(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k) || containsDataImage(k)) continue;
      if (typeof v === 'string' && containsDataImage(v)) continue;
      out[k] = stripDataImagesRecursive(v, depth + 1);
    }
    return out;
  }
  return value;
}

/**
 * Whitelists top-level profile keys and recursively strips any data:image/ strings
 * so body scan photos stay strictly on-device.
 */
function sanitizeProfileForCloud(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const src = raw as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(src)) {
    if (FORBIDDEN_KEYS.has(key) || !ALLOWED_PROFILE_KEYS.has(key)) continue;
    if (key === 'scans' && Array.isArray(value)) {
      out.scans = value.map((scan) => {
        if (!scan || typeof scan !== 'object' || Array.isArray(scan)) return scan;
        const copy = stripDataImagesRecursive(scan, 1) as Record<string, unknown>;
        delete copy.imageDataUrl;
        return copy;
      });
      continue;
    }
    if (typeof value === 'string' && containsDataImage(value)) continue;
    out[key] = stripDataImagesRecursive(value, 1);
  }
  return out;
}

async function readBinaryBodyWithLimit(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false }> {
  const contentLengthHeader = request.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return { ok: false };
    }
  }

  if (!request.body) {
    return { ok: true, bytes: new Uint8Array(0) };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      return { ok: false };
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: merged };
}

async function readBodyWithLimit(request: Request, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false }> {
  const binary = await readBinaryBodyWithLimit(request, maxBytes);
  if (!binary.ok) return { ok: false };
  return { ok: true, text: new TextDecoder('utf-8').decode(binary.bytes) };
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);
}

function safeJsString(value: string): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function parseVersionValue(raw: unknown): number | undefined | 'invalid' {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 ? raw : 'invalid';
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return 'invalid';
    const num = Number(trimmed);
    return Number.isSafeInteger(num) && num >= 0 ? num : 'invalid';
  }
  return 'invalid';
}

export default {
  async fetch(request: Request, env: WorkerEnv, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();
    const issuer = safeIssuer(env.PYINTEL_AUTH_ISSUER);
    const appOrigin = getAppOrigin(env);
    const oidcConfigured = Boolean(env.PYINTEL_CLIENT_ID?.trim() && env.PYINTEL_CLIENT_SECRET?.trim());
    const authSetupHint = oidcConfigured
      ? null
      : 'Register pyintel-vitalis in Casdoor (Redirect URI: https://vitalis.pyintel.cc/oauth/callback), then run wrangler secret put PYINTEL_CLIENT_ID and PYINTEL_CLIENT_SECRET.';

    if (
      method === 'OPTIONS' &&
      (pathname.startsWith('/api/') ||
        pathname.startsWith('/oauth/') ||
        pathname === '/mcp' ||
        pathname === '/.well-known/oauth-protected-resource')
    ) {
      return applySecurityHeaders(
        new Response(null, { status: 204, headers: corsHeadersFor(request, env) })
      );
    }

    try {
      // Rate limit sensitive auth endpoints per IP
      if (
        (method === 'POST' &&
          (pathname === '/api/auth/login' ||
            pathname === '/api/auth/token-session' ||
            pathname === '/api/auth/exchange')) ||
        (method === 'GET' && (pathname === '/api/auth/url' || pathname === '/api/auth/mobile-start'))
      ) {
        const rate = checkRateLimit(pathname, request);
        if (!rate.allowed) {
          return jsonResponse(
            request,
            env,
            { error: 'Too many requests. Please wait and try again.' },
            429,
            { 'Retry-After': String(rate.retryAfterSec) }
          );
        }
      }

      if (method === 'GET' && pathname === '/api/download/vitalis.apk') {
        if (!env.VITALIS_SCANS_BUCKET) {
          return new Response('APK storage not configured', { status: 503 });
        }
        const obj = await env.VITALIS_SCANS_BUCKET.get('releases/vitalis-1.0.0.apk');
        if (!obj) {
          return new Response('APK not found', { status: 404 });
        }
        const headers = new Headers();
        headers.set('Content-Type', 'application/vnd.android.package-archive');
        headers.set('Content-Disposition', 'attachment; filename="pyintel-vitalis-1.0.0.apk"');
        headers.set('Cache-Control', 'public, max-age=3600');
        headers.set('Content-Length', String(obj.size));
        return new Response(obj.body, { status: 200, headers });
      }

      if (method === 'GET' && pathname === '/.well-known/oauth-protected-resource') {
        return jsonResponse(
          request,
          env,
          buildProtectedResourceMetadata(appOrigin, issuer),
          200,
          { 'Cache-Control': 'public, max-age=300' }
        );
      }

      if (pathname === '/mcp') {
        const rate = checkRateLimit('/mcp', request);
        if (!rate.allowed) {
          return jsonResponse(
            request,
            env,
            { error: 'Too many requests. Please wait and try again.' },
            429,
            { 'Retry-After': String(rate.retryAfterSec) }
          );
        }

        if (method === 'DELETE') {
          return applySecurityHeaders(
            new Response(null, { status: 204, headers: corsHeadersFor(request, env) })
          );
        }

        if (method !== 'POST') {
          return jsonResponse(
            request,
            env,
            { error: 'Method not allowed. Use POST with JSON-RPC 2.0.' },
            405,
            { Allow: 'POST, DELETE, OPTIONS' }
          );
        }

        const user = await authenticateRequest(request, env, issuer);
        if (!user) {
          return jsonResponse(
            request,
            env,
            {
              jsonrpc: '2.0',
              id: null,
              error: {
                code: -32001,
                message: 'Authentication required. Provide a PyIntel Bearer token, session token, or X-API-Key.',
              },
            },
            401,
            { 'WWW-Authenticate': buildWwwAuthenticateHeader(appOrigin) }
          );
        }

        const rawBody = await readBodyWithLimit(request, MAX_MCP_BODY_BYTES);
        if (!rawBody.ok) {
          return jsonResponse(
            request,
            env,
            {
              jsonrpc: '2.0',
              id: null,
              error: { code: -32600, message: 'MCP request body too large (max 256 KB).' },
            },
            413
          );
        }

        let rpcPayload: unknown;
        try {
          rpcPayload = JSON.parse(rawBody.text);
        } catch {
          return jsonResponse(
            request,
            env,
            {
              jsonrpc: '2.0',
              id: null,
              error: { code: -32700, message: 'Parse error: invalid JSON.' },
            },
            400
          );
        }

        const canWrite =
          user.authMethod === 'pyintel_sso' ||
          (user.authMethod === 'api_key' && env.MCP_ALLOW_API_KEY_WRITE === 'true');

        const outcome = await handleMcpJsonRpcPayload(rpcPayload, {
          user,
          appOrigin,
          issuer,
          canWrite,
          loadProfile: async () => {
            const row = await env.VITALIS_DB.prepare(
              'SELECT profile_json, updated_at, version FROM vitalis_profiles WHERE sub = ?'
            )
              .bind(user.sub)
              .first<{ profile_json: string; updated_at: string; version: number }>();
            if (!row) {
              return { profile: null, updatedAt: null, version: null };
            }
            return {
              profile: JSON.parse(row.profile_json) as Record<string, unknown>,
              updatedAt: row.updated_at,
              version: typeof row.version === 'number' ? row.version : 1,
            };
          },
          saveProfile: canWrite
            ? async (nextProfile, expectedVersion) => {
                const sanitized = sanitizeProfileForCloud(nextProfile);
                const serialized = JSON.stringify(sanitized);
                if (containsDataImage(serialized)) {
                  return { ok: false, error: 'Image data URLs are not allowed in cloud sync.' };
                }
                if (new TextEncoder().encode(serialized).byteLength > MAX_PROFILE_BYTES) {
                  return { ok: false, error: 'Profile payload too large (max 512 KB).' };
                }
                const nowIso = new Date().toISOString();
                if (expectedVersion === null) {
                  const inserted = await env.VITALIS_DB.prepare(
                    `INSERT INTO vitalis_profiles (sub, profile_json, updated_at, version)
                     VALUES (?, ?, ?, 1)
                     ON CONFLICT(sub) DO NOTHING`
                  )
                    .bind(user.sub, serialized, nowIso)
                    .run();
                  if ((inserted.meta?.changes ?? 0) === 0) {
                    return { ok: false, conflict: true, error: 'Profile version conflict. Please retry.' };
                  }
                  return { ok: true, updatedAt: nowIso, version: 1 };
                }
                const updated = await env.VITALIS_DB.prepare(
                  `UPDATE vitalis_profiles
                   SET profile_json = ?, updated_at = ?, version = version + 1
                   WHERE sub = ? AND version = ?`
                )
                  .bind(serialized, nowIso, user.sub, expectedVersion)
                  .run();
                if ((updated.meta?.changes ?? 0) === 0) {
                  return { ok: false, conflict: true, error: 'Profile version conflict. Please retry.' };
                }
                return { ok: true, updatedAt: nowIso, version: expectedVersion + 1 };
              }
            : undefined,
        });

        if (outcome.status === 202 || outcome.body === null) {
          return applySecurityHeaders(
            new Response(null, { status: 202, headers: corsHeadersFor(request, env) })
          );
        }

        return jsonResponse(request, env, outcome.body, outcome.status);
      }

      if (method === 'GET' && pathname === '/api/health') {
        return jsonResponse(request, env, {
          ok: true,
          service: 'pyintel-vitalis',
          issuer,
          oidcConfigured,
          authSetupHint,
          timestamp: new Date().toISOString(),
        });
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const user = await authenticateRequest(request, env, issuer);
        return jsonResponse(request, env, {
          authenticated: Boolean(user),
          user,
          issuer,
          oidcConfigured,
          authSetupHint,
        });
      }

      if (method === 'POST' && pathname === '/api/auth/token-session') {
        const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
        const rawToken = typeof body?.token === 'string' ? body.token.trim() : '';
        if (!rawToken) return jsonResponse(request, env, { error: 'Token or API key is required.' }, 400);

        const isApiKey = rawToken.startsWith('pyk_live_');
        const verified = await verifyExternalToken(issuer, rawToken, isApiKey);
        if (!verified) {
          return jsonResponse(request, env, { error: 'Could not verify token with auth.pyintel.cc.' }, 401);
        }
        const sessionToken = await mintSession(env, verified, ctx);
        return jsonResponse(
          request,
          env,
          { ok: true, sessionToken, user: verified },
          200,
          { 'Set-Cookie': clearSsoOptOutCookieHeader() }
        );
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = (await request.json().catch(() => null)) as {
          username?: unknown;
          password?: unknown;
          totp?: unknown;
        } | null;
        const username = typeof body?.username === 'string' ? body.username.trim() : '';
        const password = typeof body?.password === 'string' ? body.password : '';
        const totp = typeof body?.totp === 'string' ? body.totp.trim() : '';
        if (!username || !password) {
          return jsonResponse(request, env, { error: 'Username and password are required.' }, 400);
        }

        // Path A: Casdoor OIDC Password Grant (when PYINTEL_CLIENT_ID + PYINTEL_CLIENT_SECRET secrets are set)
        if (oidcConfigured) {
          const oidc = await getOidcEndpoints(issuer);
          const params = new URLSearchParams({
            grant_type: 'password',
            client_id: env.PYINTEL_CLIENT_ID!.trim(),
            client_secret: env.PYINTEL_CLIENT_SECRET!.trim(),
            username,
            password,
            scope: 'openid profile email',
          });
          if (totp) params.set('totp', totp);

          const tokenRes = await fetchWithTimeout(oidc.tokenEndpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
            body: params,
          });
          const tokenJson = (await tokenRes.json().catch(() => ({}))) as Record<string, unknown>;
          const accessToken = typeof tokenJson.access_token === 'string' ? tokenJson.access_token : '';
          if (!tokenRes.ok || !accessToken || tokenJson.status === 'error') {
            const msg =
              (typeof tokenJson.error_description === 'string' && tokenJson.error_description) ||
              (typeof tokenJson.msg === 'string' && tokenJson.msg) ||
              (typeof tokenJson.error === 'string' && tokenJson.error) ||
              'Invalid credentials on auth.pyintel.cc.';
            return jsonResponse(request, env, { error: msg }, 401);
          }

          const verified = await verifyExternalToken(issuer, accessToken, false);
          if (!verified) {
            return jsonResponse(
              request,
              env,
              { error: 'Unable to verify user identity with auth.pyintel.cc.' },
              401
            );
          }
          const sessionToken = await mintSession(env, verified, ctx);
          return jsonResponse(
            request,
            env,
            { ok: true, sessionToken, user: verified },
            200,
            { 'Set-Cookie': clearSsoOptOutCookieHeader() }
          );
        }

        // Path B: Casdoor direct token login fallback before OIDC client secrets are set
        try {
          const directPayload: Record<string, unknown> = {
            type: 'token',
            organization: env.PYINTEL_CASDOOR_ORG?.trim() || 'built-in',
            application: env.PYINTEL_CASDOOR_APP?.trim() || 'app-built-in',
            username,
            password,
            signinMethod: 'Password',
          };
          if (totp) directPayload.totp = totp;

          const directRes = await fetchWithTimeout(`${issuer}/api/login?type=token`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify(directPayload),
          });
          const directJson = (await directRes.json().catch(() => ({}))) as Record<string, unknown>;
          const directToken =
            (directJson.status === 'ok' && typeof directJson.data === 'string' && directJson.data) || '';
          if (directRes.ok && directToken) {
            const verified = await verifyExternalToken(issuer, directToken, false);
            if (!verified) {
              return jsonResponse(
                request,
                env,
                { error: 'Unable to verify user identity with auth.pyintel.cc.' },
                401
              );
            }
            const sessionToken = await mintSession(env, verified, ctx);
            return jsonResponse(
              request,
              env,
              { ok: true, sessionToken, user: verified },
              200,
              { 'Set-Cookie': clearSsoOptOutCookieHeader() }
            );
          }
          const msg =
            (typeof directJson.msg === 'string' && directJson.msg) ||
            authSetupHint ||
            'Password sign-in requires Casdoor OIDC secrets on pyintel-vitalis.';
          return jsonResponse(request, env, { error: msg }, directJson.code === 'user-not-found' ? 401 : 503);
        } catch {
          return jsonResponse(
            request,
            env,
            { error: authSetupHint || 'Unable to reach auth.pyintel.cc.' },
            503
          );
        }
      }

      if (method === 'GET' && (pathname === '/api/auth/url' || pathname === '/api/auth/mobile-start')) {
        if (!oidcConfigured) {
          if (pathname === '/api/auth/mobile-start') {
            return redirectResponse('vitalis://oauth/callback?error=oidc_not_configured', 302);
          }
          return jsonResponse(
            request,
            env,
            { error: 'OIDC client secrets are not yet configured on pyintel-vitalis Worker.' },
            503
          );
        }
        const isMobileStart = pathname === '/api/auth/mobile-start';
        const platform = isMobileStart || url.searchParams.get('platform') === 'android' ? 'android' : 'web';
        const oidc = await getOidcEndpoints(issuer);
        const redirectUri = env.PYINTEL_REDIRECT_URI?.trim() || `${appOrigin}/oauth/callback`;
        const state = randomBase64Url(24);
        const verifier = randomBase64Url(32);
        const challenge = await sha256Base64Url(verifier);
        await env.VITALIS_DB.prepare(
          'INSERT INTO vitalis_oauth_states (state_hash, code_verifier, return_to, expires_at) VALUES (?, ?, ?, ?)'
        )
          .bind(await sha256Hex(state), verifier, platform, Date.now() + OAUTH_TTL_MS)
          .run();
        scheduleOpportunisticCleanup(env, ctx);

        const authUrl = new URL(oidc.authorizationEndpoint);
        authUrl.searchParams.set('response_type', 'code');
        authUrl.searchParams.set('client_id', env.PYINTEL_CLIENT_ID!.trim());
        authUrl.searchParams.set('redirect_uri', redirectUri);
        authUrl.searchParams.set('scope', 'openid profile email');
        authUrl.searchParams.set('state', state);
        authUrl.searchParams.set('code_challenge', challenge);
        authUrl.searchParams.set('code_challenge_method', 'S256');
        if (isMobileStart) {
          return redirectResponse(authUrl.toString(), 302);
        }
        return jsonResponse(request, env, { url: authUrl.toString(), redirectUri });
      }

      if (method === 'GET' && pathname === '/oauth/callback') {
        const code = url.searchParams.get('code') || '';
        const state = url.searchParams.get('state') || '';
        const oauthErr = url.searchParams.get('error') || '';
        if (oauthErr) {
          if (state) {
            const errStateHash = await sha256Hex(state);
            const errStored = await env.VITALIS_DB.prepare(
              'SELECT return_to FROM vitalis_oauth_states WHERE state_hash = ?'
            )
              .bind(errStateHash)
              .first<{ return_to: string }>();
            await env.VITALIS_DB.prepare('DELETE FROM vitalis_oauth_states WHERE state_hash = ?')
              .bind(errStateHash)
              .run();
            if (errStored?.return_to === 'android') {
              return redirectResponse(
                `vitalis://oauth/callback?error=${encodeURIComponent(oauthErr)}`,
                302
              );
            }
          }
          const errHtml = `<!doctype html><html><body><script>
            if (window.opener) {
              window.opener.postMessage({ type: 'OAUTH_AUTH_ERROR', error: ${safeJsString(oauthErr)} }, ${safeJsString(appOrigin)});
              window.close();
            } else {
              window.location.replace(${safeJsString(`/?oauth_error=${encodeURIComponent(oauthErr)}`)});
            }
          </script>Sign-in error: ${escapeHtml(oauthErr)}</body></html>`;
          return htmlResponse(errHtml, 400);
        }
        if (!code || !state || !oidcConfigured) {
          return applySecurityHeaders(new Response('Missing OAuth parameters.', { status: 400 }));
        }
        const stateHash = await sha256Hex(state);
        const stored = await env.VITALIS_DB.prepare(
          'SELECT code_verifier, return_to, expires_at FROM vitalis_oauth_states WHERE state_hash = ?'
        )
          .bind(stateHash)
          .first<{ code_verifier: string; return_to: string; expires_at: number }>();
        await env.VITALIS_DB.prepare('DELETE FROM vitalis_oauth_states WHERE state_hash = ?').bind(stateHash).run();
        if (!stored || stored.expires_at < Date.now()) {
          return applySecurityHeaders(new Response('OAuth state expired or invalid.', { status: 400 }));
        }

        const oidc = await getOidcEndpoints(issuer);
        const redirectUri = env.PYINTEL_REDIRECT_URI?.trim() || `${appOrigin}/oauth/callback`;
        const tokenRes = await fetchWithTimeout(oidc.tokenEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
            client_id: env.PYINTEL_CLIENT_ID!.trim(),
            client_secret: env.PYINTEL_CLIENT_SECRET!.trim(),
            code_verifier: stored.code_verifier,
          }),
        });
        const tokenJson = (await tokenRes.json().catch(() => ({}))) as Record<string, unknown>;
        const accessToken = typeof tokenJson.access_token === 'string' ? tokenJson.access_token : '';
        if (!tokenRes.ok || !accessToken) {
          if (stored.return_to === 'android') {
            return redirectResponse('vitalis://oauth/callback?error=token_exchange_failed', 302);
          }
          return applySecurityHeaders(new Response('OAuth token exchange failed.', { status: 401 }));
        }

        const verified = await verifyExternalToken(issuer, accessToken, false);
        if (!verified) {
          if (stored.return_to === 'android') {
            return redirectResponse('vitalis://oauth/callback?error=identity_verification_failed', 302);
          }
          return applySecurityHeaders(new Response('Unable to verify PyIntel identity.', { status: 401 }));
        }

        const sessionToken = await mintSession(env, verified, ctx);
        const exchangeCode = randomBase64Url(24);
        await env.VITALIS_DB.prepare(
          'INSERT INTO vitalis_oauth_codes (code_hash, session_token, user_json, expires_at) VALUES (?, ?, ?, ?)'
        )
          .bind(await sha256Hex(exchangeCode), sessionToken, JSON.stringify(verified), Date.now() + 2 * 60 * 1000)
          .run();
        scheduleOpportunisticCleanup(env, ctx);

        if (stored.return_to === 'android') {
          return redirectResponse(`vitalis://oauth/callback?code=${encodeURIComponent(exchangeCode)}`, 302);
        }

        const html = `<!doctype html><html><body><script>
          if (window.opener) {
            window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS', exchangeCode: ${safeJsString(exchangeCode)} }, ${safeJsString(appOrigin)});
            window.close();
          } else {
            window.location.replace(${safeJsString(`/?oauth_code=${encodeURIComponent(exchangeCode)}`)});
          }
        </script>Signed in! You may close this window.</body></html>`;
        return htmlResponse(html, 200, { 'Set-Cookie': clearSsoOptOutCookieHeader() });
      }

      if (method === 'POST' && pathname === '/api/auth/exchange') {
        const body = (await request.json().catch(() => null)) as { exchangeCode?: unknown } | null;
        const code = typeof body?.exchangeCode === 'string' ? body.exchangeCode.trim() : '';
        if (!code) return jsonResponse(request, env, { error: 'Missing exchangeCode.' }, 400);
        const codeHash = await sha256Hex(code);
        const row = await env.VITALIS_DB.prepare(
          'SELECT session_token, user_json, expires_at FROM vitalis_oauth_codes WHERE code_hash = ?'
        )
          .bind(codeHash)
          .first<{ session_token: string; user_json: string; expires_at: number }>();
        await env.VITALIS_DB.prepare('DELETE FROM vitalis_oauth_codes WHERE code_hash = ?').bind(codeHash).run();
        if (!row || row.expires_at < Date.now()) {
          return jsonResponse(request, env, { error: 'Exchange code expired or invalid.' }, 401);
        }
        return jsonResponse(
          request,
          env,
          {
            ok: true,
            sessionToken: row.session_token,
            user: JSON.parse(row.user_json),
          },
          200,
          { 'Set-Cookie': clearSsoOptOutCookieHeader() }
        );
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const extracted = extractToken(request);
        if (!extracted && request.headers.get('cookie') && !passesCsrfCheck(request, env)) {
          return jsonResponse(request, env, { error: 'CSRF check failed.' }, 403);
        }
        if (extracted?.token.startsWith('vsess_')) {
          await env.VITALIS_DB.prepare('DELETE FROM vitalis_sessions WHERE sid_hash = ?')
            .bind(await sha256Hex(extracted.token))
            .run();
        }
        return jsonResponse(
          request,
          env,
          { ok: true },
          200,
          { 'Set-Cookie': setSsoOptOutCookieHeader() }
        );
      }

      if (pathname === '/api/profile' && (method === 'GET' || method === 'PUT')) {
        const extracted = extractToken(request);
        if (method === 'PUT' && !extracted && request.headers.get('cookie') && !passesCsrfCheck(request, env)) {
          return jsonResponse(request, env, { error: 'CSRF check failed.' }, 403);
        }

        const user = await authenticateRequest(request, env, issuer);
        if (!user) return jsonResponse(request, env, { error: 'Authentication required.' }, 401);

        if (method === 'GET') {
          const row = await env.VITALIS_DB.prepare(
            'SELECT profile_json, updated_at, version FROM vitalis_profiles WHERE sub = ?'
          )
            .bind(user.sub)
            .first<{ profile_json: string; updated_at: string; version: number }>();
          if (!row) {
            return jsonResponse(request, env, {
              exists: false,
              profile: null,
              updatedAt: null,
              version: null,
            });
          }
          return jsonResponse(request, env, {
            exists: true,
            profile: JSON.parse(row.profile_json),
            updatedAt: row.updated_at,
            version: typeof row.version === 'number' ? row.version : 1,
          });
        }

        // Enforce 512 KiB raw payload cap
        const rawBody = await readBodyWithLimit(request, MAX_PROFILE_BYTES);
        if (!rawBody.ok) {
          return jsonResponse(request, env, { error: 'Payload too large (max 512 KB).' }, 413);
        }

        let parsed: unknown;
        try {
          parsed = JSON.parse(rawBody.text);
        } catch {
          return jsonResponse(request, env, { error: 'Invalid profile JSON.' }, 400);
        }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return jsonResponse(request, env, { error: 'Invalid profile JSON.' }, 400);
        }

        const bodyObj = parsed as Record<string, unknown>;
        const isWrapper =
          'profile' in bodyObj &&
          bodyObj.profile !== null &&
          typeof bodyObj.profile === 'object' &&
          !Array.isArray(bodyObj.profile);

        const rawProfile = isWrapper ? bodyObj.profile : bodyObj;
        const headerBaseVersion = parseVersionValue(request.headers.get('x-base-version'));
        const bodyBaseVersion = isWrapper ? parseVersionValue(bodyObj.baseVersion) : undefined;
        if (headerBaseVersion === 'invalid' || bodyBaseVersion === 'invalid') {
          return jsonResponse(request, env, { error: 'Invalid baseVersion.' }, 400);
        }
        const baseVersion = bodyBaseVersion ?? headerBaseVersion;

        const sanitized = sanitizeProfileForCloud(rawProfile);
        const serialized = JSON.stringify(sanitized);
        if (containsDataImage(serialized)) {
          return jsonResponse(request, env, { error: 'Image data URLs are not allowed in cloud sync.' }, 400);
        }

        const nowIso = new Date().toISOString();

        const buildConflict = (row: { profile_json: string; updated_at: string; version: number } | null) =>
          jsonResponse(
            request,
            env,
            {
              error: 'Profile version conflict',
              version: row ? (typeof row.version === 'number' ? row.version : 1) : 0,
              profile: row ? JSON.parse(row.profile_json) : null,
              updatedAt: row ? row.updated_at : null,
            },
            409
          );

        if (baseVersion !== undefined) {
          const existing = await env.VITALIS_DB.prepare(
            'SELECT profile_json, updated_at, version FROM vitalis_profiles WHERE sub = ?'
          )
            .bind(user.sub)
            .first<{ profile_json: string; updated_at: string; version: number }>();

          if (!existing) {
            if (baseVersion > 0) {
              return buildConflict(null);
            }
            const inserted = await env.VITALIS_DB.prepare(
              `INSERT INTO vitalis_profiles (sub, profile_json, updated_at, version)
               VALUES (?, ?, ?, 1)
               ON CONFLICT(sub) DO NOTHING`
            )
              .bind(user.sub, serialized, nowIso)
              .run();
            if ((inserted.meta?.changes ?? 0) === 0) {
              const latest = await env.VITALIS_DB.prepare(
                'SELECT profile_json, updated_at, version FROM vitalis_profiles WHERE sub = ?'
              )
                .bind(user.sub)
                .first<{ profile_json: string; updated_at: string; version: number }>();
              return buildConflict(latest);
            }
            return jsonResponse(request, env, { ok: true, updatedAt: nowIso, version: 1 });
          }

          const currentVersion = typeof existing.version === 'number' ? existing.version : 1;
          if (currentVersion !== baseVersion) {
            return buildConflict(existing);
          }

          const updated = await env.VITALIS_DB.prepare(
            `UPDATE vitalis_profiles
             SET profile_json = ?, updated_at = ?, version = version + 1
             WHERE sub = ? AND version = ?`
          )
            .bind(serialized, nowIso, user.sub, currentVersion)
            .run();
          if ((updated.meta?.changes ?? 0) === 0) {
            const latest = await env.VITALIS_DB.prepare(
              'SELECT profile_json, updated_at, version FROM vitalis_profiles WHERE sub = ?'
            )
              .bind(user.sub)
              .first<{ profile_json: string; updated_at: string; version: number }>();
            return buildConflict(latest);
          }
          return jsonResponse(request, env, { ok: true, updatedAt: nowIso, version: currentVersion + 1 });
        }

        // Backward-compatible upsert when no baseVersion is provided
        const upserted = await env.VITALIS_DB.prepare(
          `INSERT INTO vitalis_profiles (sub, profile_json, updated_at, version)
           VALUES (?, ?, ?, 1)
           ON CONFLICT(sub) DO UPDATE SET
             profile_json = excluded.profile_json,
             updated_at = excluded.updated_at,
             version = vitalis_profiles.version + 1
           RETURNING version`
        )
          .bind(user.sub, serialized, nowIso)
          .first<{ version: number }>();

        const nextVersion = typeof upserted?.version === 'number' ? upserted.version : 1;
        return jsonResponse(request, env, { ok: true, updatedAt: nowIso, version: nextVersion });
      }

      if (method === 'GET' && pathname === '/api/scans/status') {
        const rate = checkRateLimit('/api/scans/status', request);
        if (!rate.allowed) {
          return jsonResponse(
            request,
            env,
            { error: 'Too many requests. Please wait and try again.' },
            429,
            { 'Retry-After': String(rate.retryAfterSec) }
          );
        }

        const user = await authenticateRequest(request, env, issuer);
        if (!user) return jsonResponse(request, env, { error: 'Authentication required.' }, 401);

        return jsonResponse(
          request,
          env,
          {
            ok: true,
            enabled: Boolean(env.VITALIS_SCANS_BUCKET),
            provider: 'cloudflare_r2',
            modes: ['local_only', 'private_r2', 'e2ee_r2'],
          },
          200,
          { 'Cache-Control': 'private, no-store' }
        );
      }

      const scanImageMatch = SCAN_IMAGE_ROUTE_RE.exec(pathname);
      if (scanImageMatch && (method === 'PUT' || method === 'GET' || method === 'DELETE')) {
        const rate = checkRateLimit('/api/scans/:id/image', request);
        if (!rate.allowed) {
          return jsonResponse(
            request,
            env,
            { error: 'Too many requests. Please wait and try again.' },
            429,
            { 'Retry-After': String(rate.retryAfterSec) }
          );
        }

        const extracted = extractToken(request);
        if (
          (method === 'PUT' || method === 'DELETE') &&
          !extracted &&
          request.headers.get('cookie') &&
          !passesCsrfCheck(request, env)
        ) {
          return jsonResponse(request, env, { error: 'CSRF check failed.' }, 403);
        }

        const user = await authenticateRequest(request, env, issuer);
        if (!user) return jsonResponse(request, env, { error: 'Authentication required.' }, 401);

        if (!env.VITALIS_SCANS_BUCKET) {
          return jsonResponse(
            request,
            env,
            {
              error:
                'Cloud scan storage (R2) is not enabled yet. Enable R2 in Cloudflare Dashboard and bind vitalis-scans.',
            },
            503,
            { 'Cache-Control': 'private, no-store' }
          );
        }

        let scanId = '';
        try {
          scanId = decodeURIComponent(scanImageMatch[1]);
        } catch {
          return jsonResponse(request, env, { error: 'Invalid scan ID.' }, 400);
        }
        if (!SCAN_ID_RE.test(scanId)) {
          return jsonResponse(request, env, { error: 'Invalid scan ID.' }, 400);
        }

        const objectKey = `scans/${await sha256Hex(user.sub)}/${scanId}`;

        if (method === 'PUT') {
          const e2eeHeader = request.headers.get('x-vitalis-e2ee')?.trim();
          if (e2eeHeader !== undefined && e2eeHeader !== '' && e2eeHeader !== '0' && e2eeHeader !== '1') {
            return jsonResponse(request, env, { error: 'Invalid X-Vitalis-E2EE header (expected 0 or 1).' }, 400);
          }
          const encryptedFlag = e2eeHeader === '1' ? '1' : '0';

          const cutoutHeader = request.headers.get('x-vitalis-cutout')?.trim();
          if (cutoutHeader !== undefined && cutoutHeader !== '' && cutoutHeader !== '0' && cutoutHeader !== '1') {
            return jsonResponse(request, env, { error: 'Invalid X-Vitalis-Cutout header (expected 0 or 1).' }, 400);
          }
          const cutoutFlag = cutoutHeader === '1' ? '1' : '0';

          const rawMime = (request.headers.get('x-vitalis-mime')?.trim().toLowerCase() || 'image/webp');
          if (!ALLOWED_SCAN_MIMES.has(rawMime)) {
            return jsonResponse(
              request,
              env,
              { error: 'Invalid X-Vitalis-Mime header (expected image/webp, image/png, or image/jpeg).' },
              400
            );
          }

          const rawBody = await readBinaryBodyWithLimit(request, MAX_SCAN_IMAGE_BYTES);
          if (!rawBody.ok) {
            return jsonResponse(request, env, { error: 'Scan image too large (max 2 MB).' }, 413);
          }
          if (rawBody.bytes.byteLength === 0) {
            return jsonResponse(request, env, { error: 'Scan image body is empty.' }, 400);
          }

          const contentType = encryptedFlag === '1' ? 'application/octet-stream' : rawMime;
          const updatedAt = new Date().toISOString();

          await env.VITALIS_SCANS_BUCKET.put(objectKey, rawBody.bytes, {
            httpMetadata: { contentType },
            customMetadata: {
              encrypted: encryptedFlag,
              origMime: rawMime,
              cutout: cutoutFlag,
              updatedAt,
            },
          });

          return jsonResponse(
            request,
            env,
            {
              ok: true,
              id: scanId,
              size: rawBody.bytes.byteLength,
              encrypted: encryptedFlag === '1',
              updatedAt,
            },
            200,
            { 'Cache-Control': 'private, no-store' }
          );
        }

        if (method === 'GET') {
          const obj = await env.VITALIS_SCANS_BUCKET.get(objectKey);
          if (!obj) {
            return jsonResponse(
              request,
              env,
              { error: 'Scan image not found.' },
              404,
              { 'Cache-Control': 'private, no-store' }
            );
          }

          const encryptedFlag = obj.customMetadata?.encrypted === '1' ? '1' : '0';
          const storedMime = obj.customMetadata?.origMime?.toLowerCase() || '';
          const origMime = ALLOWED_SCAN_MIMES.has(storedMime) ? storedMime : 'image/webp';
          const cutoutFlag = obj.customMetadata?.cutout === '1' ? '1' : '0';
          const contentType =
            encryptedFlag === '1'
              ? 'application/octet-stream'
              : obj.httpMetadata?.contentType || origMime;

          return applySecurityHeaders(
            new Response(obj.body, {
              status: 200,
              headers: {
                ...corsHeadersFor(request, env),
                'Content-Type': contentType,
                'X-Vitalis-E2EE': encryptedFlag,
                'X-Vitalis-Mime': origMime,
                'X-Vitalis-Cutout': cutoutFlag,
                'Cache-Control': 'private, no-store',
                'X-Content-Type-Options': 'nosniff',
              },
            })
          );
        }

        // DELETE is idempotent
        await env.VITALIS_SCANS_BUCKET.delete(objectKey);
        return jsonResponse(
          request,
          env,
          { ok: true, id: scanId },
          200,
          { 'Cache-Control': 'private, no-store' }
        );
      }

      if (pathname.startsWith('/api/')) {
        return jsonResponse(request, env, { error: 'Not found' }, 404);
      }

      const assetRes = await env.ASSETS.fetch(request);
      return applySecurityHeaders(assetRes);
    } catch (error) {
      console.error(
        JSON.stringify({
          message: 'vitalis_worker_error',
          path: pathname,
          method,
          error: error instanceof Error ? error.message : String(error),
        })
      );
      return jsonResponse(request, env, { error: 'Internal server error' }, 500);
    }
  },

  async scheduled(_controller: ScheduledController, env: WorkerEnv, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      cleanupExpiredAuthRows(env).catch((err) => {
        console.error(
          JSON.stringify({
            message: 'vitalis_scheduled_cleanup_error',
            error: err instanceof Error ? err.message : String(err),
          })
        );
      })
    );
  },
} satisfies ExportedHandler<WorkerEnv>;
