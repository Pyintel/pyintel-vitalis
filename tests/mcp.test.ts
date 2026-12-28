import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildProtectedResourceMetadata,
  buildWwwAuthenticateHeader,
  handleMcpJsonRpcPayload,
  MCP_PROMPTS,
  MCP_RESOURCES,
  MCP_SERVER_NAME,
  MCP_TOOLS,
  sanitizeForMcp,
  type McpContext,
} from '../src/mcp.ts';

function makeContext(
  profile: Record<string, unknown> | null = SAMPLE_PROFILE,
  options?: {
    canWrite?: boolean;
    onSave?: (nextProfile: Record<string, unknown>, expectedVersion: number | null) => {
      ok: boolean;
      updatedAt?: string;
      version?: number;
      conflict?: boolean;
      error?: string;
    };
  }
): McpContext {
  let currentProfile = profile ? structuredClone(profile) : null;
  let currentVersion: number | null = profile ? 7 : null;
  return {
    user: {
      sub: 'user_abc123',
      name: 'Ritesh',
      email: 'ritesh@pyintel.cc',
      authMethod: options?.canWrite ? 'pyintel_sso' : 'api_key',
    },
    appOrigin: 'https://vitalis.pyintel.cc',
    issuer: 'https://auth.pyintel.cc',
    canWrite: options?.canWrite ?? false,
    loadProfile: async () => ({
      profile: currentProfile,
      updatedAt: '2026-12-26T07:00:00.000Z',
      version: currentVersion,
    }),
    saveProfile: options?.onSave
      ? async (nextProfile, expectedVersion) => {
          const res = options.onSave!(nextProfile, expectedVersion);
          if (res.ok) {
            currentProfile = structuredClone(nextProfile);
            currentVersion = res.version ?? (expectedVersion ?? 0) + 1;
          }
          return res;
        }
      : undefined,
  };
}

const SAMPLE_PROFILE: Record<string, unknown> = {
  unitSystem: 'imperial',
  heightCm: 178,
  targetWeightKg: 74,
  ageYears: 30,
  biologicalSex: 'male',
  activityMultiplier: 1.55,
  privacyPinHash: 'SECRET_PIN_HASH_MUST_NEVER_LEAK',
  deletedIds: { measurements: ['old_1'] },
  measurements: [
    { id: 'm1', recordedAt: '2026-12-20', weightKg: 78.5, heightCm: 178, bmi: 24.8, restingHrBpm: 60 },
    { id: 'm2', recordedAt: '2026-12-25', weightKg: 77.2, heightCm: 178, bmi: 24.4, restingHrBpm: 58 },
  ],
  regional: {
    updatedAt: '2026-12-25T10:00:00.000Z',
    chestCm: 99,
    sleepHours: 7.5,
    hrvMs: 62,
  },
  regionalHistory: [
    { id: 'rh1', recordedAt: '2026-12-20T09:00:00.000Z', source: 'Chest', values: { chestCm: 98.5 } },
    { id: 'rh2', recordedAt: '2026-12-25T10:00:00.000Z', source: 'Chest', values: { chestCm: 99 } },
  ],
  workouts: [
    { id: 'w1', recordedAt: '2026-12-24', exercise: 'Bench Press', zone: 'chest', weightKg: 80, reps: 8, sets: 3 },
    { id: 'w2', recordedAt: '2026-12-25', exercise: 'Squat', zone: 'legs', weightKg: 100, reps: 5, sets: 4 },
  ],
  nutrition: {
    config: {
      schemaVersion: 1,
      goal: 'fat_loss',
      targets: { calories: 2200, proteinG: 165 },
      meals: ['breakfast', 'lunch', 'dinner'],
    },
    entries: [
      { id: 'f1', date: '2026-12-25', meal: 'Breakfast', name: 'Eggs & Oats', calories: 520, proteinG: 32, carbsG: 48, fatG: 18, fiberG: 6 },
      { id: 'f2', date: '2026-12-25', meal: 'Lunch', name: 'Chicken Bowl', calories: 680, proteinG: 54, carbsG: 62, fatG: 19, fiberG: 8 },
      { id: 'f3', date: '2026-12-24', meal: 'Dinner', name: 'Salmon Rice', calories: 700, proteinG: 45, carbsG: 60, fatG: 26, fiberG: 4 },
    ],
  },
  labReports: [
    {
      id: 'l1',
      panelName: 'Annual Panel',
      collectedAt: '2026-11-15',
      sourceFileName: 'panel.pdf',
      importedAt: '2026-11-16T00:00:00.000Z',
      markers: [
        { id: 'mk1', name: 'LDL', canonicalKey: 'ldl', category: 'lipids', value: 142, unit: 'mg/dL', flag: 'high', panelName: 'Annual Panel', collectedAt: '2026-11-15' },
        { id: 'mk2', name: 'Glucose', canonicalKey: 'glucose', category: 'metabolic', value: 88, unit: 'mg/dL', flag: 'normal', panelName: 'Annual Panel', collectedAt: '2026-11-15' },
      ],
    },
  ],
  goals: [
    { id: 'g1', title: 'Target Weight', metric: 'weight', targetValue: 74, currentValue: 77.2, unit: 'kg' },
  ],
  habits: [
    { date: '2026-12-24', weighedIn: true, trained: true },
    { date: '2026-12-25', weighedIn: true, trained: true, hydrated: true },
  ],
  scans: [
    {
      id: 's1',
      recordedAt: '2026-12-22',
      angle: 'front',
      imageDataUrl: 'data:image/webp;base64,TOP_SECRET_PHOTO',
      weightKg: 77.8,
      cloudStored: false,
    },
  ],
};

test('RFC 9728 protected resource metadata and WWW-Authenticate header are well-formed', () => {
  const meta = buildProtectedResourceMetadata('https://vitalis.pyintel.cc', 'https://auth.pyintel.cc');
  assert.equal(meta.resource, 'https://vitalis.pyintel.cc/mcp');
  assert.deepEqual(meta.authorization_servers, ['https://auth.pyintel.cc']);
  assert.deepEqual(meta.bearer_methods_supported, ['header']);

  const header = buildWwwAuthenticateHeader('https://vitalis.pyintel.cc');
  assert.match(header, /resource_metadata="https:\/\/vitalis\.pyintel\.cc\/\.well-known\/oauth-protected-resource"/);
});

test('sanitizeForMcp strips privacyPinHash, deletedIds, and data:image URLs recursively', () => {
  const sanitized = sanitizeForMcp(SAMPLE_PROFILE) as Record<string, unknown>;
  assert.equal('privacyPinHash' in sanitized, false);
  assert.equal('deletedIds' in sanitized, false);
  const serialized = JSON.stringify(sanitized);
  assert.equal(serialized.includes('SECRET_PIN_HASH_MUST_NEVER_LEAK'), false);
  assert.equal(serialized.includes('TOP_SECRET_PHOTO'), false);
});

test('initialize negotiates protocol version and advertises capabilities', async () => {
  const res = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } },
    makeContext()
  );
  assert.equal(res.status, 200);
  const body = res.body as { result: { protocolVersion: string; serverInfo: { name: string } } };
  assert.equal(body.result.protocolVersion, '2024-11-05');
  assert.equal(body.result.serverInfo.name, MCP_SERVER_NAME);
});

test('notifications/initialized returns 202 with empty body', async () => {
  const res = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', method: 'notifications/initialized' },
    makeContext()
  );
  assert.equal(res.status, 202);
  assert.equal(res.body, null);
});

test('tools/list, resources/list, and prompts/list expose declared definitions', async () => {
  const ctx = makeContext();
  const [toolsRes, resourcesRes, promptsRes] = await Promise.all([
    handleMcpJsonRpcPayload({ jsonrpc: '2.0', id: 't', method: 'tools/list' }, ctx),
    handleMcpJsonRpcPayload({ jsonrpc: '2.0', id: 'r', method: 'resources/list' }, ctx),
    handleMcpJsonRpcPayload({ jsonrpc: '2.0', id: 'p', method: 'prompts/list' }, ctx),
  ]);
  assert.equal((toolsRes.body as { result: { tools: unknown[] } }).result.tools.length, MCP_TOOLS.length);
  assert.equal((resourcesRes.body as { result: { resources: unknown[] } }).result.resources.length, MCP_RESOURCES.length);
  assert.equal((promptsRes.body as { result: { prompts: unknown[] } }).result.prompts.length, MCP_PROMPTS.length);
});

test('vitalis_get_overview returns latest measurement and accurate counts', async () => {
  const res = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'vitalis_get_overview', arguments: {} } },
    makeContext()
  );
  const payload = (res.body as { result: { structuredContent: Record<string, unknown> } }).result.structuredContent;
  assert.equal((payload.latestMeasurement as { id: string }).id, 'm2');
  const counts = payload.counts as Record<string, number>;
  assert.equal(counts.measurements, 2);
  assert.equal(counts.workouts, 2);
  assert.equal(counts.flaggedLabMarkers, 1);
  assert.equal(counts.nutritionEntries, 3);
});

test('vitalis_get_workouts, vitalis_get_nutrition, and vitalis_get_labs filter correctly', async () => {
  const ctx = makeContext();

  const workoutsRes = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'vitalis_get_workouts', arguments: { zone: 'legs' } } },
    ctx
  );
  const wData = (workoutsRes.body as { result: { structuredContent: { returned: number; totalVolumeKg: number } } }).result.structuredContent;
  assert.equal(wData.returned, 1);
  assert.equal(wData.totalVolumeKg, 2000);

  const nutRes = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'vitalis_get_nutrition', arguments: { date: '2026-12-25' } } },
    ctx
  );
  const nData = (nutRes.body as { result: { structuredContent: { returned: number; totals: { calories: number; proteinG: number } } } }).result.structuredContent;
  assert.equal(nData.returned, 2);
  assert.equal(nData.totals.calories, 1200);
  assert.equal(nData.totals.proteinG, 86);

  const labsRes = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'vitalis_get_labs', arguments: { flag: 'high' } } },
    ctx
  );
  const lData = (labsRes.body as { result: { structuredContent: { labReports: Array<{ markers: Array<{ name: string }> }> } } }).result.structuredContent;
  assert.equal(lData.labReports.length, 1);
  assert.equal(lData.labReports[0].markers.length, 1);
  assert.equal(lData.labReports[0].markers[0].name, 'LDL');
});

test('vitalis_get_scan_metadata and vitalis_get_profile never leak sensitive fields', async () => {
  const ctx = makeContext();
  const scanRes = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'vitalis_get_scan_metadata', arguments: {} } },
    ctx
  );
  const scanText = JSON.stringify(scanRes.body);
  assert.equal(scanText.includes('TOP_SECRET_PHOTO'), false);

  const profileRes = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'vitalis_get_profile', arguments: {} } },
    ctx
  );
  const profileText = JSON.stringify(profileRes.body);
  assert.equal(profileText.includes('SECRET_PIN_HASH_MUST_NEVER_LEAK'), false);
  assert.equal(profileText.includes('TOP_SECRET_PHOTO'), false);
});

test('resources/read and prompts/get work and unknown methods/resources return JSON-RPC errors', async () => {
  const ctx = makeContext();
  const resRead = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 8, method: 'resources/read', params: { uri: 'vitalis://profile/overview' } },
    ctx
  );
  const contents = (resRead.body as { result: { contents: Array<{ uri: string; text: string }> } }).result.contents;
  assert.equal(contents[0].uri, 'vitalis://profile/overview');
  assert.ok(JSON.parse(contents[0].text).counts);

  const promptRes = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 9, method: 'prompts/get', params: { name: 'swarm-health-handoff', arguments: { goal: 'Review cut progress' } } },
    ctx
  );
  const msgText = (promptRes.body as { result: { messages: Array<{ content: { text: string } }> } }).result.messages[0].content.text;
  assert.match(msgText, /Review cut progress/);

  const badMethod = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 10, method: 'does/not/exist' },
    ctx
  );
  assert.equal((badMethod.body as { error: { code: number } }).error.code, -32601);

  const badResource = await handleMcpJsonRpcPayload(
    { jsonrpc: '2.0', id: 11, method: 'resources/read', params: { uri: 'vitalis://profile/nope' } },
    ctx
  );
  assert.equal((badResource.body as { error: { code: number } }).error.code, -32002);
});

test('all 9 read-only tools and 5 write tools expose accurate annotations', () => {
  const readOnly = MCP_TOOLS.filter((t) => t.annotations.readOnlyHint);
  const writable = MCP_TOOLS.filter((t) => !t.annotations.readOnlyHint);
  assert.equal(readOnly.length, 9);
  assert.equal(writable.length, 5);
  const writeNames = writable.map((t) => t.name).sort();
  assert.deepEqual(writeNames, [
    'vitalis_log_medication_dose',
    'vitalis_log_nutrition_entry',
    'vitalis_log_workout',
    'vitalis_upsert_meal_templates',
    'vitalis_upsert_training_plan',
  ]);
  for (const t of writable) {
    assert.equal(t.annotations.destructiveHint, false);
  }
});

test('write tools reject read-only context (canWrite false or missing saveProfile)', async () => {
  const readOnlyCtx = makeContext(SAMPLE_PROFILE, { canWrite: false });
  const noSaveCtx = makeContext(SAMPLE_PROFILE, { canWrite: true });

  const calls: Array<{ name: string; arguments: Record<string, unknown> }> = [
    { name: 'vitalis_upsert_training_plan', arguments: { trainingPlan: { id: 'tp1', days: [] } } },
    {
      name: 'vitalis_upsert_meal_templates',
      arguments: {
        templates: [{ id: 't1', slot: 'Meal 1', name: 'Bowl', calories: 500, proteinG: 40, carbsG: 50, fatG: 15 }],
      },
    },
    { name: 'vitalis_log_medication_dose', arguments: { medicationName: 'Ferrous Sulfate', date: '2026-12-28' } },
    {
      name: 'vitalis_log_workout',
      arguments: { exercise: 'Squat', zone: 'legs', weightKg: 80, reps: 8, sets: 3 },
    },
    {
      name: 'vitalis_log_nutrition_entry',
      arguments: { meal: 'Lunch', name: 'Chicken & Rice', calories: 600, proteinG: 50, carbsG: 65, fatG: 12 },
    },
  ];

  for (const ctx of [readOnlyCtx, noSaveCtx]) {
    for (const c of calls) {
      const res = await handleMcpJsonRpcPayload(
        { jsonrpc: '2.0', id: c.name, method: 'tools/call', params: c },
        ctx
      );
      const result = (res.body as { result: { isError?: boolean; content: Array<{ text: string }> } }).result;
      assert.equal(result.isError, true, `${c.name} should fail without write scope`);
      assert.match(result.content[0].text, /Write scope required/i);
    }
  }
});

test('all 5 write tools succeed with canWrite: true and preserve sensitive/existing fields', async () => {
  const saves: Array<{ profile: Record<string, unknown>; expectedVersion: number | null }> = [];
  const profileWithCarePlan: Record<string, unknown> = {
    ...structuredClone(SAMPLE_PROFILE),
    carePlans: [
      {
        id: 'cp1',
        sourceTitle: 'Blood Test Results',
        messageDate: '2026-12-27',
        importedAt: '2026-12-27T00:00:00.000Z',
        medications: [
          { id: 'med_iron', name: 'Ferrous Sulfate 325 mg', dose: '325 mg', frequency: 'daily', takenDates: [] },
        ],
        followUps: [],
        lifestyleGuidance: [],
      },
    ],
  };

  const ctx = makeContext(profileWithCarePlan, {
    canWrite: true,
    onSave: (nextProfile, expectedVersion) => {
      saves.push({ profile: structuredClone(nextProfile), expectedVersion });
      return { ok: true, updatedAt: '2026-12-28T10:00:00.000Z', version: (expectedVersion ?? 0) + 1 };
    },
  });

  // 1. vitalis_upsert_training_plan (including prototype-pollution payload test)
  const tpRes = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'w1',
      method: 'tools/call',
      params: {
        name: 'vitalis_upsert_training_plan',
        arguments: {
          trainingPlan: {
            id: 'tp_1',
            title: '3-Day Split',
            days: [],
            __proto__: { polluted: true },
            constructor: { polluted: true },
          },
        },
      },
    },
    ctx
  );
  assert.equal((tpRes.body as { result: { structuredContent: { ok: boolean; version: number } } }).result.structuredContent.ok, true);
  assert.equal(saves[0].expectedVersion, 7);
  assert.equal(saves[0].profile.privacyPinHash, 'SECRET_PIN_HASH_MUST_NEVER_LEAK');
  assert.deepEqual(saves[0].profile.deletedIds, { measurements: ['old_1'] });
  assert.equal(Object.prototype.hasOwnProperty.call(saves[0].profile.trainingPlan, 'constructor'), false);

  // 2. vitalis_upsert_meal_templates
  const mtRes = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'w2',
      method: 'tools/call',
      params: {
        name: 'vitalis_upsert_meal_templates',
        arguments: {
          templates: [
            {
              id: 'meal_1',
              slot: 'Meal 1',
              name: 'Non-Dairy Iron Bowl',
              calories: 810,
              proteinG: 49,
              carbsG: 82,
              fatG: 31,
              fiberG: 17,
              sodiumMg: 395,
              dairyTagged: false,
              ironFriendly: true,
              items: ['Oats', 'Eggs'],
            },
          ],
        },
      },
    },
    ctx
  );
  const mtData = (mtRes.body as { result: { structuredContent: { upsertedCount: number; totalTemplates: number } } }).result.structuredContent;
  assert.equal(mtData.upsertedCount, 1);
  assert.equal(mtData.totalTemplates, 1);
  assert.equal(((saves[1].profile.nutrition as Record<string, unknown>).config as Record<string, unknown>).goal, 'fat_loss');

  // 3. vitalis_log_medication_dose
  const medRes = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'w3',
      method: 'tools/call',
      params: {
        name: 'vitalis_log_medication_dose',
        arguments: { medicationName: 'Ferrous Sulfate', date: '2026-12-28', taken: true },
      },
    },
    ctx
  );
  const medData = (medRes.body as { result: { structuredContent: { takenDates: string[]; medicationId: string } } }).result.structuredContent;
  assert.equal(medData.medicationId, 'med_iron');
  assert.deepEqual(medData.takenDates, ['2026-12-28']);

  // 4. vitalis_log_workout
  const wkRes = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'w4',
      method: 'tools/call',
      params: {
        name: 'vitalis_log_workout',
        arguments: { exercise: 'Goblet Squat', zone: 'legs', weightKg: 24, reps: 12, sets: 3, recordedAt: '2026-12-28' },
      },
    },
    ctx
  );
  const wkData = (wkRes.body as { result: { structuredContent: { totalWorkouts: number } } }).result.structuredContent;
  assert.equal(wkData.totalWorkouts, 3);

  // 5. vitalis_log_nutrition_entry
  const nuRes = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'w5',
      method: 'tools/call',
      params: {
        name: 'vitalis_log_nutrition_entry',
        arguments: {
          meal: 'Meal 1',
          name: 'Non-Dairy Iron Bowl',
          calories: 810,
          proteinG: 49,
          carbsG: 82,
          fatG: 31,
          fiberG: 17,
          sodiumMg: 395,
          dairyTagged: false,
          templateId: 'meal_1',
          date: '2026-12-28',
        },
      },
    },
    ctx
  );
  const nuData = (nuRes.body as { result: { structuredContent: { totalEntries: number; entry: { sodiumMg: number; templateId: string } } } }).result.structuredContent;
  assert.equal(nuData.totalEntries, 4);
  assert.equal(nuData.entry.sodiumMg, 395);
  assert.equal(nuData.entry.templateId, 'meal_1');
});

test('write tools validate inputs and return clean errors on invalid arguments', async () => {
  const ctx = makeContext(SAMPLE_PROFILE, {
    canWrite: true,
    onSave: () => ({ ok: true, updatedAt: '2026-12-28T10:00:00.000Z', version: 8 }),
  });

  const badWorkout = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'bad1',
      method: 'tools/call',
      params: { name: 'vitalis_log_workout', arguments: { exercise: 'X', zone: 'invalid', weightKg: -5, reps: 0, sets: 1 } },
    },
    ctx
  );
  assert.equal((badWorkout.body as { result: { isError?: boolean } }).result.isError, true);

  const badMed = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'bad2',
      method: 'tools/call',
      params: { name: 'vitalis_log_medication_dose', arguments: { medicationName: 'NonExistent' } },
    },
    ctx
  );
  assert.equal((badMed.body as { result: { isError?: boolean } }).result.isError, true);

  const badTpl = await handleMcpJsonRpcPayload(
    {
      jsonrpc: '2.0',
      id: 'bad3',
      method: 'tools/call',
      params: { name: 'vitalis_upsert_meal_templates', arguments: { templates: [] } },
    },
    ctx
  );
  assert.equal((badTpl.body as { result: { isError?: boolean } }).result.isError, true);
});
