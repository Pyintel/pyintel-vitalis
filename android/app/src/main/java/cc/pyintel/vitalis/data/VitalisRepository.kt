package cc.pyintel.vitalis.data

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.net.Uri
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.exifinterface.media.ExifInterface
import cc.pyintel.vitalis.data.remote.VitalisApiClient
import cc.pyintel.vitalis.domain.VitalisProfile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.io.FileOutputStream
import java.security.KeyStore
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.math.max

@Serializable
data class AuthSession(
    val token: String,
    val sub: String,
    val name: String? = null,
    val email: String? = null,
    val serverUrl: String = VitalisApiClient.DEFAULT_CLOUD_API_URL,
)

@Serializable
data class SyncState(
    val cloudVersion: Int? = null,
    val hasPendingLocalChanges: Boolean = false,
)

/**
 * Hardware-backed Android Keystore AES-256-GCM encryption for local sensitive JSON files.
 * Ciphertext format: `"ENC1:" + base64(iv[12] || ciphertext+tag)`.
 */
private object KeystoreCrypto {
    private const val ANDROID_KEYSTORE = "AndroidKeyStore"
    private const val KEY_ALIAS = "vitalis_local_aes256_gcm_v1"
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val PREFIX = "ENC1:"
    private const val IV_LENGTH_BYTES = 12
    private const val GCM_TAG_BITS = 128

    @Synchronized
    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getKey(KEY_ALIAS, null) as? SecretKey
        if (existing != null) return existing

        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val combined = ByteArray(iv.size + ciphertext.size)
        System.arraycopy(iv, 0, combined, 0, iv.size)
        System.arraycopy(ciphertext, 0, combined, iv.size, ciphertext.size)
        return PREFIX + Base64.encodeToString(combined, Base64.NO_WRAP)
    }

    /**
     * Returns pair `(plaintext, wasLegacyPlaintext)` so callers can seamlessly migrate
     * older unencrypted JSON files on first read.
     */
    fun decrypt(raw: String): Pair<String, Boolean> {
        if (!raw.startsWith(PREFIX)) {
            return raw to true
        }
        val combined = Base64.decode(raw.removePrefix(PREFIX), Base64.NO_WRAP)
        require(combined.size > IV_LENGTH_BYTES) { "Encrypted payload is truncated" }
        val iv = combined.copyOfRange(0, IV_LENGTH_BYTES)
        val ciphertext = combined.copyOfRange(IV_LENGTH_BYTES, combined.size)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
        val plain = String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        return plain to false
    }
}

class VitalisRepository(private val context: Context) {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        prettyPrint = false
    }

    private val profileFile: File
        get() = File(context.filesDir, "vitalis_profile.json")

    private val authFile: File
        get() = File(context.filesDir, "vitalis_auth.json")

    private val syncStateFile: File
        get() = File(context.filesDir, "vitalis_sync_state.json")

    private val scansDir: File
        get() = File(context.filesDir, "vitalis_scans").apply { if (!exists()) mkdirs() }

    private fun writeEncryptedAtomically(target: File, plaintext: String) {
        val encoded = KeystoreCrypto.encrypt(plaintext)
        val temp = File(target.parentFile, "${target.name}.tmp")
        temp.writeText(encoded, Charsets.UTF_8)
        if (!temp.renameTo(target)) {
            target.writeText(encoded, Charsets.UTF_8)
            temp.delete()
        }
    }

    private fun readDecrypted(target: File): Pair<String, Boolean>? {
        if (!target.exists()) return null
        val raw = runCatching { target.readText(Charsets.UTF_8) }.getOrNull() ?: return null
        if (raw.isBlank()) return null
        return runCatching { KeystoreCrypto.decrypt(raw) }.getOrNull()
    }

    suspend fun loadAuthSession(): AuthSession? = withContext(Dispatchers.IO) {
        val (plain, legacy) = readDecrypted(authFile) ?: return@withContext null
        val session = runCatching {
            json.decodeFromString(AuthSession.serializer(), plain)
        }.getOrNull() ?: return@withContext null
        if (legacy) {
            runCatching { writeEncryptedAtomically(authFile, json.encodeToString(AuthSession.serializer(), session)) }
        }
        session
    }

    suspend fun saveAuthSession(session: AuthSession) = withContext(Dispatchers.IO) {
        writeEncryptedAtomically(authFile, json.encodeToString(AuthSession.serializer(), session))
    }

    suspend fun clearAuthSession() = withContext(Dispatchers.IO) {
        if (authFile.exists()) authFile.delete()
    }

    suspend fun loadSyncState(): SyncState = withContext(Dispatchers.IO) {
        val (plain, legacy) = readDecrypted(syncStateFile) ?: return@withContext SyncState()
        val state = runCatching {
            json.decodeFromString(SyncState.serializer(), plain)
        }.getOrElse { SyncState() }
        if (legacy) {
            runCatching { writeEncryptedAtomically(syncStateFile, json.encodeToString(SyncState.serializer(), state)) }
        }
        state
    }

    suspend fun saveSyncState(state: SyncState) = withContext(Dispatchers.IO) {
        writeEncryptedAtomically(syncStateFile, json.encodeToString(SyncState.serializer(), state))
    }

    suspend fun clearSyncState() = withContext(Dispatchers.IO) {
        if (syncStateFile.exists()) syncStateFile.delete()
    }

    suspend fun loadProfile(): VitalisProfile = withContext(Dispatchers.IO) {
        val (plain, legacy) = readDecrypted(profileFile) ?: return@withContext VitalisProfile()
        val profile = runCatching {
            json.decodeFromString(VitalisProfile.serializer(), plain)
        }.getOrElse { VitalisProfile() }
        if (legacy) {
            runCatching { writeEncryptedAtomically(profileFile, json.encodeToString(VitalisProfile.serializer(), profile)) }
        }
        profile
    }

    suspend fun saveProfile(profile: VitalisProfile) = withContext(Dispatchers.IO) {
        writeEncryptedAtomically(profileFile, json.encodeToString(VitalisProfile.serializer(), profile))
    }

    /**
     * Copies & compresses a captured image into the private app sandbox
     * (`filesDir/vitalis_scans/`), fixing all 8 EXIF orientations and always deleting
     * the temporary source capture file to prevent private photo leaks in `cacheDir`.
     */
    suspend fun saveScanFromFile(sourceFile: File, maxDimPx: Int = 1080): String =
        withContext(Dispatchers.IO) {
            try {
                val bitmap = decodeAndOrient(sourceFile.absolutePath, maxDimPx)
                val fileName = "scan_${UUID.randomUUID()}.jpg"
                val dest = File(scansDir, fileName)
                FileOutputStream(dest).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
                }
                bitmap.recycle()
                fileName
            } finally {
                runCatching {
                    if (sourceFile.exists()) sourceFile.delete()
                }
            }
        }

    /**
     * Copies the picked [Uri] stream once into a temporary file, decodes & EXIF-orients it,
     * saves the compressed JPEG privately in `filesDir/vitalis_scans/`, and deletes the temp file.
     */
    suspend fun saveScanFromUri(uri: Uri, maxDimPx: Int = 1080): String =
        withContext(Dispatchers.IO) {
            val tempFile = File.createTempFile("scan_import_", ".tmp", context.cacheDir)
            try {
                val input = context.contentResolver.openInputStream(uri)
                    ?: error("Could not open selected image")
                input.use { stream ->
                    FileOutputStream(tempFile).use { out ->
                        stream.copyTo(out)
                    }
                }
                val bitmap = decodeAndOrient(tempFile.absolutePath, maxDimPx)
                val fileName = "scan_${UUID.randomUUID()}.jpg"
                val dest = File(scansDir, fileName)
                FileOutputStream(dest).use { out ->
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 82, out)
                }
                bitmap.recycle()
                fileName
            } finally {
                runCatching {
                    if (tempFile.exists()) tempFile.delete()
                }
            }
        }

    /**
     * Safely resolves a scan filename strictly inside `filesDir/vitalis_scans/`.
     * Returns `null` for blank names or any path traversal attempt.
     */
    fun scanFile(fileName: String): File? {
        if (fileName.isBlank()) return null
        return runCatching {
            val dirCanonical = scansDir.canonicalFile
            val candidate = File(dirCanonical, fileName).canonicalFile
            if (candidate.parentFile == dirCanonical) candidate else null
        }.getOrNull()
    }

    suspend fun loadScanBitmap(fileName: String): Bitmap? = withContext(Dispatchers.IO) {
        val file = scanFile(fileName) ?: return@withContext null
        if (!file.exists()) return@withContext null
        BitmapFactory.decodeFile(file.absolutePath)
    }

    suspend fun loadScanThumbnail(fileName: String, maxPx: Int = 220): Bitmap? =
        withContext(Dispatchers.IO) {
            val file = scanFile(fileName) ?: return@withContext null
            if (!file.exists()) return@withContext null
            val targetMax = maxPx.coerceAtLeast(32)
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(file.absolutePath, bounds)
            val maxSide = max(bounds.outWidth, bounds.outHeight).coerceAtLeast(1)
            var sample = 1
            while (maxSide / (sample * 2) >= targetMax) sample *= 2
            val decoded = BitmapFactory.decodeFile(
                file.absolutePath,
                BitmapFactory.Options().apply { inSampleSize = sample },
            ) ?: return@withContext null
            val decodedMax = max(decoded.width, decoded.height).toFloat()
            if (decodedMax <= targetMax.toFloat()) return@withContext decoded
            val ratio = targetMax.toFloat() / decodedMax
            val scaled = Bitmap.createScaledBitmap(
                decoded,
                (decoded.width * ratio).toInt().coerceAtLeast(1),
                (decoded.height * ratio).toInt().coerceAtLeast(1),
                true,
            )
            if (scaled !== decoded) decoded.recycle()
            scaled
        }

    suspend fun deleteScanImage(fileName: String) = withContext(Dispatchers.IO) {
        val file = scanFile(fileName) ?: return@withContext
        if (file.exists()) file.delete()
    }

    suspend fun decodeScanBitmapFromFile(sourceFile: File, maxDimPx: Int = 1080): Bitmap =
        withContext(Dispatchers.IO) {
            decodeAndOrient(sourceFile.absolutePath, maxDimPx)
        }

    suspend fun decodeScanBitmapFromUri(uri: Uri, maxDimPx: Int = 1080): Bitmap =
        withContext(Dispatchers.IO) {
            val tempFile = File.createTempFile("scan_decode_", ".tmp", context.cacheDir)
            try {
                val input = context.contentResolver.openInputStream(uri)
                    ?: error("Could not open selected image")
                input.use { stream ->
                    FileOutputStream(tempFile).use { out ->
                        stream.copyTo(out)
                    }
                }
                decodeAndOrient(tempFile.absolutePath, maxDimPx)
            } finally {
                runCatching {
                    if (tempFile.exists()) tempFile.delete()
                }
            }
        }

    /**
     * Saves a processed cutout bitmap privately inside `filesDir/vitalis_scans/`.
     * Returns `(fileName, mimeType)`.
     */
    suspend fun saveScanCutoutBitmap(
        bitmap: Bitmap,
        asTransparentPng: Boolean,
    ): Pair<String, String> = withContext(Dispatchers.IO) {
        if (asTransparentPng) {
            val fileName = "scan_${UUID.randomUUID()}.png"
            val dest = File(scansDir, fileName)
            FileOutputStream(dest).use { out ->
                bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
            }
            fileName to "image/png"
        } else {
            val fileName = "scan_${UUID.randomUUID()}.webp"
            val dest = File(scansDir, fileName)
            val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Bitmap.CompressFormat.WEBP_LOSSY
            } else {
                @Suppress("DEPRECATION")
                Bitmap.CompressFormat.WEBP
            }
            FileOutputStream(dest).use { out ->
                bitmap.compress(format, 84, out)
            }
            fileName to "image/webp"
        }
    }

    suspend fun saveScanBytes(bytes: ByteArray, mime: String?): String =
        withContext(Dispatchers.IO) {
            val ext = when (mime?.lowercase()) {
                "image/png" -> "png"
                "image/webp" -> "webp"
                else -> "jpg"
            }
            val fileName = "scan_${UUID.randomUUID()}.$ext"
            val dest = File(scansDir, fileName)
            val temp = File(scansDir, "$fileName.tmp")
            temp.writeBytes(bytes)
            if (!temp.renameTo(dest)) {
                dest.writeBytes(bytes)
                temp.delete()
            }
            fileName
        }

    suspend fun readScanBytes(fileName: String): ByteArray? = withContext(Dispatchers.IO) {
        val file = scanFile(fileName) ?: return@withContext null
        if (!file.exists()) return@withContext null
        runCatching { file.readBytes() }.getOrNull()
    }

    suspend fun clearAll() = withContext(Dispatchers.IO) {
        if (profileFile.exists()) profileFile.delete()
        if (syncStateFile.exists()) syncStateFile.delete()
        scansDir.listFiles()?.forEach { it.delete() }
    }

    private fun decodeAndOrient(path: String, maxDimPx: Int): Bitmap {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(path, bounds)

        val maxSide = max(bounds.outWidth, bounds.outHeight).coerceAtLeast(1)
        var sample = 1
        while (maxSide / (sample * 2) >= maxDimPx) sample *= 2

        val raw = BitmapFactory.decodeFile(
            path,
            BitmapFactory.Options().apply { inSampleSize = sample },
        ) ?: error("Failed to decode scan image")

        val orientation = runCatching {
            ExifInterface(path).getAttributeInt(
                ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL,
            )
        }.getOrDefault(ExifInterface.ORIENTATION_NORMAL)

        val scale = (maxDimPx.toFloat() / max(raw.width, raw.height).toFloat()).coerceAtMost(1f)
        val matrix = Matrix()
        if (scale < 1f) matrix.postScale(scale, scale)

        val needsTransform = when (orientation) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> {
                matrix.postScale(-1f, 1f)
                true
            }
            ExifInterface.ORIENTATION_ROTATE_180 -> {
                matrix.postRotate(180f)
                true
            }
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> {
                matrix.postScale(1f, -1f)
                true
            }
            ExifInterface.ORIENTATION_TRANSPOSE -> {
                matrix.postRotate(90f)
                matrix.postScale(-1f, 1f)
                true
            }
            ExifInterface.ORIENTATION_ROTATE_90 -> {
                matrix.postRotate(90f)
                true
            }
            ExifInterface.ORIENTATION_TRANSVERSE -> {
                matrix.postRotate(270f)
                matrix.postScale(-1f, 1f)
                true
            }
            ExifInterface.ORIENTATION_ROTATE_270 -> {
                matrix.postRotate(270f)
                true
            }
            else -> scale < 1f
        }

        if (!needsTransform) return raw

        val transformed = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true)
        if (transformed !== raw) raw.recycle()
        return transformed
    }
}
