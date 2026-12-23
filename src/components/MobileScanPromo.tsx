import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ShieldCheck, Smartphone, Sparkles } from 'lucide-react';

const MOBILE_APP_URL = 'https://vitalis.pyintel.cc';

// ---------------------------------------------------------------------------
// Minimal zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, ECC L/M)
// Supports Versions 1–4 so short URLs like https://vitalis.pyintel.cc produce
// a real, scannable inline SVG QR code with zero external image requests.
// ---------------------------------------------------------------------------

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: number[], eccCount: number): number[] {
  const gen = rsGeneratorPoly(eccCount);
  const res = new Array<number>(eccCount).fill(0);
  for (const byte of data) {
    const factor = byte ^ res.shift()!;
    res.push(0);
    for (let j = 0; j < eccCount; j += 1) {
      res[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return res;
}

interface QrVersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  eccCodewords: number; // Single block for ECC-M versions 1..2, L for 3..4 (kept simple & exact)
  eccLevelBits: number; // 0 = M, 1 = L
  formatInfo: number; // Precomputed BCH(15,5) masked with 0x5412 for mask 0..7 computed dynamically
  alignment: number[];
}

// Version 2-M (28 data, 16 ecc), Version 3-L (55 data, 15 ecc), Version 4-L (80 data, 20 ecc)
// All single RS block for simple, exact encoding.
const QR_SPECS: QrVersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 16, eccCodewords: 10, eccLevelBits: 0, formatInfo: 0, alignment: [] },
  { version: 2, size: 25, dataCodewords: 28, eccCodewords: 16, eccLevelBits: 0, formatInfo: 0, alignment: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, eccCodewords: 15, eccLevelBits: 1, formatInfo: 0, alignment: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, eccCodewords: 20, eccLevelBits: 1, formatInfo: 0, alignment: [6, 26] },
];

function computeFormatBits(eccLevelBits: number, mask: number): number {
  const data = (eccLevelBits << 3) | mask;
  let rem = data << 10;
  for (let i = 14; i >= 10; i -= 1) {
    if ((rem >> i) & 1) {
      rem ^= 0x537 << (i - 10);
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function encodeQrMatrix(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  // Byte mode overhead: 4 (mode) + 8 (len) + 4 (terminator up to) = 12 bits min header
  const spec =
    QR_SPECS.find((s) => bytes.length <= s.dataCodewords - 2) ?? QR_SPECS[QR_SPECS.length - 1];

  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >> i) & 1);
    }
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const totalDataBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < terminatorLen; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j += 1) v = (v << 1) | bits[i + j];
    dataWords.push(v);
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (dataWords.length < spec.dataCodewords) {
    dataWords.push(pads[padIdx % 2]);
    padIdx += 1;
  }

  const eccWords = rsComputeEcc(dataWords, spec.eccCodewords);
  const allWords = dataWords.concat(eccWords);

  const size = spec.size;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setModule = (r: number, c: number, val: boolean, lock = true) => {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    modules[r][c] = val;
    if (lock) reserved[r][c] = true;
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = top + dr;
        const c = left + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const isDark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setModule(r, c, isDark, true);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment pattern (skip corners overlapping finders)
  if (spec.alignment.length > 0) {
    for (const r0 of spec.alignment) {
      for (const c0 of spec.alignment) {
        if (reserved[r0][c0]) continue;
        for (let dr = -2; dr <= 2; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setModule(r0 + dr, c0 + dc, dist === 2 || dist === 0, true);
          }
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Dark module
  setModule(size - 8, 8, true, true);

  // Reserve format info areas
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      reserved[8][i] = true;
      reserved[i][8] = true;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true;
  }
  for (let i = 0; i < 7; i += 1) {
    reserved[size - 1 - i][8] = true;
  }

  // Place data bits in zig-zag order
  const bitStream: number[] = [];
  for (const w of allWords) {
    for (let i = 7; i >= 0; i -= 1) bitStream.push((w >> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1; // skip vertical timing column
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = col - dx;
        if (reserved[r][c]) continue;
        const bit = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
        bitIdx += 1;
        modules[r][c] = bit === 1;
      }
    }
    upward = !upward;
  }

  // Apply mask and place ISO/IEC 18004 BCH(15,5) format bits accurately
  const applyFormat = (mat: boolean[][], formatBits: number) => {
    const bitAt = (i: number) => ((formatBits >> i) & 1) === 1;
    // Copy 1: around top-left finder (bit 14 at (8,0) .. bit 0 at (0,8))
    const hCols = [0, 1, 2, 3, 4, 5, 7, 8];
    for (let k = 0; k < 8; k += 1) {
      mat[8][hCols[k]] = bitAt(14 - k);
    }
    const vRows = [7, 5, 4, 3, 2, 1, 0];
    for (let k = 0; k < 7; k += 1) {
      mat[vRows[k]][8] = bitAt(6 - k);
    }
    // Copy 2: bottom-left vertical (bit 14..8) + top-right horizontal (bit 7..0)
    for (let k = 0; k < 7; k += 1) {
      mat[size - 1 - k][8] = bitAt(14 - k);
    }
    for (let k = 0; k < 8; k += 1) {
      mat[8][size - 8 + k] = bitAt(7 - k);
    }
  };

  let bestMat = modules;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => {
        if (reserved[r][c]) return val;
        let flip = false;
        if (mask === 0) flip = (r + c) % 2 === 0;
        else if (mask === 1) flip = r % 2 === 0;
        else if (mask === 2) flip = c % 3 === 0;
        else if (mask === 3) flip = (r + c) % 3 === 0;
        else if (mask === 4) flip = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
        else if (mask === 5) flip = ((r * c) % 2) + ((r * c) % 3) === 0;
        else if (mask === 6) flip = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
        else flip = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
        return flip ? !val : val;
      })
    );
    applyFormat(candidate, computeFormatBits(spec.eccLevelBits, mask));

    // Penalty rule 1 (runs of 5+) + dark ratio balance
    let score = 0;
    let dark = 0;
    for (let r = 0; r < size; r += 1) {
      let run = 1;
      for (let c = 0; c < size; c += 1) {
        if (candidate[r][c]) dark += 1;
        if (c > 0 && candidate[r][c] === candidate[r][c - 1]) {
          run += 1;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else {
          run = 1;
        }
      }
    }
    for (let c = 0; c < size; c += 1) {
      let run = 1;
      for (let r = 1; r < size; r += 1) {
        if (candidate[r][c] === candidate[r - 1][c]) {
          run += 1;
          if (run === 5) score += 3;
          else if (run > 5) score += 1;
        } else {
          run = 1;
        }
      }
    }
    const pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;

    if (score < bestScore) {
      bestScore = score;
      bestMat = candidate;
    }
  }

  return bestMat;
}

function InlineQrCode({ value, size = 148 }: { value: string; size?: number }) {
  const { gridSize, pathD } = useMemo(() => {
    const matrix = encodeQrMatrix(value);
    const n = matrix.length;
    const quiet = 2;
    const total = n + quiet * 2;
    let d = '';
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        if (matrix[r][c]) {
          d += `M${c + quiet},${r + quiet}h1v1h-1z`;
        }
      }
    }
    return { gridSize: total, pathD: d };
  }, [value]);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${gridSize} ${gridSize}`}
      role="img"
      aria-label={`QR code linking to ${value}`}
      shapeRendering="crispEdges"
      className="rounded-2xl bg-white p-1.5 shadow-sm border border-outline-variant/30"
    >
      <rect width={gridSize} height={gridSize} fill="#ffffff" />
      <path d={pathD} fill="#142318" />
    </svg>
  );
}

export function MobileScanPromo() {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(MOBILE_APP_URL);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: ignore if clipboard API blocked
    }
  }

  return (
    <div className="rounded-2xl bg-gradient-to-br from-surface-container-low via-surface-container-lowest to-secondary-container/35 border border-outline-variant/40 p-4 sm:p-5 space-y-4">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Smartphone className="w-5 h-5" />
        </span>
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-widest text-secondary">
            <Sparkles className="w-3 h-3" />
            <span>Recommended on Desktop</span>
          </div>
          <h3 className="text-sm font-bold text-on-surface">Scan with Vitalis Mobile</h3>
          <p className="text-xs text-on-surface-variant leading-relaxed">
            Full-body scans are best captured with your phone&apos;s rear camera, live framing
            guides, and on-device background cutout removal — then synced straight here.
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl bg-surface-container-lowest/90 border border-outline-variant/30 p-3.5">
        <div className="shrink-0">
          <InlineQrCode value={MOBILE_APP_URL} size={136} />
        </div>
        <div className="space-y-2.5 text-center sm:text-left min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-on-surface">
            Point your phone camera to open Vitalis
          </p>
          <div className="flex items-center gap-1.5 rounded-full bg-surface-container-low border border-outline-variant/45 pl-3 pr-1 py-1">
            <span className="font-data text-[11px] text-on-surface truncate flex-1">
              {MOBILE_APP_URL}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary text-on-primary text-[10px] font-semibold hover:bg-secondary cursor-pointer shrink-0 transition-colors"
            >
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>
          </div>
          <div className="space-y-1 text-[11px] text-on-surface-variant">
            <p className="inline-flex items-center gap-1.5 font-semibold text-on-surface">
              <Download className="w-3 h-3 text-secondary shrink-0" />
              <span>Android APK Sideload</span>
            </p>
            <p className="leading-snug">
              Install the Vitalis Android APK, sign in with PyIntel, and choose Play Services or
              TFLite background removal in <strong>Settings</strong>.
            </p>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 text-[11px] text-on-surface-variant pt-1">
        <ShieldCheck className="w-3.5 h-3.5 text-secondary shrink-0" />
        <span>
          Syncs cutouts via Private R2 or Zero-Knowledge E2EE. Prefer desktop? Upload a photo
          below.
        </span>
      </div>
    </div>
  );
}
