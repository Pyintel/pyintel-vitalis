import type { ScanAngle } from '../types/health';
export {
  removeBackgroundCutout,
  type RemoveBackgroundOptions,
  type RemoveBackgroundResult,
} from './poseScanner';

export interface CompressedScanResult {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * Compresses a captured/uploaded image strictly on-device using an offscreen canvas.
 * Limits the longest edge to maxDim so localStorage can retain multiple check-ins.
 */
export async function compressImageDataUrl(
  source: File | Blob | string,
  maxDim = 900,
  quality = 0.72
): Promise<CompressedScanResult> {
  const srcUrl = typeof source === 'string' ? source : await readBlobAsDataUrl(source);
  const img = await loadImage(srcUrl);

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, width, height };
}

/**
 * Generates a transparent PNG edge-contour overlay from a scan image purely on-device.
 * Uses a lightweight Sobel edge filter to highlight body curves & silhouette lines.
 */
export async function extractContourOverlay(
  imageDataUrl: string,
  hexColor: string,
  threshold = 42,
  maxDim = 420
): Promise<string> {
  const img = await loadImage(imageDataUrl);
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const width = Math.max(3, Math.round(img.naturalWidth * scale));
  const height = Math.max(3, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.drawImage(img, 0, 0, width, height);
  const srcData = ctx.getImageData(0, 0, width, height);
  const pixels = srcData.data;

  // Luminance buffer
  const lum = new Float32Array(width * height);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    lum[i] = 0.299 * pixels[o] + 0.587 * pixels[o + 1] + 0.114 * pixels[o + 2];
  }

  const { r, g, b } = hexToRgb(hexColor);
  const out = ctx.createImageData(width, height);
  const op = out.data;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const gx =
        -lum[idx - width - 1] +
        lum[idx - width + 1] -
        2 * lum[idx - 1] +
        2 * lum[idx + 1] -
        lum[idx + width - 1] +
        lum[idx + width + 1];
      const gy =
        -lum[idx - width - 1] -
        2 * lum[idx - width] -
        lum[idx - width + 1] +
        lum[idx + width - 1] +
        2 * lum[idx + width] +
        lum[idx + width + 1];

      const mag = Math.sqrt(gx * gx + gy * gy);
      if (mag > threshold) {
        const o = idx * 4;
        const alpha = Math.min(255, Math.round(((mag - threshold) / (160 - threshold + 1)) * 255));
        op[o] = r;
        op[o + 1] = g;
        op[o + 2] = b;
        op[o + 3] = Math.max(120, alpha);
      }
    }
  }

  ctx.putImageData(out, 0, 0);
  return canvas.toDataURL('image/png');
}

export function getAngleLabel(angle: ScanAngle): string {
  if (angle === 'front') return 'Front';
  if (angle === 'side') return 'Side Profile';
  return 'Back';
}

export function computeDaysBetween(aIso: string, bIso: string): number {
  const a = new Date(`${aIso}T00:00:00`).getTime();
  const b = new Date(`${bIso}T00:00:00`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read image file.'));
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(blob);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image.'));
    img.src = src;
  });
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const num = parseInt(clean.length === 3 ? clean.replace(/(.)/g, '$1$1') : clean, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}
