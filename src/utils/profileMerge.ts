import type {
  BodyMeasurement,
  BodyScanRecord,
  CareFollowUp,
  CareMedication,
  CarePlanRecord,
  CyclePlanConfig,
  DeletedIds,
  FoodEntry,
  GoalMilestone,
  HabitDayLog,
  LabReportRecord,
  MealTemplate,
  NutritionProfileState,
  RegionalBiometrics,
  RegionalBiometricsEntry,
  ScanBgModel,
  ScanCalibration,
  ScanStorageMode,
  TrainingPlanConfig,
  VitalisProfile,
  WorkoutSetEntry,
} from '../types/health.ts';
import { parseLocalDateMs, sortMeasurementsChronologically } from './bmiMath.ts';

export const EMPTY_PROFILE: VitalisProfile = {
  unitSystem: 'imperial',
  heightCm: null,
  targetWeightKg: null,
  ageYears: null,
  biologicalSex: null,
  activityMultiplier: null,
  measurements: [],
  workouts: [],
  regional: {},
  regionalHistory: [],
  nutrition: { config: null, entries: [] },
  scans: [],
  goals: [],
  labReports: [],
  carePlans: [],
  trainingPlan: null,
  cyclePlan: null,
  calibration: {},
  privacyPinHash: null,
  habits: [],
  deletedIds: {},
};

const HABIT_KEYS: Array<keyof Omit<HabitDayLog, 'date'>> = [
  'weighedIn',
  'trained',
  'scanned',
  'hydrated',
  'stepsHit',
];

function compareDatesAsc(a: string, b: string, idA: string, idB: string): number {
  const ta = parseLocalDateMs(a);
  const tb = parseLocalDateMs(b);
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return ta - tb;
  if (a !== b) return a.localeCompare(b);
  return idA.localeCompare(idB);
}

export function sortWorkoutsChronologically(entries: WorkoutSetEntry[]): WorkoutSetEntry[] {
  return [...entries].sort((a, b) => compareDatesAsc(a.recordedAt, b.recordedAt, a.id, b.id));
}

export function sortScansChronologically(entries: BodyScanRecord[]): BodyScanRecord[] {
  return [...entries].sort((a, b) => compareDatesAsc(a.recordedAt, b.recordedAt, a.id, b.id));
}

export function sortLabReportsChronologically(entries: LabReportRecord[]): LabReportRecord[] {
  return [...entries].sort((a, b) => compareDatesAsc(a.collectedAt, b.collectedAt, a.id, b.id));
}

export function sortCarePlansChronologically(entries: CarePlanRecord[]): CarePlanRecord[] {
  return [...entries].sort((a, b) => compareDatesAsc(a.messageDate, b.messageDate, a.id, b.id));
}

export function sortHabitsChronologically(entries: HabitDayLog[]): HabitDayLog[] {
  return [...entries].sort((a, b) => compareDatesAsc(a.date, b.date, a.date, b.date));
}

export function sortRegionalHistoryChronologically(
  entries: RegionalBiometricsEntry[]
): RegionalBiometricsEntry[] {
  return [...entries].sort((a, b) => compareDatesAsc(a.recordedAt, b.recordedAt, a.id, b.id));
}

export function sortFoodEntriesChronologically(entries: FoodEntry[]): FoodEntry[] {
  return [...entries].sort((a, b) => {
    const dateCmp = compareDatesAsc(a.date, b.date, '', '');
    if (dateCmp !== 0) return dateCmp;
    if (a.loggedAt && b.loggedAt) {
      const timeCmp = compareDatesAsc(a.loggedAt, b.loggedAt, a.id, b.id);
      if (timeCmp !== 0) return timeCmp;
    } else if (a.loggedAt && !b.loggedAt) {
      return 1;
    } else if (!a.loggedAt && b.loggedAt) {
      return -1;
    }
    return a.id.localeCompare(b.id);
  });
}

function normalizeNutrition(raw?: NutritionProfileState | null): NutritionProfileState {
  if (!raw || typeof raw !== 'object') {
    return { config: null, entries: [] };
  }
  const hasConfig = Object.prototype.hasOwnProperty.call(raw, 'config');
  const config = hasConfig && raw.config && typeof raw.config === 'object' ? { ...raw.config } : null;
  const entries = Array.isArray(raw.entries) ? sortFoodEntriesChronologically(raw.entries) : [];
  const hasTemplates = Object.prototype.hasOwnProperty.call(raw, 'templates') && Array.isArray(raw.templates);
  const templates = hasTemplates ? raw.templates!.map((t) => ({ ...t, items: Array.isArray(t.items) ? [...t.items] : [] })) : undefined;
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : undefined;
  return {
    config,
    entries,
    ...(hasTemplates ? { templates } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

function normalizeTrainingPlan(raw?: TrainingPlanConfig | null): TrainingPlanConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  return {
    ...raw,
    weeklySchedule: Array.isArray(raw.weeklySchedule)
      ? raw.weeklySchedule.map((d) => ({
          ...d,
          exercises: Array.isArray(d.exercises)
            ? d.exercises.map((ex) => ({
                ...ex,
                substitutes: Array.isArray(ex.substitutes) ? [...ex.substitutes] : [],
              }))
            : [],
        }))
      : [],
    bodyweightBackup: Array.isArray(raw.bodyweightBackup)
      ? raw.bodyweightBackup.map((ex) => ({
          ...ex,
          substitutes: Array.isArray(ex.substitutes) ? [...ex.substitutes] : [],
        }))
      : [],
  };
}

function normalizeCyclePlan(raw?: CyclePlanConfig | null): CyclePlanConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  return {
    ...raw,
    stepRampPhases: Array.isArray(raw.stepRampPhases)
      ? raw.stepRampPhases.map((p) => ({ ...p }))
      : [],
    checkpoints: Array.isArray(raw.checkpoints)
      ? raw.checkpoints.map((c) => ({ ...c }))
      : [],
  };
}

function mergeVersionedObject<T extends { updatedAt?: string }>(
  remoteVal: T | null | undefined,
  localVal: T | null | undefined,
  hasRemote: boolean,
  hasLocal: boolean,
  remoteProfileUpdatedAt?: string,
  localProfileUpdatedAt?: string
): T | null | undefined {
  if (!hasRemote && !hasLocal) return undefined;
  if (hasRemote && !hasLocal) return remoteVal ?? null;
  if (!hasRemote && hasLocal) return localVal ?? null;

  let cmp = compareTimestamps(remoteVal?.updatedAt, localVal?.updatedAt);
  if (cmp === 0) {
    cmp = compareTimestamps(remoteProfileUpdatedAt, localProfileUpdatedAt);
  }
  if (cmp > 0) return remoteVal ?? null;
  if (cmp < 0) return localVal ?? null;
  return localVal ?? remoteVal ?? null;
}

export function normalizeProfile(parsed?: Partial<VitalisProfile> | null): VitalisProfile {
  if (!parsed || typeof parsed !== 'object') {
    return {
      ...EMPTY_PROFILE,
      regional: {},
      calibration: {},
      deletedIds: {},
    };
  }
  const biologicalSex =
    parsed.biologicalSex === 'male' || parsed.biologicalSex === 'female'
      ? parsed.biologicalSex
      : null;
  const ageYears =
    typeof parsed.ageYears === 'number' && Number.isFinite(parsed.ageYears) ? parsed.ageYears : null;
  const activityMultiplier =
    typeof parsed.activityMultiplier === 'number' && Number.isFinite(parsed.activityMultiplier)
      ? parsed.activityMultiplier
      : null;

  const scanStorageMode: ScanStorageMode | undefined =
    parsed.scanStorageMode === 'local_only' ||
    parsed.scanStorageMode === 'private_r2' ||
    parsed.scanStorageMode === 'e2ee_r2'
      ? parsed.scanStorageMode
      : undefined;
  const scanBgModel: ScanBgModel | undefined =
    parsed.scanBgModel === 'play_services' || parsed.scanBgModel === 'tflite'
      ? parsed.scanBgModel
      : undefined;

  return {
    unitSystem: parsed.unitSystem === 'metric' ? 'metric' : 'imperial',
    heightCm:
      typeof parsed.heightCm === 'number' && Number.isFinite(parsed.heightCm)
        ? parsed.heightCm
        : null,
    targetWeightKg:
      typeof parsed.targetWeightKg === 'number' && Number.isFinite(parsed.targetWeightKg)
        ? parsed.targetWeightKg
        : null,
    ageYears,
    biologicalSex,
    activityMultiplier,
    measurements: Array.isArray(parsed.measurements)
      ? sortMeasurementsChronologically(parsed.measurements)
      : [],
    workouts: Array.isArray(parsed.workouts) ? sortWorkoutsChronologically(parsed.workouts) : [],
    regional:
      parsed.regional && typeof parsed.regional === 'object' ? { ...parsed.regional } : {},
    regionalHistory: Array.isArray(parsed.regionalHistory)
      ? sortRegionalHistoryChronologically(parsed.regionalHistory)
      : [],
    nutrition: normalizeNutrition(parsed.nutrition),
    scans: Array.isArray(parsed.scans) ? sortScansChronologically(parsed.scans) : [],
    goals: Array.isArray(parsed.goals) ? [...parsed.goals] : [],
    labReports: Array.isArray(parsed.labReports)
      ? sortLabReportsChronologically(parsed.labReports)
      : [],
    carePlans: Array.isArray(parsed.carePlans)
      ? sortCarePlansChronologically(parsed.carePlans)
      : [],
    ...(Object.prototype.hasOwnProperty.call(parsed, 'trainingPlan')
      ? { trainingPlan: normalizeTrainingPlan(parsed.trainingPlan) }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(parsed, 'cyclePlan')
      ? { cyclePlan: normalizeCyclePlan(parsed.cyclePlan) }
      : {}),
    calibration:
      parsed.calibration && typeof parsed.calibration === 'object'
        ? { ...parsed.calibration }
        : {},
    privacyPinHash: typeof parsed.privacyPinHash === 'string' ? parsed.privacyPinHash : null,
    ...(scanStorageMode ? { scanStorageMode } : {}),
    ...(scanBgModel ? { scanBgModel } : {}),
    habits: Array.isArray(parsed.habits) ? sortHabitsChronologically(parsed.habits) : [],
    deletedIds: normalizeDeletedIds(parsed.deletedIds),
    ...(typeof parsed.updatedAt === 'string' && parsed.updatedAt ? { updatedAt: parsed.updatedAt } : {}),
  };
}

function normalizeDeletedIds(raw?: DeletedIds | null): DeletedIds {
  if (!raw || typeof raw !== 'object') return {};
  const clean = (arr?: unknown): string[] | undefined => {
    if (!Array.isArray(arr)) return undefined;
    const set = new Set<string>();
    for (const item of arr) {
      if (typeof item === 'string' && item.trim()) set.add(item);
    }
    return set.size > 0 ? Array.from(set).sort() : undefined;
  };
  const out: DeletedIds = {};
  const measurements = clean(raw.measurements);
  const workouts = clean(raw.workouts);
  const scans = clean(raw.scans);
  const goals = clean(raw.goals);
  const labReports = clean(raw.labReports);
  const regionalHistory = clean(raw.regionalHistory);
  const nutritionEntries = clean(raw.nutritionEntries);
  const carePlans = clean(raw.carePlans);
  if (measurements) out.measurements = measurements;
  if (workouts) out.workouts = workouts;
  if (scans) out.scans = scans;
  if (goals) out.goals = goals;
  if (labReports) out.labReports = labReports;
  if (regionalHistory) out.regionalHistory = regionalHistory;
  if (nutritionEntries) out.nutritionEntries = nutritionEntries;
  if (carePlans) out.carePlans = carePlans;
  return out;
}

function unionIdLists(a?: string[], b?: string[]): string[] | undefined {
  const set = new Set<string>();
  for (const id of a ?? []) if (typeof id === 'string' && id) set.add(id);
  for (const id of b ?? []) if (typeof id === 'string' && id) set.add(id);
  return set.size > 0 ? Array.from(set).sort() : undefined;
}

function mergeDeletedIds(remote?: DeletedIds, local?: DeletedIds): DeletedIds {
  const out: DeletedIds = {};
  const measurements = unionIdLists(remote?.measurements, local?.measurements);
  const workouts = unionIdLists(remote?.workouts, local?.workouts);
  const scans = unionIdLists(remote?.scans, local?.scans);
  const goals = unionIdLists(remote?.goals, local?.goals);
  const labReports = unionIdLists(remote?.labReports, local?.labReports);
  const regionalHistory = unionIdLists(remote?.regionalHistory, local?.regionalHistory);
  const nutritionEntries = unionIdLists(remote?.nutritionEntries, local?.nutritionEntries);
  const carePlans = unionIdLists(remote?.carePlans, local?.carePlans);
  if (measurements) out.measurements = measurements;
  if (workouts) out.workouts = workouts;
  if (scans) out.scans = scans;
  if (goals) out.goals = goals;
  if (labReports) out.labReports = labReports;
  if (regionalHistory) out.regionalHistory = regionalHistory;
  if (nutritionEntries) out.nutritionEntries = nutritionEntries;
  if (carePlans) out.carePlans = carePlans;
  return out;
}

function toTimestampMs(iso?: string | null): number {
  if (!iso || typeof iso !== 'string') return NaN;
  return parseLocalDateMs(iso);
}

/**
 * Returns > 0 if `a` is newer than `b`, < 0 if `b` is newer than `a`, 0 if tied/incomparable.
 */
function compareTimestamps(a?: string | null, b?: string | null): number {
  const ta = toTimestampMs(a);
  const tb = toTimestampMs(b);
  const hasA = Number.isFinite(ta);
  const hasB = Number.isFinite(tb);
  if (hasA && hasB) return ta === tb ? 0 : ta > tb ? 1 : -1;
  if (hasA && !hasB) return 1;
  if (!hasA && hasB) return -1;
  return 0;
}

function mergeById<T extends { id: string }>(
  remoteItems: T[],
  localItems: T[],
  deletedSet: Set<string>,
  preferRemote: boolean
): T[] {
  const map = new Map<string, T>();
  const first = preferRemote ? localItems : remoteItems;
  const second = preferRemote ? remoteItems : localItems;
  for (const item of first) {
    if (!item?.id || deletedSet.has(item.id)) continue;
    map.set(item.id, item);
  }
  for (const item of second) {
    if (!item?.id || deletedSet.has(item.id)) continue;
    map.set(item.id, item);
  }
  return Array.from(map.values());
}

export function labReportContentKey(report: Pick<LabReportRecord, 'panelName' | 'collectedAt' | 'sourceFileName'>): string {
  const panel = report.panelName.toLowerCase().trim();
  const date = report.collectedAt.trim();
  const file = (report.sourceFileName || '').toLowerCase().trim();
  return `${panel}__${date}__${file}`;
}

function mergeLabReports(
  remoteReports: LabReportRecord[],
  localReports: LabReportRecord[],
  deletedSet: Set<string>,
  preferRemote: boolean
): LabReportRecord[] {
  const byId = mergeById(remoteReports, localReports, deletedSet, preferRemote);
  const byContent = new Map<string, LabReportRecord>();

  for (const report of byId) {
    const key = labReportContentKey(report);
    const existing = byContent.get(key);
    if (!existing) {
      byContent.set(key, report);
      continue;
    }
    const cmp = compareTimestamps(report.importedAt, existing.importedAt);
    if (cmp > 0) {
      byContent.set(key, report);
    } else if (cmp === 0) {
      // Deterministic tie-breaker: keep higher id
      if (report.id.localeCompare(existing.id) > 0) {
        byContent.set(key, report);
      }
    }
  }

  return sortLabReportsChronologically(Array.from(byContent.values()));
}

function mergeCarePlans(
  remotePlans: CarePlanRecord[],
  localPlans: CarePlanRecord[],
  deletedSet: Set<string>,
  preferRemote: boolean
): CarePlanRecord[] {
  const remoteById = new Map<string, CarePlanRecord>();
  const localById = new Map<string, CarePlanRecord>();
  for (const p of remotePlans) if (p?.id) remoteById.set(p.id, p);
  for (const p of localPlans) if (p?.id) localById.set(p.id, p);

  const ids = new Set<string>([...remoteById.keys(), ...localById.keys()]);
  const out: CarePlanRecord[] = [];
  for (const id of ids) {
    if (deletedSet.has(id)) continue;
    const r = remoteById.get(id);
    const l = localById.get(id);
    if (r && !l) {
      out.push(r);
      continue;
    }
    if (l && !r) {
      out.push(l);
      continue;
    }
    if (!r || !l) continue;

    const primary = preferRemote ? r : l;
    const secondary = preferRemote ? l : r;

    // Union takenDates on matching medications so dose check-ins on both devices survive
    const secMedById = new Map<string, CareMedication>();
    for (const m of secondary.medications ?? []) if (m?.id) secMedById.set(m.id, m);
    const medications: CareMedication[] = (primary.medications ?? []).map((pm) => {
      const sm = secMedById.get(pm.id);
      if (!sm) return pm;
      const dates = Array.from(
        new Set([...(pm.takenDates ?? []), ...(sm.takenDates ?? [])])
      ).sort();
      return dates.length > 0 ? { ...pm, takenDates: dates } : pm;
    });

    // Union completed follow-ups by id (if either device completed it, prefer completed state)
    const secFuById = new Map<string, CareFollowUp>();
    for (const f of secondary.followUps ?? []) if (f?.id) secFuById.set(f.id, f);
    const followUps: CareFollowUp[] = (primary.followUps ?? []).map((pf) => {
      const sf = secFuById.get(pf.id);
      if (!sf) return pf;
      const cmp = compareTimestamps(pf.completedAt, sf.completedAt);
      if (cmp < 0) return { ...pf, completed: sf.completed, completedAt: sf.completedAt };
      if (cmp === 0 && (sf.completed || pf.completed)) {
        return {
          ...pf,
          completed: true,
          ...(pf.completedAt || sf.completedAt
            ? { completedAt: pf.completedAt ?? sf.completedAt }
            : {}),
        };
      }
      return pf;
    });

    out.push({
      ...primary,
      medications,
      followUps,
    });
  }

  return sortCarePlansChronologically(out);
}

function mergeScans(
  remoteScans: BodyScanRecord[],
  localScans: BodyScanRecord[],
  deletedSet: Set<string>,
  preferRemote: boolean
): BodyScanRecord[] {
  const localById = new Map<string, BodyScanRecord>();
  const remoteById = new Map<string, BodyScanRecord>();
  for (const scan of localScans) {
    if (scan?.id) localById.set(scan.id, scan);
  }
  for (const scan of remoteScans) {
    if (scan?.id) remoteById.set(scan.id, scan);
  }
  const merged = mergeById(remoteScans, localScans, deletedSet, preferRemote).map((scan) => {
    const localScan = localById.get(scan.id);
    const remoteScan = remoteById.get(scan.id);
    const next: BodyScanRecord = { ...scan };
    if (localScan?.imageDataUrl && localScan.imageDataUrl !== next.imageDataUrl) {
      next.imageDataUrl = localScan.imageDataUrl;
    }
    const cloudStored = next.cloudStored ?? remoteScan?.cloudStored ?? localScan?.cloudStored;
    const cloudEncrypted =
      next.cloudEncrypted ?? remoteScan?.cloudEncrypted ?? localScan?.cloudEncrypted;
    const cutoutRemoved =
      next.cutoutRemoved ?? remoteScan?.cutoutRemoved ?? localScan?.cutoutRemoved;
    const imageMime = next.imageMime ?? remoteScan?.imageMime ?? localScan?.imageMime;
    if (cloudStored !== undefined) next.cloudStored = cloudStored;
    if (cloudEncrypted !== undefined) next.cloudEncrypted = cloudEncrypted;
    if (cutoutRemoved !== undefined) next.cutoutRemoved = cutoutRemoved;
    if (imageMime !== undefined) next.imageMime = imageMime;
    return next;
  });
  return sortScansChronologically(merged);
}

function mergeHabits(remoteHabits: HabitDayLog[], localHabits: HabitDayLog[]): HabitDayLog[] {
  const byDate = new Map<string, HabitDayLog>();
  for (const h of [...remoteHabits, ...localHabits]) {
    if (!h?.date) continue;
    const existing = byDate.get(h.date) ?? { date: h.date };
    const next: HabitDayLog = { ...existing, date: h.date };
    for (const key of HABIT_KEYS) {
      if (h[key] || existing[key]) {
        next[key] = true;
      }
    }
    byDate.set(h.date, next);
  }
  return sortHabitsChronologically(Array.from(byDate.values()));
}

function mergeRecordFields<T extends { updatedAt?: string }>(
  remoteRec: T,
  localRec: T,
  remoteProfileUpdatedAt?: string,
  localProfileUpdatedAt?: string
): T {
  let cmp = compareTimestamps(remoteRec.updatedAt, localRec.updatedAt);
  if (cmp === 0) {
    cmp = compareTimestamps(remoteProfileUpdatedAt, localProfileUpdatedAt);
  }
  const remoteWins = cmp > 0;
  const secondary = (remoteWins ? localRec : remoteRec) as Record<string, unknown>;
  const primary = (remoteWins ? remoteRec : localRec) as Record<string, unknown>;

  const merged: Record<string, unknown> = {};
  const keys = new Set([...Object.keys(secondary), ...Object.keys(primary)]);
  for (const k of keys) {
    if (k === 'updatedAt') continue;
    const hasPrimary = Object.prototype.hasOwnProperty.call(primary, k);
    const pVal = primary[k];
    const sVal = secondary[k];
    if (pVal !== undefined && pVal !== null) {
      merged[k] = pVal;
    } else if (cmp !== 0 && hasPrimary && pVal === null) {
      // Explicitly cleared on the strictly newer side: do NOT resurrect from older side
      continue;
    } else if (sVal !== undefined && sVal !== null) {
      merged[k] = sVal;
    }
  }

  const maxUpdated =
    compareTimestamps(remoteRec.updatedAt, localRec.updatedAt) >= 0
      ? remoteRec.updatedAt
      : localRec.updatedAt;
  if (typeof maxUpdated === 'string' && maxUpdated) {
    merged.updatedAt = maxUpdated;
  }

  return merged as T;
}

function mergeNutrition(
  remoteRaw: NutritionProfileState | undefined,
  localRaw: NutritionProfileState | undefined,
  deletedEntries: Set<string>,
  remoteProfileUpdatedAt?: string,
  localProfileUpdatedAt?: string
): NutritionProfileState {
  const remote = normalizeNutrition(remoteRaw);
  const local = normalizeNutrition(localRaw);

  let cmp = compareTimestamps(remote.updatedAt, local.updatedAt);
  if (cmp === 0) {
    cmp = compareTimestamps(remoteProfileUpdatedAt, localProfileUpdatedAt);
  }
  const remoteWins = cmp > 0;

  const hasRemoteConfig =
    Boolean(remoteRaw) && Object.prototype.hasOwnProperty.call(remoteRaw, 'config') && remoteRaw?.config !== undefined;
  const hasLocalConfig =
    Boolean(localRaw) && Object.prototype.hasOwnProperty.call(localRaw, 'config') && localRaw?.config !== undefined;

  let config: NutritionProfileState['config'] = null;
  if (cmp > 0) {
    config = hasRemoteConfig ? remote.config ?? null : local.config ?? null;
  } else if (cmp < 0) {
    config = hasLocalConfig ? local.config ?? null : remote.config ?? null;
  } else {
    config = local.config ?? remote.config ?? null;
  }

  const entries = sortFoodEntriesChronologically(
    mergeById<FoodEntry>(remote.entries ?? [], local.entries ?? [], deletedEntries, remoteWins)
  );

  const hasRemoteTemplates =
    Boolean(remoteRaw) && Object.prototype.hasOwnProperty.call(remoteRaw, 'templates') && Array.isArray(remoteRaw?.templates);
  const hasLocalTemplates =
    Boolean(localRaw) && Object.prototype.hasOwnProperty.call(localRaw, 'templates') && Array.isArray(localRaw?.templates);
  const hasTemplates = hasRemoteTemplates || hasLocalTemplates;
  const templates = hasTemplates
    ? mergeById<MealTemplate>(remote.templates ?? [], local.templates ?? [], new Set(), remoteWins)
    : undefined;

  const maxUpdated =
    compareTimestamps(remote.updatedAt, local.updatedAt) >= 0
      ? remote.updatedAt ?? local.updatedAt
      : local.updatedAt ?? remote.updatedAt;

  return {
    config,
    entries,
    ...(hasTemplates ? { templates } : {}),
    ...(typeof maxUpdated === 'string' && maxUpdated ? { updatedAt: maxUpdated } : {}),
  };
}

function pickScalar<T>(
  remoteObj: Partial<VitalisProfile>,
  localObj: Partial<VitalisProfile>,
  key: keyof VitalisProfile,
  remoteNewer: boolean,
  localNewer: boolean,
  fallback: T
): T {
  const hasRemote = key in remoteObj && remoteObj[key] !== undefined;
  const hasLocal = key in localObj && localObj[key] !== undefined;
  const rVal = remoteObj[key] as T;
  const lVal = localObj[key] as T;

  if (remoteNewer) {
    return hasRemote ? rVal : hasLocal ? lVal : fallback;
  }
  if (localNewer) {
    return hasLocal ? lVal : hasRemote ? rVal : fallback;
  }
  // Equal/missing timestamps: prefer non-null value (local first when both set)
  if (hasLocal && lVal !== null) return lVal;
  if (hasRemote && rVal !== null) return rVal;
  if (hasLocal) return lVal;
  if (hasRemote) return rVal;
  return fallback;
}

/**
 * Deterministic entity-level merge between a remote cloud profile and the local profile.
 * Never drops offline entries on either side, respects tombstones in deletedIds,
 * OR-merges habits by date, field-wise merges regional/calibration metrics,
 * and preserves local scan imageDataUrl payloads.
 */
export function mergeProfiles(
  remoteRaw: Partial<VitalisProfile>,
  localRaw: Partial<VitalisProfile>
): VitalisProfile {
  const remote = normalizeProfile(remoteRaw);
  const local = normalizeProfile(localRaw);

  const profileCmp = compareTimestamps(remoteRaw.updatedAt, localRaw.updatedAt);
  const remoteNewer = profileCmp > 0;
  const localNewer = profileCmp < 0;

  const deletedIds = mergeDeletedIds(remote.deletedIds, local.deletedIds);
  const deletedMeasurements = new Set(deletedIds.measurements ?? []);
  const deletedWorkouts = new Set(deletedIds.workouts ?? []);
  const deletedScans = new Set(deletedIds.scans ?? []);
  const deletedGoals = new Set(deletedIds.goals ?? []);
  const deletedLabReports = new Set(deletedIds.labReports ?? []);
  const deletedRegionalHistory = new Set(deletedIds.regionalHistory ?? []);
  const deletedNutritionEntries = new Set(deletedIds.nutritionEntries ?? []);
  const deletedCarePlans = new Set(deletedIds.carePlans ?? []);

  const measurements = sortMeasurementsChronologically(
    mergeById<BodyMeasurement>(
      remote.measurements,
      local.measurements,
      deletedMeasurements,
      remoteNewer
    )
  );
  const workouts = sortWorkoutsChronologically(
    mergeById<WorkoutSetEntry>(remote.workouts, local.workouts, deletedWorkouts, remoteNewer)
  );
  const scans = mergeScans(remote.scans, local.scans, deletedScans, remoteNewer);
  const goals = mergeById<GoalMilestone>(remote.goals, local.goals, deletedGoals, remoteNewer);
  const labReports = mergeLabReports(
    remote.labReports ?? [],
    local.labReports ?? [],
    deletedLabReports,
    remoteNewer
  );
  const carePlans = mergeCarePlans(
    remote.carePlans ?? [],
    local.carePlans ?? [],
    deletedCarePlans,
    remoteNewer
  );
  const trainingPlan = mergeVersionedObject<TrainingPlanConfig>(
    remote.trainingPlan,
    local.trainingPlan,
    Object.prototype.hasOwnProperty.call(remoteRaw, 'trainingPlan') && remoteRaw.trainingPlan !== undefined,
    Object.prototype.hasOwnProperty.call(localRaw, 'trainingPlan') && localRaw.trainingPlan !== undefined,
    remoteRaw.updatedAt,
    localRaw.updatedAt
  );
  const cyclePlan = mergeVersionedObject<CyclePlanConfig>(
    remote.cyclePlan,
    local.cyclePlan,
    Object.prototype.hasOwnProperty.call(remoteRaw, 'cyclePlan') && remoteRaw.cyclePlan !== undefined,
    Object.prototype.hasOwnProperty.call(localRaw, 'cyclePlan') && localRaw.cyclePlan !== undefined,
    remoteRaw.updatedAt,
    localRaw.updatedAt
  );
  const habits = mergeHabits(remote.habits ?? [], local.habits ?? []);
  const regional = mergeRecordFields<RegionalBiometrics>(
    remote.regional,
    local.regional,
    remoteRaw.updatedAt,
    localRaw.updatedAt
  );
  const regionalHistory = sortRegionalHistoryChronologically(
    mergeById<RegionalBiometricsEntry>(
      remote.regionalHistory ?? [],
      local.regionalHistory ?? [],
      deletedRegionalHistory,
      remoteNewer
    )
  );
  const nutrition = mergeNutrition(
    remoteRaw.nutrition,
    localRaw.nutrition,
    deletedNutritionEntries,
    remoteRaw.updatedAt,
    localRaw.updatedAt
  );
  const calibration = mergeRecordFields<ScanCalibration>(
    remote.calibration ?? {},
    local.calibration ?? {},
    remoteRaw.updatedAt,
    localRaw.updatedAt
  );

  const unitSystem = remoteNewer
    ? remoteRaw.unitSystem === 'metric' || remoteRaw.unitSystem === 'imperial'
      ? remoteRaw.unitSystem
      : local.unitSystem
    : localNewer
      ? localRaw.unitSystem === 'metric' || localRaw.unitSystem === 'imperial'
        ? localRaw.unitSystem
        : remote.unitSystem
      : localRaw.unitSystem === 'metric' || remoteRaw.unitSystem === 'metric'
        ? 'metric'
        : 'imperial';

  const heightCm = pickScalar<number | null>(
    remoteRaw,
    localRaw,
    'heightCm',
    remoteNewer,
    localNewer,
    null
  );
  const targetWeightKg = pickScalar<number | null>(
    remoteRaw,
    localRaw,
    'targetWeightKg',
    remoteNewer,
    localNewer,
    null
  );
  const ageYears = pickScalar<number | null>(
    remoteRaw,
    localRaw,
    'ageYears',
    remoteNewer,
    localNewer,
    null
  );
  const biologicalSex = pickScalar<'male' | 'female' | null>(
    remoteRaw,
    localRaw,
    'biologicalSex',
    remoteNewer,
    localNewer,
    null
  );
  const activityMultiplier = pickScalar<number | null>(
    remoteRaw,
    localRaw,
    'activityMultiplier',
    remoteNewer,
    localNewer,
    null
  );
  const privacyPinHash = pickScalar<string | null>(
    remoteRaw,
    localRaw,
    'privacyPinHash',
    remoteNewer,
    localNewer,
    null
  );
  const scanStorageMode = pickScalar<ScanStorageMode | undefined>(
    remoteRaw,
    localRaw,
    'scanStorageMode',
    remoteNewer,
    localNewer,
    undefined
  );
  const scanBgModel = pickScalar<ScanBgModel | undefined>(
    remoteRaw,
    localRaw,
    'scanBgModel',
    remoteNewer,
    localNewer,
    undefined
  );

  const updatedAt =
    profileCmp > 0
      ? remoteRaw.updatedAt
      : profileCmp < 0
        ? localRaw.updatedAt
        : localRaw.updatedAt ?? remoteRaw.updatedAt;

  return {
    unitSystem,
    heightCm: typeof heightCm === 'number' && Number.isFinite(heightCm) ? heightCm : null,
    targetWeightKg:
      typeof targetWeightKg === 'number' && Number.isFinite(targetWeightKg) ? targetWeightKg : null,
    ageYears: typeof ageYears === 'number' && Number.isFinite(ageYears) ? ageYears : null,
    biologicalSex:
      biologicalSex === 'male' || biologicalSex === 'female' ? biologicalSex : null,
    activityMultiplier:
      typeof activityMultiplier === 'number' && Number.isFinite(activityMultiplier)
        ? activityMultiplier
        : null,
    measurements,
    workouts,
    regional,
    regionalHistory,
    nutrition,
    scans,
    goals,
    labReports,
    carePlans,
    ...(trainingPlan !== undefined ? { trainingPlan } : {}),
    ...(cyclePlan !== undefined ? { cyclePlan } : {}),
    calibration,
    privacyPinHash: typeof privacyPinHash === 'string' ? privacyPinHash : null,
    ...(scanStorageMode === 'local_only' ||
    scanStorageMode === 'private_r2' ||
    scanStorageMode === 'e2ee_r2'
      ? { scanStorageMode }
      : {}),
    ...(scanBgModel === 'play_services' || scanBgModel === 'tflite' ? { scanBgModel } : {}),
    habits,
    deletedIds,
    ...(updatedAt ? { updatedAt } : {}),
  };
}
