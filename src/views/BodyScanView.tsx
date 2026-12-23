import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Cloud,
  Columns2,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Ruler,
  ScanLine,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  SplitSquareHorizontal,
  Target,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import { MobileScanPromo } from '../components/MobileScanPromo';
import { ScanCaliperLab } from '../components/ScanCaliperLab';
import { VaultPinGate } from '../components/VaultPinGate';
import { useAuth } from '../context/AuthContext';
import { useHealth } from '../context/HealthContext';
import type { BodyScanRecord, GoalMilestone, ScanAngle } from '../types/health';
import { cmToInches, inchesToCm, kgToLbs, lbsToKg } from '../utils/bmiMath';
import { captureNativePhoto, getNativeCapabilities } from '../utils/nativeBridge';
import {
  evaluateLivePoseReadiness,
  type LivePoseReadiness,
} from '../utils/poseScanner';
import {
  compressImageDataUrl,
  extractContourOverlay,
  getAngleLabel,
  removeBackgroundCutout,
} from '../utils/scanImage';
import { computeGoalProgress, computeScanDeltas } from '../utils/scanMath';
import { NutritionGoalsCard } from '../components/NutritionGoalsCard';

type StudioTab = 'studio' | 'calipers' | 'goals';
type CompareMode = 'split' | 'ghost' | 'contour' | 'side-by-side';
type TimerOption = 0 | 3 | 5;
type GalleryFilter = 'all' | ScanAngle;
type GoalMetric = GoalMilestone['metric'];

const ANGLES: Array<{ id: ScanAngle; label: string }> = [
  { id: 'front', label: 'Front' },
  { id: 'side', label: 'Side' },
  { id: 'back', label: 'Back' },
];

const COMPARE_MODES: Array<{
  id: CompareMode;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'split', label: 'Split Slider', icon: SplitSquareHorizontal },
  { id: 'ghost', label: 'Ghost Blend', icon: Layers },
  { id: 'contour', label: 'Contour Diff', icon: ScanLine },
  { id: 'side-by-side', label: 'Side-by-Side', icon: Columns2 },
];

function getLocalDateIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatSigned(val: number | null, unit: string, decimals = 1): string {
  if (val === null) return '--';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)} ${unit}`;
}

export function BodyScanView() {
  const { authenticated } = useAuth();
  const {
    profile,
    latestMeasurement,
    addBodyScan,
    deleteBodyScan,
    addGoal,
    updateGoal,
    deleteGoal,
    setPrivacyPinHash,
    cloudScanStatus,
    isScanEncryptionUnlocked,
    unlockScanEncryption,
    lockScanEncryption,
    fetchScanFromCloud,
  } = useHealth();

  const isImperial = profile.unitSystem === 'imperial';
  const wtUnit = isImperial ? 'lb' : 'kg';
  const lenUnit = isImperial ? 'in' : 'cm';
  const nativeCaps = useMemo(() => getNativeCapabilities(), []);

  // Studio tab + Privacy Blur + Vault PIN lock
  const [studioTab, setStudioTab] = useState<StudioTab>('studio');
  const [privacyBlur, setPrivacyBlur] = useState(false);
  const [vaultUnlocked, setVaultUnlocked] = useState(() => !profile.privacyPinHash);
  const [pinModalMode, setPinModalMode] = useState<'setup' | 'remove' | null>(null);

  // Sync unlock state when PIN is added/removed/synced
  const prevPinHashRef = useRef<string | null | undefined>(profile.privacyPinHash);
  const unlockedViaPinThisSessionRef = useRef(false);
  useEffect(() => {
    const prevHash = prevPinHashRef.current;
    const nextHash = profile.privacyPinHash;
    prevPinHashRef.current = nextHash;

    if (!nextHash) {
      unlockedViaPinThisSessionRef.current = false;
      setVaultUnlocked(true);
    } else if (!prevHash && nextHash && !unlockedViaPinThisSessionRef.current) {
      // Cloud sync or another tab enabled a PIN while unlocked
      setVaultUnlocked(false);
    }
  }, [profile.privacyPinHash]);

  // AI Pose Check state for live camera
  const [poseCheckEnabled, setPoseCheckEnabled] = useState(false);
  const [poseReadiness, setPoseReadiness] = useState<LivePoseReadiness | null>(null);

  // Capture / Upload state
  const [captureAngle, setCaptureAngle] = useState<ScanAngle>('front');
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [timerSec, setTimerSec] = useState<TimerOption>(3);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [showGhostGuide, setShowGhostGuide] = useState(true);
  const [ghostGuideOpacity, setGhostGuideOpacity] = useState(0.35);
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null);
  const [pendingOriginalUrl, setPendingOriginalUrl] = useState<string | null>(null);
  const [pendingCutoutRemoved, setPendingCutoutRemoved] = useState(false);
  const [pendingImageMime, setPendingImageMime] = useState<string>('image/jpeg');
  const [removeBgOnImport, setRemoveBgOnImport] = useState(true);
  const [cutoutBackdrop, setCutoutBackdrop] = useState<'transparent' | 'dark' | 'light'>('dark');
  const [cutoutNotice, setCutoutNotice] = useState<string | null>(null);
  const [processingImage, setProcessingImage] = useState(false);
  const [savingScan, setSavingScan] = useState(false);

  // Cloud R2 fetch & E2EE unlock state
  const [e2eePassInput, setE2eePassInput] = useState('');
  const [fetchingScanIds, setFetchingScanIds] = useState<Record<string, boolean>>({});
  const [cloudFetchNotice, setCloudFetchNotice] = useState<string | null>(null);
  const autoFetchedRef = useRef<Set<string>>(new Set());

  // Scan metadata form
  const [scanDate, setScanDate] = useState(getLocalDateIso);
  const [weightInput, setWeightInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [chestInput, setChestInput] = useState('');
  const [hipsInput, setHipsInput] = useState('');
  const [bodyFatInput, setBodyFatInput] = useState('');
  const [scanNotes, setScanNotes] = useState('');

  // Compare Studio state
  const [compareAngle, setCompareAngle] = useState<ScanAngle>('front');
  const [compareMode, setCompareMode] = useState<CompareMode>('split');
  const [scanAId, setScanAId] = useState<string>('');
  const [scanBId, setScanBId] = useState<string>('');
  const [splitPct, setSplitPct] = useState(50);
  const [blendOpacity, setBlendOpacity] = useState(50);
  const [showContourPhoto, setShowContourPhoto] = useState(true);
  const [contourA, setContourA] = useState<string | null>(null);
  const [contourB, setContourB] = useState<string | null>(null);
  const [contourLoading, setContourLoading] = useState(false);

  // Gallery filter
  const [galleryFilter, setGalleryFilter] = useState<GalleryFilter>('all');

  // Goals state
  const [goalFormOpen, setGoalFormOpen] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalMetric, setGoalMetric] = useState<GoalMetric>('weight');
  const [goalStart, setGoalStart] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalUnit, setGoalUnit] = useState(wtUnit);
  const [goalDate, setGoalDate] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);
  const [editingGoalId, setEditingGoalId] = useState<string | null>(null);
  const [editingGoalVal, setEditingGoalVal] = useState('');

  // Keep goal unit synced with global unitSystem for weight/waist/strength when unitSystem toggles
  const prevUnitSystemRef = useRef(profile.unitSystem);
  useEffect(() => {
    if (prevUnitSystemRef.current === profile.unitSystem) return;
    prevUnitSystemRef.current = profile.unitSystem;
    if (goalMetric === 'weight' || goalMetric === 'strength') {
      setGoalUnit(wtUnit);
    } else if (goalMetric === 'waist') {
      setGoalUnit(lenUnit);
    }
  }, [profile.unitSystem, goalMetric, wtUnit, lenUnit]);

  // Refs for camera lifecycle
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    setCountdown(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraOpen(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  // Clear auto-fetch retry ledger when E2EE unlocks so encrypted scans can fetch automatically
  useEffect(() => {
    if (isScanEncryptionUnlocked) {
      autoFetchedRef.current.clear();
      setCloudFetchNotice(null);
    }
  }, [isScanEncryptionUnlocked]);

  const encryptedMissingCount = useMemo(
    () =>
      profile.scans.filter((s) => s.cloudStored && s.cloudEncrypted && !s.imageDataUrl).length,
    [profile.scans]
  );

  // Auto-fetch cloud-stored scans missing locally in IndexedDB
  useEffect(() => {
    if (!authenticated) return;
    if (cloudScanStatus && !cloudScanStatus.enabled) return;

    const missing = profile.scans.filter((s) => {
      if (!s.cloudStored || s.imageDataUrl) return false;
      if (s.cloudEncrypted && !isScanEncryptionUnlocked) return false;
      return !autoFetchedRef.current.has(s.id);
    });
    if (missing.length === 0) return;

    for (const scan of missing) {
      autoFetchedRef.current.add(scan.id);
      setFetchingScanIds((prev) => ({ ...prev, [scan.id]: true }));
      void fetchScanFromCloud(scan.id)
        .then((res) => {
          if (!res.ok && res.reason) {
            setCloudFetchNotice(res.reason);
          }
        })
        .finally(() => {
          setFetchingScanIds((prev) => {
            const next = { ...prev };
            delete next[scan.id];
            return next;
          });
        });
    }
  }, [authenticated, cloudScanStatus, fetchScanFromCloud, isScanEncryptionUnlocked, profile.scans]);

  async function handleManualFetchScan(scanId: string) {
    setCloudFetchNotice(null);
    setFetchingScanIds((prev) => ({ ...prev, [scanId]: true }));
    try {
      const res = await fetchScanFromCloud(scanId);
      if (!res.ok && res.reason) {
        setCloudFetchNotice(res.reason);
      }
    } finally {
      setFetchingScanIds((prev) => {
        const next = { ...prev };
        delete next[scanId];
        return next;
      });
    }
  }

  async function processPendingPhoto(
    compressedUrl: string,
    shouldRemoveBg: boolean,
    backdrop: 'transparent' | 'dark' | 'light' = cutoutBackdrop
  ) {
    setCutoutNotice(null);
    setPendingOriginalUrl(compressedUrl);
    if (!shouldRemoveBg) {
      setPendingImageUrl(compressedUrl);
      setPendingCutoutRemoved(false);
      setPendingImageMime('image/jpeg');
      return;
    }
    const res = await removeBackgroundCutout(compressedUrl, { backdrop, maxDimPx: 900 });
    if (res.ok) {
      setPendingImageUrl(res.dataUrl);
      setPendingCutoutRemoved(true);
      setPendingImageMime(res.mime);
    } else {
      setPendingImageUrl(compressedUrl);
      setPendingCutoutRemoved(false);
      setPendingImageMime('image/jpeg');
      setCutoutNotice(res.reason);
    }
  }

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      setCameraError(null);
      if (nativeCaps.isNative && nativeCaps.camera) {
        setProcessingImage(true);
        try {
          const dataUrl = await captureNativePhoto();
          if (dataUrl) {
            const compressed = await compressImageDataUrl(dataUrl, 900, 0.72);
            await processPendingPhoto(compressed.dataUrl, removeBgOnImport);
            return;
          }
        } finally {
          setProcessingImage(false);
        }
        return;
      }
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setCameraError('Live camera API unavailable in this browser. Use Upload / Mobile Camera.');
        return;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: mode },
            width: { ideal: 1080 },
            height: { ideal: 1440 },
          },
          audio: false,
        });
        streamRef.current = stream;
        setCameraOpen(true);
        window.requestAnimationFrame(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        });
      } catch {
        setCameraError(
          'Camera permission denied or no camera found. You can still upload a photo below.'
        );
        setCameraOpen(false);
      }
    },
    [nativeCaps.camera, nativeCaps.isNative]
  );

  // Ensure video attaches whenever cameraOpen flips true
  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
    }
  }, [cameraOpen]);

  // Throttled live A-pose readiness loop when enabled
  useEffect(() => {
    if (!cameraOpen || !poseCheckEnabled) {
      setPoseReadiness(null);
      return;
    }
    let cancelled = false;
    let rafId = 0;
    let lastRun = 0;
    let inFlight = false;

    const tick = (now: number) => {
      if (cancelled) return;
      if (!inFlight && now - lastRun > 180) {
        const video = videoRef.current;
        if (video && video.readyState >= 2 && video.videoWidth > 0) {
          inFlight = true;
          lastRun = now;
          void evaluateLivePoseReadiness(video, now).then((res) => {
            if (!cancelled) setPoseReadiness(res);
            inFlight = false;
          });
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [cameraOpen, poseCheckEnabled]);

  const latestScanForCaptureAngle = useMemo(() => {
    const matches = profile.scans.filter((s) => s.angle === captureAngle && Boolean(s.imageDataUrl));
    return matches.length > 0 ? matches[matches.length - 1] : null;
  }, [profile.scans, captureAngle]);

  const snapVideoFrame = useCallback(async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const rawUrl = canvas.toDataURL('image/jpeg', 0.9);
    setProcessingImage(true);
    try {
      const compressed = await compressImageDataUrl(rawUrl, 900, 0.72);
      await processPendingPhoto(compressed.dataUrl, removeBgOnImport);
      stopCamera();
    } catch {
      setCameraError('Could not process captured frame.');
    } finally {
      setProcessingImage(false);
    }
  }, [facingMode, stopCamera]);

  const triggerCapture = useCallback(() => {
    if (countdown !== null) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setCountdown(null);
      return;
    }
    if (timerSec === 0) {
      void snapVideoFrame();
      return;
    }
    let remaining = timerSec;
    setCountdown(remaining);
    timerRef.current = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        setCountdown(null);
        void snapVideoFrame();
      } else {
        setCountdown(remaining);
      }
    }, 1000);
  }, [countdown, timerSec, snapVideoFrame]);

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCameraError(null);
    setProcessingImage(true);
    try {
      const compressed = await compressImageDataUrl(file, 900, 0.72);
      await processPendingPhoto(compressed.dataUrl, removeBgOnImport);
      stopCamera();
    } catch {
      setCameraError('Could not load that image file. Try a JPEG or PNG photo.');
    } finally {
      setProcessingImage(false);
      e.target.value = '';
    }
  }

  function parseOptionalWeightKg(raw: string): number | undefined {
    const v = Number(raw);
    if (!raw.trim() || !Number.isFinite(v) || v <= 0) return undefined;
    return Math.round((isImperial ? lbsToKg(v) : v) * 100) / 100;
  }

  function parseOptionalLenCm(raw: string): number | undefined {
    const v = Number(raw);
    if (!raw.trim() || !Number.isFinite(v) || v <= 0) return undefined;
    return Math.round((isImperial ? inchesToCm(v) : v) * 10) / 10;
  }

  async function handleSaveScan(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingImageUrl) return;
    setSavingScan(true);
    try {
      const bf = Number(bodyFatInput);
      await addBodyScan({
        recordedAt: scanDate,
        angle: captureAngle,
        imageDataUrl: pendingImageUrl,
        cutoutRemoved: pendingCutoutRemoved,
        imageMime: pendingImageMime,
        weightKg: parseOptionalWeightKg(weightInput),
        waistCm: parseOptionalLenCm(waistInput),
        chestCm: parseOptionalLenCm(chestInput),
        hipsCm: parseOptionalLenCm(hipsInput),
        bodyFatPct:
          bodyFatInput.trim() && Number.isFinite(bf) && bf > 0 && bf < 80
            ? Math.round(bf * 10) / 10
            : undefined,
        notes: scanNotes,
      });
      setCompareAngle(captureAngle);
      setPendingImageUrl(null);
      setPendingOriginalUrl(null);
      setPendingCutoutRemoved(false);
      setPendingImageMime('image/jpeg');
      setCutoutNotice(null);
      setWeightInput('');
      setWaistInput('');
      setChestInput('');
      setHipsInput('');
      setBodyFatInput('');
      setScanNotes('');
      setScanDate(getLocalDateIso());
    } finally {
      setSavingScan(false);
    }
  }

  // Scans filtered for Compare Studio
  const scansForCompareAngle = useMemo(
    () => profile.scans.filter((s) => s.angle === compareAngle),
    [profile.scans, compareAngle]
  );

  // Auto-select earliest as A and latest as B when angle or scan list changes
  useEffect(() => {
    if (scansForCompareAngle.length === 0) {
      setScanAId('');
      setScanBId('');
      return;
    }
    const ids = new Set(scansForCompareAngle.map((s) => s.id));
    const hasA = ids.has(scanAId);
    const hasB = ids.has(scanBId);
    const earliestId = scansForCompareAngle[0].id;
    const latestId = scansForCompareAngle[scansForCompareAngle.length - 1].id;

    if (!hasA) {
      setScanAId(earliestId);
    }
    if (!hasB || (scansForCompareAngle.length >= 2 && scanBId === scanAId)) {
      setScanBId(latestId);
    }
  }, [scansForCompareAngle, scanAId, scanBId]);

  const scanA = useMemo(
    () => scansForCompareAngle.find((s) => s.id === scanAId) || null,
    [scansForCompareAngle, scanAId]
  );
  const scanB = useMemo(
    () => scansForCompareAngle.find((s) => s.id === scanBId) || null,
    [scansForCompareAngle, scanBId]
  );

  // Generate on-device contour outlines when Contour Diff mode is active
  useEffect(() => {
    let cancelled = false;
    if (compareMode !== 'contour' || !scanA?.imageDataUrl || !scanB?.imageDataUrl) {
      setContourA(null);
      setContourB(null);
      setContourLoading(false);
      return;
    }

    setContourLoading(true);
    Promise.all([
      extractContourOverlay(scanA.imageDataUrl, '#1f7a34', 42, 420),
      extractContourOverlay(scanB.imageDataUrl, '#be3e6d', 42, 420),
    ])
      .then(([urlA, urlB]) => {
        if (cancelled) return;
        setContourA(urlA);
        setContourB(urlB);
      })
      .catch(() => {
        if (cancelled) return;
        setContourA(null);
        setContourB(null);
      })
      .finally(() => {
        if (!cancelled) setContourLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [compareMode, scanA?.imageDataUrl, scanB?.imageDataUrl]);

  const scanDeltas = useMemo(
    () => (scanA && scanB ? computeScanDeltas(scanA, scanB) : null),
    [scanA, scanB]
  );

  const galleryScans = useMemo(() => {
    const filtered =
      galleryFilter === 'all'
        ? profile.scans
        : profile.scans.filter((s) => s.angle === galleryFilter);
    return [...filtered].reverse();
  }, [profile.scans, galleryFilter]);

  function handleSetCompareSlot(scan: BodyScanRecord, slot: 'A' | 'B') {
    setCompareAngle(scan.angle);
    if (slot === 'A') setScanAId(scan.id);
    else setScanBId(scan.id);
  }

  // Goal metric helper: update default unit and optionally suggest latest logged value
  function handleGoalMetricChange(nextMetric: GoalMetric) {
    setGoalMetric(nextMetric);
    if (nextMetric === 'weight') {
      setGoalUnit(wtUnit);
      if (!goalCurrent && latestMeasurement) {
        const val = isImperial
          ? kgToLbs(latestMeasurement.weightKg)
          : latestMeasurement.weightKg;
        setGoalCurrent(val.toFixed(1));
      }
    } else if (nextMetric === 'waist') {
      setGoalUnit(lenUnit);
      if (!goalCurrent && latestMeasurement?.waistCm) {
        const val = isImperial
          ? cmToInches(latestMeasurement.waistCm)
          : latestMeasurement.waistCm;
        setGoalCurrent(val.toFixed(1));
      }
    } else if (nextMetric === 'bodyFat') {
      setGoalUnit('%');
      const bf = profile.regional.bodyFatPct ?? latestMeasurement?.bodyFatPct;
      if (!goalCurrent && bf) {
        setGoalCurrent(bf.toFixed(1));
      }
    } else if (nextMetric === 'strength') {
      setGoalUnit(wtUnit);
    } else {
      setGoalUnit('units');
    }
  }

  function handleAddGoalSubmit(e: React.FormEvent) {
    e.preventDefault();
    setGoalError(null);

    if (!goalTitle.trim()) {
      setGoalError('Enter a goal title.');
      return;
    }
    const target = Number(goalTarget);
    if (!goalTarget.trim() || !Number.isFinite(target) || target <= 0) {
      setGoalError('Enter a valid positive target value.');
      return;
    }

    const startParsed = goalStart.trim() ? Number(goalStart) : undefined;
    const currentParsed = goalCurrent.trim() ? Number(goalCurrent) : undefined;

    addGoal({
      title: goalTitle,
      metric: goalMetric,
      startValue:
        startParsed !== undefined && Number.isFinite(startParsed) ? startParsed : undefined,
      currentValue:
        currentParsed !== undefined && Number.isFinite(currentParsed) ? currentParsed : undefined,
      targetValue: target,
      unit: goalUnit || 'units',
      targetDate: goalDate || undefined,
    });

    setGoalTitle('');
    setGoalStart('');
    setGoalCurrent('');
    setGoalTarget('');
    setGoalDate('');
    setGoalFormOpen(false);
  }

  const blurClass = privacyBlur ? 'blur-xl scale-105' : '';
  const inputClass =
    'w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-sm font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <div className="flex flex-col gap-6">
      {/* Studio Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-widest text-on-surface-variant">
            {profile.scanStorageMode === 'e2ee_r2'
              ? 'Zero-Knowledge E2EE · Cloudflare R2 + IndexedDB'
              : profile.scanStorageMode === 'private_r2'
                ? 'Private Auth-Gated R2 Sync · On-Device Cutout'
                : '100% On-Device · IndexedDB · Local Only'}
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-on-surface tracking-tight mt-1">
            Body Scan &amp; Progress Studio
          </h1>
          <p className="text-sm text-on-surface-variant mt-1">
            Capture aligned check-in photos locally, compare curve changes, and track long-term
            goals.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          {nativeCaps.isNative && (
            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-secondary-container text-on-secondary-container text-xs font-semibold">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Android Bridge Active</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              if (!profile.privacyPinHash) {
                setPinModalMode('setup');
              } else if (vaultUnlocked) {
                setVaultUnlocked(false);
              } else {
                setStudioTab('studio');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container-lowest text-on-surface-variant hover:text-primary shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/30 text-xs font-semibold cursor-pointer"
          >
            {profile.privacyPinHash ? (
              vaultUnlocked ? (
                <>
                  <Lock className="w-3.5 h-3.5" />
                  <span>Lock Vault</span>
                </>
              ) : (
                <>
                  <Lock className="w-3.5 h-3.5 text-primary" />
                  <span>Locked</span>
                </>
              )
            ) : (
              <>
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Set PIN</span>
              </>
            )}
          </button>
          {profile.privacyPinHash && vaultUnlocked && (
            <button
              type="button"
              onClick={() => setPinModalMode('remove')}
              title="Remove Vault PIN"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-surface-container-low text-on-surface-variant hover:text-error text-xs font-semibold cursor-pointer"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Remove PIN</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrivacyBlur((v) => !v)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
              privacyBlur
                ? 'bg-primary text-on-primary shadow-[var(--shadow-cta)]'
                : 'bg-surface-container-lowest text-on-surface-variant hover:text-primary shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/30'
            }`}
          >
            {privacyBlur ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span>{privacyBlur ? 'Show Photos' : 'Privacy Blur'}</span>
          </button>
        </div>
      </div>

      {/* Studio Mode Switcher */}
      <div
        role="tablist"
        aria-label="Body scan studio sections"
        className="inline-flex items-center gap-1 p-1 rounded-full bg-surface-container-lowest shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 self-start max-w-full"
      >
        {(
          [
            { id: 'studio', label: 'Capture & Compare', shortLabel: 'Scan', icon: Camera },
            { id: 'calipers', label: 'Caliper Lab', shortLabel: 'Calipers', icon: Ruler },
            { id: 'goals', label: 'Goals', shortLabel: 'Goals', icon: Target },
          ] as Array<{
            id: StudioTab;
            label: string;
            shortLabel: string;
            icon: React.ComponentType<{ className?: string }>;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = studioTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setStudioTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                active
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{tab.shortLabel}</span>
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Vault Locked Gate for Photo Tabs */}
      {profile.privacyPinHash && !vaultUnlocked && studioTab !== 'goals' && (
        <VaultPinGate
          inline
          mode="unlock"
          expectedHash={profile.privacyPinHash}
          onSuccess={() => {
            unlockedViaPinThisSessionRef.current = true;
            setVaultUnlocked(true);
          }}
        />
      )}

      {/* E2EE Passphrase Unlock Banner for Encrypted Cloud Scans */}
      {studioTab !== 'goals' &&
        (!profile.privacyPinHash || vaultUnlocked) &&
        encryptedMissingCount > 0 &&
        !isScanEncryptionUnlocked && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!e2eePassInput) return;
              unlockScanEncryption(e2eePassInput);
              setE2eePassInput('');
            }}
            className="rounded-2xl bg-secondary-container/50 border border-outline-variant/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <KeyRound className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-on-surface">
                  Unlock E2EE Scans ({encryptedMissingCount} encrypted in R2)
                </p>
                <p className="text-[11px] text-on-surface-variant">
                  Enter your passphrase to decrypt and cache these scans locally for this session.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="password"
                value={e2eePassInput}
                onChange={(e) => setE2eePassInput(e.target.value)}
                placeholder="E2EE passphrase"
                className="w-44 rounded-full bg-surface-container-lowest border border-outline-variant/50 px-3.5 py-2 text-xs text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <button
                type="submit"
                disabled={!e2eePassInput}
                className="px-4 py-2 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Unlock
              </button>
            </div>
          </form>
        )}

      {/* Non-blocking R2 Notice */}
      {studioTab === 'studio' && cloudFetchNotice && (
        <div className="rounded-2xl bg-surface-container-low border border-outline-variant/40 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-on-surface-variant">
          <span className="inline-flex items-center gap-2">
            <Cloud className="w-3.5 h-3.5 text-secondary shrink-0" />
            <span>{cloudFetchNotice}</span>
          </span>
          <button
            type="button"
            onClick={() => setCloudFetchNotice(null)}
            aria-label="Dismiss cloud notice"
            className="text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Caliper Lab Tab */}
      {studioTab === 'calipers' && (!profile.privacyPinHash || vaultUnlocked) && (
        <ScanCaliperLab blurClass={blurClass} />
      )}

      {/* Top 2-Column Capture + Compare Studio */}
      {studioTab === 'studio' && (!profile.privacyPinHash || vaultUnlocked) && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Capture / Import Scan Card */}
        <section className="lg:col-span-5 rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center">
                <Camera className="w-[18px] h-[18px]" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-on-surface">Capture / Import Scan</h2>
                <p className="text-[11px] text-on-surface-variant">
                  Neutral A-pose · ~2–2.5 m distance · plain wall
                </p>
              </div>
            </div>
          </div>

          {/* Angle Selector Pills */}
          <div
            className="grid grid-cols-3 gap-1 p-1 rounded-full bg-surface-container-low"
            role="tablist"
            aria-label="Capture angle"
          >
            {ANGLES.map((a) => (
              <button
                key={a.id}
                type="button"
                role="tab"
                aria-selected={captureAngle === a.id}
                onClick={() => setCaptureAngle(a.id)}
                className={`py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                  captureAngle === a.id
                    ? 'bg-primary text-on-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {a.label}
              </button>
            ))}
          </div>

          {/* Camera / Pending Preview Stage (Mobile Web + Native) OR Mobile Scan Promo (Desktop PC) */}
          {!cameraOpen && !pendingImageUrl && !nativeCaps.isNative && (
            <div className="hidden lg:block">
              <MobileScanPromo />
            </div>
          )}

          <div
            className={`${
              !cameraOpen && !pendingImageUrl && !nativeCaps.isNative ? 'lg:hidden' : ''
            } relative w-full aspect-[3/4] max-h-[420px] rounded-2xl bg-surface-container-low overflow-hidden flex items-center justify-center border border-outline-variant/35`}
          >
            {cameraOpen ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
                />

                {/* Optional Ghost Overlay of Previous Scan */}
                {showGhostGuide && latestScanForCaptureAngle?.imageDataUrl && (
                  <img
                    src={latestScanForCaptureAngle.imageDataUrl}
                    alt="Previous pose guide"
                    style={{ opacity: ghostGuideOpacity }}
                    className={`pointer-events-none absolute inset-0 w-full h-full object-cover ${blurClass}`}
                  />
                )}

                {/* Alignment Guides (Center plumb line + shoulder/waist/hip markers) */}
                <svg
                  viewBox="0 0 300 400"
                  className="pointer-events-none absolute inset-0 w-full h-full"
                  aria-hidden="true"
                >
                  <line
                    x1="150"
                    y1="16"
                    x2="150"
                    y2="384"
                    stroke="#bbf7c0"
                    strokeOpacity="0.65"
                    strokeDasharray="5 5"
                    strokeWidth="1.4"
                  />
                  <line
                    x1="78"
                    y1="96"
                    x2="222"
                    y2="96"
                    stroke="#bbf7c0"
                    strokeOpacity="0.55"
                    strokeWidth="1.4"
                  />
                  <line
                    x1="96"
                    y1="176"
                    x2="204"
                    y2="176"
                    stroke="#7ee081"
                    strokeOpacity="0.7"
                    strokeDasharray="4 4"
                    strokeWidth="1.6"
                  />
                  <line
                    x1="88"
                    y1="226"
                    x2="212"
                    y2="226"
                    stroke="#bbf7c0"
                    strokeOpacity="0.55"
                    strokeWidth="1.4"
                  />
                  <text x="14" y="92" fill="#eef5eb" fontSize="10" fontFamily="JetBrains Mono">
                    SHLDR
                  </text>
                  <text x="14" y="172" fill="#bbf7c0" fontSize="10" fontFamily="JetBrains Mono">
                    WAIST
                  </text>
                  <text x="14" y="222" fill="#eef5eb" fontSize="10" fontFamily="JetBrains Mono">
                    HIPS
                  </text>
                </svg>

                {countdown !== null && (
                  <div className="absolute inset-0 bg-black/35 flex items-center justify-center">
                    <span className="font-data text-7xl font-bold text-white drop-shadow-lg">
                      {countdown}
                    </span>
                  </div>
                )}

                {poseCheckEnabled && poseReadiness && (
                  <div
                    className={`pointer-events-none absolute inset-0 border-4 rounded-2xl transition-colors ${
                      poseReadiness.ready ? 'border-emerald-400' : 'border-amber-300/60'
                    }`}
                  >
                    <div className="absolute bottom-3 left-3 right-3 rounded-xl bg-black/65 backdrop-blur-sm px-3 py-2 text-white space-y-1">
                      <p className="text-[11px] font-semibold text-center">
                        {poseReadiness.message}
                      </p>
                      <div className="flex items-center justify-center gap-1.5 text-[10px] font-data">
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            poseReadiness.fullBodyInFrame
                              ? 'bg-emerald-500/80'
                              : 'bg-white/20'
                          }`}
                        >
                          Full Body
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            poseReadiness.centered ? 'bg-emerald-500/80' : 'bg-white/20'
                          }`}
                        >
                          Centered
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full ${
                            poseReadiness.armsInAPose ? 'bg-emerald-500/80' : 'bg-white/20'
                          }`}
                        >
                          A-Pose
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                <div className="absolute top-3 right-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = facingMode === 'environment' ? 'user' : 'environment';
                      setFacingMode(next);
                      void startCamera(next);
                    }}
                    aria-label="Flip camera"
                    className="w-9 h-9 rounded-full bg-black/55 text-white hover:bg-black/75 flex items-center justify-center cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    aria-label="Close camera"
                    className="w-9 h-9 rounded-full bg-black/55 text-white hover:bg-black/75 flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : pendingImageUrl ? (
              <>
                <img
                  src={pendingImageUrl}
                  alt="Pending body scan preview"
                  className={`w-full h-full object-contain transition-all ${blurClass}`}
                  style={
                    pendingCutoutRemoved && pendingImageMime !== 'image/jpeg'
                      ? {
                          backgroundImage:
                            'repeating-conic-gradient(#d8e2d6 0% 25%, #f1f6ee 0% 50%)',
                          backgroundSize: '18px 18px',
                        }
                      : undefined
                  }
                />
                {pendingCutoutRemoved && (
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-primary/85 text-on-primary text-[10px] font-semibold">
                    BG Removed Cutout
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPendingImageUrl(null);
                    setPendingOriginalUrl(null);
                    setPendingCutoutRemoved(false);
                    setCutoutNotice(null);
                  }}
                  aria-label="Clear pending photo"
                  className="absolute top-3 right-3 w-8 h-8 rounded-full bg-inverse-surface/80 text-inverse-on-surface flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </>
            ) : (
              <div className="text-center px-6 space-y-2">
                <span className="w-12 h-12 rounded-2xl bg-surface-container text-secondary mx-auto flex items-center justify-center">
                  <ScanLine className="w-6 h-6" />
                </span>
                <p className="text-sm font-semibold text-on-surface">
                  Ready for {getAngleLabel(captureAngle)} scan
                </p>
                <p className="text-xs text-on-surface-variant">
                  Open live camera with alignment guides or upload from your device. Photos never
                  leave this browser.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <div className="rounded-2xl bg-error-container px-4 py-2.5 text-xs font-medium text-on-error-container">
              {cameraError}
            </div>
          )}

          {cutoutNotice && (
            <div className="rounded-2xl bg-surface-container-low border border-outline-variant/45 px-3.5 py-2 text-[11px] text-on-surface-variant">
              {cutoutNotice}
            </div>
          )}

          {/* On-device Background Cutout Toggle */}
          {!cameraOpen && (
            <div className="rounded-2xl bg-surface-container-low/80 border border-outline-variant/35 p-3 space-y-2">
              <label className="flex items-center justify-between gap-2 cursor-pointer">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface">
                  <Sparkles className="w-3.5 h-3.5 text-secondary" />
                  <span>Remove Background (Body Cutout)</span>
                </span>
                <input
                  type="checkbox"
                  checked={removeBgOnImport}
                  onChange={(e) => setRemoveBgOnImport(e.target.checked)}
                  className="accent-primary w-4 h-4 cursor-pointer"
                />
              </label>

              {removeBgOnImport && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-on-surface-variant">Backdrop</span>
                  <div className="inline-flex items-center gap-1 rounded-full bg-surface-container-lowest p-0.5 border border-outline-variant/30">
                    {(
                      [
                        { id: 'dark', label: 'Dark' },
                        { id: 'light', label: 'Light' },
                        { id: 'transparent', label: 'Clear' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setCutoutBackdrop(opt.id);
                          if (pendingOriginalUrl) {
                            setProcessingImage(true);
                            void processPendingPhoto(pendingOriginalUrl, true, opt.id).finally(() =>
                              setProcessingImage(false)
                            );
                          }
                        }}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-semibold cursor-pointer ${
                          cutoutBackdrop === opt.id
                            ? 'bg-primary text-on-primary'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {pendingOriginalUrl && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={processingImage}
                    onClick={() => {
                      setProcessingImage(true);
                      void processPendingPhoto(pendingOriginalUrl, !pendingCutoutRemoved).finally(
                        () => setProcessingImage(false)
                      );
                    }}
                    className="text-[11px] font-semibold text-primary hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {processingImage
                      ? 'Processing cutout…'
                      : pendingCutoutRemoved
                        ? 'Restore original photo'
                        : 'Apply background cutout'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Camera Controls */}
          {cameraOpen ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 rounded-full bg-surface-container-low p-1">
                  {([0, 3, 5] as TimerOption[]).map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setTimerSec(sec)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-data font-semibold cursor-pointer ${
                        timerSec === sec
                          ? 'bg-surface-container-lowest text-primary shadow-xs'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      {sec === 0 ? 'Off' : `${sec}s`}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setPoseCheckEnabled((v) => !v)}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                    poseCheckEnabled
                      ? 'bg-secondary-container text-on-secondary-container'
                      : 'bg-surface-container-low text-on-surface-variant'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>AI Pose {poseCheckEnabled ? 'On' : 'Off'}</span>
                </button>

                {latestScanForCaptureAngle && (
                  <button
                    type="button"
                    onClick={() => setShowGhostGuide((v) => !v)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer ${
                      showGhostGuide
                        ? 'bg-secondary-container text-on-secondary-container'
                        : 'bg-surface-container-low text-on-surface-variant'
                    }`}
                  >
                    Ghost Guide {showGhostGuide ? 'On' : 'Off'}
                  </button>
                )}
              </div>

              {latestScanForCaptureAngle && showGhostGuide && (
                <div className="flex items-center gap-3 text-xs text-on-surface-variant">
                  <span>Ghost</span>
                  <input
                    type="range"
                    min="0.1"
                    max="0.7"
                    step="0.05"
                    value={ghostGuideOpacity}
                    onChange={(e) => setGhostGuideOpacity(Number(e.target.value))}
                    className="flex-1 vitalis-slider"
                  />
                  <span className="font-data w-9 text-right">
                    {Math.round(ghostGuideOpacity * 100)}%
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={triggerCapture}
                className="w-full py-3 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] cursor-pointer transition-all"
              >
                {countdown !== null
                  ? `Cancel (${countdown}s)`
                  : timerSec === 0
                    ? 'Snap Photo'
                    : `Start ${timerSec}s Timer`}
              </button>
            </div>
          ) : (
            <div
              className={`grid gap-2.5 ${
                nativeCaps.isNative ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-1'
              }`}
            >
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className={`${
                  nativeCaps.isNative ? 'inline-flex' : 'inline-flex lg:hidden'
                } items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] transition-all cursor-pointer`}
              >
                <Camera className="w-4 h-4" />
                <span>Open Camera</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={processingImage}
                className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-surface-container-low hover:bg-surface-container text-primary lg:bg-primary lg:hover:bg-secondary lg:text-on-primary lg:shadow-[var(--shadow-cta)] text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-4 h-4" />
                <span>
                  {processingImage
                    ? removeBgOnImport
                      ? 'Cutting out…'
                      : 'Compressing…'
                    : 'Upload Photo'}
                </span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileSelected}
                className="hidden"
              />
            </div>
          )}

          {/* Optional Scan Metadata Form (Shown when a pending photo is loaded) */}
          {pendingImageUrl && (
            <form
              onSubmit={handleSaveScan}
              className="pt-4 border-t border-outline-variant/25 space-y-3"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">Date</span>
                  <input
                    type="date"
                    value={scanDate}
                    onChange={(e) => setScanDate(e.target.value)}
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Weight ({wtUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Waist ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={waistInput}
                    onChange={(e) => setWaistInput(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Chest ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={chestInput}
                    onChange={(e) => setChestInput(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Hips ({lenUnit})
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={hipsInput}
                    onChange={(e) => setHipsInput(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Body Fat (%)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={bodyFatInput}
                    onChange={(e) => setBodyFatInput(e.target.value)}
                    placeholder="Optional"
                    className={inputClass}
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-on-surface-variant">
                  Notes (optional)
                </span>
                <input
                  type="text"
                  value={scanNotes}
                  onChange={(e) => setScanNotes(e.target.value)}
                  placeholder="Lighting, time of day, posture note…"
                  className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>

              <button
                type="submit"
                disabled={savingScan}
                className="w-full py-3 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] transition-all cursor-pointer disabled:opacity-60"
              >
                {savingScan
                  ? 'Saving scan…'
                  : profile.scanStorageMode === 'e2ee_r2'
                    ? isScanEncryptionUnlocked
                      ? 'Save Locally & Back Up (E2EE R2)'
                      : 'Save Scan Locally (Unlock E2EE to Sync)'
                    : profile.scanStorageMode === 'private_r2'
                      ? 'Save Locally & Back Up to R2'
                      : 'Save Scan On-Device'}
              </button>
            </form>
          )}
        </section>

        {/* RIGHT: Compare & Curve Diff Studio */}
        <section className="lg:col-span-7 rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center">
                <SlidersHorizontal className="w-[18px] h-[18px]" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-on-surface">Compare &amp; Curve Diff</h2>
                <p className="text-[11px] text-on-surface-variant">
                  Compare silhouette outlines and measurements over time
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 rounded-full bg-surface-container-low p-1 self-start sm:self-auto">
              {ANGLES.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setCompareAngle(a.id)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold cursor-pointer ${
                    compareAngle === a.id
                      ? 'bg-surface-container-lowest text-primary shadow-xs'
                      : 'text-on-surface-variant hover:text-on-surface'
                  }`}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>

          {scansForCompareAngle.length < 2 ? (
            <div className="rounded-2xl bg-surface-container-low/70 border border-dashed border-outline-variant/60 p-8 text-center space-y-3">
              <p className="text-sm font-bold text-on-surface">
                {scansForCompareAngle.length === 0
                  ? `No ${getAngleLabel(compareAngle).toLowerCase()} scans saved yet`
                  : `1 ${getAngleLabel(compareAngle).toLowerCase()} scan saved — add one more to compare`}
              </p>
              <p className="text-xs text-on-surface-variant max-w-md mx-auto leading-relaxed">
                For repeatable curve comparisons: place the phone at waist/chest height, stand
                2–2.5 m away against a plain wall, hold a neutral A-pose (arms ~20° out), and use
                the Ghost Guide on your next check-in.
              </p>
            </div>
          ) : (
            <>
              {/* Scan A & B selectors + Mode Pills */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Scan A (Baseline)
                  </span>
                  <select
                    value={scanAId}
                    onChange={(e) => setScanAId(e.target.value)}
                    className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3 py-2 text-xs font-data text-on-surface"
                  >
                    {scansForCompareAngle.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.recordedAt}
                        {s.weightKg
                          ? ` · ${(isImperial ? kgToLbs(s.weightKg) : s.weightKg).toFixed(1)} ${wtUnit}`
                          : ''}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] font-semibold text-on-surface-variant">
                    Scan B (Latest)
                  </span>
                  <select
                    value={scanBId}
                    onChange={(e) => setScanBId(e.target.value)}
                    className="w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3 py-2 text-xs font-data text-on-surface"
                  >
                    {scansForCompareAngle.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.recordedAt}
                        {s.weightKg
                          ? ` · ${(isImperial ? kgToLbs(s.weightKg) : s.weightKg).toFixed(1)} ${wtUnit}`
                          : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {COMPARE_MODES.map((m) => {
                  const Icon = m.icon;
                  const active = compareMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setCompareMode(m.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all cursor-pointer ${
                        active
                          ? 'bg-primary text-on-primary shadow-xs'
                          : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Comparison Canvas */}
              {scanA && scanB && (
                <div className="space-y-3">
                  {compareMode === 'split' && (
                    <div className="space-y-2">
                      <div className="relative w-full aspect-[3/4] max-h-[430px] rounded-2xl bg-surface-container-low overflow-hidden select-none">
                        {scanB.imageDataUrl && (
                          <img
                            src={scanB.imageDataUrl}
                            alt={`Scan B ${scanB.recordedAt}`}
                            className={`w-full h-full object-contain ${blurClass}`}
                          />
                        )}
                        {scanA.imageDataUrl && (
                          <img
                            src={scanA.imageDataUrl}
                            alt={`Scan A ${scanA.recordedAt}`}
                            style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                            className={`absolute inset-0 w-full h-full object-contain ${blurClass}`}
                          />
                        )}
                        <div
                          style={{ left: `${splitPct}%` }}
                          className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-md"
                        />
                        <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/55 text-white font-data text-[10px]">
                          A · {scanA.recordedAt}
                        </span>
                        <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/55 text-white font-data text-[10px]">
                          B · {scanB.recordedAt}
                        </span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={splitPct}
                        onChange={(e) => setSplitPct(Number(e.target.value))}
                        aria-label="Split comparison position"
                        className="w-full vitalis-slider"
                      />
                    </div>
                  )}

                  {compareMode === 'ghost' && (
                    <div className="space-y-2">
                      <div className="relative w-full aspect-[3/4] max-h-[430px] rounded-2xl bg-surface-container-low overflow-hidden">
                        {scanA.imageDataUrl && (
                          <img
                            src={scanA.imageDataUrl}
                            alt={`Scan A ${scanA.recordedAt}`}
                            className={`w-full h-full object-contain ${blurClass}`}
                          />
                        )}
                        {scanB.imageDataUrl && (
                          <img
                            src={scanB.imageDataUrl}
                            alt={`Scan B ${scanB.recordedAt}`}
                            style={{ opacity: blendOpacity / 100 }}
                            className={`absolute inset-0 w-full h-full object-contain ${blurClass}`}
                          />
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-xs text-on-surface-variant">
                        <span className="font-data">A</span>
                        <input
                          type="range"
                          min="0"
                          max="100"
                          value={blendOpacity}
                          onChange={(e) => setBlendOpacity(Number(e.target.value))}
                          aria-label="Ghost blend opacity"
                          className="flex-1 vitalis-slider"
                        />
                        <span className="font-data">B ({blendOpacity}%)</span>
                      </div>
                    </div>
                  )}

                  {compareMode === 'contour' && (
                    <div className="space-y-2">
                      <div className="relative w-full aspect-[3/4] max-h-[430px] rounded-2xl bg-surface-container-low overflow-hidden flex items-center justify-center">
                        {showContourPhoto && scanB.imageDataUrl && (
                          <img
                            src={scanB.imageDataUrl}
                            alt="Underlying scan"
                            className={`w-full h-full object-contain opacity-30 ${blurClass}`}
                          />
                        )}
                        {contourA && (
                          <img
                            src={contourA}
                            alt="Baseline contour"
                            className={`absolute inset-0 w-full h-full object-contain ${blurClass}`}
                          />
                        )}
                        {contourB && (
                          <img
                            src={contourB}
                            alt="Latest contour"
                            className={`absolute inset-0 w-full h-full object-contain ${blurClass}`}
                          />
                        )}
                        {contourLoading && (
                          <span className="px-3 py-1.5 rounded-full bg-surface-container-lowest/90 text-xs font-semibold text-on-surface-variant">
                            Extracting on-device contours…
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-4">
                          <span className="inline-flex items-center gap-1.5 font-medium text-on-surface-variant">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#1f7a34]" />
                            Baseline ({scanA.recordedAt})
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-medium text-on-surface-variant">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#be3e6d]" />
                            Latest ({scanB.recordedAt})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowContourPhoto((v) => !v)}
                          className="px-3 py-1 rounded-full bg-surface-container-low text-on-surface-variant hover:text-primary font-semibold cursor-pointer"
                        >
                          {showContourPhoto ? 'Hide Photo' : 'Show Photo'}
                        </button>
                      </div>
                    </div>
                  )}

                  {compareMode === 'side-by-side' && (
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { label: 'A', scan: scanA },
                        { label: 'B', scan: scanB },
                      ].map((item) => (
                        <div key={item.label} className="space-y-1.5">
                          <div className="relative aspect-[3/4] rounded-2xl bg-surface-container-low overflow-hidden">
                            {item.scan.imageDataUrl && (
                              <img
                                src={item.scan.imageDataUrl}
                                alt={`Scan ${item.label} ${item.scan.recordedAt}`}
                                className={`w-full h-full object-contain ${blurClass}`}
                              />
                            )}
                            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/55 text-white font-data text-[10px]">
                              {item.label} · {item.scan.recordedAt}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Delta Summary Strip */}
                  {scanDeltas && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-2">
                      <div className="rounded-2xl bg-surface-container-low p-2.5 text-center">
                        <span className="block text-[10px] font-semibold text-on-surface-variant">
                          Days
                        </span>
                        <span className="font-data text-xs font-bold text-on-surface whitespace-nowrap">
                          {scanDeltas.days}d
                        </span>
                      </div>
                      <div className="rounded-2xl bg-surface-container-low p-2.5 text-center">
                        <span className="block text-[10px] font-semibold text-on-surface-variant">
                          Weight
                        </span>
                        <span className="font-data text-xs font-bold text-on-surface whitespace-nowrap">
                          {formatSigned(
                            scanDeltas.weightKg !== null
                              ? isImperial
                                ? kgToLbs(scanDeltas.weightKg)
                                : scanDeltas.weightKg
                              : null,
                            wtUnit
                          )}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-surface-container-low p-2.5 text-center">
                        <span className="block text-[10px] font-semibold text-on-surface-variant">
                          Waist
                        </span>
                        <span className="font-data text-xs font-bold text-on-surface whitespace-nowrap">
                          {formatSigned(
                            scanDeltas.waistCm !== null
                              ? isImperial
                                ? cmToInches(scanDeltas.waistCm)
                                : scanDeltas.waistCm
                              : null,
                            lenUnit
                          )}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-surface-container-low p-2.5 text-center">
                        <span className="block text-[10px] font-semibold text-on-surface-variant">
                          Chest
                        </span>
                        <span className="font-data text-xs font-bold text-on-surface whitespace-nowrap">
                          {formatSigned(
                            scanDeltas.chestCm !== null
                              ? isImperial
                                ? cmToInches(scanDeltas.chestCm)
                                : scanDeltas.chestCm
                              : null,
                            lenUnit
                          )}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-surface-container-low p-2.5 text-center">
                        <span className="block text-[10px] font-semibold text-on-surface-variant">
                          Hips
                        </span>
                        <span className="font-data text-xs font-bold text-on-surface whitespace-nowrap">
                          {formatSigned(
                            scanDeltas.hipsCm !== null
                              ? isImperial
                                ? cmToInches(scanDeltas.hipsCm)
                                : scanDeltas.hipsCm
                              : null,
                            lenUnit
                          )}
                        </span>
                      </div>
                      <div className="rounded-2xl bg-surface-container-low p-2.5 text-center">
                        <span className="block text-[10px] font-semibold text-on-surface-variant">
                          Body Fat
                        </span>
                        <span className="font-data text-xs font-bold text-on-surface whitespace-nowrap">
                          {formatSigned(scanDeltas.bodyFatPct, '%')}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </section>
      </div>
      )}

      {/* Scan Timeline Gallery */}
      {studioTab === 'studio' && (!profile.privacyPinHash || vaultUnlocked) && (
      <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base font-bold text-on-surface">Scan Timeline Gallery</h2>
              {isScanEncryptionUnlocked && (
                <button
                  type="button"
                  onClick={lockScanEncryption}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-semibold cursor-pointer"
                >
                  <Lock className="w-2.5 h-2.5" />
                  <span>Lock E2EE</span>
                </button>
              )}
            </div>
            <p className="text-xs text-on-surface-variant mt-0.5">
              {profile.scans.length} scan{profile.scans.length === 1 ? '' : 's'} · cached locally in
              IndexedDB
              {cloudScanStatus && !cloudScanStatus.enabled ? ' · R2 not enabled yet' : ''}
            </p>
          </div>

          <div className="inline-flex items-center gap-1 rounded-full bg-surface-container-low p-1 self-start sm:self-auto">
            {(['all', 'front', 'side', 'back'] as GalleryFilter[]).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setGalleryFilter(f)}
                className={`px-3 py-1 rounded-full text-xs font-semibold capitalize cursor-pointer ${
                  galleryFilter === f
                    ? 'bg-surface-container-lowest text-primary shadow-xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {galleryScans.length === 0 ? (
          <div className="rounded-2xl bg-surface-container-low/65 border border-dashed border-outline-variant/50 py-8 px-4 text-center">
            <p className="text-sm font-semibold text-on-surface">No scans in this view yet</p>
            <p className="text-xs text-on-surface-variant mt-1">
              Captured and uploaded photos appear here privately on your device.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {galleryScans.map((scan) => (
              <article
                key={scan.id}
                className="rounded-2xl bg-surface-container-low/75 overflow-hidden flex flex-col"
              >
                <div className="relative aspect-[3/4] bg-surface-container overflow-hidden">
                  {scan.imageDataUrl ? (
                    <img
                      src={scan.imageDataUrl}
                      alt={`${scan.angle} scan ${scan.recordedAt}`}
                      className={`w-full h-full object-cover transition-all ${blurClass}`}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 px-3 text-center text-xs text-on-surface-variant">
                      {fetchingScanIds[scan.id] ? (
                        <span>Fetching from R2…</span>
                      ) : scan.cloudStored && scan.cloudEncrypted && !isScanEncryptionUnlocked ? (
                        <>
                          <Lock className="w-5 h-5 text-primary" />
                          <span className="text-[11px] font-medium">E2EE Encrypted in R2</span>
                        </>
                      ) : scan.cloudStored ? (
                        <>
                          <Cloud className="w-5 h-5 text-secondary" />
                          <span className="text-[11px]">Stored in R2</span>
                          <button
                            type="button"
                            onClick={() => void handleManualFetchScan(scan.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-container-lowest text-primary text-[10px] font-semibold shadow-xs cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Fetch</span>
                          </button>
                        </>
                      ) : (
                        <span>No local image</span>
                      )}
                    </div>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-semibold capitalize">
                    {scan.angle}
                  </span>
                  <span
                    className={`absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                      scan.cloudStored && scan.cloudEncrypted
                        ? 'bg-primary text-on-primary'
                        : scan.cloudStored
                          ? 'bg-secondary text-on-secondary'
                          : 'bg-black/50 text-white'
                    }`}
                  >
                    {scan.cloudStored && scan.cloudEncrypted ? (
                      <>
                        <Lock className="w-2.5 h-2.5" />
                        <span>R2 E2EE</span>
                      </>
                    ) : scan.cloudStored ? (
                      <>
                        <Cloud className="w-2.5 h-2.5" />
                        <span>R2 Private</span>
                      </>
                    ) : (
                      <span>Local</span>
                    )}
                  </span>
                  {scan.cutoutRemoved && (
                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-black/55 text-emerald-200 text-[9px] font-semibold">
                      Cutout
                    </span>
                  )}
                </div>

                <div className="p-3 space-y-2">
                  <div>
                    <p className="font-data text-xs font-bold text-on-surface">{scan.recordedAt}</p>
                    <p className="font-data text-[11px] text-on-surface-variant truncate">
                      {scan.weightKg
                        ? `${(isImperial ? kgToLbs(scan.weightKg) : scan.weightKg).toFixed(1)} ${wtUnit}`
                        : '--'}
                      {scan.waistCm
                        ? ` · W ${(isImperial ? cmToInches(scan.waistCm) : scan.waistCm).toFixed(1)} ${lenUnit}`
                        : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleSetCompareSlot(scan, 'A')}
                      className="flex-1 py-1 rounded-full bg-surface-container-lowest text-[11px] font-semibold text-primary hover:bg-secondary-container cursor-pointer"
                    >
                      Set A
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetCompareSlot(scan, 'B')}
                      className="flex-1 py-1 rounded-full bg-surface-container-lowest text-[11px] font-semibold text-primary hover:bg-secondary-container cursor-pointer"
                    >
                      Set B
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteBodyScan(scan.id)}
                      aria-label={`Delete scan from ${scan.recordedAt}`}
                      className="p-1.5 rounded-full text-on-surface-variant hover:text-error hover:bg-error-container/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      )}

      {studioTab === 'goals' && <NutritionGoalsCard />}

      {/* Modular Long-Term Goals & Milestones */}
      {studioTab === 'goals' && (
      <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center">
              <Target className="w-[18px] h-[18px]" />
            </span>
            <div>
              <h2 className="text-base font-bold text-on-surface">
                Long-Term Goals &amp; Milestones
              </h2>
              <p className="text-xs text-on-surface-variant">
                User-defined targets for weight, waist, body fat, strength, or custom metrics.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setGoalFormOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{goalFormOpen ? 'Close Form' : 'Add Goal'}</span>
          </button>
        </div>

        {goalFormOpen && (
          <form
            onSubmit={handleAddGoalSubmit}
            className="rounded-2xl bg-surface-container-low/80 p-4 space-y-3 border border-outline-variant/35"
          >
            {goalError && (
              <div className="rounded-xl bg-error-container px-3 py-2 text-xs font-medium text-on-error-container">
                {goalError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-xs font-semibold text-on-surface-variant">Goal Title</span>
                <input
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g. Target Waistline"
                  required
                  className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 px-3.5 py-2 text-sm text-on-surface focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">Metric</span>
                <select
                  value={goalMetric}
                  onChange={(e) => handleGoalMetricChange(e.target.value as GoalMetric)}
                  className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 px-3 py-2 text-sm font-semibold text-on-surface"
                >
                  <option value="weight">Weight</option>
                  <option value="waist">Waist</option>
                  <option value="bodyFat">Body Fat %</option>
                  <option value="strength">Strength</option>
                  <option value="custom">Custom</option>
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">Unit</span>
                <input
                  type="text"
                  value={goalUnit}
                  onChange={(e) => setGoalUnit(e.target.value)}
                  placeholder="lb / kg / in / %"
                  className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 px-3.5 py-2 text-sm font-data text-on-surface"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Start Value (optional)
                </span>
                <input
                  type="number"
                  step="0.1"
                  value={goalStart}
                  onChange={(e) => setGoalStart(e.target.value)}
                  placeholder="Baseline"
                  className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 px-3.5 py-2 text-sm font-data text-on-surface"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Current Value
                </span>
                <input
                  type="number"
                  step="0.1"
                  value={goalCurrent}
                  onChange={(e) => setGoalCurrent(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 px-3.5 py-2 text-sm font-data text-on-surface"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">Target Value</span>
                <input
                  type="number"
                  step="0.1"
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="Goal"
                  required
                  className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 px-3.5 py-2 text-sm font-data text-on-surface"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-semibold text-on-surface-variant">
                  Target Date (optional)
                </span>
                <input
                  type="date"
                  value={goalDate}
                  onChange={(e) => setGoalDate(e.target.value)}
                  className="w-full rounded-2xl bg-surface-container-lowest border border-outline-variant/50 px-3.5 py-2 text-sm font-data text-on-surface"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGoalFormOpen(false)}
                className="px-4 py-2 rounded-full bg-surface-container-lowest text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer"
              >
                Save Goal
              </button>
            </div>
          </form>
        )}

        {profile.goals.length === 0 ? (
          <div className="rounded-2xl bg-surface-container-low/65 border border-dashed border-outline-variant/50 py-8 px-4 text-center">
            <p className="text-sm font-semibold text-on-surface">No milestones defined yet</p>
            <p className="text-xs text-on-surface-variant mt-1">
              Add a custom weight, waist, body fat, or strength goal to track pace over time.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {profile.goals.map((goal) => {
              const progress = computeGoalProgress(goal);
              const isEditing = editingGoalId === goal.id;
              return (
                <article
                  key={goal.id}
                  className="rounded-2xl bg-surface-container-low/75 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-secondary">
                        {goal.metric}
                      </span>
                      <h3 className="text-sm font-bold text-on-surface truncate">{goal.title}</h3>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-2.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container font-data text-[11px] font-semibold">
                        {progress.percent}%
                      </span>
                      <button
                        type="button"
                        onClick={() => deleteGoal(goal.id)}
                        aria-label={`Delete goal ${goal.title}`}
                        className="p-1.5 rounded-full text-on-surface-variant hover:text-error hover:bg-error-container/40 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="h-2.5 w-full rounded-full bg-surface-container-lowest overflow-hidden">
                    <div
                      style={{ width: `${progress.percent}%` }}
                      className="h-full rounded-full bg-primary transition-all"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-data">
                    <span className="text-on-surface-variant">
                      Current:{' '}
                      <strong className="text-on-surface">
                        {goal.currentValue ?? '--'} {goal.unit}
                      </strong>
                    </span>
                    <span className="text-on-surface-variant">
                      Target:{' '}
                      <strong className="text-primary">
                        {goal.targetValue} {goal.unit}
                      </strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-on-surface-variant pt-1 border-t border-outline-variant/25">
                    <span>
                      {progress.remaining !== null
                        ? `${progress.remaining} ${goal.unit} remaining`
                        : 'Set current value to track'}
                      {progress.daysRemaining !== null ? ` · ${progress.daysRemaining}d left` : ''}
                      {progress.weeklyPace !== null
                        ? ` · ${progress.weeklyPace} ${goal.unit}/wk`
                        : ''}
                    </span>

                    {isEditing ? (
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          step="0.1"
                          value={editingGoalVal}
                          onChange={(e) => setEditingGoalVal(e.target.value)}
                          className="w-20 rounded-xl bg-surface-container-lowest border border-outline-variant/60 px-2 py-1 text-xs font-data text-on-surface"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = Number(editingGoalVal);
                            if (Number.isFinite(val)) {
                              updateGoal(goal.id, { currentValue: val });
                            }
                            setEditingGoalId(null);
                          }}
                          aria-label="Save current value"
                          className="p-1 rounded-full bg-primary text-on-primary cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingGoalId(goal.id);
                          setEditingGoalVal(
                            goal.currentValue !== undefined ? String(goal.currentValue) : ''
                          );
                        }}
                        className="font-semibold text-primary hover:underline cursor-pointer"
                      >
                        Update Current
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      )}

      {/* PIN Setup / Remove Modal */}
      {pinModalMode && (
        <VaultPinGate
          mode={pinModalMode}
          expectedHash={profile.privacyPinHash}
          onSuccess={(newHash) => {
            if (pinModalMode === 'setup' && newHash) {
              unlockedViaPinThisSessionRef.current = true;
              setPrivacyPinHash(newHash);
              setVaultUnlocked(true);
            } else if (pinModalMode === 'remove') {
              unlockedViaPinThisSessionRef.current = false;
              setPrivacyPinHash(null);
              setVaultUnlocked(true);
            }
            setPinModalMode(null);
          }}
          onCancel={() => setPinModalMode(null)}
        />
      )}
    </div>
  );
}
