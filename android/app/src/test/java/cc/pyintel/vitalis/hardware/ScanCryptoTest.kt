package cc.pyintel.vitalis.hardware

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ScanCryptoTest {

    @Test
    fun encryptDecryptRoundTripMatchesVtlsV1EnvelopeSpec() {
        val payload = "Vitalis body scan sample bytes \u0000\u0001\u0002\u00FF".toByteArray(Charsets.ISO_8859_1)
        val passphrase = "correct horse battery staple"

        val encrypted = ScanCrypto.encrypt(payload, passphrase)

        assertTrue(ScanCrypto.isVtlsEnvelope(encrypted))
        assertEquals("VTLS", String(encrypted.copyOfRange(0, 4), Charsets.US_ASCII))
        assertEquals(0x01.toByte(), encrypted[4])
        assertEquals(0x01.toByte(), encrypted[5])
        assertEquals(0x00.toByte(), encrypted[6])
        assertEquals(0x00.toByte(), encrypted[7])
        assertEquals(ScanCrypto.HEADER_BYTES + payload.size + ScanCrypto.GCM_TAG_BYTES, encrypted.size)

        val decrypted = ScanCrypto.decrypt(encrypted, passphrase)
        assertArrayEquals(payload, decrypted)
    }

    @Test
    fun wrongPassphraseFailsDecryption() {
        val payload = "private-cutout-webp-bytes".toByteArray(Charsets.UTF_8)
        val encrypted = ScanCrypto.encrypt(payload, "alpha-pass")

        val result = runCatching { ScanCrypto.decrypt(encrypted, "beta-pass") }
        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull() is SecurityException)
    }

    @Test
    fun tamperedHeaderAadFailsAuthentication() {
        val payload = "private-cutout-webp-bytes".toByteArray(Charsets.UTF_8)
        val passphrase = "test-passphrase-123"
        val encrypted = ScanCrypto.encrypt(payload, passphrase)

        // Flip reserved byte inside AAD (header byte 6)
        val tampered = encrypted.copyOf()
        tampered[6] = (tampered[6].toInt() xor 0x01).toByte()

        assertTrue(ScanCrypto.isVtlsEnvelope(tampered))
        val result = runCatching { ScanCrypto.decrypt(tampered, passphrase) }
        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull() is SecurityException)
    }

    @Test
    fun tamperedCiphertextFailsAuthentication() {
        val payload = "private-cutout-webp-bytes".toByteArray(Charsets.UTF_8)
        val passphrase = "test-passphrase-123"
        val encrypted = ScanCrypto.encrypt(payload, passphrase)

        val tampered = encrypted.copyOf()
        tampered[tampered.lastIndex] = (tampered[tampered.lastIndex].toInt() xor 0x80).toByte()

        val result = runCatching { ScanCrypto.decrypt(tampered, passphrase) }
        assertTrue(result.isFailure)
        assertTrue(result.exceptionOrNull() is SecurityException)
    }

    @Test
    fun isVtlsEnvelopeRejectsInvalidOrTruncatedData() {
        assertFalse(ScanCrypto.isVtlsEnvelope(ByteArray(0)))
        assertFalse(ScanCrypto.isVtlsEnvelope("VTLS".toByteArray(Charsets.US_ASCII)))
        assertFalse(ScanCrypto.isVtlsEnvelope(ByteArray(64)))

        val badVersion = ByteArray(64)
        badVersion[0] = 'V'.code.toByte()
        badVersion[1] = 'T'.code.toByte()
        badVersion[2] = 'L'.code.toByte()
        badVersion[3] = 'S'.code.toByte()
        badVersion[4] = 0x02
        badVersion[5] = 0x01
        assertFalse(ScanCrypto.isVtlsEnvelope(badVersion))
    }

    @Test
    fun deterministicVectorRoundTripsConsistently() {
        val salt = ByteArray(16) { it.toByte() }
        val iv = ByteArray(12) { (0x10 + it).toByte() }
        val plain = "hello vitalis".toByteArray(Charsets.UTF_8)
        val passphrase = "vitalis-test-password"

        val first = ScanCrypto.encryptWithParams(plain, passphrase, salt, iv)
        val second = ScanCrypto.encryptWithParams(plain, passphrase, salt, iv)

        assertArrayEquals(first, second)
        assertArrayEquals(plain, ScanCrypto.decrypt(first, passphrase))
    }

    @Test
    fun matchesWebCryptoCrossPlatformVtlsV1VectorByteForByte() {
        val passphrase = "vitalis-test-passphrase"
        val plain = "Vitalis VTLS v1 test vector".toByteArray(Charsets.UTF_8)
        val salt = hexToBytes("000102030405060708090a0b0c0d0e0f")
        val iv = hexToBytes("a0a1a2a3a4a5a6a7a8a9aaab")
        val expectedHex =
            "56544c5301010000000102030405060708090a0b0c0d0e0fa0a1a2a3a4a5a6a7a8a9aaabfd1d80c14e98167df33d1c104d269596c6c208488f0f74b27b2cb08220777dd58a5351ce970cfdc87cafa8"

        val actual = ScanCrypto.encryptWithParams(plain, passphrase, salt, iv)
        assertEquals(expectedHex, bytesToHex(actual))
        assertArrayEquals(plain, ScanCrypto.decrypt(hexToBytes(expectedHex), passphrase))
    }

    private fun hexToBytes(hex: String): ByteArray {
        val out = ByteArray(hex.length / 2)
        for (i in out.indices) {
            out[i] = hex.substring(i * 2, i * 2 + 2).toInt(16).toByte()
        }
        return out
    }

    private fun bytesToHex(bytes: ByteArray): String =
        bytes.joinToString("") { "%02x".format(it.toInt() and 0xFF) }
}
