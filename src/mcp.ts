export interface McpUser {
  sub: string;
  email?: string;
  name?: string;
  authMethod: 'pyintel_sso' | 'api_key';
}

export interface McpProfileRow {
  profile: Record<string, unknown> | null;
  updatedAt: string | null;
  version: number | null;
}

export interface McpContext {
  user: McpUser;
  appOrigin: string;
  issuer: string;
  loadProfile: () => Promise<McpProfileRow>;
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties?: boolean;
  };
  annotations: {
    title: string;
    readOnlyHint: boolean;
    destructiveHint: boolean;
    idempotentHint: boolean;
    openWorldHint: boolean;
  };
}

export interface McpResourceDefinition {
  uri: string;
  name: string;
  description: string;
  mimeType: string;
}

export interface McpPromptDefinition {
  name: string;
  description: string;
  arguments?: Array<{
    name: string;
    description: string;
    required?: boolean;
  }>;
}

interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export const MCP_SERVER_NAME = 'pyintel-vitalis-mcp';
export const MCP_SERVER_VERSION = '1.0.0';
export const MCP_SUPPORTED_PROTOCOL_VERSIONS = ['2025-03-26', '2024-11-05'] as const;
export const DEFAULT_MCP_PROTOCOL_VERSION = '2025-03-26';

const SENSITIVE_KEYS = new Set(['privacyPinHash', 'imageDataUrl', 'deletedIds', '__proto__', 'constructor', 'prototype']);
const BODY_ZONES = new Set(['head', 'chest', 'core', 'arms', 'legs']);
const LAB_CATEGORIES = new Set(['metabolic', 'lipids', 'cbc', 'vitamins_iron', 'thyroid', 'other']);
const LAB_FLAGS = new Set(['normal', 'low', 'high', 'unknown']);
const DEFAULT_LIMIT = 25;
const MAX_LIMIT = 200;

export const MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'vitalis_get_overview',
    description:
      'Get a compact summary of the authorized user’s Vitalis health profile, including latest body measurement, BMI, targets, counts of logged records, and sync metadata.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Vitalis Overview',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_measurements',
    description:
      'Fetch body measurements (weight, height, BMI, resting heart rate, waist, body fat %, notes), ordered newest first.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Maximum records to return (default 25).' },
        since: { type: 'string', description: 'Optional ISO date filter YYYY-MM-DD (inclusive).' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Body Measurements',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_regional_biometrics',
    description:
      'Fetch current regional biometrics (head/recovery, chest/cardio, core/metabolic, arms, legs) and optionally historical regional entries.',
    inputSchema: {
      type: 'object',
      properties: {
        includeHistory: { type: 'boolean', description: 'Include regionalHistory entries (default false).' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Maximum history entries if includeHistory is true (default 25).' },
        since: { type: 'string', description: 'Optional ISO date filter YYYY-MM-DD for history entries.' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Regional Biometrics',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_workouts',
    description:
      'Fetch workout set logs with optional filtering by anatomical zone and date, plus total volume summary.',
    inputSchema: {
      type: 'object',
      properties: {
        zone: { type: 'string', enum: ['head', 'chest', 'core', 'arms', 'legs'], description: 'Optional body zone filter.' },
        since: { type: 'string', description: 'Optional ISO date filter YYYY-MM-DD (inclusive).' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Maximum workout entries to return (default 25).' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Workouts',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_nutrition',
    description:
      'Fetch nutrition targets/config and food log entries with optional filtering by exact date, start date, or meal slot, plus macro totals.',
    inputSchema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Optional exact date YYYY-MM-DD.' },
        since: { type: 'string', description: 'Optional start date YYYY-MM-DD (inclusive).' },
        meal: { type: 'string', description: 'Optional case-insensitive meal slot filter (e.g. breakfast, lunch).' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Maximum food entries to return (default 25).' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Nutrition Logs & Targets',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_labs',
    description:
      'Fetch lab reports and individual biomarker results with optional filtering by category, clinical flag (low/high/normal/unknown), and date.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          enum: ['metabolic', 'lipids', 'cbc', 'vitamins_iron', 'thyroid', 'other'],
          description: 'Optional lab panel category filter.',
        },
        flag: {
          type: 'string',
          enum: ['normal', 'low', 'high', 'unknown'],
          description: 'Optional marker flag filter (e.g. high or low for out-of-range markers).',
        },
        since: { type: 'string', description: 'Optional ISO date filter YYYY-MM-DD (inclusive).' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Maximum reports/markers to return (default 25).' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Lab Reports & Biomarkers',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_goals_and_habits',
    description: 'Fetch active goal milestones and recent daily habit check-in logs.',
    inputSchema: {
      type: 'object',
      properties: {
        since: { type: 'string', description: 'Optional ISO date filter YYYY-MM-DD for habit logs.' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Maximum habit days to return (default 25).' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Goals & Habits',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_scan_metadata',
    description:
      'Fetch body scan metadata (angle, date, derived measurements, cloud storage flags). Never returns raw scan images or encrypted image blobs.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: MAX_LIMIT, description: 'Maximum scan records to return (default 25).' },
      },
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Body Scan Metadata',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
  {
    name: 'vitalis_get_profile',
    description:
      'Fetch the complete sanitized Vitalis profile for the authorized user. Strips privacyPinHash, deletedIds, and any raw image data URLs.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
    annotations: {
      title: 'Get Sanitized Vitalis Profile',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
  },
];

export const MCP_RESOURCES: McpResourceDefinition[] = [
  {
    uri: 'vitalis://profile/overview',
    name: 'Vitalis Overview',
    description: 'Summary snapshot of the authorized user’s Vitalis health profile.',
    mimeType: 'application/json',
  },
  {
    uri: 'vitalis://profile/measurements',
    name: 'Body Measurements',
    description: 'Recent body measurements (weight, height, BMI, HR, waist, body fat).',
    mimeType: 'application/json',
  },
  {
    uri: 'vitalis://profile/regional',
    name: 'Regional Biometrics',
    description: 'Current regional biometrics across head, chest, core, arms, and legs.',
    mimeType: 'application/json',
  },
  {
    uri: 'vitalis://profile/workouts',
    name: 'Workouts',
    description: 'Logged workout sets with volume summary.',
    mimeType: 'application/json',
  },
  {
    uri: 'vitalis://profile/nutrition',
    name: 'Nutrition',
    description: 'Nutrition configuration targets and food log entries.',
    mimeType: 'application/json',
  },
  {
    uri: 'vitalis://profile/labs',
    name: 'Lab Reports',
    description: 'Imported lab reports and biomarker flags.',
    mimeType: 'application/json',
  },
  {
    uri: 'vitalis://profile/goals',
    name: 'Goals & Habits',
    description: 'Goal milestones and recent daily habit logs.',
    mimeType: 'application/json',
  },
  {
    uri: 'vitalis://profile/scans',
    name: 'Scan Metadata',
    description: 'Metadata for body scans (never includes raw photos).',
    mimeType: 'application/json',
  },
];

export const MCP_PROMPTS: McpPromptDefinition[] = [
  {
    name: 'health-briefing',
    description: 'Build a structured, read-only health briefing prompt using the user’s latest Vitalis data.',
    arguments: [
      {
        name: 'focus',
        description: 'Optional focus area (e.g. "weight trend", "flagged labs", "recovery", "strength").',
        required: false,
      },
    ],
  },
  {
    name: 'swarm-health-handoff',
    description:
      'Generate a scoped context handoff for delegating analysis across specialized agents or a Swarm (e.g., nutrition, workouts, labs).',
    arguments: [
      {
        name: 'goal',
        description: 'The objective the agent or swarm should collaborate on.',
        required: false,
      },
    ],
  },
];

export function buildProtectedResourceMetadata(appOrigin: string, issuer: string) {
  return {
    resource: `${appOrigin}/mcp`,
    authorization_servers: [issuer],
    scopes_supported: ['openid', 'profile', 'email'],
    bearer_methods_supported: ['header'],
    resource_documentation: `${appOrigin}/`,
  };
}

export function buildWwwAuthenticateHeader(appOrigin: string): string {
  return `Bearer realm="pyintel-vitalis", resource_metadata="${appOrigin}/.well-known/oauth-protected-resource"`;
}

export function sanitizeForMcp(value: unknown, depth = 0): unknown {
  if (depth > 20) return undefined;
  if (typeof value === 'string') {
    return /data:image\//i.test(value) ? '' : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForMcp(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k)) continue;
      if (typeof v === 'string' && /data:image\//i.test(v)) continue;
      out[k] = sanitizeForMcp(v, depth + 1);
    }
    return out;
  }
  return value;
}

function asArray<T = Record<string, unknown>>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function clampLimit(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_LIMIT;
  return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(raw)));
}

function normalizeSince(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return null;
  return trimmed.slice(0, 10);
}

function recordDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.slice(0, 10);
}

function sortNewestFirst<T extends Record<string, unknown>>(items: T[], dateKey: string): T[] {
  return [...items].sort((a, b) => {
    const da = String(a[dateKey] ?? '');
    const db = String(b[dateKey] ?? '');
    return db.localeCompare(da);
  });
}

function jsonRpcResult(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: '2.0', id, result };
}

function jsonRpcError(id: string | number | null, code: number, message: string, data?: unknown): JsonRpcResponse {
  const err: { code: number; message: string; data?: unknown } = { code, message };
  if (data !== undefined) err.data = data;
  return { jsonrpc: '2.0', id, error: err };
}

function toolSuccess(payload: unknown) {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function toolFailure(message: string) {
  return {
    isError: true,
    content: [{ type: 'text', text: message }],
  };
}

async function computeToolPayload(
  name: string,
  args: Record<string, unknown>,
  ctx: McpContext
): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const row = await ctx.loadProfile();
  const profile = asRecord(sanitizeForMcp(row.profile ?? {}));
  const limit = clampLimit(args.limit);
  const since = normalizeSince(args.since);

  switch (name) {
    case 'vitalis_get_overview': {
      const measurements = sortNewestFirst(asArray(profile.measurements), 'recordedAt');
      const workouts = asArray(profile.workouts);
      const labs = asArray(profile.labReports);
      const nutrition = asRecord(profile.nutrition);
      const foodEntries = asArray(nutrition.entries);
      const goals = asArray(profile.goals);
      const scans = asArray(profile.scans);
      const habits = asArray(profile.habits);

      const flaggedLabsCount = labs.reduce((acc, report) => {
        const markers = asArray(report.markers);
        return acc + markers.filter((m) => m.flag === 'high' || m.flag === 'low').length;
      }, 0);

      return {
        ok: true,
        data: {
          user: {
            sub: ctx.user.sub,
            name: ctx.user.name ?? null,
            email: ctx.user.email ?? null,
            authMethod: ctx.user.authMethod,
          },
          profileExists: row.profile !== null,
          updatedAt: row.updatedAt,
          version: row.version,
          settings: {
            unitSystem: profile.unitSystem ?? 'imperial',
            heightCm: profile.heightCm ?? null,
            targetWeightKg: profile.targetWeightKg ?? null,
            ageYears: profile.ageYears ?? null,
            biologicalSex: profile.biologicalSex ?? null,
            activityMultiplier: profile.activityMultiplier ?? null,
            scanStorageMode: profile.scanStorageMode ?? 'local_only',
          },
          latestMeasurement: measurements[0] ?? null,
          counts: {
            measurements: measurements.length,
            workouts: workouts.length,
            labReports: labs.length,
            flaggedLabMarkers: flaggedLabsCount,
            nutritionEntries: foodEntries.length,
            goals: goals.length,
            scans: scans.length,
            habits: habits.length,
          },
        },
      };
    }

    case 'vitalis_get_measurements': {
      let items = sortNewestFirst(asArray(profile.measurements), 'recordedAt');
      if (since) items = items.filter((m) => recordDate(m.recordedAt) >= since);
      return {
        ok: true,
        data: {
          count: items.length,
          returned: Math.min(items.length, limit),
          measurements: items.slice(0, limit),
        },
      };
    }

    case 'vitalis_get_regional_biometrics': {
      const includeHistory = args.includeHistory === true;
      let history: Record<string, unknown>[] = [];
      if (includeHistory) {
        history = sortNewestFirst(asArray(profile.regionalHistory), 'recordedAt');
        if (since) history = history.filter((h) => recordDate(h.recordedAt) >= since);
      }
      return {
        ok: true,
        data: {
          regional: asRecord(profile.regional),
          ...(includeHistory
            ? {
                historyCount: history.length,
                history: history.slice(0, limit),
              }
            : {}),
        },
      };
    }

    case 'vitalis_get_workouts': {
      const zone = typeof args.zone === 'string' && BODY_ZONES.has(args.zone) ? args.zone : null;
      let items = sortNewestFirst(asArray(profile.workouts), 'recordedAt');
      if (zone) items = items.filter((w) => w.zone === zone);
      if (since) items = items.filter((w) => recordDate(w.recordedAt) >= since);
      const sliced = items.slice(0, limit);
      const totalVolumeKg = sliced.reduce((sum, w) => {
        const wt = typeof w.weightKg === 'number' ? w.weightKg : 0;
        const reps = typeof w.reps === 'number' ? w.reps : 0;
        const sets = typeof w.sets === 'number' ? w.sets : 0;
        return sum + wt * reps * sets;
      }, 0);
      return {
        ok: true,
        data: {
          count: items.length,
          returned: sliced.length,
          totalVolumeKg: Math.round(totalVolumeKg * 100) / 100,
          workouts: sliced,
        },
      };
    }

    case 'vitalis_get_nutrition': {
      const nutrition = asRecord(profile.nutrition);
      const exactDate = normalizeSince(args.date);
      const mealFilter = typeof args.meal === 'string' && args.meal.trim() ? args.meal.trim().toLowerCase() : null;
      let entries = sortNewestFirst(asArray(nutrition.entries), 'date');
      if (exactDate) entries = entries.filter((e) => recordDate(e.date) === exactDate);
      else if (since) entries = entries.filter((e) => recordDate(e.date) >= since);
      if (mealFilter) entries = entries.filter((e) => String(e.meal ?? '').toLowerCase() === mealFilter);
      const sliced = entries.slice(0, limit);
      const totals = sliced.reduce<{ calories: number; proteinG: number; carbsG: number; fatG: number; fiberG: number }>(
        (acc, e) => ({
          calories: acc.calories + (typeof e.calories === 'number' ? e.calories : 0),
          proteinG: acc.proteinG + (typeof e.proteinG === 'number' ? e.proteinG : 0),
          carbsG: acc.carbsG + (typeof e.carbsG === 'number' ? e.carbsG : 0),
          fatG: acc.fatG + (typeof e.fatG === 'number' ? e.fatG : 0),
          fiberG: acc.fiberG + (typeof e.fiberG === 'number' ? e.fiberG : 0),
        }),
        { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 }
      );
      return {
        ok: true,
        data: {
          config: nutrition.config ?? null,
          updatedAt: nutrition.updatedAt ?? null,
          count: entries.length,
          returned: sliced.length,
          totals: {
            calories: Math.round(totals.calories),
            proteinG: Math.round(totals.proteinG * 10) / 10,
            carbsG: Math.round(totals.carbsG * 10) / 10,
            fatG: Math.round(totals.fatG * 10) / 10,
            fiberG: Math.round(totals.fiberG * 10) / 10,
          },
          entries: sliced,
        },
      };
    }

    case 'vitalis_get_labs': {
      const category = typeof args.category === 'string' && LAB_CATEGORIES.has(args.category) ? args.category : null;
      const flag = typeof args.flag === 'string' && LAB_FLAGS.has(args.flag) ? args.flag : null;
      let reports = sortNewestFirst(asArray(profile.labReports), 'collectedAt');
      if (since) reports = reports.filter((r) => recordDate(r.collectedAt) >= since);

      if (category || flag) {
        reports = reports
          .map((report) => {
            const markers = asArray(report.markers).filter((m) => {
              if (category && m.category !== category) return false;
              if (flag && m.flag !== flag) return false;
              return true;
            });
            return { ...report, markers };
          })
          .filter((report) => asArray(report.markers).length > 0);
      }

      const sliced = reports.slice(0, limit);
      return {
        ok: true,
        data: {
          count: reports.length,
          returned: sliced.length,
          labReports: sliced,
        },
      };
    }

    case 'vitalis_get_goals_and_habits': {
      const goals = asArray(profile.goals);
      let habits = sortNewestFirst(asArray(profile.habits), 'date');
      if (since) habits = habits.filter((h) => recordDate(h.date) >= since);
      return {
        ok: true,
        data: {
          goals,
          habitsCount: habits.length,
          habits: habits.slice(0, limit),
        },
      };
    }

    case 'vitalis_get_scan_metadata': {
      const scans = sortNewestFirst(asArray(profile.scans), 'recordedAt').map((scan) => {
        const copy = { ...scan };
        delete copy.imageDataUrl;
        return copy;
      });
      return {
        ok: true,
        data: {
          count: scans.length,
          returned: Math.min(scans.length, limit),
          scans: scans.slice(0, limit),
          note: 'Raw scan images are intentionally excluded from MCP responses.',
        },
      };
    }

    case 'vitalis_get_profile': {
      return {
        ok: true,
        data: {
          exists: row.profile !== null,
          updatedAt: row.updatedAt,
          version: row.version,
          profile,
        },
      };
    }

    default:
      return { ok: false, error: `Unknown tool: ${name}` };
  }
}

function resourceToTool(uri: string): { tool: string; args: Record<string, unknown> } | null {
  switch (uri) {
    case 'vitalis://profile/overview':
      return { tool: 'vitalis_get_overview', args: {} };
    case 'vitalis://profile/measurements':
      return { tool: 'vitalis_get_measurements', args: { limit: 50 } };
    case 'vitalis://profile/regional':
      return { tool: 'vitalis_get_regional_biometrics', args: { includeHistory: true, limit: 25 } };
    case 'vitalis://profile/workouts':
      return { tool: 'vitalis_get_workouts', args: { limit: 50 } };
    case 'vitalis://profile/nutrition':
      return { tool: 'vitalis_get_nutrition', args: { limit: 50 } };
    case 'vitalis://profile/labs':
      return { tool: 'vitalis_get_labs', args: { limit: 50 } };
    case 'vitalis://profile/goals':
      return { tool: 'vitalis_get_goals_and_habits', args: { limit: 30 } };
    case 'vitalis://profile/scans':
      return { tool: 'vitalis_get_scan_metadata', args: { limit: 25 } };
    default:
      return null;
  }
}

async function handleSingleRpc(msg: unknown, ctx: McpContext): Promise<JsonRpcResponse | null> {
  if (!msg || typeof msg !== 'object' || Array.isArray(msg)) {
    return jsonRpcError(null, -32600, 'Invalid Request');
  }
  const req = msg as Partial<JsonRpcRequest>;
  const hasId = 'id' in req && req.id !== undefined;
  const id = hasId ? (req.id ?? null) : null;

  if (req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return jsonRpcError(id, -32600, 'Invalid JSON-RPC 2.0 request');
  }

  const method = req.method;
  const params = asRecord(req.params);

  // Notifications carry no id and expect no response body
  if (!hasId) {
    return null;
  }

  try {
    switch (method) {
      case 'initialize': {
        const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : '';
        const protocolVersion = (MCP_SUPPORTED_PROTOCOL_VERSIONS as readonly string[]).includes(requested)
          ? requested
          : DEFAULT_MCP_PROTOCOL_VERSION;
        return jsonRpcResult(id, {
          protocolVersion,
          capabilities: {
            tools: { listChanged: false },
            resources: { subscribe: false, listChanged: false },
            prompts: { listChanged: false },
          },
          serverInfo: {
            name: MCP_SERVER_NAME,
            version: MCP_SERVER_VERSION,
          },
          instructions:
            'PyIntel Vitalis MCP Server (read-only). Pull authorized user health metrics, workouts, nutrition, labs, goals, and scan metadata. Raw scan images and PIN hashes are never exposed.',
        });
      }

      case 'ping':
        return jsonRpcResult(id, {});

      case 'tools/list':
        return jsonRpcResult(id, { tools: MCP_TOOLS });

      case 'tools/call': {
        const name = typeof params.name === 'string' ? params.name : '';
        if (!name) {
          return jsonRpcError(id, -32602, 'Missing tool name.');
        }
        const args = asRecord(params.arguments);
        const outcome = await computeToolPayload(name, args, ctx);
        if (!outcome.ok) {
          return jsonRpcResult(id, toolFailure(outcome.error));
        }
        return jsonRpcResult(id, toolSuccess(outcome.data));
      }

      case 'resources/list':
        return jsonRpcResult(id, { resources: MCP_RESOURCES });

      case 'resources/read': {
        const uri = typeof params.uri === 'string' ? params.uri : '';
        const mapped = resourceToTool(uri);
        if (!mapped) {
          return jsonRpcError(id, -32002, `Resource not found: ${uri}`);
        }
        const outcome = await computeToolPayload(mapped.tool, mapped.args, ctx);
        if (!outcome.ok) {
          return jsonRpcError(id, -32603, outcome.error);
        }
        return jsonRpcResult(id, {
          contents: [
            {
              uri,
              mimeType: 'application/json',
              text: JSON.stringify(outcome.data, null, 2),
            },
          ],
        });
      }

      case 'prompts/list':
        return jsonRpcResult(id, { prompts: MCP_PROMPTS });

      case 'prompts/get': {
        const name = typeof params.name === 'string' ? params.name : '';
        const args = asRecord(params.arguments);
        const overview = await computeToolPayload('vitalis_get_overview', {}, ctx);
        const snapshot = overview.ok ? JSON.stringify(overview.data, null, 2) : '{}';

        if (name === 'health-briefing') {
          const focus = typeof args.focus === 'string' && args.focus.trim() ? args.focus.trim() : 'overall status and trends';
          return jsonRpcResult(id, {
            description: 'Read-only health briefing grounded in Vitalis data.',
            messages: [
              {
                role: 'user',
                content: {
                  type: 'text',
                  text:
                    `Focus: ${focus}\n\n` +
                    `Vitalis overview snapshot:\n${snapshot}\n\n` +
                    'Use vitalis_get_measurements, vitalis_get_regional_biometrics, vitalis_get_workouts, vitalis_get_nutrition, and vitalis_get_labs as needed. Cite exact values and dates; do not invent missing metrics or give medical diagnoses.',
                },
              },
            ],
          });
        }

        if (name === 'swarm-health-handoff') {
          const goal = typeof args.goal === 'string' && args.goal.trim() ? args.goal.trim() : 'Analyze current progress and suggest actionable next steps.';
          return jsonRpcResult(id, {
            description: 'Scoped read-only context briefing for Swarm / multi-agent collaboration.',
            messages: [
              {
                role: 'user',
                content: {
                  type: 'text',
                  text:
                    `Swarm Goal: ${goal}\n\n` +
                    `Authorized Vitalis snapshot:\n${snapshot}\n\n` +
                    'Suggested agent split:\n' +
                    '- Biometrics agent: call vitalis_get_measurements and vitalis_get_regional_biometrics\n' +
                    '- Training agent: call vitalis_get_workouts\n' +
                    '- Nutrition agent: call vitalis_get_nutrition\n' +
                    '- Labs agent: call vitalis_get_labs (with flag="high" or "low" for out-of-range markers)\n' +
                    'All tools are read-only and exclude raw scan photos and PIN hashes.',
                },
              },
            ],
          });
        }

        return jsonRpcError(id, -32602, `Prompt not found: ${name}`);
      }

      default:
        return jsonRpcError(id, -32601, `Method not found: ${method}`);
    }
  } catch (err) {
    return jsonRpcError(id, -32603, err instanceof Error ? err.message : 'Internal MCP error');
  }
}

export async function handleMcpJsonRpcPayload(
  payload: unknown,
  ctx: McpContext
): Promise<{ status: number; body: unknown }> {
  if (Array.isArray(payload)) {
    if (payload.length === 0) {
      return { status: 400, body: jsonRpcError(null, -32600, 'Empty batch request') };
    }
    const responses: JsonRpcResponse[] = [];
    for (const item of payload) {
      const res = await handleSingleRpc(item, ctx);
      if (res) responses.push(res);
    }
    if (responses.length === 0) {
      return { status: 202, body: null };
    }
    return { status: 200, body: responses };
  }

  const res = await handleSingleRpc(payload, ctx);
  if (!res) {
    return { status: 202, body: null };
  }
  return { status: 200, body: res };
}
