package cc.pyintel.vitalis.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.view.WindowManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Cameraswitch
import androidx.compose.material.icons.rounded.CloudDone
import androidx.compose.material.icons.rounded.CloudDownload
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Fingerprint
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.PhoneAndroid
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Visibility
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import androidx.lifecycle.compose.LocalLifecycleOwner
import cc.pyintel.vitalis.domain.BodyScanRecord
import cc.pyintel.vitalis.domain.GoalMetric
import cc.pyintel.vitalis.domain.GoalMilestone
import cc.pyintel.vitalis.domain.ScanAngle
import cc.pyintel.vitalis.domain.ScanBgModel
import cc.pyintel.vitalis.domain.ScanCalibration
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.hardware.BiometricVaultManager
import cc.pyintel.vitalis.hardware.CaliperSpan
import cc.pyintel.vitalis.hardware.LivePoseStatus
import cc.pyintel.vitalis.hardware.PitchLevelSensor
import cc.pyintel.vitalis.hardware.PoseAnalyzer
import cc.pyintel.vitalis.ui.VitalisViewModel
import cc.pyintel.vitalis.ui.components.IsoDatePickerField
import cc.pyintel.vitalis.ui.components.formatSignedUs
import cc.pyintel.vitalis.ui.components.formatUs
import cc.pyintel.vitalis.ui.components.parseDecimalUs
import cc.pyintel.vitalis.ui.components.parseIsoDateOrNull
import cc.pyintel.vitalis.ui.theme.VitalisMono
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.File
import java.time.LocalDate
import java.util.UUID
import java.util.concurrent.Executors
import kotlin.math.abs

private enum class ScanTab(val label: String) {
    CAPTURE("Capture"),
    COMPARE("Compare"),
    CALIPERS("Calipers"),
    GOALS("Goals"),
}

private data class CaliperPlaneConfig(
    val headY: Float = 0.08f,
    val ankleY: Float = 0.92f,
    val chest: CaliperSpan = CaliperSpan(0.29f, 0.34f, 0.66f),
    val waist: CaliperSpan = CaliperSpan(0.41f, 0.37f, 0.63f),
    val hips: CaliperSpan = CaliperSpan(0.51f, 0.34f, 0.66f),
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScanScreen(
    activity: FragmentActivity,
    viewModel: VitalisViewModel,
    contentPadding: PaddingValues = PaddingValues(),
) {
    val profile by viewModel.profile.collectAsState()
    val vaultUnlocked by viewModel.vaultUnlocked.collectAsState()
    var activeTab by remember { mutableStateOf(ScanTab.CAPTURE) }
    var privacyBlur by remember { mutableStateOf(false) }

    // Prevent private body scan photos from appearing in screenshots or Recents switcher
    DisposableEffect(activity) {
        val window = activity.window
        val hadFlag = (window.attributes.flags and WindowManager.LayoutParams.FLAG_SECURE) != 0
        if (!hadFlag) {
            window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        }
        onDispose {
            if (!hadFlag) {
                window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(
                start = 16.dp,
                end = 16.dp,
                top = contentPadding.calculateTopPadding() + 8.dp,
                bottom = contentPadding.calculateBottomPadding() + 16.dp,
            ),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    "ON-DEVICE · PRIVATE SANDBOX",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text("Body Scan Studio", style = MaterialTheme.typography.headlineMedium)
            }
            Row {
                if (profile.biometricLockEnabled) {
                    IconButton(onClick = { viewModel.setVaultUnlocked(false) }) {
                        Icon(Icons.Rounded.Lock, contentDescription = "Lock Vault")
                    }
                }
                IconButton(onClick = { privacyBlur = !privacyBlur }) {
                    Icon(
                        if (privacyBlur) Icons.Rounded.Visibility else Icons.Rounded.VisibilityOff,
                        contentDescription = "Toggle Privacy Blur",
                    )
                }
            }
        }

        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            ScanTab.entries.forEach { tab ->
                FilterChip(
                    selected = activeTab == tab,
                    onClick = { activeTab = tab },
                    label = { Text(tab.label) },
                )
            }
        }

        if (profile.biometricLockEnabled && !vaultUnlocked && activeTab != ScanTab.GOALS) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(32.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Icon(
                        Icons.Rounded.Fingerprint,
                        contentDescription = null,
                        modifier = Modifier.size(48.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
                    Text("Scan Vault Locked", style = MaterialTheme.typography.titleLarge)
                    Text(
                        "Authenticate with fingerprint, face, or device PIN to view private scans.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Button(
                        shape = RoundedCornerShape(10.dp),
                        onClick = {
                            BiometricVaultManager.promptUnlock(
                                activity = activity,
                                onSuccess = { viewModel.setVaultUnlocked(true) },
                                onError = { viewModel.showToast(it) },
                            )
                        },
                    ) {
                        Text("Unlock with Biometrics")
                    }
                }
            }
        } else {
            when (activeTab) {
                ScanTab.CAPTURE -> CaptureSection(viewModel, privacyBlur)
                ScanTab.COMPARE -> CompareSection(viewModel, privacyBlur)
                ScanTab.CALIPERS -> CalipersSection(viewModel, privacyBlur)
                ScanTab.GOALS -> GoalsSection(viewModel)
            }
        }
    }
}

@Composable
private fun CaptureSection(viewModel: VitalisViewModel, privacyBlur: Boolean) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val profile by viewModel.profile.collectAsState()
    val bgStates by viewModel.bgModelStates.collectAsState()
    val e2eeUnlocked by viewModel.e2eeUnlocked.collectAsState()

    LaunchedEffect(Unit) {
        viewModel.refreshBgModelStates()
    }

    val activeEngine = profile.scanBgModel
    val activeEngineLabel = if (activeEngine == ScanBgModel.PLAY_SERVICES) "Play Services" else "TFLite"
    val activeModelReady = if (activeEngine == ScanBgModel.PLAY_SERVICES) {
        bgStates.playServicesReady
    } else {
        bgStates.tfliteReady
    }
    val activeModelDownloading = if (activeEngine == ScanBgModel.PLAY_SERVICES) {
        bgStates.playServicesDownloading
    } else {
        bgStates.tfliteDownloading
    }
    val activeModelProgress = if (activeEngine == ScanBgModel.PLAY_SERVICES) {
        bgStates.playServicesProgress
    } else {
        bgStates.tfliteProgress
    }

    var autoRemoveBg by remember { mutableStateOf(activeModelReady) }
    var userToggledAutoBg by remember { mutableStateOf(false) }
    LaunchedEffect(activeModelReady) {
        if (!userToggledAutoBg) {
            autoRemoveBg = activeModelReady
        }
    }
    var showE2eeDialog by remember { mutableStateOf(false) }

    var hasCamPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED,
        )
    }
    val camPermLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { granted -> hasCamPermission = granted }

    var angle by remember { mutableStateOf(ScanAngle.FRONT) }
    var useFrontCamera by remember { mutableStateOf(false) }
    var timerSec by remember { mutableIntStateOf(3) }
    var countdown by remember { mutableStateOf<Int?>(null) }
    var showGhost by remember { mutableStateOf(true) }
    var livePose by remember { mutableStateOf(LivePoseStatus()) }
    var previewViewRef by remember { mutableStateOf<PreviewView?>(null) }
    var cameraProviderRef by remember { mutableStateOf<ProcessCameraProvider?>(null) }
    var pendingDeleteScan by remember { mutableStateOf<BodyScanRecord?>(null) }

    val pitchSensor = remember { PitchLevelSensor(context) }
    val tiltDeg by pitchSensor.tiltDegrees.collectAsState()
    val isLevel = abs(tiltDeg) <= 3.5f

    val poseAnalyzer = remember { PoseAnalyzer() }
    val analysisExecutor = remember { Executors.newSingleThreadExecutor() }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }

    // Unbind CameraX provider BEFORE closing poseAnalyzer & shutting down executor
    DisposableEffect(Unit) {
        pitchSensor.start()
        onDispose {
            pitchSensor.stop()
            runCatching { cameraProviderRef?.unbindAll() }
            cameraProviderRef = null
            poseAnalyzer.close()
            analysisExecutor.shutdown()
        }
    }

    // Bind CameraX in LaunchedEffect, NEVER inside AndroidView.update
    LaunchedEffect(previewViewRef, useFrontCamera, hasCamPermission, lifecycleOwner) {
        val previewView = previewViewRef ?: return@LaunchedEffect
        if (!hasCamPermission) return@LaunchedEffect
        val providerFuture = ProcessCameraProvider.getInstance(context)
        providerFuture.addListener({
            if (analysisExecutor.isShutdown) return@addListener
            runCatching {
                val provider = providerFuture.get()
                cameraProviderRef = provider
                val preview = Preview.Builder().build().also {
                    it.surfaceProvider = previewView.surfaceProvider
                }
                val cap = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .build()
                imageCapture = cap

                val analysis = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .build()
                    .also {
                        it.setAnalyzer(analysisExecutor) { proxy ->
                            poseAnalyzer.analyzeLiveFrame(proxy) { status ->
                                livePose = status
                            }
                        }
                    }

                val selector = if (useFrontCamera) {
                    CameraSelector.DEFAULT_FRONT_CAMERA
                } else {
                    CameraSelector.DEFAULT_BACK_CAMERA
                }
                provider.unbindAll()
                provider.bindToLifecycle(lifecycleOwner, selector, preview, cap, analysis)
            }
        }, ContextCompat.getMainExecutor(context))
    }

    val pickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            viewModel.removeBackgroundAndSaveScan(
                sourceUri = uri,
                angle = angle,
                removeBackground = autoRemoveBg && activeModelReady,
                engine = activeEngine,
            )
        }
    }

    val latestAngleScan = profile.scans.lastOrNull { it.angle == angle }
    var ghostBitmap by remember { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(latestAngleScan?.imageFileName) {
        ghostBitmap = latestAngleScan?.let {
            if (it.imageFileName.isNotBlank()) viewModel.loadScanBitmap(it.imageFileName) else null
        }
    }

    fun snapNow() {
        val cap = imageCapture ?: return
        val tempFile = File(context.cacheDir, "capture_${System.currentTimeMillis()}.jpg")
        val opts = ImageCapture.OutputFileOptions.Builder(tempFile).build()
        cap.takePicture(
            opts,
            ContextCompat.getMainExecutor(context),
            object : ImageCapture.OnImageSavedCallback {
                override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
                    viewModel.removeBackgroundAndSaveScan(
                        sourceFile = tempFile,
                        angle = angle,
                        removeBackground = autoRemoveBg && activeModelReady,
                        engine = activeEngine,
                    )
                }

                override fun onError(exception: ImageCaptureException) {
                    viewModel.showToast("Capture failed: ${exception.message}")
                }
            },
        )
    }

    LaunchedEffect(countdown) {
        val c = countdown ?: return@LaunchedEffect
        if (c <= 0) {
            countdown = null
            snapNow()
        } else {
            delay(1000)
            countdown = c - 1
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            ScanAngle.entries.forEach { a ->
                FilterChip(
                    selected = angle == a,
                    onClick = { angle = a },
                    label = { Text(a.name.lowercase().replaceFirstChar { it.uppercase() }) },
                )
            }
        }

        // CameraX Preview Card
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(3f / 4f)
                .clip(RoundedCornerShape(14.dp))
                .background(Color.Black)
                .border(
                    width = 3.dp,
                    color = if (livePose.ready && isLevel) Color(0xFF4CAF50) else Color.Transparent,
                    shape = RoundedCornerShape(14.dp),
                ),
            contentAlignment = Alignment.Center,
        ) {
            if (hasCamPermission) {
                AndroidView(
                    modifier = Modifier.fillMaxSize(),
                    factory = { ctx ->
                        PreviewView(ctx).also { previewViewRef = it }
                    },
                    onRelease = {
                        runCatching { cameraProviderRef?.unbindAll() }
                        previewViewRef = null
                    },
                )

                // Ghost overlay
                if (showGhost && ghostBitmap != null) {
                    Image(
                        bitmap = ghostBitmap!!.asImageBitmap(),
                        contentDescription = "Ghost alignment guide",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxSize()
                            .alpha(0.28f)
                            .then(if (privacyBlur) Modifier.blur(20.dp) else Modifier),
                    )
                }

                // Plumb line overlay
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val dash = PathEffect.dashPathEffect(floatArrayOf(14f, 12f), 0f)
                    drawLine(
                        color = Color.White.copy(alpha = 0.45f),
                        start = Offset(size.width / 2f, 24f),
                        end = Offset(size.width / 2f, size.height - 24f),
                        strokeWidth = 2f,
                        pathEffect = dash,
                    )
                }

                // Pitch Tilt HUD (top-left)
                Text(
                    text = if (isLevel) "LEVEL 0°" else "TILT ${tiltDeg.toDouble().formatSignedUs(1)}°",
                    fontFamily = VitalisMono,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    modifier = Modifier
                        .align(Alignment.TopStart)
                        .padding(12.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (isLevel) Color(0xCC1F7A34) else Color(0xCC9E2A56))
                        .padding(horizontal = 10.dp, vertical = 5.dp),
                )

                // Flip camera button (top-right)
                IconButton(
                    onClick = { useFrontCamera = !useFrontCamera },
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(8.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(Color.Black.copy(alpha = 0.5f)),
                ) {
                    Icon(Icons.Rounded.Cameraswitch, contentDescription = "Switch camera", tint = Color.White)
                }

                // ML Kit Pose HUD (bottom)
                Column(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(12.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .background(Color.Black.copy(alpha = 0.65f))
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(livePose.message, color = Color.White, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        HudBadge("Full Body", livePose.fullBodyInFrame)
                        HudBadge("Centered", livePose.centered)
                        HudBadge("A-Pose", livePose.armsInAPose)
                    }
                }

                countdown?.let {
                    Text(
                        "$it",
                        fontFamily = VitalisMono,
                        fontSize = 72.sp,
                        fontWeight = FontWeight.Bold,
                        color = Color.White,
                    )
                }
            } else {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(24.dp),
                ) {
                    Icon(Icons.Rounded.CameraAlt, contentDescription = null, tint = Color.White, modifier = Modifier.size(40.dp))
                    Text("Camera permission needed for live A-pose scanning", color = Color.White)
                    Button(
                        shape = RoundedCornerShape(10.dp),
                        onClick = { camPermLauncher.launch(Manifest.permission.CAMERA) },
                    ) {
                        Text("Grant Camera Access")
                    }
                }
            }
        }

        // Controls
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf(0, 3, 5).forEach { s ->
                    FilterChip(
                        selected = timerSec == s,
                        onClick = { timerSec = s },
                        label = { Text(if (s == 0) "Off" else "${s}s") },
                    )
                }
            }
            if (latestAngleScan != null) {
                FilterChip(
                    selected = showGhost,
                    onClick = { showGhost = !showGhost },
                    label = { Text("Ghost") },
                )
            }
        }

        // Background Remover compact bar
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(
                        modifier = Modifier.weight(1f).padding(end = 8.dp),
                        verticalArrangement = Arrangement.spacedBy(3.dp),
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                Icons.Rounded.AutoAwesome,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.primary,
                                modifier = Modifier.size(16.dp),
                            )
                            Text(
                                "Auto-remove background",
                                style = MaterialTheme.typography.labelLarge,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Box(
                                modifier = Modifier
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(MaterialTheme.colorScheme.secondaryContainer)
                                    .padding(horizontal = 8.dp, vertical = 2.dp),
                            ) {
                                Text(
                                    activeEngineLabel,
                                    fontFamily = VitalisMono,
                                    fontSize = 10.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                                )
                            }
                            Text(
                                when {
                                    activeModelDownloading -> "Downloading…"
                                    activeModelReady -> "Ready on-device"
                                    else -> "Model not downloaded"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    if (activeModelReady) {
                        Switch(
                            checked = autoRemoveBg,
                            onCheckedChange = {
                                autoRemoveBg = it
                                userToggledAutoBg = true
                            },
                        )
                    } else if (!activeModelDownloading) {
                        FilledTonalButton(
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                            onClick = {
                                if (activeEngine == ScanBgModel.PLAY_SERVICES) {
                                    viewModel.downloadPlayServicesBgModel()
                                } else {
                                    viewModel.downloadTfliteBgModel()
                                }
                            },
                        ) {
                            Icon(
                                Icons.Rounded.Download,
                                contentDescription = null,
                                modifier = Modifier.padding(end = 4.dp).size(16.dp),
                            )
                            Text("Download", fontSize = 12.sp)
                        }
                    }
                }

                if (activeModelDownloading) {
                    if (activeModelProgress > 0f && activeModelProgress < 1f) {
                        LinearProgressIndicator(
                            progress = { activeModelProgress.coerceIn(0f, 1f) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(5.dp)
                                .clip(RoundedCornerShape(10.dp)),
                        )
                    } else {
                        LinearProgressIndicator(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(5.dp)
                                .clip(RoundedCornerShape(10.dp)),
                        )
                    }
                }

                if (bgStates.processingCutout) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                            .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f))
                            .padding(horizontal = 10.dp, vertical = 7.dp),
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(15.dp),
                            strokeWidth = 2.dp,
                            color = MaterialTheme.colorScheme.primary,
                        )
                        Text(
                            "Removing background on-device…",
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.Medium,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                        )
                    }
                }
            }
        }

        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
            Button(
                enabled = hasCamPermission && !bgStates.processingCutout,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.weight(1f),
                onClick = {
                    if (countdown != null) countdown = null
                    else if (timerSec == 0) snapNow()
                    else countdown = timerSec
                },
            ) {
                Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.padding(end = 6.dp))
                Text(if (countdown != null) "Cancel" else "Capture")
            }
            FilledTonalButton(
                enabled = !bgStates.processingCutout,
                shape = RoundedCornerShape(10.dp),
                modifier = Modifier.weight(1f),
                onClick = {
                    pickerLauncher.launch(
                        PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                    )
                },
            ) {
                Icon(Icons.Rounded.PhotoLibrary, contentDescription = null, modifier = Modifier.padding(end = 6.dp))
                Text("Import")
            }
        }

        // Gallery strip
        if (profile.scans.isNotEmpty()) {
            Text("Saved Scans (${profile.scans.size})", style = MaterialTheme.typography.titleMedium)
            profile.scans.reversed().forEach { scan ->
                ScanGalleryRow(
                    scan = scan,
                    viewModel = viewModel,
                    privacyBlur = privacyBlur,
                    e2eeUnlocked = e2eeUnlocked,
                    onRequestUnlockE2ee = { showE2eeDialog = true },
                    onRequestDelete = { pendingDeleteScan = scan },
                )
            }
        }
    }

    if (showE2eeDialog) {
        E2eePassphraseDialog(
            onDismiss = { showE2eeDialog = false },
            onUnlock = { pass ->
                viewModel.unlockE2eePassphrase(pass)
                showE2eeDialog = false
            },
        )
    }

    pendingDeleteScan?.let { scan ->
        AlertDialog(
            onDismissRequest = { pendingDeleteScan = null },
            title = { Text("Delete Scan?") },
            text = {
                Text("Permanently remove this ${scan.angle.name.lowercase()} scan (${scan.recordedAt}) from this device?")
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        viewModel.deleteScan(scan)
                        pendingDeleteScan = null
                    },
                ) {
                    Text("Delete", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDeleteScan = null }) { Text("Cancel") }
            },
        )
    }
}

@Composable
private fun HudBadge(label: String, ok: Boolean) {
    Text(
        label,
        fontSize = 10.sp,
        fontFamily = VitalisMono,
        color = Color.White,
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(if (ok) Color(0xCC2E7D32) else Color.White.copy(alpha = 0.2f))
            .padding(horizontal = 8.dp, vertical = 2.dp),
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ScanGalleryRow(
    scan: BodyScanRecord,
    viewModel: VitalisViewModel,
    privacyBlur: Boolean,
    e2eeUnlocked: Boolean,
    onRequestUnlockE2ee: () -> Unit,
    onRequestDelete: () -> Unit,
) {
    var bmp by remember(scan.imageFileName) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(scan.imageFileName) {
        bmp = if (scan.imageFileName.isNotBlank()) {
            viewModel.loadScanThumbnail(scan.imageFileName, 220)
        } else {
            null
        }
    }
    val missingLocally = scan.imageFileName.isBlank() && scan.cloudStored

    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(52.dp, 68.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                if (bmp != null) {
                    Image(
                        bitmap = bmp!!.asImageBitmap(),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxSize()
                            .then(if (privacyBlur) Modifier.blur(16.dp) else Modifier),
                    )
                } else if (missingLocally) {
                    Icon(
                        imageVector = if (scan.cloudEncrypted && !e2eeUnlocked) {
                            Icons.Rounded.Lock
                        } else {
                            Icons.Rounded.CloudDownload
                        },
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(22.dp),
                    )
                }
            }
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    "${scan.angle.name.lowercase().replaceFirstChar { it.uppercase() }} Scan",
                    style = MaterialTheme.typography.titleMedium,
                )
                Text(
                    scan.recordedAt,
                    fontFamily = VitalisMono,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    CloudStorageBadge(scan)
                    if (scan.cutoutRemoved) {
                        Box(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .background(MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        ) {
                            Text(
                                "Cutout",
                                fontFamily = VitalisMono,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                        }
                    }
                }
                if (missingLocally) {
                    if (scan.cloudEncrypted && !e2eeUnlocked) {
                        FilledTonalButton(
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                            onClick = onRequestUnlockE2ee,
                        ) {
                            Icon(Icons.Rounded.LockOpen, contentDescription = null, modifier = Modifier.padding(end = 4.dp).size(13.dp))
                            Text("Unlock E2EE", fontSize = 11.sp)
                        }
                    } else {
                        FilledTonalButton(
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                            onClick = { viewModel.syncScanImageFromCloud(scan) },
                        ) {
                            Icon(Icons.Rounded.CloudDownload, contentDescription = null, modifier = Modifier.padding(end = 4.dp).size(13.dp))
                            Text("Load from R2", fontSize = 11.sp)
                        }
                    }
                }
            }
            IconButton(onClick = onRequestDelete) {
                Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error)
            }
        }
    }
}

@Composable
private fun CloudStorageBadge(scan: BodyScanRecord) {
    val label: String
    val bg: Color
    val fg: Color
    val icon = when {
        scan.cloudStored && scan.cloudEncrypted -> {
            label = "R2 E2EE"
            bg = MaterialTheme.colorScheme.tertiaryContainer
            fg = MaterialTheme.colorScheme.onTertiaryContainer
            Icons.Rounded.Lock
        }
        scan.cloudStored -> {
            label = "R2 Private"
            bg = MaterialTheme.colorScheme.secondaryContainer
            fg = MaterialTheme.colorScheme.onSecondaryContainer
            Icons.Rounded.CloudDone
        }
        else -> {
            label = "Local"
            bg = MaterialTheme.colorScheme.surfaceVariant
            fg = MaterialTheme.colorScheme.onSurfaceVariant
            Icons.Rounded.PhoneAndroid
        }
    }
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(3.dp),
        modifier = Modifier
            .clip(RoundedCornerShape(10.dp))
            .background(bg)
            .padding(horizontal = 7.dp, vertical = 2.dp),
    ) {
        Icon(icon, contentDescription = null, tint = fg, modifier = Modifier.size(10.dp))
        Text(
            label,
            fontFamily = VitalisMono,
            fontSize = 9.sp,
            fontWeight = FontWeight.SemiBold,
            color = fg,
        )
    }
}

@Composable
private fun E2eePassphraseDialog(
    onDismiss: () -> Unit,
    onUnlock: (String) -> Unit,
) {
    var passphrase by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Unlock E2EE Scans") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "Enter your zero-knowledge passphrase to decrypt R2 scans on-device. It stays in memory for this session only.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                OutlinedTextField(
                    value = passphrase,
                    onValueChange = { passphrase = it },
                    label = { Text("E2EE Passphrase") },
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                enabled = passphrase.isNotBlank(),
                shape = RoundedCornerShape(10.dp),
                onClick = { onUnlock(passphrase) },
            ) {
                Text("Unlock")
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        },
    )
}

@Composable
private fun CompareSection(viewModel: VitalisViewModel, privacyBlur: Boolean) {
    val profile by viewModel.profile.collectAsState()
    val e2eeUnlocked by viewModel.e2eeUnlocked.collectAsState()
    var angle by remember { mutableStateOf(ScanAngle.FRONT) }
    var splitPct by remember { mutableFloatStateOf(0.5f) }
    var ghostMode by remember { mutableStateOf(false) }
    var showE2eeDialog by remember { mutableStateOf(false) }

    val angleScans = profile.scans.filter { it.angle == angle }
    val scanA = angleScans.firstOrNull()
    val scanB = angleScans.lastOrNull()

    var bmpA by remember(scanA?.id, scanA?.imageFileName) { mutableStateOf<Bitmap?>(null) }
    var bmpB by remember(scanB?.id, scanB?.imageFileName) { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(scanA?.imageFileName) {
        bmpA = scanA?.let { if (it.imageFileName.isNotBlank()) viewModel.loadScanBitmap(it.imageFileName) else null }
    }
    LaunchedEffect(scanB?.imageFileName) {
        bmpB = scanB?.let { if (it.imageFileName.isNotBlank()) viewModel.loadScanBitmap(it.imageFileName) else null }
    }

    // Auto-trigger download once per (scanId, e2eeUnlocked) for cloud scans missing locally
    var autoTriedA by remember(scanA?.id, e2eeUnlocked) { mutableStateOf(false) }
    var autoTriedB by remember(scanB?.id, e2eeUnlocked) { mutableStateOf(false) }
    LaunchedEffect(scanA?.id, scanA?.imageFileName, scanA?.cloudStored, scanA?.cloudEncrypted, e2eeUnlocked) {
        if (scanA != null && !autoTriedA && scanA.cloudStored && scanA.imageFileName.isBlank() && (!scanA.cloudEncrypted || e2eeUnlocked)) {
            autoTriedA = true
            viewModel.syncScanImageFromCloud(scanA)
        }
    }
    LaunchedEffect(scanB?.id, scanB?.imageFileName, scanB?.cloudStored, scanB?.cloudEncrypted, e2eeUnlocked) {
        if (scanB != null && scanB.id != scanA?.id && !autoTriedB && scanB.cloudStored && scanB.imageFileName.isBlank() && (!scanB.cloudEncrypted || e2eeUnlocked)) {
            autoTriedB = true
            viewModel.syncScanImageFromCloud(scanB)
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            ScanAngle.entries.forEach { a ->
                FilterChip(
                    selected = angle == a,
                    onClick = { angle = a },
                    label = { Text(a.name.lowercase().replaceFirstChar { it.uppercase() }) },
                )
            }
        }

        if (angleScans.size >= 2 && scanA != null && scanB != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.fillMaxWidth()) {
                CompareScanThumbCard(
                    label = "Baseline",
                    scan = scanA,
                    bitmap = bmpA,
                    privacyBlur = privacyBlur,
                    e2eeUnlocked = e2eeUnlocked,
                    onUnlockE2ee = { showE2eeDialog = true },
                    onLoadFromR2 = { viewModel.syncScanImageFromCloud(scanA) },
                    modifier = Modifier.weight(1f),
                )
                CompareScanThumbCard(
                    label = "Latest",
                    scan = scanB,
                    bitmap = bmpB,
                    privacyBlur = privacyBlur,
                    e2eeUnlocked = e2eeUnlocked,
                    onUnlockE2ee = { showE2eeDialog = true },
                    onLoadFromR2 = { viewModel.syncScanImageFromCloud(scanB) },
                    modifier = Modifier.weight(1f),
                )
            }
        }

        if (angleScans.size < 2 || bmpA == null || bmpB == null) {
            val missingCloudScan = listOfNotNull(scanA, scanB).firstOrNull {
                it.cloudStored && it.imageFileName.isBlank()
            }
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    modifier = Modifier.padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(
                        when {
                            angleScans.size < 2 ->
                                "Capture or import at least 2 ${angle.name.lowercase()} scans to compare curve changes."
                            missingCloudScan?.cloudEncrypted == true && !e2eeUnlocked ->
                                "One or more ${angle.name.lowercase()} scans are encrypted in R2. Unlock your E2EE passphrase to decrypt and compare."
                            missingCloudScan != null ->
                                "One or more ${angle.name.lowercase()} scans are stored in R2 and not cached locally yet."
                            else -> "Loading scan images…"
                        },
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (missingCloudScan != null) {
                        if (missingCloudScan.cloudEncrypted && !e2eeUnlocked) {
                            Button(
                                shape = RoundedCornerShape(10.dp),
                                onClick = { showE2eeDialog = true },
                            ) {
                                Icon(Icons.Rounded.LockOpen, contentDescription = null, modifier = Modifier.padding(end = 6.dp).size(16.dp))
                                Text("Unlock E2EE")
                            }
                        } else {
                            FilledTonalButton(
                                shape = RoundedCornerShape(10.dp),
                                onClick = {
                                    listOfNotNull(scanA, scanB)
                                        .filter { it.cloudStored && it.imageFileName.isBlank() }
                                        .distinctBy { it.id }
                                        .forEach { viewModel.syncScanImageFromCloud(it) }
                                },
                            ) {
                                Icon(Icons.Rounded.CloudDownload, contentDescription = null, modifier = Modifier.padding(end = 6.dp).size(16.dp))
                                Text("Load from R2")
                            }
                        }
                    }
                }
            }
            if (showE2eeDialog) {
                E2eePassphraseDialog(
                    onDismiss = { showE2eeDialog = false },
                    onUnlock = { pass ->
                        viewModel.unlockE2eePassphrase(pass)
                        showE2eeDialog = false
                    },
                )
            }
            return@Column
        }

        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FilterChip(selected = !ghostMode, onClick = { ghostMode = false }, label = { Text("Split Slider") })
            FilterChip(selected = ghostMode, onClick = { ghostMode = true }, label = { Text("Ghost Blend") })
        }

        Box(
            modifier = Modifier
                .fillMaxWidth()
                .aspectRatio(3f / 4f)
                .clip(RoundedCornerShape(14.dp))
                .background(Color.Black),
        ) {
            Image(
                bitmap = bmpB!!.asImageBitmap(),
                contentDescription = "After scan",
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxSize()
                    .then(if (privacyBlur) Modifier.blur(20.dp) else Modifier),
            )
            if (ghostMode) {
                Image(
                    bitmap = bmpA!!.asImageBitmap(),
                    contentDescription = "Before scan blend",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .alpha(splitPct)
                        .then(if (privacyBlur) Modifier.blur(20.dp) else Modifier),
                )
            } else {
                // Keep BOTH before & after images at fillMaxSize() and clip only the left region
                Image(
                    bitmap = bmpA!!.asImageBitmap(),
                    contentDescription = "Before scan",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxSize()
                        .drawWithContent {
                            clipRect(right = size.width * splitPct.coerceIn(0f, 1f)) {
                                this@drawWithContent.drawContent()
                            }
                        }
                        .then(if (privacyBlur) Modifier.blur(20.dp) else Modifier),
                )
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val x = size.width * splitPct.coerceIn(0f, 1f)
                    drawLine(
                        color = Color.White,
                        start = Offset(x, 0f),
                        end = Offset(x, size.height),
                        strokeWidth = 4f,
                    )
                }
            }
        }

        Slider(value = splitPct, onValueChange = { splitPct = it })
        val days = VitalisMath.daysBetweenIso(scanA!!.recordedAt, scanB!!.recordedAt)
        Text(
            "Baseline ${scanA.recordedAt} → Latest ${scanB.recordedAt} ($days days apart)",
            fontFamily = VitalisMono,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }

    if (showE2eeDialog) {
        E2eePassphraseDialog(
            onDismiss = { showE2eeDialog = false },
            onUnlock = { pass ->
                viewModel.unlockE2eePassphrase(pass)
                showE2eeDialog = false
            },
        )
    }
}

@Composable
private fun CompareScanThumbCard(
    label: String,
    scan: BodyScanRecord,
    bitmap: Bitmap?,
    privacyBlur: Boolean,
    e2eeUnlocked: Boolean,
    onUnlockE2ee: () -> Unit,
    onLoadFromR2: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val missingCloud = scan.cloudStored && scan.imageFileName.isBlank()
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = modifier,
    ) {
        Column(
            modifier = Modifier.padding(10.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                CloudStorageBadge(scan)
            }
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(74.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center,
            ) {
                if (bitmap != null) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = "$label scan thumbnail",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .fillMaxSize()
                            .then(if (privacyBlur) Modifier.blur(16.dp) else Modifier),
                    )
                } else if (missingCloud) {
                    if (scan.cloudEncrypted && !e2eeUnlocked) {
                        OutlinedButton(
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                            onClick = onUnlockE2ee,
                        ) {
                            Icon(Icons.Rounded.Lock, contentDescription = null, modifier = Modifier.padding(end = 4.dp).size(13.dp))
                            Text("Unlock E2EE", fontSize = 10.sp)
                        }
                    } else {
                        FilledTonalButton(
                            shape = RoundedCornerShape(10.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp),
                            onClick = onLoadFromR2,
                        ) {
                            Icon(Icons.Rounded.CloudDownload, contentDescription = null, modifier = Modifier.padding(end = 4.dp).size(13.dp))
                            Text("Load from R2", fontSize = 10.sp)
                        }
                    }
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    scan.recordedAt,
                    fontFamily = VitalisMono,
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (scan.cutoutRemoved) {
                    Text(
                        "Cutout",
                        fontFamily = VitalisMono,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
            }
        }
    }
}

@Composable
private fun CalipersSection(viewModel: VitalisViewModel, privacyBlur: Boolean) {
    val profile by viewModel.profile.collectAsState()
    val scope = rememberCoroutineScope()
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    val lenUnit = if (isImp) "in" else "cm"

    val front = profile.scans.lastOrNull { it.angle == ScanAngle.FRONT }
    val side = profile.scans.lastOrNull { it.angle == ScanAngle.SIDE }

    var frontBmp by remember { mutableStateOf<Bitmap?>(null) }
    var sideBmp by remember { mutableStateOf<Bitmap?>(null) }
    LaunchedEffect(front?.imageFileName) { frontBmp = front?.let { viewModel.loadScanBitmap(it.imageFileName) } }
    LaunchedEffect(side?.imageFileName) { sideBmp = side?.let { viewModel.loadScanBitmap(it.imageFileName) } }

    var frontCfg by remember { mutableStateOf(CaliperPlaneConfig()) }
    var sideCfg by remember {
        mutableStateOf(
            CaliperPlaneConfig(
                chest = CaliperSpan(0.29f, 0.40f, 0.60f),
                waist = CaliperSpan(0.41f, 0.40f, 0.60f),
                hips = CaliperSpan(0.51f, 0.39f, 0.61f),
            ),
        )
    }
    var calibrationPlane by remember { mutableStateOf("waist") }
    var tapeMeasure by remember { mutableStateOf("") }
    var aiBusy by remember { mutableStateOf(false) }

    val heightCm = profile.heightCm
    val effectiveSpan = heightCm?.times(0.94)

    fun estimate(plane: String): Double? {
        val spanHeight = effectiveSpan ?: return null
        val fb = frontBmp ?: return null
        val sb = sideBmp ?: return null
        val fAsp = fb.width.toDouble() / fb.height.toDouble().coerceAtLeast(1.0)
        val sAsp = sb.width.toDouble() / sb.height.toDouble().coerceAtLeast(1.0)
        val fH = (frontCfg.ankleY - frontCfg.headY).coerceAtLeast(0.1f)
        val sH = (sideCfg.ankleY - sideCfg.headY).coerceAtLeast(0.1f)
        val fSpan = when (plane) {
            "chest" -> frontCfg.chest
            "waist" -> frontCfg.waist
            else -> frontCfg.hips
        }
        val sSpan = when (plane) {
            "chest" -> sideCfg.chest
            "waist" -> sideCfg.waist
            else -> sideCfg.hips
        }
        val wCm = ((fSpan.xRight - fSpan.xLeft).coerceAtLeast(0.01f) * fAsp * spanHeight) / fH
        val dCm = ((sSpan.xRight - sSpan.xLeft).coerceAtLeast(0.01f) * sAsp * spanHeight) / sH
        return VitalisMath.estimateEllipseCircumferenceCm(wCm, dCm)
    }

    val rawChest = estimate("chest")
    val rawWaist = estimate("waist")
    val rawHips = estimate("hips")
    val chest = VitalisMath.applyCalibrationFactor(rawChest, profile.calibration.chestFactor)
    val waist = VitalisMath.applyCalibrationFactor(rawWaist, profile.calibration.waistFactor)
    val hips = VitalisMath.applyCalibrationFactor(rawHips, profile.calibration.hipFactor)

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (heightCm == null || heightCm <= 0.0) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.55f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        "Height Required for Calibration",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                    Text(
                        "Log a check-in with your height using the + Log button above so Ramanujan photo calipers can scale pixels accurately to centimeters.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onErrorContainer,
                    )
                }
            }
        }

        if (frontBmp == null || sideBmp == null) {
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    "Capture or import one Front and one Side scan to run Dual-View Ramanujan calipers.",
                    modifier = Modifier.padding(24.dp),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            return@Column
        }

        Button(
            enabled = !aiBusy,
            shape = RoundedCornerShape(10.dp),
            onClick = {
                aiBusy = true
                scope.launch {
                    val analyzer = PoseAnalyzer()
                    try {
                        val fPreset = analyzer.detectPhotoCalipers(frontBmp!!, ScanAngle.FRONT)
                        val sPreset = analyzer.detectPhotoCalipers(sideBmp!!, ScanAngle.SIDE)
                        if (fPreset != null) {
                            frontCfg = CaliperPlaneConfig(fPreset.headY, fPreset.ankleY, fPreset.chest, fPreset.waist, fPreset.hips)
                        }
                        if (sPreset != null) {
                            sideCfg = CaliperPlaneConfig(sPreset.headY, sPreset.ankleY, sPreset.chest, sPreset.waist, sPreset.hips)
                        }
                        viewModel.showToast(
                            if (fPreset != null || sPreset != null) "ML Kit placed torso planes" else "Could not detect pose; drag lines manually",
                        )
                    } finally {
                        analyzer.close()
                        aiBusy = false
                    }
                }
            },
        ) {
            Icon(Icons.Rounded.AutoAwesome, contentDescription = null, modifier = Modifier.padding(end = 6.dp))
            Text(if (aiBusy) "Analyzing..." else "Auto-Detect Planes (ML Kit)")
        }

        CaliperOverlayCard("Front View", frontBmp!!, frontCfg, privacyBlur) { frontCfg = it }
        CaliperOverlayCard("Side View", sideBmp!!, sideCfg, privacyBlur) { sideCfg = it }

        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
            CircumferenceTile("Chest", chest, isImp, lenUnit, Modifier.weight(1f))
            CircumferenceTile("Waist", waist, isImp, lenUnit, Modifier.weight(1f))
            CircumferenceTile("Hips", hips, isImp, lenUnit, Modifier.weight(1f))
        }

        Button(
            enabled = heightCm != null && (chest != null || waist != null || hips != null),
            shape = RoundedCornerShape(10.dp),
            modifier = Modifier.fillMaxWidth(),
            onClick = {
                viewModel.saveMeasurementsFromCalipers(
                    chestCm = chest,
                    waistCm = waist,
                    hipsCm = hips,
                )
            },
        ) {
            Text("Save Measurements to Profile", fontWeight = FontWeight.Bold)
        }

        // Chest / Waist / Hips Calibration
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Personal Tape Calibration", style = MaterialTheme.typography.titleMedium)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf("chest" to "Chest", "waist" to "Waist", "hips" to "Hips").forEach { (key, label) ->
                        FilterChip(
                            selected = calibrationPlane == key,
                            onClick = { calibrationPlane = key },
                            label = { Text(label) },
                        )
                    }
                }
                val activeFactor = when (calibrationPlane) {
                    "chest" -> profile.calibration.chestFactor
                    "waist" -> profile.calibration.waistFactor
                    else -> profile.calibration.hipFactor
                }
                activeFactor?.let {
                    Text(
                        "Active factor: ${it.formatUs(3)}×",
                        fontFamily = VitalisMono,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.secondary,
                    )
                }
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedTextField(
                        value = tapeMeasure,
                        onValueChange = { tapeMeasure = it },
                        label = { Text("Tape ${calibrationPlane.replaceFirstChar { it.uppercase() }} ($lenUnit)") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                    )
                    Button(
                        enabled = heightCm != null && tapeMeasure.parseDecimalUs() != null,
                        shape = RoundedCornerShape(10.dp),
                        onClick = {
                            val v = tapeMeasure.parseDecimalUs() ?: return@Button
                            val cm = if (isImp) VitalisMath.inchesToCm(v) else v
                            val raw = when (calibrationPlane) {
                                "chest" -> rawChest
                                "waist" -> rawWaist
                                else -> rawHips
                            }
                            if (raw != null) {
                                val k = VitalisMath.computeCalibrationFactor(cm, raw)
                                if (k != null) {
                                    val patch = when (calibrationPlane) {
                                        "chest" -> ScanCalibration(chestFactor = k)
                                        "waist" -> ScanCalibration(waistFactor = k)
                                        else -> ScanCalibration(hipFactor = k)
                                    }
                                    viewModel.updateCalibration(patch)
                                    tapeMeasure = ""
                                }
                            }
                        },
                    ) {
                        Text("Calibrate")
                    }
                }
            }
        }
    }
}

@Composable
private fun CaliperOverlayCard(
    title: String,
    bitmap: Bitmap,
    config: CaliperPlaneConfig,
    privacyBlur: Boolean,
    onChange: (CaliperPlaneConfig) -> Unit,
) {
    val latestConfig by rememberUpdatedState(config)
    val latestOnChange by rememberUpdatedState(onChange)
    val aspect = (bitmap.width.toFloat() / bitmap.height.toFloat().coerceAtLeast(1f)).coerceIn(0.55f, 1.3f)
    Card(
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(aspect)
                    .clip(RoundedCornerShape(16.dp)),
            ) {
                Image(
                    bitmap = bitmap.asImageBitmap(),
                    contentDescription = title,
                    contentScale = ContentScale.FillBounds,
                    modifier = Modifier
                        .fillMaxSize()
                        .then(if (privacyBlur) Modifier.blur(18.dp) else Modifier),
                )
                Canvas(
                    modifier = Modifier
                        .fillMaxSize()
                        .pointerInput(Unit) {
                            detectDragGestures { change, drag ->
                                change.consume()
                                val cfg = latestConfig
                                val nx = (change.position.x / size.width).coerceIn(0.02f, 0.98f)
                                val ny = (change.position.y / size.height).coerceIn(0.02f, 0.98f)
                                val dx = drag.x / size.width
                                val dy = drag.y / size.height

                                fun near(y: Float) = abs(ny - y) < 0.055f
                                when {
                                    near(cfg.headY) -> latestOnChange(
                                        cfg.copy(headY = (cfg.headY + dy).coerceIn(0.02f, cfg.ankleY - 0.15f)),
                                    )
                                    near(cfg.ankleY) -> latestOnChange(
                                        cfg.copy(ankleY = (cfg.ankleY + dy).coerceIn(cfg.headY + 0.15f, 0.98f)),
                                    )
                                    near(cfg.chest.y) -> {
                                        val s = cfg.chest
                                        latestOnChange(
                                            cfg.copy(
                                                chest = when {
                                                    abs(nx - s.xLeft) < 0.09f -> s.copy(xLeft = (s.xLeft + dx).coerceIn(0.02f, s.xRight - 0.03f))
                                                    abs(nx - s.xRight) < 0.09f -> s.copy(xRight = (s.xRight + dx).coerceIn(s.xLeft + 0.03f, 0.98f))
                                                    else -> s.copy(y = (s.y + dy).coerceIn(cfg.headY + 0.05f, cfg.ankleY - 0.05f))
                                                },
                                            ),
                                        )
                                    }
                                    near(cfg.waist.y) -> {
                                        val s = cfg.waist
                                        latestOnChange(
                                            cfg.copy(
                                                waist = when {
                                                    abs(nx - s.xLeft) < 0.09f -> s.copy(xLeft = (s.xLeft + dx).coerceIn(0.02f, s.xRight - 0.03f))
                                                    abs(nx - s.xRight) < 0.09f -> s.copy(xRight = (s.xRight + dx).coerceIn(s.xLeft + 0.03f, 0.98f))
                                                    else -> s.copy(y = (s.y + dy).coerceIn(cfg.headY + 0.05f, cfg.ankleY - 0.05f))
                                                },
                                            ),
                                        )
                                    }
                                    near(cfg.hips.y) -> {
                                        val s = cfg.hips
                                        latestOnChange(
                                            cfg.copy(
                                                hips = when {
                                                    abs(nx - s.xLeft) < 0.09f -> s.copy(xLeft = (s.xLeft + dx).coerceIn(0.02f, s.xRight - 0.03f))
                                                    abs(nx - s.xRight) < 0.09f -> s.copy(xRight = (s.xRight + dx).coerceIn(s.xLeft + 0.03f, 0.98f))
                                                    else -> s.copy(y = (s.y + dy).coerceIn(cfg.headY + 0.05f, cfg.ankleY - 0.05f))
                                                },
                                            ),
                                        )
                                    }
                                }
                            }
                        },
                ) {
                    val dash = PathEffect.dashPathEffect(floatArrayOf(12f, 8f), 0f)
                    drawLine(Color.Black.copy(alpha = 0.7f), Offset(0f, config.headY * size.height), Offset(size.width, config.headY * size.height), 4f, pathEffect = dash)
                    drawLine(Color.Black.copy(alpha = 0.7f), Offset(0f, config.ankleY * size.height), Offset(size.width, config.ankleY * size.height), 4f, pathEffect = dash)

                    listOf(
                        config.chest to Color(0xFF1F7A34),
                        config.waist to Color(0xFFBE3E6D),
                        config.hips to Color(0xFF1D6FA5),
                    ).forEach { (span, color) ->
                        val y = span.y * size.height
                        val xl = span.xLeft * size.width
                        val xr = span.xRight * size.width
                        drawLine(color, Offset(xl, y), Offset(xr, y), 7f)
                        drawCircle(Color.White, 14f, Offset(xl, y))
                        drawCircle(color, 10f, Offset(xl, y))
                        drawCircle(Color.White, 14f, Offset(xr, y))
                        drawCircle(color, 10f, Offset(xr, y))
                    }
                }
            }
        }
    }
}

@Composable
private fun CircumferenceTile(label: String, cm: Double?, isImp: Boolean, unit: String, modifier: Modifier) {
    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = modifier,
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                cm?.let { "${(if (isImp) VitalisMath.cmToInches(it) else it).formatUs(1)} $unit" } ?: "--",
                fontFamily = VitalisMono,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun GoalsSection(viewModel: VitalisViewModel) {
    val profile by viewModel.profile.collectAsState()
    val isImp = profile.unitSystem == UnitSystem.IMPERIAL
    var title by remember { mutableStateOf("") }
    var metric by remember { mutableStateOf(GoalMetric.WEIGHT) }
    var start by remember { mutableStateOf("") }
    var current by remember { mutableStateOf("") }
    var target by remember { mutableStateOf("") }
    var unit by remember(isImp, metric) {
        mutableStateOf(
            when (metric) {
                GoalMetric.WEIGHT -> if (isImp) "lb" else "kg"
                GoalMetric.WAIST -> if (isImp) "in" else "cm"
                GoalMetric.BODY_FAT -> "%"
                GoalMetric.STRENGTH -> if (isImp) "lb" else "kg"
                GoalMetric.CUSTOM -> "units"
            },
        )
    }
    var targetDate by remember { mutableStateOf("") }
    var updatingGoal by remember { mutableStateOf<GoalMilestone?>(null) }
    var updatedCurrentInput by remember { mutableStateOf("") }
    var pendingDeleteGoal by remember { mutableStateOf<GoalMilestone?>(null) }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Card(
            shape = RoundedCornerShape(14.dp),
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Add Milestone", style = MaterialTheme.typography.titleMedium)

                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    GoalMetric.entries.forEach { m ->
                        FilterChip(
                            selected = metric == m,
                            onClick = { metric = m },
                            label = { Text(m.name.lowercase().replace('_', ' ').replaceFirstChar { it.uppercase() }) },
                        )
                    }
                }

                OutlinedTextField(
                    value = title,
                    onValueChange = { title = it },
                    label = { Text("Goal title") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedTextField(
                        value = start,
                        onValueChange = { start = it },
                        label = { Text("Start") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = current,
                        onValueChange = { current = it },
                        label = { Text("Current") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                    )
                    OutlinedTextField(
                        value = target,
                        onValueChange = { target = it },
                        label = { Text("Target") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                    )
                }
                OutlinedTextField(
                    value = unit,
                    onValueChange = { unit = it },
                    label = { Text("Unit") },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                    singleLine = true,
                )
                IsoDatePickerField(
                    label = "Target Date",
                    isoDate = targetDate,
                    onDateSelected = { targetDate = it },
                    allowBlank = true,
                )
                val parsedTarget = target.parseDecimalUs()
                val dateValid = targetDate.isBlank() || targetDate.parseIsoDateOrNull() != null
                Button(
                    enabled = title.isNotBlank() && parsedTarget != null && dateValid,
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        viewModel.addGoal(
                            GoalMilestone(
                                id = UUID.randomUUID().toString(),
                                title = title.trim(),
                                metric = metric,
                                startValue = start.parseDecimalUs(),
                                currentValue = current.parseDecimalUs(),
                                targetValue = parsedTarget!!,
                                unit = unit.ifBlank { "units" },
                                targetDate = targetDate.takeIf { it.isNotBlank() },
                            ),
                        )
                        title = ""
                        start = ""
                        current = ""
                        target = ""
                        targetDate = ""
                    },
                ) {
                    Text("Save Goal")
                }
            }
        }

        profile.goals.forEach { goal ->
            val p = VitalisMath.computeGoalProgress(goal)
            Card(
                shape = RoundedCornerShape(14.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(goal.title, style = MaterialTheme.typography.titleMedium)
                            Text(
                                goal.metric.name.lowercase().replace('_', ' ').replaceFirstChar { it.uppercase() },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            FilledTonalButton(
                                shape = RoundedCornerShape(10.dp),
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                                onClick = {
                                    updatedCurrentInput = goal.currentValue?.formatUs(1).orEmpty()
                                    updatingGoal = goal
                                },
                            ) {
                                Text("Update", fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                            }
                            IconButton(onClick = { pendingDeleteGoal = goal }) {
                                Icon(Icons.Rounded.Delete, contentDescription = "Delete", tint = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                    LinearProgressIndicator(
                        progress = { (p.percent / 100.0).toFloat() },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(8.dp)
                            .clip(RoundedCornerShape(10.dp)),
                    )
                    Text(
                        "${p.percent.formatUs(1)}% · ${goal.currentValue?.formatUs(1) ?: "--"} → ${goal.targetValue.formatUs(1)} ${goal.unit}" +
                            (p.daysRemaining?.let { " · ${it}d left" } ?: ""),
                        fontFamily = VitalisMono,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }

    updatingGoal?.let { goal ->
        val parsed = updatedCurrentInput.parseDecimalUs()
        AlertDialog(
            onDismissRequest = { updatingGoal = null },
            title = { Text("Update Progress") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        "${goal.title} (target: ${goal.targetValue.formatUs(1)} ${goal.unit})",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    OutlinedTextField(
                        value = updatedCurrentInput,
                        onValueChange = { updatedCurrentInput = it },
                        label = { Text("Current Value (${goal.unit})") },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        shape = RoundedCornerShape(14.dp),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    enabled = parsed != null,
                    onClick = {
                        viewModel.updateGoalCurrent(goal.id, parsed!!)
                        updatingGoal = null
                    },
                ) {
                    Text("Save")
                }
            },
            dismissButton = {
                TextButton(onClick = { updatingGoal = null }) { Text("Cancel") }
            },
        )
    }

    pendingDeleteGoal?.let { goal ->
        AlertDialog(
            onDismissRequest = { pendingDeleteGoal = null },
            title = { Text("Delete Goal?") },
            text = { Text("Remove milestone \"${goal.title}\"?") },
            confirmButton = {
                TextButton(
                    onClick = {
                        viewModel.deleteGoal(goal.id)
                        pendingDeleteGoal = null
                    },
                ) {
                    Text("Delete", color = MaterialTheme.colorScheme.error, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { pendingDeleteGoal = null }) { Text("Cancel") }
            },
        )
    }
}
