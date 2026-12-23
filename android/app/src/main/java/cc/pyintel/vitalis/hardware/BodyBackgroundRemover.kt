package cc.pyintel.vitalis.hardware

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import cc.pyintel.vitalis.domain.ScanBgModel
import com.google.android.gms.common.moduleinstall.InstallStatusListener
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.segmentation.subject.SubjectSegmentation
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenter
import com.google.mlkit.vision.segmentation.subject.SubjectSegmenterOptions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.tensorflow.lite.Interpreter
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.coroutines.resume
import kotlin.math.exp

data class BgModelState(
    val ready: Boolean,
    val sizeBytes: Long = 0L,
    val message: String? = null,
)

/**
 * Dual on-device body background remover with zero bloated ML models bundled in the APK:
 * 1. **Play Services Subject Segmentation** (on-demand via `ModuleInstallClient`).
 * 2. **Downloadable TFLite Selfie Segmenter** (~250 KB float16 model saved privately in `filesDir/models/`).
 */
object BodyBackgroundRemover {
    const val TFLITE_MODEL_URL =
        "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite"

    private const val MODELS_DIR_NAME = "models"
    private const val TFLITE_MODEL_FILE_NAME = "selfie_segmenter.tflite"
    private const val MIN_MODEL_BYTES = 50_000L
    private const val MAX_MODEL_BYTES = 10_000_000L
    private const val DOWNLOAD_CONNECT_TIMEOUT_MS = 12_000
    private const val DOWNLOAD_READ_TIMEOUT_MS = 20_000
    private const val MAX_REDIRECTS = 3

    // Clean matte dark botanical studio backdrop used when non-transparent cutout is requested.
    private val MATTE_DARK_COLOR = Color.rgb(14, 20, 16)

    private fun createSubjectSegmenter(): SubjectSegmenter {
        val options = SubjectSegmenterOptions.Builder()
            .enableForegroundConfidenceMask()
            .build()
        return SubjectSegmentation.getClient(options)
    }

    private fun tfliteModelFile(context: Context): File {
        val dir = File(context.filesDir, MODELS_DIR_NAME)
        if (!dir.exists()) dir.mkdirs()
        return File(dir, TFLITE_MODEL_FILE_NAME)
    }

    // -------------------------------------------------------------------------
    // Play Services Subject Segmentation (on-demand module)
    // -------------------------------------------------------------------------

    suspend fun checkPlayServicesModelStatus(context: Context): BgModelState =
        withContext(Dispatchers.IO) {
            val segmenter = runCatching { createSubjectSegmenter() }.getOrElse { err ->
                return@withContext BgModelState(ready = false, message = err.message)
            }
            try {
                suspendCancellableCoroutine { cont ->
                    ModuleInstall.getClient(context)
                        .areModulesAvailable(segmenter)
                        .addOnSuccessListener { response ->
                            if (cont.isActive) {
                                cont.resume(BgModelState(ready = response.areModulesAvailable()))
                            }
                        }
                        .addOnFailureListener { err ->
                            if (cont.isActive) {
                                cont.resume(
                                    BgModelState(
                                        ready = false,
                                        message = err.message ?: "Google Play Services unavailable.",
                                    ),
                                )
                            }
                        }
                }
            } finally {
                runCatching { segmenter.close() }
            }
        }

    suspend fun downloadPlayServicesModel(
        context: Context,
        onProgress: (Float) -> Unit = {},
    ): Result<Unit> = withContext(Dispatchers.IO) {
        val segmenter = runCatching { createSubjectSegmenter() }.getOrElse { err ->
            return@withContext Result.failure(err)
        }
        val client = ModuleInstall.getClient(context)
        try {
            val installResult = suspendCancellableCoroutine<Result<Unit>> { cont ->
                var listenerRef: InstallStatusListener? = null
                fun cleanup() {
                    listenerRef?.let { listener ->
                        runCatching { client.unregisterListener(listener) }
                    }
                    listenerRef = null
                }

                val listener = InstallStatusListener { update ->
                    when (update.installState) {
                        ModuleInstallStatusUpdate.InstallState.STATE_DOWNLOADING -> {
                            val progress = update.progressInfo
                            if (progress != null && progress.totalBytesToDownload > 0L) {
                                val pct = (
                                    progress.bytesDownloaded.toFloat() /
                                        progress.totalBytesToDownload.toFloat()
                                    ).coerceIn(0f, 1f)
                                onProgress(pct)
                            }
                        }
                        ModuleInstallStatusUpdate.InstallState.STATE_INSTALLING -> {
                            onProgress(0.95f)
                        }
                        ModuleInstallStatusUpdate.InstallState.STATE_COMPLETED -> {
                            onProgress(1f)
                            cleanup()
                            if (cont.isActive) cont.resume(Result.success(Unit))
                        }
                        ModuleInstallStatusUpdate.InstallState.STATE_FAILED -> {
                            cleanup()
                            if (cont.isActive) {
                                cont.resume(
                                    Result.failure(
                                        IllegalStateException(
                                            "Play Services model install failed (code ${update.errorCode}).",
                                        ),
                                    ),
                                )
                            }
                        }
                        ModuleInstallStatusUpdate.InstallState.STATE_CANCELED -> {
                            cleanup()
                            if (cont.isActive) {
                                cont.resume(
                                    Result.failure(CancellationException("Model download canceled.")),
                                )
                            }
                        }
                        else -> Unit
                    }
                }
                listenerRef = listener

                val request = ModuleInstallRequest.newBuilder()
                    .addApi(segmenter)
                    .setListener(listener)
                    .build()

                cont.invokeOnCancellation { cleanup() }

                client.installModules(request)
                    .addOnSuccessListener { response ->
                        if (response.areModulesAlreadyInstalled()) {
                            onProgress(1f)
                            cleanup()
                            if (cont.isActive) cont.resume(Result.success(Unit))
                        }
                    }
                    .addOnFailureListener { err ->
                        cleanup()
                        if (cont.isActive) cont.resume(Result.failure(err))
                    }
            }
            installResult
        } finally {
            runCatching { segmenter.close() }
        }
    }

    suspend fun removeBackgroundPlayServices(
        bitmap: Bitmap,
        transparent: Boolean = false,
    ): Result<Bitmap> = withContext(Dispatchers.Default) {
        val segmenter = runCatching { createSubjectSegmenter() }.getOrElse { err ->
            return@withContext Result.failure(err)
        }
        try {
            val image = InputImage.fromBitmap(bitmap, 0)
            val result = suspendCancellableCoroutine<com.google.mlkit.vision.segmentation.subject.SubjectSegmentationResult> { cont ->
                segmenter.process(image)
                    .addOnSuccessListener { segResult ->
                        if (cont.isActive) cont.resume(segResult)
                    }
                    .addOnFailureListener { err ->
                        if (cont.isActive) {
                            cont.resumeWith(Result.failure(err))
                        }
                    }
            }
            val maskBuffer = result.foregroundConfidenceMask
                ?: return@withContext Result.failure(
                    IllegalStateException("Subject segmentation did not return a confidence mask."),
                )
            maskBuffer.rewind()
            val expectedCount = bitmap.width * bitmap.height
            if (maskBuffer.remaining() < expectedCount) {
                return@withContext Result.failure(
                    IllegalStateException("Confidence mask size mismatch (${maskBuffer.remaining()} < $expectedCount)."),
                )
            }
            val mask = FloatArray(expectedCount)
            maskBuffer.get(mask, 0, expectedCount)
            Result.success(applyForegroundMask(bitmap, mask, bitmap.width, bitmap.height, transparent))
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            Result.failure(
                IllegalStateException(
                    e.message ?: "Play Services background removal failed. Ensure the model is downloaded.",
                    e,
                ),
            )
        } finally {
            runCatching { segmenter.close() }
        }
    }

    // -------------------------------------------------------------------------
    // Downloadable TFLite Selfie Segmenter (~250 KB)
    // -------------------------------------------------------------------------

    fun isTfliteModelDownloaded(context: Context): Boolean {
        val file = tfliteModelFile(context)
        return file.exists() && file.length() >= MIN_MODEL_BYTES
    }

    fun tfliteModelSizeBytes(context: Context): Long {
        val file = tfliteModelFile(context)
        return if (file.exists()) file.length() else 0L
    }

    fun deleteTfliteModel(context: Context): Boolean {
        val file = tfliteModelFile(context)
        val tmp = File(file.parentFile, "$TFLITE_MODEL_FILE_NAME.tmp")
        if (tmp.exists()) tmp.delete()
        return if (file.exists()) file.delete() else false
    }

    suspend fun downloadTfliteModel(
        context: Context,
        onProgress: (Float) -> Unit = {},
    ): Result<File> = withContext(Dispatchers.IO) {
        val dest = tfliteModelFile(context)
        val temp = File(dest.parentFile, "$TFLITE_MODEL_FILE_NAME.tmp")
        var conn: HttpURLConnection? = null
        try {
            var currentUrl = TFLITE_MODEL_URL
            var redirects = 0
            while (true) {
                val uri = URI(currentUrl)
                require(uri.scheme.equals("https", ignoreCase = true)) {
                    "TFLite model URL must use HTTPS."
                }
                conn = (URL(currentUrl).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = DOWNLOAD_CONNECT_TIMEOUT_MS
                    readTimeout = DOWNLOAD_READ_TIMEOUT_MS
                    useCaches = false
                    instanceFollowRedirects = false
                }
                val code = conn.responseCode
                if (code in 300..399) {
                    val location = conn.getHeaderField("Location")
                        ?: error("Model download redirect missing Location header.")
                    conn.disconnect()
                    conn = null
                    redirects += 1
                    require(redirects <= MAX_REDIRECTS) { "Too many redirects downloading TFLite model." }
                    currentUrl = uri.resolve(location).toString()
                    continue
                }
                if (code !in 200..299) {
                    error("Failed to download TFLite model (HTTP $code).")
                }
                break
            }

            val totalBytes = conn.contentLengthLong
            var downloaded = 0L
            conn.inputStream.use { input ->
                FileOutputStream(temp).use { out ->
                    val buffer = ByteArray(16 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        downloaded += read
                        if (downloaded > MAX_MODEL_BYTES) {
                            error("Downloaded TFLite model exceeded maximum allowed size.")
                        }
                        out.write(buffer, 0, read)
                        if (totalBytes > 0L) {
                            onProgress((downloaded.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                        }
                    }
                    out.flush()
                }
            }

            if (downloaded < MIN_MODEL_BYTES) {
                error("Downloaded TFLite model appears truncated ($downloaded bytes).")
            }

            if (!temp.renameTo(dest)) {
                temp.copyTo(dest, overwrite = true)
                temp.delete()
            }
            onProgress(1f)
            Result.success(dest)
        } catch (ce: CancellationException) {
            runCatching { if (temp.exists()) temp.delete() }
            throw ce
        } catch (e: Exception) {
            runCatching { if (temp.exists()) temp.delete() }
            Result.failure(e)
        } finally {
            conn?.disconnect()
        }
    }

    suspend fun removeBackgroundTflite(
        context: Context,
        bitmap: Bitmap,
        transparent: Boolean = false,
    ): Result<Bitmap> = withContext(Dispatchers.Default) {
        val modelFile = tfliteModelFile(context)
        if (!modelFile.exists() || modelFile.length() < MIN_MODEL_BYTES) {
            return@withContext Result.failure(
                IllegalStateException("TFLite Selfie Segmenter model is not downloaded yet."),
            )
        }

        var interpreter: Interpreter? = null
        var resized: Bitmap? = null
        try {
            val options = Interpreter.Options().apply { setNumThreads(4) }
            interpreter = Interpreter(modelFile, options)

            val inputShape = interpreter.getInputTensor(0).shape()
            // Support NHWC [1, H, W, 3] (standard MediaPipe) and NCHW [1, 3, H, W].
            val isNchw = inputShape.size == 4 && inputShape[1] == 3 && inputShape[3] != 3
            val inH = if (isNchw) inputShape[2] else inputShape.getOrElse(1) { 256 }
            val inW = if (isNchw) inputShape[3] else inputShape.getOrElse(2) { 256 }

            resized = if (bitmap.width == inW && bitmap.height == inH) {
                bitmap
            } else {
                Bitmap.createScaledBitmap(bitmap, inW, inH, true)
            }

            val pixels = IntArray(inW * inH)
            resized.getPixels(pixels, 0, inW, 0, 0, inW, inH)

            val inputBuffer = ByteBuffer.allocateDirect(4 * 3 * inW * inH).apply {
                order(ByteOrder.nativeOrder())
            }
            if (isNchw) {
                val plane = inW * inH
                for (i in 0 until plane) {
                    inputBuffer.putFloat(((pixels[i] shr 16) and 0xFF) / 255f)
                }
                for (i in 0 until plane) {
                    inputBuffer.putFloat(((pixels[i] shr 8) and 0xFF) / 255f)
                }
                for (i in 0 until plane) {
                    inputBuffer.putFloat((pixels[i] and 0xFF) / 255f)
                }
            } else {
                for (pixel in pixels) {
                    inputBuffer.putFloat(((pixel shr 16) and 0xFF) / 255f)
                    inputBuffer.putFloat(((pixel shr 8) and 0xFF) / 255f)
                    inputBuffer.putFloat((pixel and 0xFF) / 255f)
                }
            }
            inputBuffer.rewind()

            val outputShape = interpreter.getOutputTensor(0).shape()
            val outputTotal = outputShape.fold(1) { acc, dim -> acc * dim }
            val outputBuffer = ByteBuffer.allocateDirect(4 * outputTotal).apply {
                order(ByteOrder.nativeOrder())
            }

            interpreter.run(inputBuffer, outputBuffer)
            outputBuffer.rewind()
            val rawOut = FloatArray(outputTotal)
            outputBuffer.asFloatBuffer().get(rawOut)

            val (outH, outW, mask) = extractForegroundMask(rawOut, outputShape)
            Result.success(applyForegroundMask(bitmap, mask, outW, outH, transparent))
        } catch (ce: CancellationException) {
            throw ce
        } catch (e: Exception) {
            Result.failure(
                IllegalStateException(e.message ?: "TFLite background removal failed.", e),
            )
        } finally {
            if (resized != null && resized !== bitmap) {
                resized.recycle()
            }
            runCatching { interpreter?.close() }
        }
    }

    // -------------------------------------------------------------------------
    // Unified Entrypoint
    // -------------------------------------------------------------------------

    suspend fun removeBackground(
        context: Context,
        bitmap: Bitmap,
        engine: ScanBgModel,
        transparent: Boolean = false,
    ): Result<Bitmap> = when (engine) {
        ScanBgModel.PLAY_SERVICES -> removeBackgroundPlayServices(bitmap, transparent)
        ScanBgModel.TFLITE -> removeBackgroundTflite(context, bitmap, transparent)
    }

    private fun extractForegroundMask(
        raw: FloatArray,
        shape: IntArray,
    ): Triple<Int, Int, FloatArray> {
        return when (shape.size) {
            3 -> {
                val h = shape[1]
                val w = shape[2]
                val mask = FloatArray(h * w) { i -> normalizeProb(raw[i]) }
                Triple(h, w, mask)
            }
            4 -> {
                val channelsFirst = (shape[1] == 1 || shape[1] == 2) && shape[3] > 2
                if (channelsFirst) {
                    val c = shape[1]
                    val h = shape[2]
                    val w = shape[3]
                    val plane = h * w
                    val mask = if (c == 1) {
                        FloatArray(plane) { i -> normalizeProb(raw[i]) }
                    } else {
                        FloatArray(plane) { i -> softmaxForeground(raw[i], raw[plane + i]) }
                    }
                    Triple(h, w, mask)
                } else {
                    val h = shape[1]
                    val w = shape[2]
                    val c = shape[3]
                    val plane = h * w
                    val mask = if (c == 1) {
                        FloatArray(plane) { i -> normalizeProb(raw[i]) }
                    } else {
                        FloatArray(plane) { i ->
                            val base = i * c
                            softmaxForeground(raw[base], raw[base + 1])
                        }
                    }
                    Triple(h, w, mask)
                }
            }
            else -> error("Unsupported TFLite segmentation output shape: ${shape.contentToString()}")
        }
    }

    private fun normalizeProb(v: Float): Float =
        if (v in 0f..1f) v else (1f / (1f + exp(-v)))

    private fun softmaxForeground(bg: Float, fg: Float): Float {
        if (bg in 0f..1f && fg in 0f..1f && (bg + fg) in 0.95f..1.05f) {
            return fg
        }
        val m = maxOf(bg, fg)
        val eBg = exp(bg - m)
        val eFg = exp(fg - m)
        return (eFg / (eBg + eFg)).coerceIn(0f, 1f)
    }

    /**
     * Feathers the confidence mask with a gentle smoothstep curve and composites the subject
     * cleanly onto either a transparent canvas or a dark matte botanical backdrop.
     */
    private fun applyForegroundMask(
        source: Bitmap,
        mask: FloatArray,
        maskW: Int,
        maskH: Int,
        transparent: Boolean,
    ): Bitmap {
        val targetW = source.width
        val targetH = source.height

        val alphaPixels = IntArray(maskW * maskH) { i ->
            val v = mask[i].coerceIn(0f, 1f)
            // Soft feathering between 0.28 and 0.72 removes jagged edges and halo noise.
            val t = ((v - 0.28f) / (0.72f - 0.28f)).coerceIn(0f, 1f)
            val smooth = t * t * (3f - 2f * t)
            val a = (smooth * 255f).toInt().coerceIn(0, 255)
            Color.argb(a, 255, 255, 255)
        }

        val smallMask = Bitmap.createBitmap(alphaPixels, maskW, maskH, Bitmap.Config.ARGB_8888)
        val fullMask = if (maskW == targetW && maskH == targetH) {
            smallMask
        } else {
            Bitmap.createScaledBitmap(smallMask, targetW, targetH, true).also {
                smallMask.recycle()
            }
        }

        val output = Bitmap.createBitmap(targetW, targetH, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(output)
        if (!transparent) {
            canvas.drawColor(MATTE_DARK_COLOR)
        }

        val layer = canvas.saveLayer(0f, 0f, targetW.toFloat(), targetH.toFloat(), null)
        canvas.drawBitmap(source, 0f, 0f, null)
        val maskPaint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG).apply {
            xfermode = PorterDuffXfermode(PorterDuff.Mode.DST_IN)
        }
        canvas.drawBitmap(fullMask, 0f, 0f, maskPaint)
        canvas.restoreToCount(layer)
        fullMask.recycle()
        return output
    }
}
