package cc.pyintel.vitalis.ui.components

import android.Manifest
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Air
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Save
import androidx.compose.material.icons.rounded.Stop
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import cc.pyintel.vitalis.domain.PpgSignalProcessor
import cc.pyintel.vitalis.domain.PpgSnapshot
import cc.pyintel.vitalis.domain.RespirationSignalProcessor
import cc.pyintel.vitalis.domain.RespirationSnapshot
import cc.pyintel.vitalis.hardware.CameraVitalsAnalyzers
import cc.pyintel.vitalis.hardware.ChestFrameSample
import cc.pyintel.vitalis.hardware.ChestMotionAnalyzer
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.theme.VitalisMono
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import kotlin.math.round

private const val PULSE_DURATION_SEC = 25
private const val BREATHING_DURATION_SEC = 30

@Composable
fun CameraPulseTool(
    viewModel: VitalisViewModel,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    val activeSessionToken = remember { AtomicInteger(0) }

    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        hasCameraPermission = granted
    }

    var isMeasuring by remember { mutableStateOf(false) }
    var sessionId by remember { mutableIntStateOf(0) }
    var snapshot by remember { mutableStateOf(PpgSnapshot()) }
    var hasSaved by remember { mutableStateOf(false) }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var showHowItWorks by remember { mutableStateOf(false) }
    var previewViewRef by remember { mutableStateOf<PreviewView?>(null) }

    KeepScreenAwake(enabled = isMeasuring)

    // Bind rear camera + torch + YUV image analysis only while actively measuring.
    DisposableEffect(isMeasuring, sessionId, hasCameraPermission, lifecycleOwner, previewViewRef) {
        val previewView = previewViewRef
        if (!isMeasuring || !hasCameraPermission || previewView == null) {
            return@DisposableEffect onDispose { }
        }
        val token = activeSessionToken.incrementAndGet()
        val processor = PpgSignalProcessor(targetDurationMs = PULSE_DURATION_SEC * 1_000L)
        processor.reset()
        val executor = Executors.newSingleThreadExecutor()
        val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
        var cameraProvider: ProcessCameraProvider? = null
        var boundCamera: Camera? = null
        var disposed = false

        cameraProviderFuture.addListener({
            if (disposed || activeSessionToken.get() != token) return@addListener
            runCatching {
                val provider = cameraProviderFuture.get()
                cameraProvider = provider
                provider.unbindAll()

                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }

                val analysis = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
                    .build()
                analysis.setAnalyzer(executor) { imageProxy ->
                    try {
                        if (disposed || activeSessionToken.get() != token) return@setAnalyzer
                        val rgb = CameraVitalsAnalyzers.extractCenterRgbFromYuv(imageProxy)
                        val snap = processor.addSample(
                            timestampMs = SystemClock.elapsedRealtime(),
                            redMean = rgb.red,
                            greenMean = rgb.green,
                            blueMean = rgb.blue,
                        )
                        mainHandler.post {
                            if (!disposed && activeSessionToken.get() == token) {
                                snapshot = snap
                                if (snap.isComplete) {
                                    isMeasuring = false
                                }
                            }
                        }
                    } finally {
                        imageProxy.close()
                    }
                }

                val camera = provider.bindToLifecycle(
                    lifecycleOwner,
                    CameraSelector.DEFAULT_BACK_CAMERA,
                    preview,
                    analysis,
                )
                boundCamera = camera
                if (camera.cameraInfo.hasFlashUnit()) {
                    runCatching { camera.cameraControl.enableTorch(true) }
                }
                cameraError = null
            }.onFailure { err ->
                mainHandler.post {
                    if (!disposed && activeSessionToken.get() == token) {
                        cameraError = err.message ?: "Unable to start rear camera"
                        isMeasuring = false
                    }
                }
            }
        }, ContextCompat.getMainExecutor(context))

        onDispose {
            disposed = true
            activeSessionToken.incrementAndGet()
            runCatching { boundCamera?.cameraControl?.enableTorch(false) }
            runCatching { cameraProvider?.unbindAll() }
            runCatching { executor.shutdown() }
        }
    }

    val qualityBadge = when {
        snapshot.isComplete -> QualityPillState("Complete", MaterialTheme.colorScheme.primary)
        !isMeasuring && snapshot.bpm != null -> QualityPillState("Stopped", MaterialTheme.colorScheme.onSurfaceVariant)
        !isMeasuring -> QualityPillState("Ready", MaterialTheme.colorScheme.onSurfaceVariant)
        !snapshot.fingerDetected -> QualityPillState("No finger", MaterialTheme.colorScheme.tertiary)
        snapshot.signalQuality >= 0.7f -> QualityPillState("Good signal", MaterialTheme.colorScheme.primary)
        snapshot.signalQuality >= 0.35f -> QualityPillState("Fair signal", Color(0xFFF59E0B))
        else -> QualityPillState("Stabilizing", Color(0xFFF59E0B))
    }

    val pulseTransition = rememberInfiniteTransition(label = "ppgPulse")
    val pulsePhase by pulseTransition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "ppgPulsePhase",
    )
    val animatedProgress by animateFloatAsState(
        targetValue = snapshot.progress.coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 220),
        label = "ppgProgress",
    )

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (!hasCameraPermission) {
            CameraPermissionCard(
                title = "Camera access needed",
                description = "Vitalis uses the rear camera and flash locally to read subtle fingertip pulse waves. Frames are never saved or uploaded.",
                onRequestPermission = { permissionLauncher.launch(Manifest.permission.CAMERA) },
            )
            VitalisInfoLink(
                text = "How it works",
                onClick = { showHowItWorks = true },
            )
        } else {
            // Top quality pill + info link
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                QualityPill(
                    label = qualityBadge.label,
                    dotColor = qualityBadge.color,
                    showTorch = isMeasuring,
                )
                VitalisInfoLink(
                    text = "How it works",
                    onClick = { showHowItWorks = true },
                )
            }

            // Hero readout + circular camera preview indicator
            VitalisGroupedCard {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 20.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    val ringColor = when {
                        snapshot.isComplete -> MaterialTheme.colorScheme.primary
                        isMeasuring && snapshot.fingerDetected ->
                            MaterialTheme.colorScheme.primary.copy(alpha = 0.55f + 0.4f * pulsePhase)
                        isMeasuring ->
                            MaterialTheme.colorScheme.tertiary.copy(alpha = 0.45f + 0.35f * pulsePhase)
                        else -> MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)
                    }

                    Box(
                        modifier = Modifier
                            .size(132.dp)
                            .clip(CircleShape)
                            .background(Color(0xFF0A120C))
                            .border(width = if (isMeasuring) 3.dp else 1.5.dp, color = ringColor, shape = CircleShape),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (isMeasuring) {
                            AndroidView(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .clip(CircleShape),
                                factory = { ctx ->
                                    PreviewView(ctx).apply {
                                        scaleType = PreviewView.ScaleType.FILL_CENTER
                                    }.also { previewViewRef = it }
                                },
                                onRelease = {
                                    previewViewRef = null
                                },
                            )
                            Box(
                                modifier = Modifier
                                    .fillMaxSize()
                                    .background(
                                        if (snapshot.fingerDetected) {
                                            Color(0x5522080A)
                                        } else {
                                            Color(0x660B100C)
                                        },
                                    ),
                            )
                        }
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(
                                imageVector = if (snapshot.isComplete) Icons.Rounded.CheckCircle else Icons.Rounded.Favorite,
                                contentDescription = null,
                                tint = when {
                                    snapshot.isComplete -> MaterialTheme.colorScheme.primary
                                    isMeasuring && snapshot.fingerDetected -> Color(0xFFFF6B81)
                                    else -> MaterialTheme.colorScheme.primary.copy(alpha = 0.8f)
                                },
                                modifier = Modifier.size(if (isMeasuring) 28.dp else 36.dp),
                            )
                            Text(
                                text = when {
                                    snapshot.isComplete -> "DONE"
                                    isMeasuring && snapshot.fingerDetected -> "LOCKED"
                                    isMeasuring -> "COVER LENS"
                                    else -> "PPG SENSOR"
                                },
                                fontFamily = VitalisMono,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = Color.White.copy(alpha = 0.9f),
                            )
                        }
                    }

                    // Primary BPM & HRV metrics
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceEvenly,
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        MetricReadout(
                            label = "PULSE",
                            value = snapshot.bpm?.toString() ?: "--",
                            unit = "BPM",
                            primary = true,
                        )
                        Box(
                            modifier = Modifier
                                .width(1.dp)
                                .height(42.dp)
                                .background(MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.3f)),
                        )
                        MetricReadout(
                            label = "HRV · RMSSD",
                            value = snapshot.hrvRmssdMs?.toString() ?: "--",
                            unit = "ms",
                            primary = false,
                        )
                    }

                    // Signal quality bar + 25s progress bar
                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        LinearProgressIndicator(
                            progress = { animatedProgress },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(50)),
                            color = MaterialTheme.colorScheme.primary,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = if (snapshot.isComplete) {
                                    "Complete · ${PULSE_DURATION_SEC}s captured"
                                } else {
                                    "${(animatedProgress * PULSE_DURATION_SEC).toInt()}s / ${PULSE_DURATION_SEC}s"
                                },
                                fontFamily = VitalisMono,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                text = "Quality ${(snapshot.signalQuality * 100f).toInt()}%",
                                fontFamily = VitalisMono,
                                fontSize = 11.sp,
                                color = if (snapshot.signalQuality >= 0.65f) {
                                    MaterialTheme.colorScheme.primary
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                            )
                        }
                    }

                    Text(
                        text = cameraError ?: snapshot.statusMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (cameraError != null) {
                            MaterialTheme.colorScheme.error
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        textAlign = TextAlign.Center,
                    )
                }
            }

            // Live PPG waveform canvas
            VitalisWaveformCard(
                title = "PPG WAVEFORM",
                samples = snapshot.waveform,
                emptyMessage = if (isMeasuring) {
                    "Cover the rear camera and flash gently with your fingertip"
                } else {
                    "Tap Start to capture your live pulse wave"
                },
            )

            // Action buttons
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (isMeasuring) {
                    OutlinedButton(
                        onClick = { isMeasuring = false },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Rounded.Stop, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Stop")
                    }
                } else {
                    val hasPriorResult = snapshot.bpm != null || snapshot.progress > 0f
                    Button(
                        onClick = {
                            cameraError = null
                            hasSaved = false
                            snapshot = PpgSnapshot()
                            sessionId += 1
                            isMeasuring = true
                        },
                        shape = RoundedCornerShape(50),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                        ),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            if (hasPriorResult) Icons.Rounded.Refresh else Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(if (hasPriorResult) "Retake" else "Start")
                    }
                }

                val canSave = !isMeasuring && snapshot.bpm != null && !hasSaved
                Button(
                    enabled = canSave,
                    onClick = {
                        val bpm = snapshot.bpm ?: return@Button
                        viewModel.logCameraPulse(bpm = bpm, hrvMs = snapshot.hrvRmssdMs)
                        hasSaved = true
                    },
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (hasSaved) {
                            MaterialTheme.colorScheme.secondaryContainer
                        } else {
                            MaterialTheme.colorScheme.primaryContainer
                        },
                        contentColor = if (hasSaved) {
                            MaterialTheme.colorScheme.onSecondaryContainer
                        } else {
                            MaterialTheme.colorScheme.onPrimaryContainer
                        },
                    ),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(
                        if (hasSaved) Icons.Rounded.CheckCircle else Icons.Rounded.Save,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(if (hasSaved) "Saved" else "Save to Vitalis")
                }
            }

            WellnessDisclaimerBanner()
        }
    }

    if (showHowItWorks) {
        VitalisDetailSheet(
            title = "Camera Pulse & HRV",
            subtitle = "On-device photoplethysmography (PPG)",
            onDismiss = { showHowItWorks = false },
        ) {
            Text(
                "How it works",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                "Your smartphone flash illuminates capillaries inside your fingertip. With each heartbeat, subtle changes in red light absorption are processed locally in real time to estimate resting pulse (BPM) and beat-to-beat variability (RMSSD HRV).",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            VitalisHairlineDivider()
            Text(
                "Tips for an accurate reading",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            VitalisKeyValueRow("Finger pressure", "Light & steady (don't squeeze)")
            VitalisKeyValueRow("Lens coverage", "Cover both rear lens & flash")
            VitalisKeyValueRow("Posture", "Rest hand flat, stay still for 25s")
            VitalisKeyValueRow("Warmth", "Warm fingers give stronger pulse")
            VitalisKeyValueRow("Privacy", "100% on-device · zero frames saved")
            VitalisHairlineDivider()
            Text(
                "Wellness disclaimer: This feature is for general fitness and wellness tracking only. It is not a medical device and is not intended to diagnose, treat, cure, or prevent any medical condition.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
fun CameraBreathingTool(
    viewModel: VitalisViewModel,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val mainHandler = remember { Handler(Looper.getMainLooper()) }
    val activeSessionToken = remember { AtomicInteger(0) }

    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted ->
        hasCameraPermission = granted
    }

    var isMeasuring by remember { mutableStateOf(false) }
    var sessionId by remember { mutableIntStateOf(0) }
    var snapshot by remember { mutableStateOf(RespirationSnapshot()) }
    var latestSample by remember { mutableStateOf<ChestFrameSample?>(null) }
    var hasSaved by remember { mutableStateOf(false) }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var showHowItWorks by remember { mutableStateOf(false) }
    var previewViewRef by remember { mutableStateOf<PreviewView?>(null) }

    KeepScreenAwake(enabled = isMeasuring)

    DisposableEffect(isMeasuring, sessionId, hasCameraPermission, lifecycleOwner, previewViewRef) {
        val previewView = previewViewRef
        if (!isMeasuring || !hasCameraPermission || previewView == null) {
            return@DisposableEffect onDispose { }
        }
        val token = activeSessionToken.incrementAndGet()
        val processor = RespirationSignalProcessor(targetDurationMs = BREATHING_DURATION_SEC * 1_000L)
        processor.reset()
        val analyzer = ChestMotionAnalyzer()
        val executor = Executors.newSingleThreadExecutor()
        val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
        var cameraProvider: ProcessCameraProvider? = null
        var disposed = false

        cameraProviderFuture.addListener({
            if (disposed || activeSessionToken.get() != token) return@addListener
            runCatching {
                val provider = cameraProviderFuture.get()
                cameraProvider = provider
                provider.unbindAll()

                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }

                val analysis = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setOutputImageFormat(ImageAnalysis.OUTPUT_IMAGE_FORMAT_YUV_420_888)
                    .build()
                analysis.setAnalyzer(executor) { imageProxy ->
                    if (disposed || activeSessionToken.get() != token) {
                        imageProxy.close()
                        return@setAnalyzer
                    }
                    try {
                        analyzer.analyzeFrame(imageProxy) { sample ->
                            if (disposed || activeSessionToken.get() != token) return@analyzeFrame
                            val snap = processor.addSample(
                                timestampMs = SystemClock.elapsedRealtime(),
                                chestSignal = sample.chestSignal,
                                personDetected = sample.personDetected,
                            )
                            mainHandler.post {
                                if (!disposed && activeSessionToken.get() == token) {
                                    latestSample = sample
                                    snapshot = snap
                                    if (snap.isComplete) {
                                        isMeasuring = false
                                    }
                                }
                            }
                        }
                    } catch (_: Throwable) {
                        runCatching { imageProxy.close() }
                    }
                }

                provider.bindToLifecycle(
                    lifecycleOwner,
                    CameraSelector.DEFAULT_FRONT_CAMERA,
                    preview,
                    analysis,
                )
                cameraError = null
            }.onFailure { err ->
                mainHandler.post {
                    if (!disposed && activeSessionToken.get() == token) {
                        cameraError = err.message ?: "Unable to start front camera"
                        isMeasuring = false
                    }
                }
            }
        }, ContextCompat.getMainExecutor(context))

        onDispose {
            disposed = true
            activeSessionToken.incrementAndGet()
            runCatching { cameraProvider?.unbindAll() }
            runCatching { executor.shutdown() }
            runCatching { analyzer.close() }
        }
    }

    val qualityBadge = when {
        snapshot.isComplete -> QualityPillState("Complete", MaterialTheme.colorScheme.primary)
        !isMeasuring && snapshot.breathsPerMin != null -> QualityPillState("Stopped", MaterialTheme.colorScheme.onSurfaceVariant)
        !isMeasuring -> QualityPillState("Ready", MaterialTheme.colorScheme.onSurfaceVariant)
        !snapshot.personDetected -> QualityPillState("Align chest", MaterialTheme.colorScheme.tertiary)
        snapshot.signalQuality >= 0.65f -> QualityPillState("Good signal", MaterialTheme.colorScheme.primary)
        snapshot.signalQuality >= 0.3f -> QualityPillState("Fair signal", Color(0xFFF59E0B))
        else -> QualityPillState("Tracking…", Color(0xFFF59E0B))
    }

    val animatedProgress by animateFloatAsState(
        targetValue = snapshot.progress.coerceIn(0f, 1f),
        animationSpec = tween(durationMillis = 220),
        label = "breathingProgress",
    )
    val roundedBpmDisplay = snapshot.breathsPerMin?.let { round(it * 10.0) / 10.0 }
    val primaryColor = MaterialTheme.colorScheme.primary
    val subtleColor = MaterialTheme.colorScheme.outlineVariant

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        if (!hasCameraPermission) {
            CameraPermissionCard(
                title = "Camera access needed",
                description = "Vitalis uses the front camera locally to track subtle upper-chest motion while you breathe. Frames are never saved or uploaded.",
                onRequestPermission = { permissionLauncher.launch(Manifest.permission.CAMERA) },
            )
            VitalisInfoLink(
                text = "How it works",
                onClick = { showHowItWorks = true },
            )
        } else {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                QualityPill(
                    label = qualityBadge.label,
                    dotColor = qualityBadge.color,
                    showTorch = false,
                )
                VitalisInfoLink(
                    text = "How it works",
                    onClick = { showHowItWorks = true },
                )
            }

            // Live front camera preview with chest ROI overlay
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = Color(0xFF0A120C),
                border = BorderStroke(
                    width = 1.dp,
                    color = if (isMeasuring && snapshot.personDetected) {
                        primaryColor.copy(alpha = 0.55f)
                    } else {
                        subtleColor.copy(alpha = 0.3f)
                    },
                ),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(250.dp),
            ) {
                Box(modifier = Modifier.fillMaxSize()) {
                    if (isMeasuring) {
                        AndroidView(
                            modifier = Modifier.fillMaxSize(),
                            factory = { ctx ->
                                PreviewView(ctx).apply {
                                    scaleType = PreviewView.ScaleType.FILL_CENTER
                                }.also { previewViewRef = it }
                            },
                            onRelease = {
                                previewViewRef = null
                            },
                        )

                        // Mirrored Chest ROI overlay for front camera
                        val roi = latestSample
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            val detected = roi?.personDetected == true
                            val rawLeft = roi?.roiLeft?.coerceIn(0f, 1f) ?: 0.25f
                            val rawRight = roi?.roiRight?.coerceIn(0f, 1f) ?: 0.75f
                            val rawTop = roi?.roiTop?.coerceIn(0f, 1f) ?: 0.36f
                            val rawBottom = roi?.roiBottom?.coerceIn(0f, 1f) ?: 0.68f

                            // Mirror X coordinates to match front camera PreviewView mirroring
                            val left = (1f - rawRight) * size.width
                            val right = (1f - rawLeft) * size.width
                            val top = rawTop * size.height
                            val bottom = rawBottom * size.height
                            val boxW = (right - left).coerceAtLeast(24f)
                            val boxH = (bottom - top).coerceAtLeast(24f)

                            val boxColor = if (detected) primaryColor else Color.White.copy(alpha = 0.55f)
                            val dash = PathEffect.dashPathEffect(floatArrayOf(12f, 8f), 0f)
                            drawRoundRect(
                                color = boxColor.copy(alpha = if (detected) 0.10f else 0.04f),
                                topLeft = Offset(left, top),
                                size = Size(boxW, boxH),
                                cornerRadius = CornerRadius(14.dp.toPx(), 14.dp.toPx()),
                            )
                            drawRoundRect(
                                color = boxColor.copy(alpha = if (detected) 0.85f else 0.55f),
                                topLeft = Offset(left, top),
                                size = Size(boxW, boxH),
                                cornerRadius = CornerRadius(14.dp.toPx(), 14.dp.toPx()),
                                style = Stroke(width = 2.dp.toPx(), pathEffect = if (detected) null else dash),
                            )
                        }

                        Surface(
                            shape = RoundedCornerShape(50),
                            color = Color.Black.copy(alpha = 0.58f),
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .padding(12.dp),
                        ) {
                            Text(
                                text = if (snapshot.personDetected) "CHEST ROI LOCKED" else "POSITION UPPER BODY",
                                fontFamily = VitalisMono,
                                fontSize = 10.sp,
                                fontWeight = FontWeight.Bold,
                                color = if (snapshot.personDetected) primaryColor else Color.White,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    } else {
                        Column(
                            modifier = Modifier
                                .fillMaxSize()
                                .padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.Center,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(56.dp)
                                    .clip(CircleShape)
                                    .background(primaryColor.copy(alpha = 0.14f)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = if (snapshot.isComplete) Icons.Rounded.CheckCircle else Icons.Rounded.Air,
                                    contentDescription = null,
                                    tint = primaryColor,
                                    modifier = Modifier.size(28.dp),
                                )
                            }
                            Spacer(Modifier.height(10.dp))
                            Text(
                                text = if (snapshot.isComplete) {
                                    "Breathing capture complete"
                                } else {
                                    "Prop your phone facing your chest"
                                },
                                style = MaterialTheme.typography.titleMedium,
                                color = Color.White,
                                textAlign = TextAlign.Center,
                            )
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = if (snapshot.isComplete) {
                                    "Save your result or retake for another 30s sample"
                                } else {
                                    "Front camera tracks subtle shoulder & chest rise locally"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.White.copy(alpha = 0.72f),
                                textAlign = TextAlign.Center,
                            )
                        }
                    }
                }
            }

            // Readout + progress card
            VitalisGroupedCard {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    MetricReadout(
                        label = "BREATHING RATE",
                        value = roundedBpmDisplay?.formatUs(1) ?: "--",
                        unit = "br/min",
                        primary = true,
                    )

                    Column(
                        modifier = Modifier.fillMaxWidth(),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        LinearProgressIndicator(
                            progress = { animatedProgress },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(50)),
                            color = MaterialTheme.colorScheme.primary,
                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = if (snapshot.isComplete) {
                                    "Complete · ${BREATHING_DURATION_SEC}s captured"
                                } else {
                                    "${(animatedProgress * BREATHING_DURATION_SEC).toInt()}s / ${BREATHING_DURATION_SEC}s"
                                },
                                fontFamily = VitalisMono,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                text = "Quality ${(snapshot.signalQuality * 100f).toInt()}%",
                                fontFamily = VitalisMono,
                                fontSize = 11.sp,
                                color = if (snapshot.signalQuality >= 0.6f) {
                                    MaterialTheme.colorScheme.primary
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                            )
                        }
                    }

                    Text(
                        text = cameraError ?: snapshot.statusMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = if (cameraError != null) {
                            MaterialTheme.colorScheme.error
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        textAlign = TextAlign.Center,
                    )
                }
            }

            // Live breathing waveform canvas
            VitalisWaveformCard(
                title = "BREATHING WAVEFORM",
                samples = snapshot.waveform,
                emptyMessage = if (isMeasuring) {
                    "Breathe naturally — waveform stabilizes after a few seconds"
                } else {
                    "Tap Start to track your breathing rhythm"
                },
            )

            // Controls
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (isMeasuring) {
                    OutlinedButton(
                        onClick = { isMeasuring = false },
                        shape = RoundedCornerShape(50),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Rounded.Stop, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Stop")
                    }
                } else {
                    val hasPriorResult = snapshot.breathsPerMin != null || snapshot.progress > 0f
                    Button(
                        onClick = {
                            cameraError = null
                            hasSaved = false
                            latestSample = null
                            snapshot = RespirationSnapshot()
                            sessionId += 1
                            isMeasuring = true
                        },
                        shape = RoundedCornerShape(50),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                        ),
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(
                            if (hasPriorResult) Icons.Rounded.Refresh else Icons.Rounded.PlayArrow,
                            contentDescription = null,
                            modifier = Modifier.size(18.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        Text(if (hasPriorResult) "Retake" else "Start")
                    }
                }

                val canSave = !isMeasuring && snapshot.breathsPerMin != null && !hasSaved
                Button(
                    enabled = canSave,
                    onClick = {
                        val raw = snapshot.breathsPerMin ?: return@Button
                        val roundedBpm = round(raw * 10.0) / 10.0
                        viewModel.updateRegional(
                            patch = { copy(respirationBpm = roundedBpm) },
                            notice = "Saved breathing rate (${roundedBpm} br/min)",
                            source = "Camera Breathing",
                        )
                        hasSaved = true
                    },
                    shape = RoundedCornerShape(50),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (hasSaved) {
                            MaterialTheme.colorScheme.secondaryContainer
                        } else {
                            MaterialTheme.colorScheme.primaryContainer
                        },
                        contentColor = if (hasSaved) {
                            MaterialTheme.colorScheme.onSecondaryContainer
                        } else {
                            MaterialTheme.colorScheme.onPrimaryContainer
                        },
                    ),
                    modifier = Modifier.weight(1f),
                ) {
                    Icon(
                        if (hasSaved) Icons.Rounded.CheckCircle else Icons.Rounded.Save,
                        contentDescription = null,
                        modifier = Modifier.size(18.dp),
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(if (hasSaved) "Saved" else "Save to Vitalis")
                }
            }

            WellnessDisclaimerBanner()
        }
    }

    if (showHowItWorks) {
        VitalisDetailSheet(
            title = "Camera Breathing Rate",
            subtitle = "On-device chest motion tracking",
            onDismiss = { showHowItWorks = false },
        ) {
            Text(
                "How it works",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                "ML Kit locates your shoulders to anchor a subtle chest region of interest (ROI). Tiny rhythmic shifts in vertical brightness inside that box are filtered on-device and analyzed across 6–34 breaths/min to estimate your resting breathing rate.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            VitalisHairlineDivider()
            Text(
                "Tips for an accurate reading",
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
            )
            VitalisKeyValueRow("Phone placement", "Prop phone steady (avoid handheld)")
            VitalisKeyValueRow("Lighting", "Even front lighting on shoulders")
            VitalisKeyValueRow("Framing", "Upper torso inside preview")
            VitalisKeyValueRow("Breathing", "Relaxed, natural rhythm for 30s")
            VitalisKeyValueRow("Privacy", "100% on-device · zero frames saved")
            VitalisHairlineDivider()
            Text(
                "Wellness disclaimer: This feature is for general fitness and wellness tracking only. It is not a medical device and is not intended to diagnose, treat, cure, or prevent any medical condition.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

private data class QualityPillState(val label: String, val color: Color)

@Composable
private fun QualityPill(
    label: String,
    dotColor: Color,
    showTorch: Boolean,
) {
    Surface(
        shape = RoundedCornerShape(50),
        color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.25f)),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(7.dp)
                    .clip(CircleShape)
                    .background(dotColor),
            )
            Text(
                text = label,
                fontFamily = VitalisMono,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
            )
            if (showTorch) {
                Icon(
                    imageVector = Icons.Rounded.FlashOn,
                    contentDescription = "Flash active",
                    tint = Color(0xFFF59E0B),
                    modifier = Modifier.size(13.dp),
                )
            }
        }
    }
}

@Composable
private fun MetricReadout(
    label: String,
    value: String,
    unit: String,
    primary: Boolean,
) {
    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(
            text = label,
            fontFamily = VitalisMono,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            letterSpacing = 0.8.sp,
        )
        Row(
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            Text(
                text = value,
                fontFamily = VitalisMono,
                fontSize = if (primary) 40.sp else 28.sp,
                fontWeight = FontWeight.Bold,
                color = if (value == "--") {
                    MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.6f)
                } else {
                    MaterialTheme.colorScheme.onSurface
                },
            )
            Text(
                text = unit,
                fontFamily = VitalisMono,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(bottom = if (primary) 7.dp else 4.dp),
            )
        }
    }
}

@Composable
private fun VitalisWaveformCard(
    title: String,
    samples: List<Float>,
    emptyMessage: String,
) {
    val lineColor = MaterialTheme.colorScheme.primary
    val baselineColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.3f)

    VitalisGroupedCard {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = title,
                fontFamily = VitalisMono,
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                letterSpacing = 0.8.sp,
            )
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(104.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(Color(0xFF07110A)),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val midY = size.height / 2f
                    val dash = PathEffect.dashPathEffect(floatArrayOf(8f, 8f), 0f)
                    drawLine(
                        color = baselineColor,
                        start = Offset(0f, midY),
                        end = Offset(size.width, midY),
                        strokeWidth = 1.dp.toPx(),
                        pathEffect = dash,
                    )
                    if (samples.size < 2) return@Canvas

                    val padY = 12.dp.toPx()
                    val usableH = (size.height - padY * 2f).coerceAtLeast(8f)
                    val stepX = size.width / (samples.size - 1).coerceAtLeast(1)

                    val strokePath = Path()
                    val fillPath = Path()
                    samples.forEachIndexed { index, raw ->
                        val v = raw.coerceIn(-1f, 1f)
                        val x = index * stepX
                        val y = midY - v * (usableH / 2f)
                        if (index == 0) {
                            strokePath.moveTo(x, y)
                            fillPath.moveTo(x, size.height)
                            fillPath.lineTo(x, y)
                        } else {
                            val prevV = samples[index - 1].coerceIn(-1f, 1f)
                            val prevX = (index - 1) * stepX
                            val prevY = midY - prevV * (usableH / 2f)
                            val ctrlX = (prevX + x) / 2f
                            strokePath.cubicTo(ctrlX, prevY, ctrlX, y, x, y)
                            fillPath.cubicTo(ctrlX, prevY, ctrlX, y, x, y)
                        }
                    }
                    fillPath.lineTo(size.width, size.height)
                    fillPath.close()

                    drawPath(
                        path = fillPath,
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                lineColor.copy(alpha = 0.22f),
                                Color.Transparent,
                            ),
                        ),
                    )
                    drawPath(
                        path = strokePath,
                        color = lineColor.copy(alpha = 0.28f),
                        style = Stroke(
                            width = 6.dp.toPx(),
                            cap = StrokeCap.Round,
                            join = StrokeJoin.Round,
                        ),
                    )
                    drawPath(
                        path = strokePath,
                        color = lineColor,
                        style = Stroke(
                            width = 2.2.dp.toPx(),
                            cap = StrokeCap.Round,
                            join = StrokeJoin.Round,
                        ),
                    )
                }
                if (samples.size < 2) {
                    Text(
                        text = emptyMessage,
                        style = MaterialTheme.typography.bodySmall,
                        color = Color.White.copy(alpha = 0.55f),
                        textAlign = TextAlign.Center,
                        modifier = Modifier.padding(horizontal = 20.dp),
                    )
                }
            }
        }
    }
}

@Composable
private fun CameraPermissionCard(
    title: String,
    description: String,
    onRequestPermission: () -> Unit,
) {
    VitalisGroupedCard {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(56.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.6f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Videocam,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(28.dp),
                )
            }
            Text(
                text = title,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurface,
                textAlign = TextAlign.Center,
            )
            Text(
                text = description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
            )
            Button(
                onClick = onRequestPermission,
                shape = RoundedCornerShape(50),
                colors = ButtonDefaults.buttonColors(
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary,
                ),
            ) {
                Text("Grant Camera Access")
            }
        }
    }
}

@Composable
private fun WellnessDisclaimerBanner() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.Top,
    ) {
        Icon(
            imageVector = Icons.Rounded.Info,
            contentDescription = null,
            tint = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.7f),
            modifier = Modifier
                .padding(top = 1.dp)
                .size(13.dp),
        )
        Text(
            text = "For wellness & fitness tracking only. Not a medical device.",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
        )
    }
}

@Composable
private fun KeepScreenAwake(enabled: Boolean) {
    val view = LocalView.current
    DisposableEffect(enabled, view) {
        val window = (view.context as? Activity)?.window
        val hadFlag = window != null &&
            (window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0
        if (enabled && window != null && !hadFlag) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        onDispose {
            if (enabled && window != null && !hadFlag) {
                window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
        }
    }
}
