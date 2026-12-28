import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import type {
  BodyMeasurement,
  BodyRegionId,
  BodyScanRecord,
  CarePlanRecord,
  CyclePlanConfig,
  DeletedIds,
  FoodEntry,
  GoalMilestone,
  HabitDayLog,
  LabReportRecord,
  MealTemplate,
  NutritionConfig,
  RegionalBiometrics,
  RegionalBiometricsEntry,
  ScanBgModel,
  ScanCalibration,
  ScanStorageMode,
  TrainingPlanConfig,
  UnitSystem,
  VitalisProfile,
  WorkoutSetEntry,
} from '../types/health';
import { calculateBmi, sortMeasurementsChronologically } from '../utils/bmiMath';
import { NUTRITION_LEGACY_STORAGE_KEY, type NutritionState } from '../utils/nutrition';
import { applyUserPlanToProfile, PLAN_OWNER_SUB } from '../utils/userPlanData';
import {
  EMPTY_PROFILE,
  labReportContentKey,
  mergeProfiles,
  normalizeProfile,
  sortCarePlansChronologically,
  sortFoodEntriesChronologically,
  sortLabReportsChronologically,
  sortRegionalHistoryChronologically,
  sortScansChronologically,
  sortWorkoutsChronologically,
} from '../utils/profileMerge';
import {
  bytesToDataUrl,
  dataUrlToBytes,
  decryptScanBytes,
  encryptScanBytes,
  isVtlsEnvelope,
} from '../utils/scanCrypto';
import {
  clearScanImagesForUser,
  deleteScanImage,
  getAllScanImagesForUser,
  saveScanImage,
} from '../utils/scanStorage';
import {
  deleteCloudScanImage,
  fetchCloudProfile,
  fetchCloudScanImage,
  fetchCloudScanStatus,
  pushCloudProfile,
  uploadCloudScanImage,
  type CloudScanStatusResponse,
} from '../utils/vitalisApi';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export interface NewMeasurementInput {
  recordedAt: string;
  weightKg: number;
  heightCm: number;
  restingHrBpm?: number;
  waistCm?: number;
  bodyFatPct?: number;
  notes?: string;
}

export interface NewWorkoutSetInput {
  recordedAt: string;
  exercise: string;
  zone: BodyRegionId;
  weightKg: number;
  reps: number;
  sets: number;
  rpe?: number;
  notes?: string;
}

export interface BiometricProfilePatch {
  ageYears?: number | null;
  biologicalSex?: 'male' | 'female' | null;
  activityMultiplier?: number | null;
}

export type RegionalBiometricsPatch = {
  [K in keyof RegionalBiometrics]?: RegionalBiometrics[K] | null;
};

interface HealthContextValue {
  profile: VitalisProfile;
  latestMeasurement: BodyMeasurement | null;
  previousMeasurement: BodyMeasurement | null;
  toast: string | null;
  dismissToast: () => void;
  addMeasurement: (input: NewMeasurementInput) => void;
  updateRegionalBiometrics: (
    patch: RegionalBiometricsPatch,
    label?: string,
    recordedAt?: string
  ) => void;
  deleteRegionalHistoryEntry: (id: string) => void;
  updateNutritionConfig: (config: NutritionConfig | null) => void;
  updateMealTemplates: (templates: MealTemplate[]) => void;
  addFoodEntry: (entry: Omit<FoodEntry, 'id'>) => void;
  deleteFoodEntry: (id: string) => void;
  updateTrainingPlan: (plan: TrainingPlanConfig | null) => void;
  updateCyclePlan: (plan: CyclePlanConfig | null) => void;
  applyUserPlan: (sub: string) => { applied: boolean; reason?: string };
  importMeasurements: (items: NewMeasurementInput[]) => number;
  deleteMeasurement: (id: string) => void;
  addWorkoutSet: (input: NewWorkoutSetInput) => void;
  deleteWorkoutSet: (id: string) => void;
  addBodyScan: (input: Omit<BodyScanRecord, 'id'>) => Promise<void>;
  deleteBodyScan: (id: string) => Promise<void>;
  addGoal: (input: Omit<GoalMilestone, 'id'>) => void;
  updateGoal: (id: string, patch: Partial<Omit<GoalMilestone, 'id'>>) => void;
  deleteGoal: (id: string) => void;
  importLabReports: (reports: LabReportRecord[]) => number;
  deleteLabReport: (id: string) => void;
  importCarePlan: (plan: CarePlanRecord) => void;
  deleteCarePlan: (id: string) => void;
  toggleCareMedicationDose: (planId: string, medicationId: string, dateIso: string) => void;
  toggleCareFollowUp: (planId: string, followUpId: string) => void;
  updateCalibration: (patch: Partial<ScanCalibration>) => void;
  setPrivacyPinHash: (hash: string | null) => void;
  setScanStorageMode: (mode: ScanStorageMode) => void;
  setScanBgModel: (model: ScanBgModel) => void;
  cloudScanStatus: CloudScanStatusResponse | null;
  refreshCloudScanStatus: () => Promise<CloudScanStatusResponse | null>;
  isScanEncryptionUnlocked: boolean;
  unlockScanEncryption: (passphrase: string) => boolean;
  lockScanEncryption: () => void;
  uploadScanToCloud: (
    scanId: string,
    dataUrl: string,
    meta?: { cutout?: boolean; mime?: string }
  ) => Promise<{ ok: boolean; encrypted?: boolean; reason?: string }>;
  fetchScanFromCloud: (
    scanId: string
  ) => Promise<{ ok: boolean; dataUrl?: string; needsPassphrase?: boolean; reason?: string }>;
  deleteCloudScan: (scanId: string) => Promise<void>;
  setBiometricProfile: (patch: BiometricProfilePatch) => void;
  toggleHabitForDate: (date: string, key: keyof Omit<HabitDayLog, 'date'>) => void;
  setUnitSystem: (unit: UnitSystem) => void;
  setTargetWeightKg: (kg: number | null) => void;
  clearLocalCache: () => void;
  clearAllData: () => void;
  syncStatus: CloudSyncStatus;
  lastSyncedAt: string | null;
  syncNow: () => Promise<void>;
}

const HealthContext = createContext<HealthContextValue | null>(null);

function storageKeyForUser(sub: string): string {
  return `vitalis_profile_${sub}`;
}

function dirtyKeyForUser(sub: string): string {
  return `vitalis_dirty_${sub}`;
}

function stripScanImages(profile: VitalisProfile): VitalisProfile {
  return {
    ...profile,
    scans: profile.scans.map((scan) => ({
      ...scan,
      imageDataUrl: '',
    })),
  };
}

function loadLocalProfileForUser(sub: string): VitalisProfile {
  try {
    const raw = window.localStorage.getItem(storageKeyForUser(sub));
    if (!raw) return normalizeProfile(EMPTY_PROFILE);
    return normalizeProfile(JSON.parse(raw) as Partial<VitalisProfile>);
  } catch {
    return normalizeProfile(EMPTY_PROFILE);
  }
}

function saveLocalProfileForUser(sub: string, profile: VitalisProfile): void {
  try {
    window.localStorage.setItem(storageKeyForUser(sub), JSON.stringify(stripScanImages(profile)));
  } catch {
    // Ignore storage write errors
  }
}

function loadDirtyFlag(sub: string): boolean {
  try {
    return window.localStorage.getItem(dirtyKeyForUser(sub)) === '1';
  } catch {
    return false;
  }
}

function saveDirtyFlag(sub: string, dirty: boolean): void {
  try {
    if (dirty) window.localStorage.setItem(dirtyKeyForUser(sub), '1');
    else window.localStorage.removeItem(dirtyKeyForUser(sub));
  } catch {
    // Ignore storage write errors
  }
}

function loadLegacyNutrition(): NutritionState | null {
  try {
    const raw = window.localStorage.getItem(NUTRITION_LEGACY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NutritionState>;
    const config = parsed.config && typeof parsed.config === 'object' ? parsed.config : null;
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    if (!config && entries.length === 0) return null;
    return { config, entries };
  } catch {
    return null;
  }
}

function normalizeRecordedAtIso(recordedAt?: string): string {
  if (!recordedAt || !recordedAt.trim()) return new Date().toISOString();
  const trimmed = recordedAt.trim();
  const localMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localMatch) {
    const [, y, m, d, hh, mm, ss] = localMatch;
    const dt = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss || '0'));
    if (Number.isFinite(dt.getTime())) return dt.toISOString();
  }
  const parsed = new Date(trimmed);
  if (Number.isFinite(parsed.getTime())) return parsed.toISOString();
  return new Date().toISOString();
}

const MAX_KEEPALIVE_BYTES = 60_000;
const MAX_CONFLICT_RETRIES = 3;

function addDeletedId(
  deletedIds: DeletedIds | undefined,
  bucket: keyof DeletedIds,
  id: string
): DeletedIds {
  const current = deletedIds?.[bucket] ?? [];
  const nextSet = new Set(current);
  nextSet.add(id);
  return {
    ...(deletedIds ?? {}),
    [bucket]: Array.from(nextSet).sort(),
  };
}

function hasLocalDiffFromRemote(remote: VitalisProfile, merged: VitalisProfile): boolean {
  const r = stripScanImages(remote);
  const m = stripScanImages(merged);
  const { updatedAt: _ru, ...rRest } = r;
  const { updatedAt: _mu, ...mRest } = m;
  return JSON.stringify(rRest) !== JSON.stringify(mRest);
}

export function HealthProvider({ children }: { children: React.ReactNode }) {
  const { user, authToken, authenticated } = useAuth();
  const [profile, setProfile] = useState<VitalisProfile>(() => normalizeProfile(EMPTY_PROFILE));
  const [toast, setToast] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [cloudScanStatus, setCloudScanStatus] = useState<CloudScanStatusResponse | null>(null);
  const [isScanEncryptionUnlocked, setIsScanEncryptionUnlocked] = useState(false);

  const profileRef = useRef<VitalisProfile>(normalizeProfile(EMPTY_PROFILE));
  const e2eePassphraseRef = useRef<string | null>(null);
  const cloudReadyRef = useRef(false);
  const versionRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);
  const pushTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);
  const activeSubRef = useRef<string | null>(null);
  const authTokenRef = useRef<string | null>(authToken);
  const authenticatedRef = useRef<boolean>(authenticated);

  authTokenRef.current = authToken;
  authenticatedRef.current = authenticated;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(t);
  }, [toast]);

  const cancelPendingPush = useCallback(() => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
  }, []);

  const commitProfileState = useCallback((next: VitalisProfile, sub?: string | null) => {
    profileRef.current = next;
    setProfile(next);
    if (sub) {
      saveLocalProfileForUser(sub, next);
    }
  }, []);

  const markDirty = useCallback((sub: string, dirty: boolean) => {
    dirtyRef.current = dirty;
    saveDirtyFlag(sub, dirty);
  }, []);

  const pushProfileWithRetry = useCallback(
    async (
      sub: string,
      payload: VitalisProfile,
      baseVersion: number | null,
      opts?: { keepalive?: boolean }
    ): Promise<boolean> => {
      const token = authTokenRef.current;

      const attempt = async (body: VitalisProfile, version: number | null) => {
        const serializedLen = opts?.keepalive ? JSON.stringify(body).length : 0;
        const safeKeepalive = Boolean(opts?.keepalive && serializedLen <= MAX_KEEPALIVE_BYTES);
        return pushCloudProfile(token, body, version, safeKeepalive);
      };

      let currentPayload = stripScanImages(payload);
      let currentVersion = baseVersion;

      for (let i = 0; i <= MAX_CONFLICT_RETRIES; i += 1) {
        const res = await attempt(currentPayload, currentVersion);
        if (res.ok) {
          if (activeSubRef.current !== sub) return true;
          versionRef.current = res.version;
          markDirty(sub, false);
          setLastSyncedAt(res.updatedAt);
          setSyncStatus('synced');
          return true;
        }

        if (activeSubRef.current !== sub) return false;
        const reMerged = mergeProfiles(res.profile, profileRef.current);
        commitProfileState(reMerged, sub);
        versionRef.current = res.version;
        currentPayload = stripScanImages(reMerged);
        currentVersion = res.version;
      }

      if (activeSubRef.current !== sub) return false;
      markDirty(sub, true);
      setSyncStatus('error');
      return false;
    },
    [commitProfileState, markDirty]
  );

  const flushPendingPush = useCallback(async (opts?: { keepalive?: boolean }) => {
    const sub = activeSubRef.current;
    if (!sub || !authenticatedRef.current || !cloudReadyRef.current) return;
    if (!dirtyRef.current && pushTimerRef.current === null) return;
    cancelPendingPush();
    setSyncStatus('syncing');
    try {
      await pushProfileWithRetry(sub, profileRef.current, versionRef.current, opts);
    } catch {
      if (activeSubRef.current === sub) {
        markDirty(sub, true);
        setSyncStatus('error');
      }
    }
  }, [cancelPendingPush, markDirty, pushProfileWithRetry]);

  // Pull cloud profile, merge with local synchronously loaded snapshot, and push if dirty/missing
  const syncNow = useCallback(async () => {
    const sub = user?.sub;
    if (!authenticatedRef.current || !sub) return;
    if (syncInFlightRef.current) return;

    // Ensure ref holds latest localStorage state even if invoked before effect flush
    if (activeSubRef.current !== sub) {
      activeSubRef.current = sub;
      const localInit = loadLocalProfileForUser(sub);
      profileRef.current = localInit;
      dirtyRef.current = loadDirtyFlag(sub);
      setProfile(localInit);
    }

    cancelPendingPush();
    syncInFlightRef.current = true;
    setSyncStatus('syncing');

    try {
      const remote = await fetchCloudProfile(authTokenRef.current);
      if (activeSubRef.current !== sub) return;

      const localSnapshot = profileRef.current;

      if (remote.exists && remote.profile) {
        versionRef.current = remote.version;
        const remoteNormalized = normalizeProfile(remote.profile);
        const merged = mergeProfiles(remote.profile, localSnapshot);
        commitProfileState(merged, sub);

        const shouldPush =
          dirtyRef.current || hasLocalDiffFromRemote(remoteNormalized, merged);

        if (shouldPush) {
          await pushProfileWithRetry(sub, merged, remote.version);
        } else {
          markDirty(sub, false);
          setLastSyncedAt(remote.updatedAt);
          setSyncStatus('synced');
        }
      } else {
        versionRef.current = null;
        await pushProfileWithRetry(sub, localSnapshot, null);
      }

      if (activeSubRef.current === sub) {
        cloudReadyRef.current = true;
      }
    } catch {
      if (activeSubRef.current === sub) {
        setSyncStatus('error');
      }
    } finally {
      syncInFlightRef.current = false;
    }
  }, [cancelPendingPush, commitProfileState, markDirty, pushProfileWithRetry, user?.sub]);

  // Load localStorage synchronously into ref whenever user changes, then hydrate IndexedDB scans & sync
  useEffect(() => {
    let cancelled = false;
    cancelPendingPush();
    cloudReadyRef.current = false;
    versionRef.current = null;

    if (!user?.sub) {
      activeSubRef.current = null;
      dirtyRef.current = false;
      e2eePassphraseRef.current = null;
      setIsScanEncryptionUnlocked(false);
      setCloudScanStatus(null);
      const empty = normalizeProfile(EMPTY_PROFILE);
      profileRef.current = empty;
      setProfile(empty);
      setSyncStatus('idle');
      setLastSyncedAt(null);
      return;
    }

    const userSub = user.sub;
    activeSubRef.current = userSub;
    let baseProfile = loadLocalProfileForUser(userSub);
    let dirty = loadDirtyFlag(userSub);

    // One-time migration from legacy vitalis.nutrition.v1 storage key into profile.nutrition
    const hasNutrition =
      Boolean(baseProfile.nutrition?.config) || (baseProfile.nutrition?.entries?.length ?? 0) > 0;
    if (!hasNutrition) {
      const legacyNutrition = loadLegacyNutrition();
      if (legacyNutrition) {
        const nowIso = new Date().toISOString();
        baseProfile = normalizeProfile({
          ...baseProfile,
          nutrition: {
            config: legacyNutrition.config,
            entries: legacyNutrition.entries,
            updatedAt: nowIso,
          },
          updatedAt: nowIso,
        });
        dirty = true;
        saveLocalProfileForUser(userSub, baseProfile);
        saveDirtyFlag(userSub, true);
        try {
          window.localStorage.removeItem(NUTRITION_LEGACY_STORAGE_KEY);
        } catch {
          // Ignore storage removal errors
        }
      }
    }

    dirtyRef.current = dirty;
    profileRef.current = baseProfile;
    setProfile(baseProfile);

    if (baseProfile.scans.length > 0) {
      void getAllScanImagesForUser(userSub).then((imagesMap) => {
        if (cancelled || activeSubRef.current !== userSub) return;
        const hydrated: VitalisProfile = {
          ...profileRef.current,
          scans: profileRef.current.scans.map((scan) =>
            imagesMap[scan.id] ? { ...scan, imageDataUrl: imagesMap[scan.id] } : scan
          ),
        };
        profileRef.current = hydrated;
        setProfile(hydrated);
      });
    }

    if (authenticated) {
      void syncNow();
      void fetchCloudScanStatus(authTokenRef.current)
        .then((status) => {
          if (!cancelled && activeSubRef.current === userSub) {
            setCloudScanStatus(status);
          }
        })
        .catch(() => {
          if (!cancelled && activeSubRef.current === userSub) {
            setCloudScanStatus(null);
          }
        });
    } else {
      setSyncStatus('idle');
      setCloudScanStatus(null);
    }

    return () => {
      cancelled = true;
      cancelPendingPush();
    };
  }, [authenticated, cancelPendingPush, syncNow, user?.sub]);

  // Flush pending push on online, visibilitychange (hidden), and pagehide
  useEffect(() => {
    const onOnline = () => {
      if (!authenticatedRef.current || !activeSubRef.current) return;
      if (dirtyRef.current || !cloudReadyRef.current) {
        void syncNow();
      } else {
        void flushPendingPush();
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushPendingPush({ keepalive: true });
      }
    };
    const onPageHide = () => {
      void flushPendingPush({ keepalive: true });
    };

    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, [flushPendingPush, syncNow]);

  const persist = useCallback(
    (nextRaw: VitalisProfile) => {
      const stamped: VitalisProfile = {
        ...nextRaw,
        updatedAt: new Date().toISOString(),
      };
      const sub = activeSubRef.current;
      commitProfileState(stamped, sub);
      if (!sub) return;

      markDirty(sub, true);

      if (authenticatedRef.current && cloudReadyRef.current) {
        cancelPendingPush();
        setSyncStatus('syncing');
        pushTimerRef.current = window.setTimeout(() => {
          pushTimerRef.current = null;
          void pushProfileWithRetry(sub, profileRef.current, versionRef.current).catch(() => {
            if (activeSubRef.current === sub) {
              markDirty(sub, true);
              setSyncStatus('error');
            }
          });
        }, 700);
      }
    },
    [cancelPendingPush, commitProfileState, markDirty, pushProfileWithRetry]
  );

  const addMeasurement = useCallback(
    (input: NewMeasurementInput) => {
      const cur = profileRef.current;
      const weightKg = Math.round(input.weightKg * 100) / 100;
      const heightCm = Math.round(input.heightCm * 10) / 10;
      const bmi = calculateBmi(weightKg, heightCm);
      const entry: BodyMeasurement = {
        id: crypto.randomUUID(),
        recordedAt: input.recordedAt,
        weightKg,
        heightCm,
        bmi,
        restingHrBpm: input.restingHrBpm,
        waistCm: input.waistCm,
        bodyFatPct: input.bodyFatPct,
        notes: input.notes?.trim() || undefined,
      };
      const nextRegional: RegionalBiometrics = {
        ...cur.regional,
        ...(typeof input.bodyFatPct === 'number'
          ? { bodyFatPct: input.bodyFatPct, updatedAt: new Date().toISOString() }
          : {}),
      };
      persist({
        ...cur,
        heightCm: entry.heightCm,
        regional: nextRegional,
        measurements: sortMeasurementsChronologically([...cur.measurements, entry]),
      });
      showToast(`Logged body check-in · BMI ${bmi.toFixed(1)}`);
    },
    [persist, showToast]
  );

  const updateRegionalBiometrics = useCallback(
    (patch: RegionalBiometricsPatch, label = 'Regional metrics', recordedAt?: string) => {
      const cur = profileRef.current;
      const nowIso = new Date().toISOString();
      const entryRecordedAt = normalizeRecordedAtIso(recordedAt);
      const nextRegional: RegionalBiometrics = { ...cur.regional };
      const mutable = nextRegional as Record<string, unknown>;
      const loggedValues: Record<string, number> = {};
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) continue;
        if (v === null) {
          delete mutable[k];
        } else {
          mutable[k] = v;
          if (k !== 'updatedAt' && typeof v === 'number' && Number.isFinite(v)) {
            loggedValues[k] = v;
          }
        }
      }
      nextRegional.updatedAt = nowIso;

      const existingHistory = cur.regionalHistory ?? [];
      const nextHistory = [...existingHistory];
      if (nextHistory.length === 0) {
        const snapshotValues: Record<string, number> = {};
        for (const [k, v] of Object.entries(cur.regional)) {
          if (k !== 'updatedAt' && typeof v === 'number' && Number.isFinite(v)) {
            snapshotValues[k] = v;
          }
        }
        if (Object.keys(snapshotValues).length > 0) {
          nextHistory.push({
            id: crypto.randomUUID(),
            recordedAt: cur.regional.updatedAt || nowIso,
            source: 'Previous snapshot',
            values: snapshotValues,
          });
        }
      }
      if (Object.keys(loggedValues).length > 0) {
        nextHistory.push({
          id: crypto.randomUUID(),
          recordedAt: entryRecordedAt,
          source: label,
          values: loggedValues,
        });
      }

      persist({
        ...cur,
        regional: nextRegional,
        regionalHistory: sortRegionalHistoryChronologically(nextHistory),
      });
      showToast(`Saved ${label.toLowerCase()}`);
    },
    [persist, showToast]
  );

  const deleteRegionalHistoryEntry = useCallback(
    (id: string) => {
      const cur = profileRef.current;
      const nextHistory = (cur.regionalHistory ?? []).filter((e) => e.id !== id);
      const prevDeleted = cur.deletedIds?.regionalHistory ?? [];
      const deletedRegionalHistory = prevDeleted.includes(id) ? prevDeleted : [...prevDeleted, id];
      persist({
        ...cur,
        regionalHistory: nextHistory,
        deletedIds: {
          ...cur.deletedIds,
          regionalHistory: deletedRegionalHistory,
        },
      });
      showToast('Removed metric history entry');
    },
    [persist, showToast]
  );

  const updateNutritionConfig = useCallback(
    (config: NutritionConfig | null) => {
      const cur = profileRef.current;
      const nowIso = new Date().toISOString();
      persist({
        ...cur,
        nutrition: {
          config,
          entries: cur.nutrition?.entries ?? [],
          ...(cur.nutrition?.templates !== undefined ? { templates: cur.nutrition.templates } : {}),
          updatedAt: nowIso,
        },
      });
      showToast(config ? 'Nutrition profile saved' : 'Nutrition profile cleared');
    },
    [persist, showToast]
  );

  const updateMealTemplates = useCallback(
    (templates: MealTemplate[]) => {
      const cur = profileRef.current;
      const nowIso = new Date().toISOString();
      persist({
        ...cur,
        nutrition: {
          config: cur.nutrition?.config ?? null,
          entries: cur.nutrition?.entries ?? [],
          templates,
          updatedAt: nowIso,
        },
      });
      showToast('Meal templates updated');
    },
    [persist, showToast]
  );

  const addFoodEntry = useCallback(
    (input: Omit<FoodEntry, 'id'>) => {
      const cur = profileRef.current;
      const nowIso = new Date().toISOString();
      const entry: FoodEntry = {
        ...input,
        id: crypto.randomUUID(),
        loggedAt: normalizeRecordedAtIso(input.loggedAt),
      };
      persist({
        ...cur,
        nutrition: {
          config: cur.nutrition?.config ?? null,
          entries: sortFoodEntriesChronologically([...(cur.nutrition?.entries ?? []), entry]),
          ...(cur.nutrition?.templates !== undefined ? { templates: cur.nutrition.templates } : {}),
          updatedAt: nowIso,
        },
      });
      showToast(`Logged ${entry.name}`);
    },
    [persist, showToast]
  );

  const deleteFoodEntry = useCallback(
    (id: string) => {
      const cur = profileRef.current;
      const nowIso = new Date().toISOString();
      persist({
        ...cur,
        nutrition: {
          config: cur.nutrition?.config ?? null,
          entries: (cur.nutrition?.entries ?? []).filter((e) => e.id !== id),
          ...(cur.nutrition?.templates !== undefined ? { templates: cur.nutrition.templates } : {}),
          updatedAt: nowIso,
        },
        deletedIds: addDeletedId(cur.deletedIds, 'nutritionEntries', id),
      });
      showToast('Food entry removed');
    },
    [persist, showToast]
  );

  const updateTrainingPlan = useCallback(
    (plan: TrainingPlanConfig | null) => {
      const nowIso = new Date().toISOString();
      persist({
        ...profileRef.current,
        trainingPlan: plan ? { ...plan, updatedAt: nowIso } : null,
      });
      showToast(plan ? 'Training plan saved' : 'Training plan cleared');
    },
    [persist, showToast]
  );

  const updateCyclePlan = useCallback(
    (plan: CyclePlanConfig | null) => {
      const nowIso = new Date().toISOString();
      persist({
        ...profileRef.current,
        cyclePlan: plan ? { ...plan, updatedAt: nowIso } : null,
      });
      showToast(plan ? '90-day cycle plan saved' : '90-day cycle plan cleared');
    },
    [persist, showToast]
  );

  const applyUserPlan = useCallback(
    (sub: string): { applied: boolean; reason?: string } => {
      if (sub !== PLAN_OWNER_SUB) {
        return {
          applied: false,
          reason: `Saved plan import is only available for ${PLAN_OWNER_SUB}.`,
        };
      }
      try {
        const nowIso = new Date().toISOString();
        const next = applyUserPlanToProfile(profileRef.current, sub, nowIso);
        persist(next);
        showToast('Saved plan imported');
        return { applied: true };
      } catch (err) {
        return {
          applied: false,
          reason: err instanceof Error ? err.message : 'Failed to apply saved plan.',
        };
      }
    },
    [persist, showToast]
  );

  const importMeasurements = useCallback(
    (items: NewMeasurementInput[]): number => {
      if (items.length === 0) return 0;
      const cur = profileRef.current;
      const newEntries: BodyMeasurement[] = items.map((input) => {
        const weightKg = Math.round(input.weightKg * 100) / 100;
        const heightCm = Math.round(input.heightCm * 10) / 10;
        return {
          id: crypto.randomUUID(),
          recordedAt: input.recordedAt,
          weightKg,
          heightCm,
          bmi: calculateBmi(weightKg, heightCm),
          restingHrBpm: input.restingHrBpm,
          waistCm: input.waistCm,
          bodyFatPct: input.bodyFatPct,
          notes: input.notes?.trim() || 'Imported via FHIR R4',
        };
      });
      const merged = sortMeasurementsChronologically([...cur.measurements, ...newEntries]);
      const latestHeight = merged[merged.length - 1]?.heightCm ?? cur.heightCm;
      persist({
        ...cur,
        heightCm: latestHeight,
        measurements: merged,
      });
      showToast(`Imported ${newEntries.length} FHIR observation record(s)`);
      return newEntries.length;
    },
    [persist, showToast]
  );

  const deleteMeasurement = useCallback(
    (id: string) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        measurements: cur.measurements.filter((m) => m.id !== id),
        deletedIds: addDeletedId(cur.deletedIds, 'measurements', id),
      });
      showToast('Measurement removed');
    },
    [persist, showToast]
  );

  const addWorkoutSet = useCallback(
    (input: NewWorkoutSetInput) => {
      const cur = profileRef.current;
      const entry: WorkoutSetEntry = {
        id: crypto.randomUUID(),
        recordedAt: input.recordedAt,
        exercise: input.exercise.trim(),
        zone: input.zone,
        weightKg: Math.max(0, Math.round(input.weightKg * 100) / 100),
        reps: Math.max(1, Math.round(input.reps)),
        sets: Math.max(1, Math.round(input.sets)),
        rpe: input.rpe,
        notes: input.notes?.trim() || undefined,
      };
      persist({
        ...cur,
        workouts: sortWorkoutsChronologically([...cur.workouts, entry]),
      });
      showToast(`Logged ${entry.exercise} (${entry.sets}×${entry.reps})`);
    },
    [persist, showToast]
  );

  const deleteWorkoutSet = useCallback(
    (id: string) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        workouts: cur.workouts.filter((w) => w.id !== id),
        deletedIds: addDeletedId(cur.deletedIds, 'workouts', id),
      });
      showToast('Workout entry removed');
    },
    [persist, showToast]
  );

  const refreshCloudScanStatus = useCallback(async (): Promise<CloudScanStatusResponse | null> => {
    if (!authenticatedRef.current) {
      setCloudScanStatus(null);
      return null;
    }
    try {
      const status = await fetchCloudScanStatus(authTokenRef.current);
      setCloudScanStatus(status);
      return status;
    } catch {
      return null;
    }
  }, []);

  const unlockScanEncryption = useCallback(
    (passphrase: string): boolean => {
      const trimmed = passphrase;
      if (!trimmed || trimmed.length === 0) return false;
      e2eePassphraseRef.current = trimmed;
      setIsScanEncryptionUnlocked(true);
      showToast('E2EE passphrase unlocked for this session');
      return true;
    },
    [showToast]
  );

  const lockScanEncryption = useCallback(() => {
    e2eePassphraseRef.current = null;
    setIsScanEncryptionUnlocked(false);
    showToast('E2EE passphrase locked');
  }, [showToast]);

  const uploadScanToCloud = useCallback(
    async (
      scanId: string,
      dataUrl: string,
      meta?: { cutout?: boolean; mime?: string }
    ): Promise<{ ok: boolean; encrypted?: boolean; reason?: string }> => {
      const mode: ScanStorageMode = profileRef.current.scanStorageMode ?? 'local_only';
      if (mode === 'local_only') {
        return { ok: false, reason: 'Cloud scan storage is set to Local Only.' };
      }
      if (!authenticatedRef.current) {
        return { ok: false, reason: 'Sign in with PyIntel to back up scans to R2.' };
      }

      const encrypted = mode === 'e2ee_r2';
      const passphrase = e2eePassphraseRef.current;
      if (encrypted && !passphrase) {
        return {
          ok: false,
          reason: 'Saved locally — unlock your E2EE passphrase to back up this scan.',
        };
      }

      let decoded: { bytes: Uint8Array; mime: string };
      try {
        decoded = dataUrlToBytes(dataUrl);
      } catch {
        return { ok: false, reason: 'Could not encode scan image for upload.' };
      }

      const mime = (meta?.mime || decoded.mime || 'image/webp').toLowerCase();
      const cutout = Boolean(meta?.cutout);

      try {
        const payload = encrypted
          ? await encryptScanBytes(decoded.bytes, passphrase!)
          : decoded.bytes;
        await uploadCloudScanImage(authTokenRef.current, scanId, payload, {
          encrypted,
          mime,
          cutout,
        });
        const cur = profileRef.current;
        const nextScans = cur.scans.map((s) =>
          s.id === scanId
            ? {
                ...s,
                cloudStored: true,
                cloudEncrypted: encrypted,
                cutoutRemoved: cutout || s.cutoutRemoved,
                imageMime: mime,
              }
            : s
        );
        persist({ ...cur, scans: nextScans });
        return { ok: true, encrypted };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Cloud scan upload failed.';
        return { ok: false, reason: msg };
      }
    },
    [persist]
  );

  const fetchScanFromCloud = useCallback(
    async (
      scanId: string
    ): Promise<{ ok: boolean; dataUrl?: string; needsPassphrase?: boolean; reason?: string }> => {
      if (!authenticatedRef.current) {
        return { ok: false, reason: 'Sign in with PyIntel to fetch cloud scans.' };
      }
      const sub = activeSubRef.current;
      try {
        const remote = await fetchCloudScanImage(authTokenRef.current, scanId);
        const needsDecrypt = remote.encrypted || isVtlsEnvelope(remote.bytes);
        let plainBytes = remote.bytes;
        if (needsDecrypt) {
          const passphrase = e2eePassphraseRef.current;
          if (!passphrase) {
            return {
              ok: false,
              needsPassphrase: true,
              reason: 'Unlock your E2EE passphrase to decrypt this scan.',
            };
          }
          plainBytes = await decryptScanBytes(remote.bytes, passphrase);
        }
        const mime = remote.mime || 'image/webp';
        const dataUrl = bytesToDataUrl(plainBytes, mime);
        if (sub) {
          await saveScanImage(sub, scanId, dataUrl);
        }
        if (activeSubRef.current === sub) {
          const cur = profileRef.current;
          const next: VitalisProfile = {
            ...cur,
            scans: cur.scans.map((s) =>
              s.id === scanId
                ? {
                    ...s,
                    imageDataUrl: dataUrl,
                    cloudStored: true,
                    cloudEncrypted: needsDecrypt,
                    cutoutRemoved: remote.cutout || s.cutoutRemoved,
                    imageMime: mime,
                  }
                : s
            ),
          };
          profileRef.current = next;
          setProfile(next);
        }
        return { ok: true, dataUrl };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not fetch scan from R2.';
        return { ok: false, reason: msg };
      }
    },
    []
  );

  const deleteCloudScan = useCallback(async (scanId: string): Promise<void> => {
    if (!authenticatedRef.current) return;
    try {
      await deleteCloudScanImage(authTokenRef.current, scanId);
    } catch {
      // Best-effort delete (e.g., offline or R2 disabled)
    }
  }, []);

  const addBodyScan = useCallback(
    async (input: Omit<BodyScanRecord, 'id'>) => {
      const id = crypto.randomUUID();
      const sub = activeSubRef.current;
      if (sub && input.imageDataUrl) {
        await saveScanImage(sub, id, input.imageDataUrl);
      }
      const cur = profileRef.current;
      const entry: BodyScanRecord = {
        ...input,
        id,
        notes: input.notes?.trim() || undefined,
      };
      persist({
        ...cur,
        scans: sortScansChronologically([...cur.scans, entry]),
      });

      const mode: ScanStorageMode = cur.scanStorageMode ?? 'local_only';
      if (mode !== 'local_only' && authenticatedRef.current && input.imageDataUrl) {
        const uploadRes = await uploadScanToCloud(id, input.imageDataUrl, {
          cutout: input.cutoutRemoved,
          mime: input.imageMime,
        });
        if (uploadRes.ok) {
          showToast(
            uploadRes.encrypted
              ? `Saved ${input.angle} scan (E2EE backed up to R2)`
              : `Saved ${input.angle} scan (backed up to R2)`
          );
        } else {
          showToast(uploadRes.reason || `Saved ${input.angle} scan on-device`);
        }
        return;
      }

      showToast(`Saved ${input.angle} scan on-device`);
    },
    [persist, showToast, uploadScanToCloud]
  );

  const deleteBodyScan = useCallback(
    async (id: string) => {
      const existing = profileRef.current.scans.find((s) => s.id === id);
      await deleteScanImage(id);
      if (existing?.cloudStored) {
        void deleteCloudScan(id);
      }
      const cur = profileRef.current;
      persist({
        ...cur,
        scans: cur.scans.filter((s) => s.id !== id),
        deletedIds: addDeletedId(cur.deletedIds, 'scans', id),
      });
      showToast(existing?.cloudStored ? 'Scan removed from device & cloud' : 'Scan removed from device');
    },
    [deleteCloudScan, persist, showToast]
  );

  const addGoal = useCallback(
    (input: Omit<GoalMilestone, 'id'>) => {
      const cur = profileRef.current;
      const entry: GoalMilestone = {
        ...input,
        id: crypto.randomUUID(),
        title: input.title.trim(),
        unit: input.unit.trim(),
        notes: input.notes?.trim() || undefined,
      };
      persist({
        ...cur,
        goals: [...cur.goals, entry],
      });
      showToast(`Added goal · ${entry.title}`);
    },
    [persist, showToast]
  );

  const updateGoal = useCallback(
    (id: string, patch: Partial<Omit<GoalMilestone, 'id'>>) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        goals: cur.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)),
      });
      showToast('Goal updated');
    },
    [persist, showToast]
  );

  const deleteGoal = useCallback(
    (id: string) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        goals: cur.goals.filter((g) => g.id !== id),
        deletedIds: addDeletedId(cur.deletedIds, 'goals', id),
      });
      showToast('Goal removed');
    },
    [persist, showToast]
  );

  const importLabReports = useCallback(
    (incoming: LabReportRecord[]): number => {
      if (incoming.length === 0) return 0;
      const cur = profileRef.current;
      const byKey = new Map<string, LabReportRecord>();
      for (const existing of cur.labReports ?? []) {
        byKey.set(labReportContentKey(existing), existing);
      }
      for (const report of incoming) {
        byKey.set(labReportContentKey(report), report);
      }
      const merged = sortLabReportsChronologically(Array.from(byKey.values()));
      persist({
        ...cur,
        labReports: merged,
      });
      const markerTotal = incoming.reduce((acc, r) => acc + r.markers.length, 0);
      showToast(`Saved ${incoming.length} lab report(s) · ${markerTotal} biomarkers`);
      return incoming.length;
    },
    [persist, showToast]
  );

  const deleteLabReport = useCallback(
    (id: string) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        labReports: (cur.labReports ?? []).filter((r) => r.id !== id),
        deletedIds: addDeletedId(cur.deletedIds, 'labReports', id),
      });
      showToast('Lab report removed');
    },
    [persist, showToast]
  );

  const importCarePlan = useCallback(
    (plan: CarePlanRecord) => {
      const cur = profileRef.current;
      const existing = (cur.carePlans ?? []).filter((p) => p.id !== plan.id);
      const next = sortCarePlansChronologically([...existing, plan]);
      const nextDeleted = cur.deletedIds?.carePlans?.filter((id) => id !== plan.id);
      persist({
        ...cur,
        carePlans: next,
        ...(cur.deletedIds
          ? {
              deletedIds: {
                ...cur.deletedIds,
                ...(nextDeleted && nextDeleted.length > 0 ? { carePlans: nextDeleted } : {}),
              },
            }
          : {}),
      });
      showToast(
        `Saved care plan · ${plan.medications.length} med(s), ${plan.followUps.length} follow-up(s)`
      );
    },
    [persist, showToast]
  );

  const deleteCarePlan = useCallback(
    (id: string) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        carePlans: (cur.carePlans ?? []).filter((p) => p.id !== id),
        deletedIds: addDeletedId(cur.deletedIds, 'carePlans', id),
      });
      showToast('Care plan removed');
    },
    [persist, showToast]
  );

  const toggleCareMedicationDose = useCallback(
    (planId: string, medicationId: string, dateIso: string) => {
      const cur = profileRef.current;
      const nextPlans = (cur.carePlans ?? []).map((p) => {
        if (p.id !== planId) return p;
        return {
          ...p,
          medications: p.medications.map((m) => {
            if (m.id !== medicationId) return m;
            const existing = m.takenDates ?? [];
            const hasDate = existing.includes(dateIso);
            const takenDates = hasDate
              ? existing.filter((d) => d !== dateIso)
              : [...existing, dateIso].sort();
            return { ...m, takenDates };
          }),
        };
      });
      persist({ ...cur, carePlans: nextPlans });
    },
    [persist]
  );

  const toggleCareFollowUp = useCallback(
    (planId: string, followUpId: string) => {
      const cur = profileRef.current;
      const nowIso = new Date().toISOString();
      const nextPlans = (cur.carePlans ?? []).map((p) => {
        if (p.id !== planId) return p;
        return {
          ...p,
          followUps: p.followUps.map((f) => {
            if (f.id !== followUpId) return f;
            const completed = !f.completed;
            return {
              ...f,
              completed,
              ...(completed ? { completedAt: nowIso } : { completedAt: undefined }),
            };
          }),
        };
      });
      persist({ ...cur, carePlans: nextPlans });
    },
    [persist]
  );

  const updateCalibration = useCallback(
    (patch: Partial<ScanCalibration>) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        calibration: {
          ...(cur.calibration ?? {}),
          ...patch,
          updatedAt: new Date().toISOString(),
        },
      });
      showToast('Saved personal scan calibration');
    },
    [persist, showToast]
  );

  const setPrivacyPinHash = useCallback(
    (privacyPinHash: string | null) => {
      const cur = profileRef.current;
      persist({
        ...cur,
        privacyPinHash,
      });
      showToast(privacyPinHash ? 'Vault PIN lock enabled' : 'Vault PIN lock removed');
    },
    [persist, showToast]
  );

  const setScanStorageMode = useCallback(
    (scanStorageMode: ScanStorageMode) => {
      const cur = profileRef.current;
      persist({ ...cur, scanStorageMode });
      const label =
        scanStorageMode === 'local_only'
          ? 'Local Only'
          : scanStorageMode === 'private_r2'
            ? 'Private Auth-Gated R2'
            : 'Zero-Knowledge E2EE in R2';
      showToast(`Scan backup mode: ${label}`);
    },
    [persist, showToast]
  );

  const setScanBgModel = useCallback(
    (scanBgModel: ScanBgModel) => {
      const cur = profileRef.current;
      persist({ ...cur, scanBgModel });
      showToast(
        scanBgModel === 'play_services'
          ? 'BG model preference: Play Services Subject Segmentation'
          : 'BG model preference: TFLite Selfie Segmenter'
      );
    },
    [persist, showToast]
  );

  const setBiometricProfile = useCallback(
    (patch: BiometricProfilePatch) => {
      const cur = profileRef.current;
      const next: VitalisProfile = { ...cur };
      if (patch.ageYears !== undefined) {
        next.ageYears =
          patch.ageYears !== null && Number.isFinite(patch.ageYears) ? patch.ageYears : null;
      }
      if (patch.biologicalSex !== undefined) {
        next.biologicalSex =
          patch.biologicalSex === 'male' || patch.biologicalSex === 'female'
            ? patch.biologicalSex
            : null;
      }
      if (patch.activityMultiplier !== undefined) {
        next.activityMultiplier =
          patch.activityMultiplier !== null && Number.isFinite(patch.activityMultiplier)
            ? patch.activityMultiplier
            : null;
      }
      persist(next);
      showToast('Saved biometric profile');
    },
    [persist, showToast]
  );

  const toggleHabitForDate = useCallback(
    (date: string, key: keyof Omit<HabitDayLog, 'date'>) => {
      const cur = profileRef.current;
      const existingList = cur.habits ?? [];
      const found = existingList.find((h) => h.date === date);
      const nextHabits: HabitDayLog[] = found
        ? existingList.map((h) => (h.date === date ? { ...h, [key]: !h[key] } : h))
        : [...existingList, { date, [key]: true }];
      persist({
        ...cur,
        habits: nextHabits,
      });
    },
    [persist]
  );

  const setUnitSystem = useCallback(
    (unitSystem: UnitSystem) => {
      persist({ ...profileRef.current, unitSystem });
    },
    [persist]
  );

  const setTargetWeightKg = useCallback(
    (targetWeightKg: number | null) => {
      persist({ ...profileRef.current, targetWeightKg });
    },
    [persist]
  );

  const clearLocalCache = useCallback(() => {
    cancelPendingPush();
    const sub = activeSubRef.current;
    if (sub) {
      void clearScanImagesForUser(sub);
      try {
        window.localStorage.removeItem(storageKeyForUser(sub));
        window.localStorage.removeItem(dirtyKeyForUser(sub));
      } catch {
        // Ignore storage errors
      }
    }
    const empty = normalizeProfile(EMPTY_PROFILE);
    profileRef.current = empty;
    dirtyRef.current = false;
    versionRef.current = null;
    cloudReadyRef.current = false;
    setProfile(empty);
    setLastSyncedAt(null);
    setSyncStatus('idle');
    showToast('Local cache cleared (cloud backup untouched)');
  }, [cancelPendingPush, showToast]);

  const clearAllData = useCallback(() => {
    cancelPendingPush();
    const sub = activeSubRef.current;
    if (sub) {
      void clearScanImagesForUser(sub);
    }
    const wiped: VitalisProfile = {
      ...normalizeProfile(EMPTY_PROFILE),
      updatedAt: new Date().toISOString(),
    };
    commitProfileState(wiped, sub);
    if (sub && authenticatedRef.current) {
      markDirty(sub, true);
      setSyncStatus('syncing');
      void pushCloudProfile(authTokenRef.current, stripScanImages(wiped), versionRef.current)
        .then((res) => {
          if (activeSubRef.current !== sub) return;
          if (res.ok) {
            versionRef.current = res.version;
            markDirty(sub, false);
            setLastSyncedAt(res.updatedAt);
            setSyncStatus('synced');
          } else {
            // Force overwrite with wiped snapshot after server returned current version
            versionRef.current = res.version;
            return pushCloudProfile(authTokenRef.current, stripScanImages(wiped), res.version).then(
              (retry) => {
                if (activeSubRef.current !== sub) return;
                if (retry.ok) {
                  versionRef.current = retry.version;
                  markDirty(sub, false);
                  setLastSyncedAt(retry.updatedAt);
                  setSyncStatus('synced');
                } else {
                  setSyncStatus('error');
                }
              }
            );
          }
        })
        .catch(() => {
          if (activeSubRef.current === sub) {
            setSyncStatus('error');
          }
        });
    }
    showToast('All Vitalis data cleared');
  }, [cancelPendingPush, commitProfileState, markDirty, showToast]);

  const latestMeasurement =
    profile.measurements.length > 0
      ? profile.measurements[profile.measurements.length - 1]
      : null;

  const previousMeasurement =
    profile.measurements.length > 1
      ? profile.measurements[profile.measurements.length - 2]
      : null;

  return (
    <HealthContext.Provider
      value={{
        profile,
        latestMeasurement,
        previousMeasurement,
        toast,
        dismissToast: () => setToast(null),
        addMeasurement,
        updateRegionalBiometrics,
        deleteRegionalHistoryEntry,
        updateNutritionConfig,
        updateMealTemplates,
        addFoodEntry,
        deleteFoodEntry,
        updateTrainingPlan,
        updateCyclePlan,
        applyUserPlan,
        importMeasurements,
        deleteMeasurement,
        addWorkoutSet,
        deleteWorkoutSet,
        addBodyScan,
        deleteBodyScan,
        addGoal,
        updateGoal,
        deleteGoal,
        importLabReports,
        deleteLabReport,
        importCarePlan,
        deleteCarePlan,
        toggleCareMedicationDose,
        toggleCareFollowUp,
        updateCalibration,
        setPrivacyPinHash,
        setScanStorageMode,
        setScanBgModel,
        cloudScanStatus,
        refreshCloudScanStatus,
        isScanEncryptionUnlocked,
        unlockScanEncryption,
        lockScanEncryption,
        uploadScanToCloud,
        fetchScanFromCloud,
        deleteCloudScan,
        setBiometricProfile,
        toggleHabitForDate,
        setUnitSystem,
        setTargetWeightKg,
        clearLocalCache,
        clearAllData,
        syncStatus,
        lastSyncedAt,
        syncNow,
      }}
    >
      {children}
    </HealthContext.Provider>
  );
}

export function useHealth() {
  const ctx = useContext(HealthContext);
  if (!ctx) throw new Error('useHealth must be used inside HealthProvider');
  return ctx;
}
