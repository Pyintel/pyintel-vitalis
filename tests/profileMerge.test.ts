import assert from 'node:assert/strict';
import test from 'node:test';
import { labReportContentKey, mergeProfiles } from '../src/utils/profileMerge.ts';
import type { LabReportRecord, VitalisProfile } from '../src/types/health.ts';

function makeLabReport(overrides: Partial<LabReportRecord> & { id: string }): LabReportRecord {
  return {
    panelName: 'CMP',
    collectedAt: '2026-06-01',
    sourceFileName: 'cmp.pdf',
    importedAt: '2026-06-01T12:00:00.000Z',
    markers: [],
    ...overrides,
  };
}

test('mergeProfiles unions offline entities by id and respects deletedIds tombstones', () => {
  const remote: Partial<VitalisProfile> = {
    updatedAt: '2026-06-10T10:00:00.000Z',
    measurements: [
      { id: 'm1', recordedAt: '2026-06-01', weightKg: 80, heightCm: 180, bmi: 24.7 },
      { id: 'm2', recordedAt: '2026-06-05', weightKg: 79, heightCm: 180, bmi: 24.4 },
    ],
    workouts: [
      { id: 'w1', recordedAt: '2026-06-01', exercise: 'Bench', zone: 'chest', weightKg: 60, reps: 8, sets: 3 },
      { id: 'w_del', recordedAt: '2026-06-02', exercise: 'Old', zone: 'core', weightKg: 0, reps: 10, sets: 1 },
    ],
    goals: [
      { id: 'g1', title: 'Cut', metric: 'weight', targetValue: 75, unit: 'kg' },
    ],
    deletedIds: {
      measurements: ['m2'],
    },
  };

  const local: Partial<VitalisProfile> = {
    updatedAt: '2026-06-10T12:00:00.000Z',
    measurements: [
      { id: 'm1', recordedAt: '2026-06-01', weightKg: 80, heightCm: 180, bmi: 24.7 },
      { id: 'm2', recordedAt: '2026-06-05', weightKg: 79, heightCm: 180, bmi: 24.4 },
      { id: 'm3', recordedAt: '2026-06-08', weightKg: 78.5, heightCm: 180, bmi: 24.2 },
    ],
    workouts: [
      { id: 'w2', recordedAt: '2026-06-03', exercise: 'Squat', zone: 'legs', weightKg: 100, reps: 5, sets: 5 },
    ],
    goals: [
      { id: 'g2', title: 'Waist', metric: 'waist', targetValue: 80, unit: 'cm' },
    ],
    deletedIds: {
      workouts: ['w_del'],
    },
  };

  const merged = mergeProfiles(remote, local);

  assert.deepEqual(
    merged.measurements.map((m) => m.id),
    ['m1', 'm3']
  );
  assert.deepEqual(
    merged.workouts.map((w) => w.id),
    ['w1', 'w2']
  );
  assert.deepEqual(
    merged.goals.map((g) => g.id).sort(),
    ['g1', 'g2']
  );
  assert.deepEqual(merged.deletedIds?.measurements, ['m2']);
  assert.deepEqual(merged.deletedIds?.workouts, ['w_del']);
});

test('mergeProfiles preserves local scan imageDataUrl payloads and respects scan tombstones', () => {
  const merged = mergeProfiles(
    {
      scans: [
        { id: 's1', recordedAt: '2026-06-01', angle: 'front', imageDataUrl: '', weightKg: 80 },
        { id: 's2', recordedAt: '2026-06-02', angle: 'side', imageDataUrl: '' },
      ],
      deletedIds: { scans: ['s2'] },
    },
    {
      scans: [
        { id: 's1', recordedAt: '2026-06-01', angle: 'front', imageDataUrl: 'data:image/jpeg;base64,ABC123', weightKg: 80 },
        { id: 's3', recordedAt: '2026-06-03', angle: 'back', imageDataUrl: 'data:image/jpeg;base64,XYZ' },
      ],
    }
  );

  assert.deepEqual(
    merged.scans.map((s) => s.id),
    ['s1', 's3']
  );
  assert.equal(merged.scans[0].imageDataUrl, 'data:image/jpeg;base64,ABC123');
  assert.equal(merged.scans[1].imageDataUrl, 'data:image/jpeg;base64,XYZ');
});

test('mergeProfiles dedupes labReports by panel+date+filename keeping newer importedAt and preserves distinct undated reports', () => {
  const oldCmp = makeLabReport({
    id: 'lr_old',
    panelName: 'CMP',
    collectedAt: '2026-06-01',
    sourceFileName: 'cmp.pdf',
    importedAt: '2026-06-01T09:00:00.000Z',
    provider: 'Old',
  });
  const newCmp = makeLabReport({
    id: 'lr_new',
    panelName: 'CMP',
    collectedAt: '2026-06-01',
    sourceFileName: 'cmp.pdf',
    importedAt: '2026-06-02T09:00:00.000Z',
    provider: 'New',
  });
  const undatedA = makeLabReport({
    id: 'lr_u1',
    panelName: 'Lab Panel',
    collectedAt: '2026-06-01',
    dateEstimated: true,
    sourceFileName: 'scan-a.pdf',
    importedAt: '2026-06-01T10:00:00.000Z',
  });
  const undatedB = makeLabReport({
    id: 'lr_u2',
    panelName: 'Lab Panel',
    collectedAt: '2026-06-01',
    dateEstimated: true,
    sourceFileName: 'scan-b.pdf',
    importedAt: '2026-06-01T11:00:00.000Z',
  });

  const merged = mergeProfiles(
    { labReports: [oldCmp, undatedA] },
    { labReports: [newCmp, undatedB] }
  );

  assert.equal(merged.labReports?.length, 3);
  const cmp = merged.labReports?.find((r) => r.sourceFileName === 'cmp.pdf');
  assert.equal(cmp?.id, 'lr_new');
  assert.equal(cmp?.provider, 'New');
  assert.ok(merged.labReports?.some((r) => r.sourceFileName === 'scan-a.pdf'));
  assert.ok(merged.labReports?.some((r) => r.sourceFileName === 'scan-b.pdf'));
  assert.notEqual(labReportContentKey(undatedA), labReportContentKey(undatedB));
});

test('mergeProfiles OR-merges habits by date and field-wise merges regional biometrics', () => {
  const merged = mergeProfiles(
    {
      habits: [
        { date: '2026-06-01', weighedIn: true, hydrated: false },
        { date: '2026-06-02', trained: true },
      ],
      regional: {
        updatedAt: '2026-06-05T08:00:00.000Z',
        chestCm: 102,
        neckCm: 39,
      },
    },
    {
      habits: [
        { date: '2026-06-01', weighedIn: false, trained: true, stepsHit: true },
      ],
      regional: {
        updatedAt: '2026-06-06T08:00:00.000Z',
        chestCm: 100.5,
        hrvMs: 65,
      },
    }
  );

  assert.deepEqual(merged.habits, [
    { date: '2026-06-01', weighedIn: true, trained: true, stepsHit: true },
    { date: '2026-06-02', trained: true },
  ]);
  assert.equal(merged.regional.chestCm, 100.5); // newer local wins conflict
  assert.equal(merged.regional.neckCm, 39); // missing locally filled from remote
  assert.equal(merged.regional.hrvMs, 65); // local-only kept
  assert.equal(merged.regional.updatedAt, '2026-06-06T08:00:00.000Z');
});

test('mergeProfiles handles scalar fields cleanly for fresh device and explicit local clear', () => {
  const freshDevice = mergeProfiles(
    {
      updatedAt: '2026-06-10T10:00:00.000Z',
      unitSystem: 'metric',
      heightCm: 178,
      targetWeightKg: 74,
      ageYears: 31,
      biologicalSex: 'male',
      activityMultiplier: 1.55,
      privacyPinHash: 'sha256:abc',
    },
    {
      unitSystem: 'imperial',
      heightCm: null,
      targetWeightKg: null,
      privacyPinHash: null,
    }
  );

  assert.equal(freshDevice.unitSystem, 'metric');
  assert.equal(freshDevice.heightCm, 178);
  assert.equal(freshDevice.targetWeightKg, 74);
  assert.equal(freshDevice.ageYears, 31);
  assert.equal(freshDevice.biologicalSex, 'male');
  assert.equal(freshDevice.activityMultiplier, 1.55);
  assert.equal(freshDevice.privacyPinHash, 'sha256:abc');

  const explicitClear = mergeProfiles(
    {
      updatedAt: '2026-06-10T10:00:00.000Z',
      privacyPinHash: 'sha256:abc',
      targetWeightKg: 74,
    },
    {
      updatedAt: '2026-06-10T12:00:00.000Z',
      privacyPinHash: null,
      targetWeightKg: null,
    }
  );

  assert.equal(explicitClear.privacyPinHash, null);
  assert.equal(explicitClear.targetWeightKg, null);
});

test('mergeProfiles unions regionalHistory and respects deletedIds.regionalHistory tombstones', () => {
  const merged = mergeProfiles(
    {
      updatedAt: '2026-06-10T10:00:00.000Z',
      regionalHistory: [
        { id: 'rh1', recordedAt: '2026-06-01T08:00:00.000Z', source: 'Chest', values: { chestCm: 100 } },
        { id: 'rh_del', recordedAt: '2026-06-02T08:00:00.000Z', source: 'Arms', values: { bicepRightCm: 36 } },
      ],
      deletedIds: { regionalHistory: ['rh_del'] },
    },
    {
      updatedAt: '2026-06-10T12:00:00.000Z',
      regionalHistory: [
        { id: 'rh_del', recordedAt: '2026-06-02T08:00:00.000Z', source: 'Arms', values: { bicepRightCm: 36 } },
        { id: 'rh2', recordedAt: '2026-06-05T08:00:00.000Z', source: 'Head', values: { neckCm: 39 } },
      ],
    }
  );

  assert.deepEqual(
    merged.regionalHistory?.map((e) => e.id),
    ['rh1', 'rh2']
  );
  assert.deepEqual(merged.deletedIds?.regionalHistory, ['rh_del']);
});

test('mergeProfiles merges nutrition config by updatedAt, unions entries, and respects tombstones', () => {
  const merged = mergeProfiles(
    {
      nutrition: {
        updatedAt: '2026-06-10T09:00:00.000Z',
        config: {
          schemaVersion: 1,
          goal: 'maintenance',
          targets: { calories: 2500 },
          meals: ['Breakfast', 'Lunch', 'Dinner'],
        },
        entries: [
          { id: 'f1', date: '2026-06-10', meal: 'Breakfast', name: 'Oats', calories: 350, proteinG: 12, carbsG: 60, fatG: 6 },
          { id: 'f_del', date: '2026-06-10', meal: 'Lunch', name: 'Typo', calories: 100, proteinG: 0, carbsG: 0, fatG: 0 },
        ],
      },
    },
    {
      nutrition: {
        updatedAt: '2026-06-10T11:00:00.000Z',
        config: {
          schemaVersion: 1,
          goal: 'fat_loss',
          targets: { calories: 2000, proteinG: 160 },
          meals: ['Breakfast', 'Lunch', 'Dinner', 'Snacks'],
        },
        entries: [
          { id: 'f_del', date: '2026-06-10', meal: 'Lunch', name: 'Typo', calories: 100, proteinG: 0, carbsG: 0, fatG: 0 },
          { id: 'f2', date: '2026-06-10', meal: 'Dinner', name: 'Salmon', calories: 550, proteinG: 42, carbsG: 5, fatG: 36 },
        ],
      },
      deletedIds: { nutritionEntries: ['f_del'] },
    }
  );

  assert.equal(merged.nutrition?.config?.goal, 'fat_loss');
  assert.equal(merged.nutrition?.config?.targets.calories, 2000);
  assert.deepEqual(
    merged.nutrition?.entries?.map((e) => e.id),
    ['f1', 'f2']
  );
  assert.deepEqual(merged.deletedIds?.nutritionEntries, ['f_del']);
  assert.equal(merged.nutrition?.updatedAt, '2026-06-10T11:00:00.000Z');
});

test('mergeProfiles does not resurrect explicitly cleared (null) regional fields on strictly newer side', () => {
  const merged = mergeProfiles(
    {
      regional: {
        updatedAt: '2026-06-05T08:00:00.000Z',
        chestCm: 102,
        neckCm: 39,
        hrvMs: 60,
      },
    },
    {
      regional: {
        updatedAt: '2026-06-06T08:00:00.000Z',
        chestCm: 100,
        neckCm: null as unknown as number,
      },
    }
  );

  assert.equal(merged.regional.chestCm, 100);
  assert.equal('neckCm' in merged.regional, false);
  assert.equal(merged.regional.hrvMs, 60);
});

test('mergeProfiles merges trainingPlan, cyclePlan, and nutrition.templates deterministically', () => {
  const merged = mergeProfiles(
    {
      updatedAt: '2026-12-27T10:00:00.000Z',
      trainingPlan: {
        id: 'tp1',
        name: 'Old Plan',
        weeklySchedule: [],
        bodyweightBackup: [],
        updatedAt: '2026-12-27T08:00:00.000Z',
      },
      cyclePlan: {
        id: 'cp1',
        startDate: '2026-12-27',
        endDate: '2027-03-27',
        gymStartDate: '2027-01-01',
        startWeightKg: 90,
        milestoneMinKg: 84,
        milestoneMaxKg: 86,
        longTermGoalKg: 78,
        targetWeeklyLossPctMin: 0.5,
        targetWeeklyLossPctMax: 1.0,
        stepRampPhases: [],
        sodiumCapMg: 2000,
        checkpoints: [],
        updatedAt: '2026-12-27T12:00:00.000Z',
      },
      nutrition: {
        updatedAt: '2026-12-27T09:00:00.000Z',
        config: null,
        entries: [],
        templates: [
          {
            id: 'tpl-1',
            slot: 'Meal 1',
            name: 'Remote Meal 1',
            calories: 810,
            proteinG: 49,
            carbsG: 82,
            fatG: 31,
            fiberG: 17,
            sodiumMg: 395,
            items: ['Oats'],
          },
          {
            id: 'tpl-2',
            slot: 'Meal 2',
            name: 'Remote Only Meal 2',
            calories: 715,
            proteinG: 64,
            carbsG: 82,
            fatG: 13,
            fiberG: 16,
            sodiumMg: 165,
            items: ['Chicken'],
          },
        ],
      },
    },
    {
      updatedAt: '2026-12-27T11:00:00.000Z',
      trainingPlan: {
        id: 'tp1',
        name: 'Newer Local Plan',
        weeklySchedule: [],
        bodyweightBackup: [],
        updatedAt: '2026-12-27T10:30:00.000Z',
      },
      nutrition: {
        updatedAt: '2026-12-27T11:00:00.000Z',
        config: null,
        entries: [],
        templates: [
          {
            id: 'tpl-1',
            slot: 'Meal 1',
            name: 'Local Updated Meal 1',
            calories: 810,
            proteinG: 49,
            carbsG: 82,
            fatG: 31,
            fiberG: 17,
            sodiumMg: 395,
            items: ['Oats', 'Berries'],
          },
        ],
      },
    }
  );

  assert.equal(merged.trainingPlan?.name, 'Newer Local Plan');
  assert.equal(merged.cyclePlan?.startWeightKg, 90);
  assert.equal(merged.nutrition?.templates?.length, 2);
  const t1 = merged.nutrition?.templates?.find((t) => t.id === 'tpl-1');
  const t2 = merged.nutrition?.templates?.find((t) => t.id === 'tpl-2');
  assert.equal(t1?.name, 'Local Updated Meal 1');
  assert.equal(t2?.name, 'Remote Only Meal 2');
});

test('mergeProfiles stays backward compatible with v1/v2 profiles omitting new plan fields', () => {
  const merged = mergeProfiles(
    { unitSystem: 'imperial', measurements: [] },
    { unitSystem: 'imperial', measurements: [] }
  );

  assert.equal('trainingPlan' in merged, false);
  assert.equal('cyclePlan' in merged, false);
  assert.equal('templates' in (merged.nutrition ?? {}), false);
});
