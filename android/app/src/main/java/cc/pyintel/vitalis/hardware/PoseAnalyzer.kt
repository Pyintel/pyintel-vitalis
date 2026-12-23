package cc.pyintel.vitalis.hardware

import android.graphics.Bitmap
import androidx.annotation.OptIn
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageProxy
import cc.pyintel.vitalis.domain.ScanAngle
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.pose.Pose
import com.google.mlkit.vision.pose.PoseDetection
import com.google.mlkit.vision.pose.PoseLandmark
import com.google.mlkit.vision.pose.defaults.PoseDetectorOptions
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.math.abs
import kotlin.math.max

data class LivePoseStatus(
    val detected: Boolean = false,
    val fullBodyInFrame: Boolean = false,
    val centered: Boolean = false,
    val armsInAPose: Boolean = false,
    val ready: Boolean = false,
    val message: String = "Step into frame",
)

data class CaliperSpan(val y: Float, val xLeft: Float, val xRight: Float)

data class PhotoCaliperPreset(
    val headY: Float,
    val ankleY: Float,
    val chest: CaliperSpan,
    val waist: CaliperSpan,
    val hips: CaliperSpan,
)

class PoseAnalyzer {
    private val streamDetector = PoseDetection.getClient(
        PoseDetectorOptions.Builder()
            .setDetectorMode(PoseDetectorOptions.STREAM_MODE)
            .build(),
    )

    private val singleDetector = PoseDetection.getClient(
        PoseDetectorOptions.Builder()
            .setDetectorMode(PoseDetectorOptions.SINGLE_IMAGE_MODE)
            .build(),
    )

    @OptIn(ExperimentalGetImage::class)
    fun analyzeLiveFrame(imageProxy: ImageProxy, onResult: (LivePoseStatus) -> Unit) {
        val mediaImage = imageProxy.image
        if (mediaImage == null) {
            imageProxy.close()
            return
        }
        val rotation = imageProxy.imageInfo.rotationDegrees
        val imgW = if (rotation == 90 || rotation == 270) mediaImage.height.toFloat() else mediaImage.width.toFloat()
        val imgH = if (rotation == 90 || rotation == 270) mediaImage.width.toFloat() else mediaImage.height.toFloat()

        val input = InputImage.fromMediaImage(mediaImage, rotation)
        streamDetector.process(input)
            .addOnSuccessListener { pose ->
                onResult(evaluatePose(pose, imgW.coerceAtLeast(1f), imgH.coerceAtLeast(1f)))
            }
            .addOnFailureListener {
                onResult(LivePoseStatus(message = "Pose tracker warming up"))
            }
            .addOnCompleteListener {
                imageProxy.close()
            }
    }

    private fun evaluatePose(pose: Pose, width: Float, height: Float): LivePoseStatus {
        val nose = pose.getPoseLandmark(PoseLandmark.NOSE)
        val lShoulder = pose.getPoseLandmark(PoseLandmark.LEFT_SHOULDER)
        val rShoulder = pose.getPoseLandmark(PoseLandmark.RIGHT_SHOULDER)
        val lWrist = pose.getPoseLandmark(PoseLandmark.LEFT_WRIST)
        val rWrist = pose.getPoseLandmark(PoseLandmark.RIGHT_WRIST)
        val lHip = pose.getPoseLandmark(PoseLandmark.LEFT_HIP)
        val rHip = pose.getPoseLandmark(PoseLandmark.RIGHT_HIP)
        val lAnkle = pose.getPoseLandmark(PoseLandmark.LEFT_ANKLE)
        val rAnkle = pose.getPoseLandmark(PoseLandmark.RIGHT_ANKLE)

        if (nose == null || lShoulder == null || rShoulder == null || lHip == null || rHip == null) {
            return LivePoseStatus(message = "Step back until full body is visible")
        }

        val fullBody = lAnkle != null && rAnkle != null &&
            (nose.position.y / height) > 0.03f &&
            (max(lAnkle.position.y, rAnkle.position.y) / height) < 0.97f &&
            lAnkle.inFrameLikelihood > 0.4f &&
            rAnkle.inFrameLikelihood > 0.4f

        val midX = ((lShoulder.position.x + rShoulder.position.x + lHip.position.x + rHip.position.x) / 4f) / width
        val centered = midX in 0.34f..0.66f

        val shoulderSpan = abs(lShoulder.position.x - rShoulder.position.x)
        val wristSpan = if (lWrist != null && rWrist != null) abs(lWrist.position.x - rWrist.position.x) else 0f
        val wristsLow = lWrist != null && rWrist != null &&
            lWrist.position.y > lShoulder.position.y &&
            rWrist.position.y > rShoulder.position.y
        val aPose = wristsLow && wristSpan > shoulderSpan * 1.15f

        val ready = fullBody && centered && aPose
        val msg = when {
            !fullBody -> "Show head to ankles"
            !centered -> "Center on the plumb line"
            !aPose -> "Hold arms slightly out (A-pose)"
            else -> "Ready — hold steady"
        }

        return LivePoseStatus(
            detected = true,
            fullBodyInFrame = fullBody,
            centered = centered,
            armsInAPose = aPose,
            ready = ready,
            message = msg,
        )
    }

    suspend fun detectPhotoCalipers(bitmap: Bitmap, angle: ScanAngle): PhotoCaliperPreset? =
        suspendCancellableCoroutine { cont ->
            val input = InputImage.fromBitmap(bitmap, 0)
            singleDetector.process(input)
                .addOnSuccessListener { pose ->
                    val nose = pose.getPoseLandmark(PoseLandmark.NOSE)
                    val lShoulder = pose.getPoseLandmark(PoseLandmark.LEFT_SHOULDER)
                    val rShoulder = pose.getPoseLandmark(PoseLandmark.RIGHT_SHOULDER)
                    val lHip = pose.getPoseLandmark(PoseLandmark.LEFT_HIP)
                    val rHip = pose.getPoseLandmark(PoseLandmark.RIGHT_HIP)
                    val lAnkle = pose.getPoseLandmark(PoseLandmark.LEFT_ANKLE)
                    val rAnkle = pose.getPoseLandmark(PoseLandmark.RIGHT_ANKLE)

                    if (nose == null || lShoulder == null || rShoulder == null || lHip == null || rHip == null || lAnkle == null || rAnkle == null) {
                        cont.resume(null)
                        return@addOnSuccessListener
                    }

                    val w = bitmap.width.toFloat().coerceAtLeast(1f)
                    val h = bitmap.height.toFloat().coerceAtLeast(1f)
                    val clamp = { v: Float -> v.coerceIn(0.03f, 0.97f) }

                    val shoulderY = (lShoulder.position.y + rShoulder.position.y) / (2f * h)
                    val hipY = (lHip.position.y + rHip.position.y) / (2f * h)
                    val ankleY = clamp(max(lAnkle.position.y, rAnkle.position.y) / h)
                    val noseY = nose.position.y / h
                    val headY = clamp(noseY - max(0.05f, shoulderY - noseY) * 0.55f)

                    val chestY = clamp(shoulderY + (hipY - shoulderY) * 0.24f)
                    val waistY = clamp(shoulderY + (hipY - shoulderY) * 0.68f)
                    val hipsY = clamp(hipY + (ankleY - hipY) * 0.08f)

                    val centerX = clamp(
                        ((lShoulder.position.x + rShoulder.position.x + lHip.position.x + rHip.position.x) / 4f) / w,
                    )
                    val bodyH = max(0.25f, ankleY - headY)
                    val shW = abs(lShoulder.position.x - rShoulder.position.x) / w
                    val hipW = abs(lHip.position.x - rHip.position.x) / w

                    fun span(plane: String, y: Float): CaliperSpan {
                        val half = if (angle == ScanAngle.SIDE) {
                            when (plane) {
                                "chest" -> bodyH * 0.095f
                                "waist" -> bodyH * 0.09f
                                else -> bodyH * 0.10f
                            }.coerceIn(0.05f, 0.24f)
                        } else {
                            when (plane) {
                                "chest" -> shW * 0.48f
                                "waist" -> max(hipW, shW * 0.72f) * 0.48f
                                else -> hipW * 0.62f
                            }.coerceIn(0.07f, 0.28f)
                        }
                        return CaliperSpan(y, clamp(centerX - half), clamp(centerX + half))
                    }

                    cont.resume(
                        PhotoCaliperPreset(
                            headY = headY,
                            ankleY = ankleY,
                            chest = span("chest", chestY),
                            waist = span("waist", waistY),
                            hips = span("hips", hipsY),
                        ),
                    )
                }
                .addOnFailureListener {
                    cont.resume(null)
                }
        }

    fun close() {
        streamDetector.close()
        singleDetector.close()
    }
}
