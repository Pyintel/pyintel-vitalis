import React, { useState } from 'react';
import { Delete, Lock, ShieldCheck, Unlock, X } from 'lucide-react';
import { Modal } from './Modal';

const PBKDF2_PREFIX = 'pbkdf2_v2:';
const PBKDF2_ITERATIONS = 100_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function legacyHashPinSha256(pin: string): Promise<string> {
  const bytes = new TextEncoder().encode(`vitalis_pin_v1:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPinPbkdf2(pin: string, existingSaltHex?: string): Promise<string> {
  const saltBytes = existingSaltHex
    ? hexToBytes(existingSaltHex)
    : crypto.getRandomValues(new Uint8Array(16));
  const saltCopy = new Uint8Array(saltBytes.length);
  saltCopy.set(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(pin),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltCopy.buffer as ArrayBuffer,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return `${PBKDF2_PREFIX}${bytesToHex(saltCopy)}:${bytesToHex(new Uint8Array(derived))}`;
}

export async function verifyPinHash(pin: string, expectedHash: string): Promise<boolean> {
  if (!expectedHash) return false;
  if (expectedHash.startsWith(PBKDF2_PREFIX)) {
    const rest = expectedHash.slice(PBKDF2_PREFIX.length);
    const [saltHex, expectedHex] = rest.split(':');
    if (!saltHex || !expectedHex) return false;
    const candidate = await hashPinPbkdf2(pin, saltHex);
    const candidateHex = candidate.slice(PBKDF2_PREFIX.length).split(':')[1] || '';
    return timingSafeEqualHex(candidateHex, expectedHex);
  }
  // Backward compatibility for legacy SHA-256 hashes (with or without explicit prefix)
  const normalized = expectedHash.startsWith('vitalis_pin_v1:')
    ? expectedHash.slice('vitalis_pin_v1:'.length)
    : expectedHash;
  const legacyCandidate = await legacyHashPinSha256(pin);
  return timingSafeEqualHex(legacyCandidate, normalized);
}

/** @deprecated Kept for compatibility; use hashPinPbkdf2 for new PINs. */
export const hashPinSha256 = hashPinPbkdf2;

interface VaultPinGateProps {
  mode: 'unlock' | 'setup' | 'remove';
  expectedHash?: string | null;
  onSuccess: (newHash?: string | null) => void;
  onCancel?: () => void;
  inline?: boolean;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];

export function VaultPinGate({
  mode,
  expectedHash,
  onSuccess,
  onCancel,
  inline = false,
}: VaultPinGateProps) {
  const [digits, setDigits] = useState('');
  const [confirmDigits, setConfirmDigits] = useState('');
  const [step, setStep] = useState<'enter' | 'confirm'>('enter');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeValue = step === 'confirm' ? confirmDigits : digits;

  async function processComplete(pin: string) {
    setBusy(true);
    setError(null);
    try {
      if (mode === 'unlock') {
        const ok = expectedHash ? await verifyPinHash(pin, expectedHash) : false;
        if (ok) {
          setDigits('');
          onSuccess();
        } else {
          setError('Incorrect PIN. Try again.');
          setDigits('');
        }
      } else if (mode === 'remove') {
        const ok = expectedHash ? await verifyPinHash(pin, expectedHash) : false;
        if (ok) {
          setDigits('');
          onSuccess(null);
        } else {
          setError('Incorrect PIN.');
          setDigits('');
        }
      } else if (mode === 'setup') {
        if (step === 'enter') {
          setDigits(pin);
          setConfirmDigits('');
          setStep('confirm');
        } else if (pin === digits) {
          const hashed = await hashPinPbkdf2(pin);
          onSuccess(hashed);
        } else {
          setError('PINs did not match. Start again.');
          setDigits('');
          setConfirmDigits('');
          setStep('enter');
        }
      }
    } catch {
      setError('Could not verify PIN in this browser.');
    } finally {
      setBusy(false);
    }
  }

  function handleKey(key: string) {
    if (busy || !key) return;
    setError(null);
    if (key === 'del') {
      if (step === 'confirm') setConfirmDigits((v) => v.slice(0, -1));
      else setDigits((v) => v.slice(0, -1));
      return;
    }
    if (activeValue.length >= 4) return;
    const next = activeValue + key;
    if (step === 'confirm') setConfirmDigits(next);
    else setDigits(next);
    if (next.length === 4) {
      void processComplete(next);
    }
  }

  const title =
    mode === 'unlock'
      ? 'Unlock Body Scan Gallery'
      : mode === 'remove'
        ? 'Confirm PIN to Remove Lock'
        : step === 'enter'
          ? 'Set 4-Digit Privacy PIN'
          : 'Confirm 4-Digit PIN';

  const subtitle =
    mode === 'unlock'
      ? 'UI privacy lock for shared screens. Local IndexedDB photos are not encrypted with this PIN.'
      : mode === 'remove'
        ? 'Enter your current PIN to disable the gallery UI lock.'
        : step === 'enter'
          ? 'Stored as a salted PBKDF2-SHA256 hash. Adds a UI privacy lock on shared screens (does not encrypt IndexedDB storage).'
          : 'Re-enter your 4-digit PIN to confirm.';

  const card = (
    <div className="w-full max-w-xs mx-auto rounded-[28px] bg-surface-container-lowest p-6 shadow-[var(--shadow-card)] border border-outline-variant/30 space-y-5 text-center relative">
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close PIN prompt"
          className="absolute top-4 right-4 p-1.5 rounded-full text-on-surface-variant hover:text-on-surface hover:bg-surface-container-low cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      )}

      <div className="space-y-2">
        <span className="mx-auto w-11 h-11 rounded-2xl bg-secondary-container text-on-secondary-container flex items-center justify-center">
          {mode === 'unlock' ? (
            <Lock className="w-5 h-5" />
          ) : mode === 'remove' ? (
            <Unlock className="w-5 h-5" />
          ) : (
            <ShieldCheck className="w-5 h-5" />
          )}
        </span>
        <h2 className="text-base font-bold text-on-surface">{title}</h2>
        <p className="text-xs text-on-surface-variant leading-relaxed">{subtitle}</p>
      </div>

      {/* PIN Dots */}
      <div
        className="flex items-center justify-center gap-3 py-1"
        aria-label={`${activeValue.length} of 4 digits entered`}
      >
        {[0, 1, 2, 3].map((idx) => (
          <span
            key={idx}
            className={`w-3.5 h-3.5 rounded-full transition-all ${
              idx < activeValue.length
                ? 'bg-primary scale-110'
                : 'bg-surface-container border border-outline-variant/60'
            }`}
          />
        ))}
      </div>

      {error && (
        <p className="text-xs font-semibold text-error bg-error-container/60 rounded-xl px-3 py-1.5">
          {error}
        </p>
      )}

      {/* Keypad */}
      <div className="grid grid-cols-3 gap-2.5">
        {KEYS.map((key) =>
          key === '' ? (
            <div key="spacer" />
          ) : key === 'del' ? (
            <button
              key={key}
              type="button"
              disabled={busy}
              onClick={() => handleKey('del')}
              aria-label="Delete digit"
              className="h-12 rounded-2xl bg-surface-container-low hover:bg-surface-container text-on-surface flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
            >
              <Delete className="w-4 h-4" />
            </button>
          ) : (
            <button
              key={key}
              type="button"
              disabled={busy}
              onClick={() => handleKey(key)}
              className="h-12 rounded-2xl bg-surface-container-low hover:bg-secondary-container text-on-surface hover:text-on-secondary-container font-data text-base font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {key}
            </button>
          )
        )}
      </div>
    </div>
  );

  if (inline) {
    return (
      <div className="rounded-[28px] bg-surface-container-low/65 border border-dashed border-outline-variant/50 py-14 px-4 flex items-center justify-center">
        {card}
      </div>
    );
  }

  return (
    <Modal
      open
      onClose={onCancel || (() => {})}
      ariaLabel={title}
      contentClassName="w-full max-w-xs"
    >
      {card}
    </Modal>
  );
}
