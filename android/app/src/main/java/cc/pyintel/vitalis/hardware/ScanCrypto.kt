package cc.pyintel.vitalis.hardware

import java.security.SecureRandom
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/**
 * Zero-Knowledge client-side encryption for Vitalis body scans.
 *
 * Implements the exact `VTLS` v1 binary envelope interoperable byte-for-byte with
 * WebCrypto (`src/utils/scanCrypto.ts`):
 * - Bytes `0..3` : ASCII `"VTLS"` (`0x56, 0x54, 0x4C, 0x53`)
 * - Byte  `4`    : Version `0x01`
 * - Byte  `5`    : Algorithm `0x01` (AES-256-GCM + PBKDF2-HMAC-SHA256)
 * - Bytes `6..7` : Reserved `0x00, 0x00`
 * - Bytes `8..23`: 16-byte random salt
 * - Bytes `24..35`: 12-byte random IV
 * - Bytes `36..end`: AES-256-GCM ciphertext + 16-byte auth tag (`AAD` = header bytes `0..35`)
 *
 * KDF: `PBKDF2WithHmacSHA256`, `100_000` iterations, `256`-bit derived key.
 */
object ScanCrypto {
    val MAGIC = byteArrayOf(0x56, 0x54, 0x4C, 0x53) // "VTLS"
    const val VERSION: Byte = 0x01
    const val ALGORITHM_AES_256_GCM_PBKDF2: Byte = 0x01
    const val SALT_BYTES = 16
    const val IV_BYTES = 12
    const val HEADER_BYTES = 36 // 4 + 1 + 1 + 2 + 16 + 12
    const val GCM_TAG_BYTES = 16
    const val GCM_TAG_BITS = 128
    const val PBKDF2_ITERATIONS = 100_000
    const val KEY_BITS = 256

    private const val KDF_ALGORITHM = "PBKDF2WithHmacSHA256"
    private const val CIPHER_TRANSFORMATION = "AES/GCM/NoPadding"
    private val secureRandom = SecureRandom()

    fun isVtlsEnvelope(bytes: ByteArray): Boolean {
        if (bytes.size < HEADER_BYTES + GCM_TAG_BYTES) return false
        return bytes[0] == MAGIC[0] &&
            bytes[1] == MAGIC[1] &&
            bytes[2] == MAGIC[2] &&
            bytes[3] == MAGIC[3] &&
            bytes[4] == VERSION &&
            bytes[5] == ALGORITHM_AES_256_GCM_PBKDF2
    }

    fun encrypt(plain: ByteArray, passphrase: String): ByteArray {
        require(passphrase.isNotEmpty()) { "Encryption passphrase must not be empty." }
        val salt = ByteArray(SALT_BYTES).also { secureRandom.nextBytes(it) }
        val iv = ByteArray(IV_BYTES).also { secureRandom.nextBytes(it) }
        return encryptWithParams(plain, passphrase, salt, iv)
    }

    internal fun encryptWithParams(
        plain: ByteArray,
        passphrase: String,
        salt: ByteArray,
        iv: ByteArray,
    ): ByteArray {
        require(salt.size == SALT_BYTES) { "Salt must be $SALT_BYTES bytes." }
        require(iv.size == IV_BYTES) { "IV must be $IV_BYTES bytes." }

        val header = ByteArray(HEADER_BYTES)
        System.arraycopy(MAGIC, 0, header, 0, MAGIC.size)
        header[4] = VERSION
        header[5] = ALGORITHM_AES_256_GCM_PBKDF2
        header[6] = 0x00
        header[7] = 0x00
        System.arraycopy(salt, 0, header, 8, SALT_BYTES)
        System.arraycopy(iv, 0, header, 24, IV_BYTES)

        val key = deriveKey(passphrase, salt)
        val cipher = Cipher.getInstance(CIPHER_TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
        cipher.updateAAD(header)
        val ciphertext = cipher.doFinal(plain)

        return ByteArray(header.size + ciphertext.size).also { out ->
            System.arraycopy(header, 0, out, 0, header.size)
            System.arraycopy(ciphertext, 0, out, header.size, ciphertext.size)
        }
    }

    fun decrypt(envelope: ByteArray, passphrase: String): ByteArray {
        require(passphrase.isNotEmpty()) { "Decryption passphrase must not be empty." }
        require(envelope.size >= HEADER_BYTES + GCM_TAG_BYTES) {
            "Invalid or truncated VTLS encrypted scan payload."
        }
        require(isVtlsEnvelope(envelope)) {
            "Unsupported or corrupted VTLS scan header."
        }

        val header = envelope.copyOfRange(0, HEADER_BYTES)
        val salt = envelope.copyOfRange(8, 24)
        val iv = envelope.copyOfRange(24, 36)
        val ciphertext = envelope.copyOfRange(HEADER_BYTES, envelope.size)

        val key = deriveKey(passphrase, salt)
        val cipher = Cipher.getInstance(CIPHER_TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
        cipher.updateAAD(header)
        return try {
            cipher.doFinal(ciphertext)
        } catch (e: AEADBadTagException) {
            throw SecurityException("Incorrect passphrase or tampered encrypted scan.", e)
        }
    }

    private fun deriveKey(passphrase: String, salt: ByteArray): SecretKeySpec {
        val chars = passphrase.toCharArray()
        return try {
            val spec = PBEKeySpec(chars, salt, PBKDF2_ITERATIONS, KEY_BITS)
            try {
                val factory = SecretKeyFactory.getInstance(KDF_ALGORITHM)
                val keyBytes = factory.generateSecret(spec).encoded
                try {
                    SecretKeySpec(keyBytes, "AES")
                } finally {
                    keyBytes.fill(0)
                }
            } finally {
                spec.clearPassword()
            }
        } finally {
            chars.fill('\u0000')
        }
    }
}
