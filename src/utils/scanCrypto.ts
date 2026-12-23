/**
 * Interoperable Zero-Knowledge E2EE binary envelope (`VTLS` v1) for Vitalis scan images.
 * Uses pure WebCrypto (no DOM dependencies) so it works identically in browsers,
 * Cloudflare Workers, and Node 20+ tests, and matches Android `ScanCrypto.kt` byte-for-byte.
 *
 * Binary layout:
 * - Bytes  0..3 : ASCII magic "VTLS" (0x56, 0x54, 0x4C, 0x53)
 * - Byte   4    : Version 0x01
 * - Byte   5    : Algorithm 0x01 (AES-256-GCM + PBKDF2-HMAC-SHA256)
 * - Bytes  6..7 : Reserved 0x00, 0x00
 * - Bytes  8..23: 16-byte random salt
 * - Bytes 24..35: 12-byte random IV (nonce)
 * - Bytes 36..end: AES-256-GCM ciphertext + 16-byte auth tag (AAD = header bytes 0..35)
 *
 * KDF: PBKDF2-HMAC-SHA256, 100,000 iterations, 256-bit key.
 */

export const VTLS_MAGIC = new Uint8Array([0x56, 0x54, 0x4c, 0x53]); // "VTLS"
export const VTLS_VERSION = 0x01;
export const VTLS_ALGO_AES_GCM_PBKDF2 = 0x01;
export const VTLS_SALT_OFFSET = 8;
export const VTLS_SALT_BYTES = 16;
export const VTLS_IV_OFFSET = 24;
export const VTLS_IV_BYTES = 12;
export const VTLS_HEADER_BYTES = 36;
export const VTLS_TAG_BYTES = 16;
export const VTLS_PBKDF2_ITERATIONS = 100_000;

function toArrayBufferView(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

function getSubtleCrypto(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('WebCrypto subtle API is unavailable in this environment.');
  }
  return subtle;
}

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('Encryption passphrase is required.');
  }
  const subtle = getSubtleCrypto();
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt: toArrayBufferView(salt),
      iterations: VTLS_PBKDF2_ITERATIONS,
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Returns true if `bytes` begins with a valid VTLS v1 header.
 */
export function isVtlsEnvelope(bytes: Uint8Array): boolean {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < VTLS_HEADER_BYTES) {
    return false;
  }
  return (
    bytes[0] === VTLS_MAGIC[0] &&
    bytes[1] === VTLS_MAGIC[1] &&
    bytes[2] === VTLS_MAGIC[2] &&
    bytes[3] === VTLS_MAGIC[3] &&
    bytes[4] === VTLS_VERSION &&
    bytes[5] === VTLS_ALGO_AES_GCM_PBKDF2 &&
    bytes[6] === 0x00 &&
    bytes[7] === 0x00
  );
}

/**
 * Encrypts plaintext scan bytes into a VTLS v1 binary envelope.
 */
export async function encryptScanBytes(
  plain: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('Encryption passphrase is required.');
  }
  const subtle = getSubtleCrypto();
  const salt = new Uint8Array(VTLS_SALT_BYTES);
  const iv = new Uint8Array(VTLS_IV_BYTES);
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(iv);

  const header = new Uint8Array(VTLS_HEADER_BYTES);
  header.set(VTLS_MAGIC, 0);
  header[4] = VTLS_VERSION;
  header[5] = VTLS_ALGO_AES_GCM_PBKDF2;
  header[6] = 0x00;
  header[7] = 0x00;
  header.set(salt, VTLS_SALT_OFFSET);
  header.set(iv, VTLS_IV_OFFSET);

  const key = await deriveAesKey(passphrase, salt);
  const cipherBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: toArrayBufferView(iv),
      additionalData: toArrayBufferView(header),
      tagLength: VTLS_TAG_BYTES * 8,
    },
    key,
    toArrayBufferView(plain)
  );

  const cipher = new Uint8Array(cipherBuf);
  const out = new Uint8Array(VTLS_HEADER_BYTES + cipher.byteLength);
  out.set(header, 0);
  out.set(cipher, VTLS_HEADER_BYTES);
  return out;
}

/**
 * Decrypts a VTLS v1 binary envelope back to plaintext scan bytes.
 * Throws if the header is invalid, the passphrase is wrong, or any byte was tampered with.
 */
export async function decryptScanBytes(
  envelope: Uint8Array,
  passphrase: string
): Promise<Uint8Array> {
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new Error('Decryption passphrase is required.');
  }
  if (!(envelope instanceof Uint8Array) || envelope.byteLength < VTLS_HEADER_BYTES + VTLS_TAG_BYTES) {
    throw new Error('Invalid VTLS envelope: payload too short.');
  }
  if (!isVtlsEnvelope(envelope)) {
    throw new Error('Invalid VTLS envelope header.');
  }

  const header = envelope.subarray(0, VTLS_HEADER_BYTES);
  const salt = envelope.subarray(VTLS_SALT_OFFSET, VTLS_SALT_OFFSET + VTLS_SALT_BYTES);
  const iv = envelope.subarray(VTLS_IV_OFFSET, VTLS_IV_OFFSET + VTLS_IV_BYTES);
  const ciphertext = envelope.subarray(VTLS_HEADER_BYTES);

  const key = await deriveAesKey(passphrase, salt);
  try {
    const plainBuf = await getSubtleCrypto().decrypt(
      {
        name: 'AES-GCM',
        iv: toArrayBufferView(iv),
        additionalData: toArrayBufferView(header),
        tagLength: VTLS_TAG_BYTES * 8,
      },
      key,
      toArrayBufferView(ciphertext)
    );
    return new Uint8Array(plainBuf);
  } catch {
    throw new Error('Failed to decrypt scan image: wrong passphrase or corrupted data.');
  }
}

/**
 * Decodes a base64 `data:<mime>;base64,...` URL into raw bytes and MIME type.
 */
export function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Invalid base64 data URL.');
  }
  const mime = match[1].trim().toLowerCase();
  const b64 = match[2].replace(/\s+/g, '');
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return { bytes, mime };
}

/**
 * Encodes raw bytes and a MIME type into a base64 data URL.
 */
export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += CHUNK_SIZE) {
    const slice = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.byteLength));
    binary += String.fromCharCode(...slice);
  }
  return `data:${mime.trim().toLowerCase()};base64,${btoa(binary)}`;
}
