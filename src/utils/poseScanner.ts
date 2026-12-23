import type { FilesetResolver as FilesetResolverType, PoseLandmarker as PoseLandmarkerType } from '@mediapipe/tasks-vision';

export interface CaliperSpan {
  y: number; // Normalized [0..1]
  xLeft: number; // Normalized [0..1]
  xRight: number; // Normalized [0..1]
}

export interface PhotoCaliperPreset {
  headY: number;
  ankleY: number;
  chest: CaliperSpan;
  waist: CaliperSpan;
  hips: CaliperSpan;
  usedMask: boolean;
}

export type DetectCalipersResult =
  | { ok: true; preset: PhotoCaliperPreset }
  | { ok: false; reason: string };

export interface LivePoseReadiness {
  ok: boolean;
  detected: boolean;
  fullBodyInFrame: boolean;
  centered: boolean;
  armsInAPose: boolean;
  ready: boolean;
  message: string;
}

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0/wasm';
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

let imageLandmarkerPromise: Promise<PoseLandmarkerType> | null = null;
let videoLandmarkerPromise: Promise<PoseLandmarkerType> | null = null;

async function getLandmarker(mode: 'IMAGE' | 'VIDEO'): Promise<PoseLandmarkerType> {
  const existing = mode === 'IMAGE' ? imageLandmarkerPromise : videoLandmarkerPromise;
  if (existing) return existing;

  const promise = (async () => {
    const vision = await import('@mediapipe/tasks-vision');
    const Resolver: typeof FilesetResolverType = vision.FilesetResolver;
    const Landmarker: typeof PoseLandmarkerType = vision.PoseLandmarker;

    const fileset = await Resolver.forVisionTasks(WASM_CDN);
    try {
      return await Landmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
        runningMode: mode,
        numPoses: 1,
        outputSegmentationMasks: mode === 'IMAGE',
      });
    } catch {
      // Fallback to CPU delegate if WebGL GPU initialization fails
      return await Landmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
        runningMode: mode,
        numPoses: 1,
        outputSegmentationMasks: mode === 'IMAGE',
      });
    }
  })();

  if (mode === 'IMAGE') imageLandmarkerPromise = promise;
  else videoLandmarkerPromise = promise;

  promise.catch(() => {
    if (mode === 'IMAGE') imageLandmarkerPromise = null;
    else videoLandmarkerPromise = null;
  });

  return promise;
}

function clamp01(v: number): number {
  return Math.min(0.98, Math.max(0.02, v));
}

function scanMaskRowBounds(
  maskData: Float32Array,
  maskWidth: number,
  maskHeight: number,
  yNorm: number,
  centerXNorm: number,
  maxHalfWidthNorm: number,
  bandRows = 2,
  threshold = 0.48
): { xLeft: number; xRight: number } | null {
  const centerRow = Math.round(clamp01(yNorm) * (maskHeight - 1));
  const minRow = Math.max(0, centerRow - bandRows);
  const maxRow = Math.min(maskHeight - 1, centerRow + bandRows);
  const centerCol = Math.min(maskWidth - 1, Math.max(0, Math.round(clamp01(centerXNorm) * maskWidth)));
  const maxHalfCols = Math.max(6, Math.round(maxHalfWidthNorm * maskWidth));
  const minAllowedCol = Math.max(0, centerCol - maxHalfCols);
  const maxAllowedCol = Math.min(maskWidth - 1, centerCol + maxHalfCols);

  const isForeground = (col: number): boolean => {
    let hits = 0;
    let total = 0;
    for (let r = minRow; r <= maxRow; r += 1) {
      total += 1;
      if (maskData[r * maskWidth + col] >= threshold) hits += 1;
    }
    return hits * 2 >= total;
  };

  if (!isForeground(centerCol)) {
    return null;
  }

  // Walk outward from torso center so air gaps stop before outstretched A-pose arms
  let leftCol = centerCol;
  while (leftCol > minAllowedCol && isForeground(leftCol - 1)) {
    leftCol -= 1;
  }

  let rightCol = centerCol;
  while (rightCol < maxAllowedCol && isForeground(rightCol + 1)) {
    rightCol += 1;
  }

  if (rightCol <= leftCol || rightCol - leftCol < maskWidth * 0.04) {
    return null;
  }

  return {
    xLeft: clamp01(leftCol / maskWidth),
    xRight: clamp01(rightCol / maskWidth),
  };
}

/**
 * Runs on-device MediaPipe PoseLandmarker on a static photo to estimate
 * head-to-ankle height bounds and chest/waist/hip silhouette spans.
 */
export async function detectPhotoCalipers(
  img: HTMLImageElement,
  angle: 'front' | 'side'
): Promise<DetectCalipersResult> {
  try {
    const landmarker = await getLandmarker('IMAGE');
    const result = landmarker.detect(img);
    const landmarks = result.landmarks?.[0];
    if (!landmarks || landmarks.length < 29) {
      return {
        ok: false,
        reason: 'No full-body pose detected. Ensure head and ankles are visible, or drag lines manually.',
      };
    }

    const nose = landmarks[0];
    const lShoulder = landmarks[11];
    const rShoulder = landmarks[12];
    const lHip = landmarks[23];
    const rHip = landmarks[24];
    const lAnkle = landmarks[27];
    const rAnkle = landmarks[28];

    const shoulderY = (lShoulder.y + rShoulder.y) / 2;
    const hipY = (lHip.y + rHip.y) / 2;
    const ankleY = clamp01(Math.max(lAnkle.y, rAnkle.y));
    const headToShoulder = Math.max(0.06, shoulderY - nose.y);
    const headY = clamp01(nose.y - headToShoulder * 0.55);

    const chestY = clamp01(shoulderY + (hipY - shoulderY) * 0.24);
    const waistY = clamp01(shoulderY + (hipY - shoulderY) * 0.68);
    const hipsPlaneY = clamp01(hipY + (ankleY - hipY) * 0.08);

    const centerX =
      angle === 'front'
        ? (lShoulder.x + rShoulder.x + lHip.x + rHip.x) / 4
        : (lHip.x + rHip.x) / 2;

    const shoulderWidth = Math.abs(lShoulder.x - rShoulder.x);
    const hipWidth = Math.abs(lHip.x - rHip.x);
    const bodyHeight = Math.max(0.25, ankleY - headY);

    // Fallback proportional bounds if segmentation mask isn't returned
    const fallbackHalf = (plane: 'chest' | 'waist' | 'hips') => {
      if (angle === 'side') {
        const baseDepth = bodyHeight * (plane === 'chest' ? 0.085 : plane === 'waist' ? 0.08 : 0.092);
        return Math.min(0.22, Math.max(0.05, baseDepth));
      }
      if (plane === 'chest') return Math.min(0.28, Math.max(0.08, shoulderWidth * 0.48));
      if (plane === 'waist') return Math.min(0.26, Math.max(0.07, Math.max(hipWidth, shoulderWidth * 0.72) * 0.48));
      return Math.min(0.28, Math.max(0.08, hipWidth * 0.62));
    };

    const mask = result.segmentationMasks?.[0];
    let maskData: Float32Array | null = null;
    let maskWidth = 0;
    let maskHeight = 0;
    let usedMask = false;

    if (mask) {
      maskWidth = mask.width;
      maskHeight = mask.height;
      maskData = mask.getAsFloat32Array();
    }

    const resolveSpan = (plane: 'chest' | 'waist' | 'hips', y: number): CaliperSpan => {
      const halfFallback = fallbackHalf(plane);
      if (maskData && maskWidth > 0 && maskHeight > 0) {
        const maxHalf = angle === 'front' ? Math.min(0.28, halfFallback * 1.38) : 0.28;
        const bounds = scanMaskRowBounds(maskData, maskWidth, maskHeight, y, centerX, maxHalf);
        if (bounds) {
          usedMask = true;
          return { y, ...bounds };
        }
      }
      return {
        y,
        xLeft: clamp01(centerX - halfFallback),
        xRight: clamp01(centerX + halfFallback),
      };
    };

    const chest = resolveSpan('chest', chestY);
    const waist = resolveSpan('waist', waistY);
    const hips = resolveSpan('hips', hipsPlaneY);

    mask?.close();

    return {
      ok: true,
      preset: { headY, ankleY, chest, waist, hips, usedMask },
    };
  } catch {
    return {
      ok: false,
      reason: 'On-device pose model could not load (check internet for first-time download). Manual calipers remain ready.',
    };
  }
}

/**
 * Evaluates live camera frame readiness for neutral A-pose alignment.
 */
export async function evaluateLivePoseReadiness(
  video: HTMLVideoElement,
  timestampMs: number
): Promise<LivePoseReadiness> {
  try {
    const landmarker = await getLandmarker('VIDEO');
    const result = landmarker.detectForVideo(video, timestampMs);
    const lm = result.landmarks?.[0];
    if (!lm || lm.length < 29) {
      return {
        ok: true,
        detected: false,
        fullBodyInFrame: false,
        centered: false,
        armsInAPose: false,
        ready: false,
        message: 'Step back until your body appears in frame',
      };
    }

    const nose = lm[0];
    const lShoulder = lm[11];
    const rShoulder = lm[12];
    const lWrist = lm[15];
    const rWrist = lm[16];
    const lHip = lm[23];
    const rHip = lm[24];
    const lAnkle = lm[27];
    const rAnkle = lm[28];

    const fullBodyInFrame =
      nose.y > 0.04 &&
      Math.max(lAnkle.y, rAnkle.y) < 0.96 &&
      (lAnkle.visibility ?? 0.5) > 0.35 &&
      (rAnkle.visibility ?? 0.5) > 0.35;

    const midX = (lShoulder.x + rShoulder.x + lHip.x + rHip.x) / 4;
    const centered = midX > 0.35 && midX < 0.65;

    const shoulderSpan = Math.abs(lShoulder.x - rShoulder.x);
    const wristSpan = Math.abs(lWrist.x - rWrist.x);
    const wristsLower = lWrist.y > lShoulder.y && rWrist.y > rShoulder.y;
    const armsInAPose = wristsLower && wristSpan > shoulderSpan * 1.18;

    const ready = fullBodyInFrame && centered && armsInAPose;
    let message = 'Ready — hold still';
    if (!fullBodyInFrame) message = 'Show full body (head to ankles)';
    else if (!centered) message = 'Center yourself on the plumb line';
    else if (!armsInAPose) message = 'Hold arms slightly out in A-pose';

    return {
      ok: true,
      detected: true,
      fullBodyInFrame,
      centered,
      armsInAPose,
      ready,
      message,
    };
  } catch {
    return {
      ok: false,
      detected: false,
      fullBodyInFrame: false,
      centered: false,
      armsInAPose: false,
      ready: false,
      message: 'AI Pose Check unavailable offline',
    };
  }
}

export type RemoveBackgroundResult =
  | { ok: true; dataUrl: string; mime: string }
  | { ok: false; reason: string };

export interface RemoveBackgroundOptions {
  backdrop?: 'transparent' | 'dark' | 'light';
  maxDimPx?: number;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image.'));
    img.src = src;
  });
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function sampleMaskBilinear(
  data: Float32Array,
  maskWidth: number,
  maskHeight: number,
  u: number,
  v: number
): number {
  const fx = Math.min(maskWidth - 1, Math.max(0, u * (maskWidth - 1)));
  const fy = Math.min(maskHeight - 1, Math.max(0, v * (maskHeight - 1)));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(maskWidth - 1, x0 + 1);
  const y1 = Math.min(maskHeight - 1, y0 + 1);
  const dx = fx - x0;
  const dy = fy - y0;

  const v00 = data[y0 * maskWidth + x0];
  const v10 = data[y0 * maskWidth + x1];
  const v01 = data[y1 * maskWidth + x0];
  const v11 = data[y1 * maskWidth + x1];

  const top = v00 + (v10 - v00) * dx;
  const bot = v01 + (v11 - v01) * dx;
  return top + (bot - top) * dy;
}

function estimateBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(',');
  if (comma === -1) return 0;
  const len = dataUrl.length - comma - 1;
  return Math.floor((len * 3) / 4);
}

/**
 * Runs on-device MediaPipe PoseLandmarker segmentation on a photo and exports
 * a clean soft-feathered body cutout (compressed ~40–100 KB when possible).
 * Always closes the underlying WebGL/WASM mask.
 */
export async function removeBackgroundCutout(
  dataUrl: string,
  opts?: RemoveBackgroundOptions
): Promise<RemoveBackgroundResult> {
  const backdrop = opts?.backdrop ?? 'transparent';
  const maxDimPx = opts?.maxDimPx ?? 900;

  let img: HTMLImageElement;
  try {
    img = await loadImageElement(dataUrl);
  } catch {
    return { ok: false, reason: 'Could not decode image for background removal.' };
  }

  let mask: { width: number; height: number; getAsFloat32Array(): Float32Array; close(): void } | undefined;
  try {
    const landmarker = await getLandmarker('IMAGE');
    const result = landmarker.detect(img);
    mask = result.segmentationMasks?.[0];
    if (!mask || mask.width <= 0 || mask.height <= 0) {
      return {
        ok: false,
        reason: 'No person silhouette detected. Try a clearer full-body photo.',
      };
    }

    const maskWidth = mask.width;
    const maskHeight = mask.height;
    const maskData = mask.getAsFloat32Array();

    const natW = Math.max(1, img.naturalWidth || img.width);
    const natH = Math.max(1, img.naturalHeight || img.height);
    const scale = Math.min(1, maxDimPx / Math.max(natW, natH));
    const outW = Math.max(1, Math.round(natW * scale));
    const outH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { ok: false, reason: 'Canvas 2D context unavailable.' };
    }

    ctx.drawImage(img, 0, 0, outW, outH);
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const px = imgData.data;

    const bg =
      backdrop === 'dark'
        ? { r: 15, g: 22, b: 17 } // #0F1611 botanical matte studio
        : backdrop === 'light'
          ? { r: 241, g: 246, b: 238 } // #F1F6EE porcelain sage
          : null;

    const invW = outW > 1 ? 1 / (outW - 1) : 0;
    const invH = outH > 1 ? 1 / (outH - 1) : 0;

    let foregroundCount = 0;
    const totalPixels = outW * outH;

    for (let y = 0; y < outH; y += 1) {
      const v = y * invH;
      const rowOff = y * outW;
      for (let x = 0; x < outW; x += 1) {
        const rawMask = sampleMaskBilinear(maskData, maskWidth, maskHeight, x * invW, v);
        // Feathered edge alpha curve eliminates jagged halos while preserving body contour
        const alpha = smoothstep(0.32, 0.68, rawMask);
        if (alpha > 0.5) foregroundCount += 1;

        const o = (rowOff + x) * 4;
        if (bg) {
          const invA = 1 - alpha;
          px[o] = Math.round(px[o] * alpha + bg.r * invA);
          px[o + 1] = Math.round(px[o + 1] * alpha + bg.g * invA);
          px[o + 2] = Math.round(px[o + 2] * alpha + bg.b * invA);
          px[o + 3] = 255;
        } else {
          px[o + 3] = Math.round(px[o + 3] * alpha);
        }
      }
    }

    if (foregroundCount < totalPixels * 0.02) {
      return {
        ok: false,
        reason: 'Could not isolate a clear body silhouette. Keep the original photo or step into clearer lighting.',
      };
    }

    ctx.putImageData(imgData, 0, 0);

    // Prefer WebP (~40–100 KB); fall back cleanly if WebP encoding isn't supported
    let outUrl = '';
    let mime = 'image/webp';
    const qualities = [0.78, 0.66, 0.54, 0.44];
    for (const q of qualities) {
      const candidate = canvas.toDataURL('image/webp', q);
      if (!candidate.startsWith('data:image/webp')) {
        outUrl = '';
        break;
      }
      outUrl = candidate;
      if (estimateBase64Bytes(candidate) <= 105 * 1024) break;
    }

    if (!outUrl) {
      if (backdrop === 'transparent') {
        mime = 'image/png';
        outUrl = canvas.toDataURL('image/png');
      } else {
        mime = 'image/jpeg';
        outUrl = canvas.toDataURL('image/jpeg', 0.72);
      }
    }

    return { ok: true, dataUrl: outUrl, mime };
  } catch {
    return {
      ok: false,
      reason: 'On-device background removal could not load (first run needs internet for the pose model).',
    };
  } finally {
    mask?.close();
  }
}
