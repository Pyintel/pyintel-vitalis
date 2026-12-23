import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useHealth } from '../context/HealthContext';
import { cmToInches, inchesToCm } from '../utils/bmiMath';
import { detectPhotoCalipers, type CaliperSpan } from '../utils/poseScanner';
import {
  applyCalibrationFactor,
  computeCalibrationFactor,
  estimateEllipseCircumferenceCm,
} from '../utils/scanMath';

interface PlaneConfig {
  headY: number;
  ankleY: number;
  chest: CaliperSpan;
  waist: CaliperSpan;
  hips: CaliperSpan;
}

type PlaneKey = 'chest' | 'waist' | 'hips';
type DragTarget =
  | { kind: 'headY' }
  | { kind: 'ankleY' }
  | { kind: 'span'; plane: PlaneKey; side: 'left' | 'right' | 'center' };

const DEFAULT_FRONT: PlaneConfig = {
  headY: 0.08,
  ankleY: 0.92,
  chest: { y: 0.29, xLeft: 0.34, xRight: 0.66 },
  waist: { y: 0.41, xLeft: 0.37, xRight: 0.63 },
  hips: { y: 0.51, xLeft: 0.34, xRight: 0.66 },
};

const DEFAULT_SIDE: PlaneConfig = {
  headY: 0.08,
  ankleY: 0.92,
  chest: { y: 0.29, xLeft: 0.4, xRight: 0.6 },
  waist: { y: 0.41, xLeft: 0.4, xRight: 0.6 },
  hips: { y: 0.51, xLeft: 0.39, xRight: 0.61 },
};

const PLANE_COLORS: Record<PlaneKey, { stroke: string; label: string }> = {
  chest: { stroke: '#1f7a34', label: 'Chest' },
  waist: { stroke: '#be3e6d', label: 'Waist' },
  hips: { stroke: '#1d6fa5', label: 'Hips' },
};

function clamp(v: number, min = 0.02, max = 0.98): number {
  return Math.min(max, Math.max(min, v));
}

interface CaliperCanvasProps {
  title: string;
  imageUrl: string;
  config: PlaneConfig;
  onChange: (next: PlaneConfig) => void;
  blurClass: string;
}

function CaliperCanvas({ title, imageUrl, config, onChange, blurClass }: CaliperCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState<DragTarget | null>(null);
  const [aspectRatio, setAspectRatio] = useState(3 / 4);

  function toNorm(e: React.PointerEvent<SVGElement>): { x: number; y: number } {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0.5, y: 0.5 };
    return {
      x: clamp((e.clientX - rect.left) / rect.width),
      y: clamp((e.clientY - rect.top) / rect.height),
    };
  }

  function handlePointerDown(target: DragTarget, e: React.PointerEvent<SVGElement>) {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(target);
  }

  function handlePointerMove(e: React.PointerEvent<SVGElement>) {
    if (!dragging) return;
    const { x, y } = toNorm(e);

    if (dragging.kind === 'headY') {
      onChange({ ...config, headY: clamp(y, 0.02, config.ankleY - 0.15) });
      return;
    }
    if (dragging.kind === 'ankleY') {
      onChange({ ...config, ankleY: clamp(y, config.headY + 0.15, 0.98) });
      return;
    }

    const current = config[dragging.plane];
    let nextSpan: CaliperSpan = current;
    if (dragging.side === 'left') {
      nextSpan = { ...current, xLeft: clamp(x, 0.02, current.xRight - 0.03) };
    } else if (dragging.side === 'right') {
      nextSpan = { ...current, xRight: clamp(x, current.xLeft + 0.03, 0.98) };
    } else {
      nextSpan = { ...current, y: clamp(y, config.headY + 0.05, config.ankleY - 0.05) };
    }
    onChange({ ...config, [dragging.plane]: nextSpan });
  }

  function handlePointerUp() {
    setDragging(null);
  }

  const px = (n: number) => n * 1000;
  const hScale = 1000 / aspectRatio;
  const py = (n: number) => n * hScale;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-on-surface">{title}</span>
        <span className="text-[11px] text-on-surface-variant">Drag lines or endpoint handles</span>
      </div>

      <div
        ref={containerRef}
        className="relative w-full rounded-2xl overflow-hidden bg-surface-container border border-outline-variant/40 select-none touch-none"
      >
        <img
          src={imageUrl}
          alt={title}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setAspectRatio(img.naturalWidth / img.naturalHeight);
            }
          }}
          className={`block w-full h-auto ${blurClass}`}
          draggable={false}
        />

        <svg
          viewBox={`0 0 1000 ${hScale}`}
          className="absolute inset-0 w-full h-full"
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Head-top calibration line */}
          <g>
            <line
              x1={40}
              x2={960}
              y1={py(config.headY)}
              y2={py(config.headY)}
              stroke="#0f172a"
              strokeOpacity={0.75}
              strokeWidth={4}
              strokeDasharray="16 10"
            />
            <line
              x1={40}
              x2={960}
              y1={py(config.headY)}
              y2={py(config.headY)}
              stroke="transparent"
              strokeWidth={44}
              className="cursor-ns-resize"
              onPointerDown={(e) => handlePointerDown({ kind: 'headY' }, e)}
            />
            <rect
              x={44}
              y={Math.max(8, py(config.headY) - 34)}
              width={136}
              height={28}
              rx={14}
              fill="rgba(15,23,42,0.82)"
            />
            <text
              x={112}
              y={Math.max(27, py(config.headY) - 15)}
              textAnchor="middle"
              fill="#fff"
              fontSize={19}
              fontWeight={700}
            >
              Head Top
            </text>
          </g>

          {/* Ankle calibration line */}
          <g>
            <line
              x1={40}
              x2={960}
              y1={py(config.ankleY)}
              y2={py(config.ankleY)}
              stroke="#0f172a"
              strokeOpacity={0.75}
              strokeWidth={4}
              strokeDasharray="16 10"
            />
            <line
              x1={40}
              x2={960}
              y1={py(config.ankleY)}
              y2={py(config.ankleY)}
              stroke="transparent"
              strokeWidth={44}
              className="cursor-ns-resize"
              onPointerDown={(e) => handlePointerDown({ kind: 'ankleY' }, e)}
            />
            <rect
              x={44}
              y={Math.min(hScale - 36, py(config.ankleY) + 8)}
              width={116}
              height={28}
              rx={14}
              fill="rgba(15,23,42,0.82)"
            />
            <text
              x={102}
              y={Math.min(hScale - 17, py(config.ankleY) + 27)}
              textAnchor="middle"
              fill="#fff"
              fontSize={19}
              fontWeight={700}
            >
              Ankles
            </text>
          </g>

          {/* Chest / Waist / Hips draggable caliper spans */}
          {(['chest', 'waist', 'hips'] as PlaneKey[]).map((plane) => {
            const span = config[plane];
            const meta = PLANE_COLORS[plane];
            const yPos = py(span.y);
            const xl = px(span.xLeft);
            const xr = px(span.xRight);

            return (
              <g key={plane}>
                {/* Guide line */}
                <line
                  x1={0}
                  x2={1000}
                  y1={yPos}
                  y2={yPos}
                  stroke={meta.stroke}
                  strokeOpacity={0.28}
                  strokeWidth={2}
                  strokeDasharray="8 8"
                />
                {/* Main span bar */}
                <line
                  x1={xl}
                  x2={xr}
                  y1={yPos}
                  y2={yPos}
                  stroke={meta.stroke}
                  strokeWidth={8}
                  strokeLinecap="round"
                />
                {/* Hit target to shift plane vertically */}
                <line
                  x1={xl + 18}
                  x2={xr - 18}
                  y1={yPos}
                  y2={yPos}
                  stroke="transparent"
                  strokeWidth={44}
                  className="cursor-ns-resize"
                  onPointerDown={(e) => handlePointerDown({ kind: 'span', plane, side: 'center' }, e)}
                />
                {/* Plane label badge */}
                <rect
                  x={Math.min(860, xr + 18)}
                  y={yPos - 15}
                  width={108}
                  height={30}
                  rx={15}
                  fill={meta.stroke}
                />
                <text
                  x={Math.min(914, xr + 72)}
                  y={yPos + 6}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize={20}
                  fontWeight={700}
                >
                  {meta.label}
                </text>
                {/* Left handle */}
                <circle
                  cx={xl}
                  cy={yPos}
                  r={22}
                  fill="#ffffff"
                  stroke={meta.stroke}
                  strokeWidth={7}
                  className="cursor-ew-resize"
                  onPointerDown={(e) => handlePointerDown({ kind: 'span', plane, side: 'left' }, e)}
                />
                {/* Right handle */}
                <circle
                  cx={xr}
                  cy={yPos}
                  r={22}
                  fill="#ffffff"
                  stroke={meta.stroke}
                  strokeWidth={7}
                  className="cursor-ew-resize"
                  onPointerDown={(e) => handlePointerDown({ kind: 'span', plane, side: 'right' }, e)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}

interface ScanCaliperLabProps {
  blurClass: string;
}

export function ScanCaliperLab({ blurClass }: ScanCaliperLabProps) {
  const {
    profile,
    latestMeasurement,
    addMeasurement,
    updateCalibration,
    updateRegionalBiometrics,
  } = useHealth();
  const isImperial = profile.unitSystem === 'imperial';
  const lenUnit = isImperial ? 'in' : 'cm';

  const frontScans = useMemo(
    () => profile.scans.filter((s) => s.angle === 'front' && Boolean(s.imageDataUrl)),
    [profile.scans]
  );
  const sideScans = useMemo(
    () => profile.scans.filter((s) => s.angle === 'side' && Boolean(s.imageDataUrl)),
    [profile.scans]
  );

  const [frontId, setFrontId] = useState<string>('');
  const [sideId, setSideId] = useState<string>('');
  const [heightCm, setHeightCm] = useState<number>(
    profile.heightCm ?? latestMeasurement?.heightCm ?? 175
  );
  const heightTouchedRef = useRef(false);
  useEffect(() => {
    const profileH = profile.heightCm ?? latestMeasurement?.heightCm;
    if (profileH && !heightTouchedRef.current) {
      setHeightCm(profileH);
    }
  }, [profile.heightCm, latestMeasurement?.heightCm]);
  const [frontConfig, setFrontConfig] = useState<PlaneConfig>(DEFAULT_FRONT);
  const [sideConfig, setSideConfig] = useState<PlaneConfig>(DEFAULT_SIDE);
  const [frontAspect, setFrontAspect] = useState(0.75);
  const [sideAspect, setSideAspect] = useState(0.75);

  const [aiBusy, setAiBusy] = useState(false);
  const [aiStatus, setAiStatus] = useState<string | null>(null);

  // Tape-anchor calibration inputs
  const [tapeChest, setTapeChest] = useState('');
  const [tapeWaist, setTapeWaist] = useState('');
  const [tapeHips, setTapeHips] = useState('');
  const [appliedRegional, setAppliedRegional] = useState(false);

  useEffect(() => {
    if (frontScans.length > 0 && !frontScans.some((s) => s.id === frontId)) {
      setFrontId(frontScans[frontScans.length - 1].id);
    }
  }, [frontScans, frontId]);

  useEffect(() => {
    if (sideScans.length > 0 && !sideScans.some((s) => s.id === sideId)) {
      setSideId(sideScans[sideScans.length - 1].id);
    }
  }, [sideScans, sideId]);

  const frontScan = frontScans.find((s) => s.id === frontId) ?? null;
  const sideScan = sideScans.find((s) => s.id === sideId) ?? null;

  // Read image aspect ratios for accurate width-to-height scaling
  useEffect(() => {
    if (!frontScan?.imageDataUrl) return;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setFrontAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = frontScan.imageDataUrl;
  }, [frontScan?.imageDataUrl]);

  useEffect(() => {
    if (!sideScan?.imageDataUrl) return;
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        setSideAspect(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = sideScan.imageDataUrl;
  }, [sideScan?.imageDataUrl]);

  const rawEstimates = useMemo(() => {
    if (!frontScan || !sideScan || !Number.isFinite(heightCm) || heightCm <= 0) {
      return { chestCm: null, waistCm: null, hipsCm: null };
    }
    const frontHeightNorm = Math.max(0.1, frontConfig.ankleY - frontConfig.headY);
    const sideHeightNorm = Math.max(0.1, sideConfig.ankleY - sideConfig.headY);

    // Note: photo height corresponds to ~94% of standing height (head top to ankle)
    const effectiveSpanCm = heightCm * 0.94;

    const calc = (plane: PlaneKey): number | null => {
      const fw = Math.max(0.01, frontConfig[plane].xRight - frontConfig[plane].xLeft);
      const sd = Math.max(0.01, sideConfig[plane].xRight - sideConfig[plane].xLeft);
      const widthCm = (fw * frontAspect * effectiveSpanCm) / frontHeightNorm;
      const depthCm = (sd * sideAspect * effectiveSpanCm) / sideHeightNorm;
      if (widthCm <= 0 || depthCm <= 0) return null;
      return estimateEllipseCircumferenceCm(widthCm, depthCm);
    };

    return {
      chestCm: calc('chest'),
      waistCm: calc('waist'),
      hipsCm: calc('hips'),
    };
  }, [frontScan, sideScan, heightCm, frontConfig, sideConfig, frontAspect, sideAspect]);

  const calibration = profile.calibration ?? {};

  const calibrated = useMemo(() => {
    return {
      chestCm: applyCalibrationFactor(rawEstimates.chestCm, calibration.chestFactor),
      waistCm: applyCalibrationFactor(rawEstimates.waistCm, calibration.waistFactor),
      hipsCm: applyCalibrationFactor(rawEstimates.hipsCm, calibration.hipFactor),
    };
  }, [rawEstimates, calibration.chestFactor, calibration.waistFactor, calibration.hipFactor]);

  const waistToHip =
    calibrated.waistCm && calibrated.hipsCm
      ? Math.round((calibrated.waistCm / calibrated.hipsCm) * 100) / 100
      : null;
  const waistToHeight =
    calibrated.waistCm && heightCm > 0
      ? Math.round((calibrated.waistCm / heightCm) * 100) / 100
      : null;

  async function runAutoDetect() {
    if (!frontScan && !sideScan) return;
    setAiBusy(true);
    setAiStatus('Loading on-device MediaPipe Pose Landmarker...');
    const notes: string[] = [];

    const loadHtmlImg = (url: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('Image load failed'));
        img.src = url;
      });

    try {
      if (frontScan?.imageDataUrl) {
        const img = await loadHtmlImg(frontScan.imageDataUrl);
        const res = await detectPhotoCalipers(img, 'front');
        if (res.ok) {
          setFrontConfig({
            headY: res.preset.headY,
            ankleY: res.preset.ankleY,
            chest: res.preset.chest,
            waist: res.preset.waist,
            hips: res.preset.hips,
          });
          notes.push(`Front detected${res.preset.usedMask ? ' (silhouette mask)' : ' (landmarks)'}`);
        } else {
          notes.push(`Front: ${res.reason}`);
        }
      }

      if (sideScan?.imageDataUrl) {
        const img = await loadHtmlImg(sideScan.imageDataUrl);
        const res = await detectPhotoCalipers(img, 'side');
        if (res.ok) {
          setSideConfig({
            headY: res.preset.headY,
            ankleY: res.preset.ankleY,
            chest: res.preset.chest,
            waist: res.preset.waist,
            hips: res.preset.hips,
          });
          notes.push(`Side detected${res.preset.usedMask ? ' (silhouette mask)' : ' (landmarks)'}`);
        } else {
          notes.push(`Side: ${res.reason}`);
        }
      }
      setAiStatus(notes.join(' · '));
    } catch {
      setAiStatus('Could not run on-device detection. Manual calipers are ready to drag.');
    } finally {
      setAiBusy(false);
    }
  }

  function handleSaveCalibration(e: React.FormEvent) {
    e.preventDefault();
    const parseCm = (raw: string) => {
      const num = Number(raw);
      if (!raw.trim() || !Number.isFinite(num) || num <= 0) return null;
      return isImperial ? inchesToCm(num) : num;
    };
    const patch: Record<string, number> = {};
    const cCm = parseCm(tapeChest);
    const wCm = parseCm(tapeWaist);
    const hCm = parseCm(tapeHips);

    if (cCm && rawEstimates.chestCm) {
      const k = computeCalibrationFactor(cCm, rawEstimates.chestCm);
      if (k) patch.chestFactor = k;
    }
    if (wCm && rawEstimates.waistCm) {
      const k = computeCalibrationFactor(wCm, rawEstimates.waistCm);
      if (k) patch.waistFactor = k;
    }
    if (hCm && rawEstimates.hipsCm) {
      const k = computeCalibrationFactor(hCm, rawEstimates.hipsCm);
      if (k) patch.hipFactor = k;
    }
    if (Object.keys(patch).length > 0) {
      updateCalibration(patch);
      setTapeChest('');
      setTapeWaist('');
      setTapeHips('');
    }
  }

  function handleApplyToRegional() {
    if (!calibrated.chestCm && !calibrated.waistCm && !calibrated.hipsCm) return;
    if (calibrated.chestCm || calibrated.hipsCm) {
      updateRegionalBiometrics(
        {
          ...(calibrated.chestCm ? { chestCm: calibrated.chestCm } : {}),
          ...(calibrated.hipsCm ? { hipsCm: calibrated.hipsCm } : {}),
        },
        'calibrated scan metrics'
      );
    }
    if (calibrated.waistCm && latestMeasurement) {
      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      addMeasurement({
        recordedAt: todayIso,
        weightKg: latestMeasurement.weightKg,
        heightCm: latestMeasurement.heightCm,
        restingHrBpm: latestMeasurement.restingHrBpm,
        bodyFatPct: latestMeasurement.bodyFatPct,
        waistCm: Math.round(calibrated.waistCm * 10) / 10,
        notes: 'Waist from calibrated body scan',
      });
    }
    setAppliedRegional(true);
    window.setTimeout(() => setAppliedRegional(false), 2500);
  }

  const fmtLen = (cm: number | null) =>
    cm === null ? '--' : `${(isImperial ? cmToInches(cm) : cm).toFixed(1)} ${lenUnit}`;

  const inputClass =
    'w-full rounded-2xl bg-surface-container-low border border-outline-variant/50 px-3.5 py-2 text-sm font-data text-on-surface focus:outline-none focus:ring-2 focus:ring-primary';

  return (
    <div className="space-y-5">
      {/* Top Controls Card */}
      <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-surface-container-low text-secondary flex items-center justify-center shrink-0">
              <Ruler className="w-5 h-5" />
            </span>
            <div>
              <h2 className="text-base font-bold text-on-surface">
                Dual-View Caliper &amp; Ramanujan Estimator
              </h2>
              <p className="text-xs text-on-surface-variant">
                Combine Front width + Side depth to estimate circumference on-device.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={aiBusy || (!frontScan && !sideScan)}
              onClick={() => void runAutoDetect()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold shadow-[var(--shadow-cta)] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{aiBusy ? 'Analyzing...' : 'Auto-Detect Planes (AI)'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setFrontConfig(DEFAULT_FRONT);
                setSideConfig(DEFAULT_SIDE);
                setAiStatus(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container-low text-xs font-semibold text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Lines</span>
            </button>
          </div>
        </div>

        {/* Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-outline-variant/25">
          <label className="block space-y-1">
            <span className="text-xs font-semibold text-on-surface-variant">Front Scan</span>
            <select
              value={frontId}
              onChange={(e) => setFrontId(e.target.value)}
              className={inputClass}
            >
              {frontScans.length === 0 ? (
                <option value="">No front scans yet</option>
              ) : (
                frontScans.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.recordedAt}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-on-surface-variant">Side Scan</span>
            <select
              value={sideId}
              onChange={(e) => setSideId(e.target.value)}
              className={inputClass}
            >
              {sideScans.length === 0 ? (
                <option value="">No side scans yet</option>
              ) : (
                sideScans.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.recordedAt}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-xs font-semibold text-on-surface-variant">
              Standing Height ({isImperial ? 'in' : 'cm'})
            </span>
            <input
              type="number"
              step="0.5"
              min={isImperial ? 40 : 100}
              max={isImperial ? 96 : 240}
              value={
                isImperial
                  ? Math.round(cmToInches(heightCm) * 10) / 10
                  : Math.round(heightCm * 10) / 10
              }
              onChange={(e) => {
                const val = Number(e.target.value);
                if (Number.isFinite(val) && val > 0) {
                  heightTouchedRef.current = true;
                  setHeightCm(isImperial ? inchesToCm(val) : val);
                }
              }}
              className={inputClass}
            />
          </label>
        </div>

        {aiStatus && (
          <p className="text-xs rounded-2xl bg-surface-container-low px-4 py-2.5 text-on-surface-variant">
            {aiStatus}
          </p>
        )}
      </section>

      {/* Dual Interactive Canvases */}
      {!frontScan || !sideScan ? (
        <div className="rounded-[28px] bg-surface-container-lowest p-8 shadow-[var(--shadow-card)] text-center space-y-2 border border-dashed border-outline-variant/50">
          <p className="text-sm font-bold text-on-surface">
            Upload or capture one Front and one Side scan
          </p>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">
            Ramanujan ellipse math needs both a front silhouette (width) and a side silhouette
            (depth) to estimate circumferences accurately.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <section className="rounded-[28px] bg-surface-container-lowest p-4 sm:p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
            <CaliperCanvas
              title={`Front View · ${frontScan.recordedAt}`}
              imageUrl={frontScan.imageDataUrl}
              config={frontConfig}
              onChange={setFrontConfig}
              blurClass={blurClass}
            />
          </section>

          <section className="rounded-[28px] bg-surface-container-lowest p-4 sm:p-5 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25">
            <CaliperCanvas
              title={`Side View · ${sideScan.recordedAt}`}
              imageUrl={sideScan.imageDataUrl}
              config={sideConfig}
              onChange={setSideConfig}
              blurClass={blurClass}
            />
          </section>
        </div>
      )}

      {/* Results & Ratios */}
      <section className="rounded-[28px] bg-surface-container-lowest p-5 sm:p-6 shadow-[var(--shadow-card)] dark:border dark:border-outline-variant/25 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-on-surface">Estimated Circumferences</h3>
            <p className="text-xs text-on-surface-variant">
              Calculated locally via Ramanujan ellipse perimeter × personal calibration factor (k).
            </p>
          </div>
          <button
            type="button"
            disabled={!calibrated.chestCm && !calibrated.waistCm && !calibrated.hipsCm}
            onClick={handleApplyToRegional}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-container text-on-secondary-container hover:bg-primary hover:text-on-primary text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45"
          >
            <Check className="w-3.5 h-3.5" />
            <span>{appliedRegional ? 'Applied to Profile' : 'Apply Measurements to Profile'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-2xl bg-surface-container-low p-4">
            <span className="text-[11px] font-semibold text-on-surface-variant">Chest</span>
            <p className="font-data text-xl font-bold text-secondary mt-1">
              {fmtLen(calibrated.chestCm)}
            </p>
            {calibration.chestFactor && (
              <span className="text-[10px] font-data text-on-surface-variant">
                k={calibration.chestFactor}
              </span>
            )}
          </div>
          <div className="rounded-2xl bg-surface-container-low p-4">
            <span className="text-[11px] font-semibold text-on-surface-variant">Waist</span>
            <p className="font-data text-xl font-bold text-tertiary mt-1">
              {fmtLen(calibrated.waistCm)}
            </p>
            {calibration.waistFactor && (
              <span className="text-[10px] font-data text-on-surface-variant">
                k={calibration.waistFactor}
              </span>
            )}
          </div>
          <div className="rounded-2xl bg-surface-container-low p-4">
            <span className="text-[11px] font-semibold text-on-surface-variant">Hips</span>
            <p className="font-data text-xl font-bold text-primary mt-1">
              {fmtLen(calibrated.hipsCm)}
            </p>
            {calibration.hipFactor && (
              <span className="text-[10px] font-data text-on-surface-variant">
                k={calibration.hipFactor}
              </span>
            )}
          </div>
          <div className="rounded-2xl bg-surface-container-low p-4">
            <span className="text-[11px] font-semibold text-on-surface-variant">Waist / Hip</span>
            <p className="font-data text-xl font-bold text-on-surface mt-1">
              {waistToHip !== null ? waistToHip.toFixed(2) : '--'}
            </p>
          </div>
          <div className="rounded-2xl bg-surface-container-low p-4 col-span-2 sm:col-span-1">
            <span className="text-[11px] font-semibold text-on-surface-variant">
              Waist / Height
            </span>
            <p className="font-data text-xl font-bold text-on-surface mt-1">
              {waistToHeight !== null ? waistToHeight.toFixed(2) : '--'}
            </p>
          </div>
        </div>

        {/* Personal Tape-Anchor Calibration */}
        <form
          onSubmit={handleSaveCalibration}
          className="rounded-2xl bg-surface-container-low/75 p-4 border border-outline-variant/30 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-secondary" />
              <span className="text-xs font-bold text-on-surface">
                Personal Tape-Anchor Calibration
              </span>
            </div>
            {(calibration.chestFactor || calibration.waistFactor || calibration.hipFactor) && (
              <button
                type="button"
                onClick={() =>
                  updateCalibration({
                    chestFactor: undefined,
                    waistFactor: undefined,
                    hipFactor: undefined,
                  })
                }
                className="text-[11px] font-semibold text-error hover:underline cursor-pointer"
              >
                Reset k-factors
              </button>
            )}
          </div>
          <p className="text-[11px] text-on-surface-variant">
            Measure once with a flexible tape to lock in your personal body-shape multiplier (`k =
            actual / optical`). Future scans auto-correct.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Actual Chest ({lenUnit})
              </span>
              <input
                type="number"
                step="0.1"
                value={tapeChest}
                onChange={(e) => setTapeChest(e.target.value)}
                placeholder="Optional"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Actual Waist ({lenUnit})
              </span>
              <input
                type="number"
                step="0.1"
                value={tapeWaist}
                onChange={(e) => setTapeWaist(e.target.value)}
                placeholder="Optional"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-on-surface-variant">
                Actual Hips ({lenUnit})
              </span>
              <input
                type="number"
                step="0.1"
                value={tapeHips}
                onChange={(e) => setTapeHips(e.target.value)}
                placeholder="Optional"
                className={inputClass}
              />
            </label>
            <button
              type="submit"
              disabled={!rawEstimates.chestCm && !rawEstimates.waistCm && !rawEstimates.hipsCm}
              className="px-4 py-2.5 rounded-full bg-primary hover:bg-secondary text-on-primary text-xs font-semibold cursor-pointer disabled:opacity-45"
            >
              Calibrate k-Factor
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
