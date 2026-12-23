import assert from 'node:assert/strict';
import test from 'node:test';
import {
  VTLS_ALGO_AES_GCM_PBKDF2,
  VTLS_HEADER_BYTES,
  VTLS_IV_BYTES,
  VTLS_IV_OFFSET,
  VTLS_MAGIC,
  VTLS_SALT_BYTES,
  VTLS_SALT_OFFSET,
  VTLS_TAG_BYTES,
  VTLS_VERSION,
  bytesToDataUrl,
  dataUrlToBytes,
  decryptScanBytes,
  encryptScanBytes,
  isVtlsEnvelope,
} from '../src/utils/scanCrypto.ts';

/**
 * Deterministic cross-platform VTLS v1 test vector (mirror in Android ScanCrypto.kt):
 * - Passphrase : "vitalis-test-passphrase"
 * - Plaintext  : "Vitalis VTLS v1 test vector" (UTF-8)
 * - KDF        : PBKDF2-HMAC-SHA256, 100,000 iterations, 256-bit AES-GCM key
 * - Salt (16B) : 000102030405060708090a0b0c0d0e0f
 * - IV   (12B) : a0a1a2a3a4a5a6a7a8a9aaab
 * - Header(36B): 56544c5301010000000102030405060708090a0b0c0d0e0fa0a1a2a3a4a5a6a7a8a9aaab
 * - AAD        : header bytes 0..35 (inclusive)
 * - Envelope   : 56544c5301010000000102030405060708090a0b0c0d0e0fa0a1a2a3a4a5a6a7a8a9aaabfd1d80c14e98167df33d1c104d269596c6c208488f0f74b27b2cb08220777dd58a5351ce970cfdc87cafa8
 */
const VECTOR_PASSPHRASE = 'vitalis-test-passphrase';
const VECTOR_PLAIN_TEXT = 'Vitalis VTLS v1 test vector';
const VECTOR_ENVELOPE_HEX =
  '56544c5301010000000102030405060708090a0b0c0d0e0fa0a1a2a3a4a5a6a7a8a9aaabfd1d80c14e98167df33d1c104d269596c6c208488f0f74b27b2cb08220777dd58a5351ce970cfdc87cafa8';

function hexToBytes(hex: string): Uint8Array {
  assert.equal(hex.length % 2, 0);
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

test('encryptScanBytes emits valid VTLS v1 header layout and decrypts round-trip', async () => {
  const plain = new TextEncoder().encode('body-scan-binary-payload-\x00\xff-ok');
  const envelope = await encryptScanBytes(plain, 'strong-vault-pass');

  assert.equal(envelope.byteLength, VTLS_HEADER_BYTES + plain.byteLength + VTLS_TAG_BYTES);
  assert.deepEqual(Array.from(envelope.subarray(0, 4)), Array.from(VTLS_MAGIC)); // "VTLS"
  assert.equal(new TextDecoder().decode(envelope.subarray(0, 4)), 'VTLS');
  assert.equal(envelope[4], VTLS_VERSION);
  assert.equal(envelope[5], VTLS_ALGO_AES_GCM_PBKDF2);
  assert.equal(envelope[6], 0x00);
  assert.equal(envelope[7], 0x00);
  assert.equal(envelope.subarray(VTLS_SALT_OFFSET, VTLS_SALT_OFFSET + VTLS_SALT_BYTES).byteLength, 16);
  assert.equal(envelope.subarray(VTLS_IV_OFFSET, VTLS_IV_OFFSET + VTLS_IV_BYTES).byteLength, 12);
  assert.equal(isVtlsEnvelope(envelope), true);

  const decrypted = await decryptScanBytes(envelope, 'strong-vault-pass');
  assert.deepEqual(Array.from(decrypted), Array.from(plain));
});

test('encryptScanBytes supports empty plaintext and uses fresh random salt/iv each call', async () => {
  const a = await encryptScanBytes(new Uint8Array(0), 'same-pass');
  const b = await encryptScanBytes(new Uint8Array(0), 'same-pass');

  assert.equal(a.byteLength, VTLS_HEADER_BYTES + VTLS_TAG_BYTES);
  assert.notDeepEqual(
    Array.from(a.subarray(VTLS_SALT_OFFSET, VTLS_SALT_OFFSET + VTLS_SALT_BYTES)),
    Array.from(b.subarray(VTLS_SALT_OFFSET, VTLS_SALT_OFFSET + VTLS_SALT_BYTES))
  );
  assert.notDeepEqual(
    Array.from(a.subarray(VTLS_IV_OFFSET, VTLS_IV_OFFSET + VTLS_IV_BYTES)),
    Array.from(b.subarray(VTLS_IV_OFFSET, VTLS_IV_OFFSET + VTLS_IV_BYTES))
  );

  const decrypted = await decryptScanBytes(a, 'same-pass');
  assert.equal(decrypted.byteLength, 0);
});

test('decryptScanBytes verifies deterministic cross-platform Android test vector', async () => {
  const envelope = hexToBytes(VECTOR_ENVELOPE_HEX);
  assert.equal(isVtlsEnvelope(envelope), true);
  const plain = await decryptScanBytes(envelope, VECTOR_PASSPHRASE);
  assert.equal(new TextDecoder().decode(plain), VECTOR_PLAIN_TEXT);
});

test('decryptScanBytes rejects wrong passphrase', async () => {
  const envelope = hexToBytes(VECTOR_ENVELOPE_HEX);
  await assert.rejects(() => decryptScanBytes(envelope, 'wrong-passphrase'), /wrong passphrase|corrupted/i);
});

test('decryptScanBytes rejects tampered header/AAD bytes', async () => {
  const base = hexToBytes(VECTOR_ENVELOPE_HEX);

  // Tamper magic byte
  const badMagic = new Uint8Array(base);
  badMagic[0] ^= 0xff;
  assert.equal(isVtlsEnvelope(badMagic), false);
  await assert.rejects(() => decryptScanBytes(badMagic, VECTOR_PASSPHRASE), /header/i);

  // Tamper version byte
  const badVersion = new Uint8Array(base);
  badVersion[4] = 0x02;
  assert.equal(isVtlsEnvelope(badVersion), false);
  await assert.rejects(() => decryptScanBytes(badVersion, VECTOR_PASSPHRASE), /header/i);

  // Tamper algorithm byte
  const badAlgo = new Uint8Array(base);
  badAlgo[5] = 0x02;
  assert.equal(isVtlsEnvelope(badAlgo), false);
  await assert.rejects(() => decryptScanBytes(badAlgo, VECTOR_PASSPHRASE), /header/i);

  // Tamper reserved byte
  const badReserved = new Uint8Array(base);
  badReserved[6] = 0x01;
  assert.equal(isVtlsEnvelope(badReserved), false);
  await assert.rejects(() => decryptScanBytes(badReserved, VECTOR_PASSPHRASE), /header/i);

  // Tamper salt byte (changes derived key AND AAD)
  const badSalt = new Uint8Array(base);
  badSalt[VTLS_SALT_OFFSET] ^= 0x01;
  await assert.rejects(() => decryptScanBytes(badSalt, VECTOR_PASSPHRASE), /wrong passphrase|corrupted/i);

  // Tamper IV byte (changes nonce AND AAD)
  const badIv = new Uint8Array(base);
  badIv[VTLS_IV_OFFSET] ^= 0x01;
  await assert.rejects(() => decryptScanBytes(badIv, VECTOR_PASSPHRASE), /wrong passphrase|corrupted/i);
});

test('decryptScanBytes rejects tampered ciphertext and auth tag', async () => {
  const base = hexToBytes(VECTOR_ENVELOPE_HEX);

  const badCipher = new Uint8Array(base);
  badCipher[VTLS_HEADER_BYTES] ^= 0x01;
  await assert.rejects(() => decryptScanBytes(badCipher, VECTOR_PASSPHRASE), /wrong passphrase|corrupted/i);

  const badTag = new Uint8Array(base);
  badTag[badTag.byteLength - 1] ^= 0x01;
  await assert.rejects(() => decryptScanBytes(badTag, VECTOR_PASSPHRASE), /wrong passphrase|corrupted/i);

  const truncated = base.subarray(0, VTLS_HEADER_BYTES + VTLS_TAG_BYTES - 1);
  await assert.rejects(() => decryptScanBytes(truncated, VECTOR_PASSPHRASE), /too short/i);
});

test('isVtlsEnvelope returns false for raw images and short inputs', () => {
  assert.equal(isVtlsEnvelope(new Uint8Array(0)), false);
  assert.equal(isVtlsEnvelope(new Uint8Array([0x56, 0x54, 0x4c, 0x53])), false);
  const jpegBytes = new Uint8Array(64);
  jpegBytes[0] = 0xff;
  jpegBytes[1] = 0xd8;
  jpegBytes[2] = 0xff;
  assert.equal(isVtlsEnvelope(jpegBytes), false);
});

test('dataUrlToBytes and bytesToDataUrl round-trip binary payloads cleanly', () => {
  const bytes = new Uint8Array(70_000);
  for (let i = 0; i < bytes.byteLength; i += 1) {
    bytes[i] = i % 256;
  }
  const url = bytesToDataUrl(bytes, 'image/webp');
  assert.ok(url.startsWith('data:image/webp;base64,'));

  const parsed = dataUrlToBytes(url);
  assert.equal(parsed.mime, 'image/webp');
  assert.deepEqual(Array.from(parsed.bytes), Array.from(bytes));

  assert.throws(() => dataUrlToBytes('https://example.com/a.webp'), /data URL/i);
  assert.throws(() => dataUrlToBytes('data:image/webp;utf8,hello'), /data URL/i);
});
