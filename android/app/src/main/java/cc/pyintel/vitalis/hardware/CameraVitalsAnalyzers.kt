package cc.pyintel.vitalis.hardware

import androidx.annotation.OptIn
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageProxy
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.Pose
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.PoseLandmark
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import kotlin.math.abs

data class RgbMean(val red: Double, val green: Double, val blue: Double)

object CameraVitalsAnalyzers {
    private const val SAMPLE_STEP = 4

    fun extractCenterRgbFromYuv(imageProxy: ImageProxy): RgbMean {
        val planes = imageProxy.planes
        if (planes.size < 3 || imageProxy.width <= 0 || imageProxy.height <= 0) {
            return RgbMean(0.0, 0.0, 0.0)
        }

        val yPlane = planes[0]
        val uPlane = planes[1]
        val vPlane = planes[2]
        val yBuf = yPlane.buffer
        val uBuf = uPlane.buffer
        val vBuf = vPlane.buffer

        val width = imageProxy.width
        val height = imageProxy.height
        val rotation = imageProxy.imageInfo.rotationDegrees

        val uprightW = if (rotation == 90 || rotation == 270) height else width
        val uprightH = if (rotation == 90 || rotation == 270) width else height

        val left = (uprightW * 0.30f).toInt().coerceIn(0, uprightW - 1)
        val right = (uprightW * 0.70f).toInt().coerceIn(left + 1, uprightW)
        val top = (uprightH * 0.30f).toInt().coerceIn(0, uprightH - 1)
        val bottom = (uprightH * 0.70f).toInt().coerceIn(top + 1, uprightH)

        var rSum = 0.0
        var gSum = 0.0
        var bSum = 0.0
        var count = 0

        val invUprightW = 1f / uprightW.coerceAtLeast(1)
        val invUprightH = 1f / uprightH.coerceAtLeast(1)

        var uy = top
        while (uy < bottom) {
            val ny = (uy + 0.5f) * invUprightH
            var ux = left
            while (ux < right) {
                val nx = (ux + 0.5f) * invUprightW
                val (px, py) = mapNormalizedToBuffer(nx, ny, width, height, rotation)

                val yIdx = py * yPlane.rowStride + px * yPlane.pixelStride
                val uvX = px shr 1
                val uvY = py shr 1
                val uIdx = uvY * uPlane.rowStride + uvX * uPlane.pixelStride
                val vIdx = uvY * vPlane.rowStride + uvX * vPlane.pixelStride

                if (
                    yIdx in 0 until yBuf.limit() &&
                    uIdx in 0 until uBuf.limit() &&
                    vIdx in 0 until vBuf.limit()
                ) {
                    val y = (yBuf.get(yIdx).toInt() and 0xFF).toDouble()
                    val u = (uBuf.get(uIdx).toInt() and 0xFF).toDouble()
                    val v = (vBuf.get(vIdx).toInt() and 0xFF).toDouble()

                    val c = y - 16.0
                    val d = u - 128.0
                    val e = v - 128.0

                    rSum += (1.164 * c + 1.596 * e).coerceIn(0.0, 255.0)
                    gSum += (1.164 * c - 0.392 * d - 0.813 * e).coerceIn(0.0, 255.0)
                    bSum += (1.164 * c + 2.017 * d).coerceIn(0.0, 255.0)
                    count++
                }
                ux += SAMPLE_STEP
            }
            uy += SAMPLE_STEP
        }

        if (count == 0) return RgbMean(0.0, 0.0, 0.0)
        return RgbMean(rSum / count, gSum / count, bSum / count)
    }

    fun extractChestVerticalCentroidFromYuv(
        imageProxy: ImageProxy,
        normLeft: Float,
        normTop: Float,
        normRight: Float,
        normBottom: Float,
    ): Double {
        val planes = imageProxy.planes
        if (planes.isEmpty() || imageProxy.width <= 0 || imageProxy.height <= 0) {
            return ((normTop + normBottom) * 0.5).coerceIn(0.0, 1.0)
        }

        val yPlane = planes[0]
        val yBuf = yPlane.buffer
        val width = imageProxy.width
        val height = imageProxy.height
        val rotation = imageProxy.imageInfo.rotationDegrees

        val uprightW = if (rotation == 90 || rotation == 270) height else width
        val uprightH = if (rotation == 90 || rotation == 270) width else height

        val clampedLeft = normLeft.coerceIn(0f, 1f)
        val clampedRight = normRight.coerceIn(clampedLeft, 1f)
        val clampedTop = normTop.coerceIn(0f, 1f)
        val clampedBottom = normBottom.coerceIn(clampedTop, 1f)

        val fallback = ((clampedTop + clampedBottom) * 0.5).coerceIn(0.0, 1.0)

        val left = (uprightW * clampedLeft).toInt().coerceIn(0, uprightW - 1)
        val right = (uprightW * clampedRight).toInt().coerceIn(left + 1, uprightW)
        val top = (uprightH * clampedTop).toInt().coerceIn(0, uprightH - 1)
        val bottom = (uprightH * clampedBottom).toInt().coerceIn(top + 1, uprightH)

        val invUprightW = 1f / uprightW.coerceAtLeast(1)
        val invUprightH = 1f / uprightH.coerceAtLeast(1)

        var weightedYSum = 0.0
        var weightSum = 0.0

        var uy = top
        while (uy < bottom) {
            val ny = (uy + 0.5f) * invUprightH
            var ux = left
            while (ux < right) {
                val nx = (ux + 0.5f) * invUprightW
                val (px, py) = mapNormalizedToBuffer(nx, ny, width, height, rotation)
                val yIdx = py * yPlane.rowStride + px * yPlane.pixelStride
                if (yIdx in 0 until yBuf.limit()) {
                    val y = (yBuf.get(yIdx).toInt() and 0xFF).toDouble()
                    weightedYSum += y * ny
                    weightSum += y
                }
                ux += SAMPLE_STEP
            }
            uy += SAMPLE_STEP
        }

        return if (weightSum > 1e-6) {
            weightedYSum / weightSum
        } else {
            fallback
        }
    }

    private fun mapNormalizedToBuffer(
        nx: Float,
        ny: Float,
        width: Int,
        height: Int,
        rotationDegrees: Int,
    ): Pair<Int, Int> {
        val (u, v) = when (((rotationDegrees % 360) + 360) % 360) {
            90 -> ny to (1f - nx)
            180 -> (1f - nx) to (1f - ny)
            270 -> (1f - ny) to nx
            else -> nx to ny
        }
        val px = (u * width).toInt().coerceIn(0, (width - 1).coerceAtLeast(0))
        val py = (v * height).toInt().coerceIn(0, (height - 1).coerceAtLeast(0))
        return px to py
    }
}

data class ChestFrameSample(
    val personDetected: Boolean,
    val chestSignal: Double,
    val roiLeft: Float,
    val roiTop: Float,
    val roiRight: Float,
    val roiBottom: Float,
)

class ChestMotionAnalyzer {
    private val streamDetector = PoseDetection.getClient(
        PoseDetectorOptions.Builder()
            .setDetectorMode(PoseDetectorOptions.STREAM_MODE)
            .build(),
    )

    private var smoothedLeft: Float? = null
    private var smoothedTop: Float? = null
    private var smoothedRight: Float? = null
    private var smoothedBottom: Float? = null

    fun reset() {
        smoothedLeft = null
        smoothedTop = null
        smoothedRight = null
        smoothedBottom = null
    }

    @OptIn(ExperimentalGetImage::class)
    fun analyzeFrame(imageProxy: ImageProxy, onSample: (ChestFrameSample) -> Unit) {
        val mediaImage = imageProxy.image
        if (mediaImage == null) {
            imageProxy.close()
            return
        }

        val rotation = imageProxy.imageInfo.rotationDegrees
        val imgW = (if (rotation == 90 || rotation == 270) mediaImage.height else mediaImage.width)
            .toFloat()
            .coerceAtLeast(1f)
        val imgH = (if (rotation == 90 || rotation == 270) mediaImage.width else mediaImage.height)
            .toFloat()
            .coerceAtLeast(1f)

        val input = InputImage.fromMediaImage(mediaImage, rotation)
        streamDetector.process(input)
            .addOnSuccessListener { pose ->
                val sample = evaluateChestSample(pose, imageProxy, imgW, imgH)
                onSample(sample)
            }
            .addOnFailureListener {
                onSample(missingSample())
            }
            .addOnCompleteListener {
                imageProxy.close()
            }
    }

    private fun evaluateChestSample(
        pose: Pose,
        imageProxy: ImageProxy,
        imgW: Float,
        imgH: Float,
    ): ChestFrameSample {
        val lShoulder = pose.getPoseLandmark(PoseLandmark.LEFT_SHOULDER)
        val rShoulder = pose.getPoseLandmark(PoseLandmark.RIGHT_SHOULDER)
        if (
            lShoulder == null || rShoulder == null ||
            lShoulder.inFrameLikelihood < 0.35f ||
            rShoulder.inFrameLikelihood < 0.35f
        ) {
            return missingSample()
        }

        val centerX = ((lShoulder.position.x + rShoulder.position.x) * 0.5f / imgW)
            .coerceIn(0.1f, 0.9f)
        val shoulderY = ((lShoulder.position.y + rShoulder.position.y) * 0.5f / imgH)
            .coerceIn(0.05f, 0.85f)
        val shoulderSpanNorm = (abs(lShoulder.position.x - rShoulder.position.x) / imgW)
            .coerceAtLeast(0.12f)

        val lHip = pose.getPoseLandmark(PoseLandmark.LEFT_HIP)
        val rHip = pose.getPoseLandmark(PoseLandmark.RIGHT_HIP)
        val torsoHeight = if (
            lHip != null && rHip != null &&
            lHip.inFrameLikelihood > 0.3f &&
            rHip.inFrameLikelihood > 0.3f
        ) {
            val hipY = (lHip.position.y + rHip.position.y) * 0.5f / imgH
            (hipY - shoulderY).coerceIn(0.15f, 0.65f)
        } else {
            (shoulderSpanNorm * (imgW / imgH) * 1.45f).coerceIn(0.18f, 0.55f)
        }

        val halfW = (shoulderSpanNorm * 0.42f).coerceIn(0.07f, 0.40f)
        val rawLeft = (centerX - halfW).coerceIn(0.02f, 0.90f)
        val rawRight = (centerX + halfW).coerceIn(rawLeft + 0.08f, 0.98f)
        val rawTop = (shoulderY + torsoHeight * 0.04f).coerceIn(0.02f, 0.86f)
        val rawBottom = (shoulderY + torsoHeight * 0.48f).coerceIn(rawTop + 0.08f, 0.98f)

        // Heavy exponential smoothing tracks posture drift without erasing breathing motion.
        val alpha = 0.08f
        val left = smoothedLeft?.let { it + alpha * (rawLeft - it) } ?: rawLeft
        val top = smoothedTop?.let { it + alpha * (rawTop - it) } ?: rawTop
        val right = smoothedRight?.let { it + alpha * (rawRight - it) } ?: rawRight
        val bottom = smoothedBottom?.let { it + alpha * (rawBottom - it) } ?: rawBottom

        smoothedLeft = left
        smoothedTop = top
        smoothedRight = right
        smoothedBottom = bottom

        val chestSignal = CameraVitalsAnalyzers.extractChestVerticalCentroidFromYuv(
            imageProxy = imageProxy,
            normLeft = left,
            normTop = top,
            normRight = right,
            normBottom = bottom,
        )

        return ChestFrameSample(
            personDetected = true,
            chestSignal = chestSignal,
            roiLeft = left,
            roiTop = top,
            roiRight = right,
            roiBottom = bottom,
        )
    }

    private fun missingSample(): ChestFrameSample = ChestFrameSample(
        personDetected = false,
        chestSignal = 0.0,
        roiLeft = smoothedLeft ?: 0.3f,
        roiTop = smoothedTop ?: 0.3f,
        roiRight = smoothedRight ?: 0.7f,
        roiBottom = smoothedBottom ?: 0.6f,
    )

    fun close() {
        streamDetector.close()
    }
}
