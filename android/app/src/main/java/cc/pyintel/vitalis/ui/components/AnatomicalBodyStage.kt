package cc.pyintel.vitalis.ui.components

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.R
import cc.pyintel.vitalis.domain.BodyMeasurement
import cc.pyintel.vitalis.domain.BodyZone
import cc.pyintel.vitalis.domain.RegionalBiometrics
import cc.pyintel.vitalis.domain.UnitSystem
import cc.pyintel.vitalis.domain.VitalisMath
import cc.pyintel.vitalis.domain.WorkoutSetEntry
import cc.pyintel.vitalis.ui.theme.VitalisMono

private data class HotspotNode(
    val zone: BodyZone,
    val shortLabel: String,
    val fullLabel: String,
    val pinX: Float,
    val pinY: Float,
    val auraY: Float,
)

private val HOTSPOT_NODES = listOf(
    HotspotNode(
        zone = BodyZone.HEAD,
        shortLabel = "Head",
        fullLabel = "Head, Neck & Recovery",
        pinX = 0.50f,
        pinY = 0.085f,
        auraY = 0.14f,
    ),
    HotspotNode(
        zone = BodyZone.CHEST,
        shortLabel = "Chest",
        fullLabel = "Chest & Cardiopulmonary",
        pinX = 0.56f,
        pinY = 0.235f,
        auraY = 0.27f,
    ),
    HotspotNode(
        zone = BodyZone.CORE,
        shortLabel = "Core",
        fullLabel = "Core, Waist & Metabolic",
        pinX = 0.50f,
        pinY = 0.365f,
        auraY = 0.41f,
    ),
    HotspotNode(
        zone = BodyZone.ARMS,
        shortLabel = "Arms",
        fullLabel = "Arms, Delts & Grip",
        pinX = 0.19f,
        pinY = 0.335f,
        auraY = 0.37f,
    ),
    HotspotNode(
        zone = BodyZone.LEGS,
        shortLabel = "Legs",
        fullLabel = "Legs & Lower Chain",
        pinX = 0.385f,
        pinY = 0.60f,
        auraY = 0.62f,
    ),
)

private data class ZoneSegment(val zone: BodyZone?, val label: String)

private val ZONE_SEGMENTS = listOf(
    ZoneSegment(null, "All"),
    ZoneSegment(BodyZone.HEAD, "Head"),
    ZoneSegment(BodyZone.CHEST, "Chest"),
    ZoneSegment(BodyZone.CORE, "Core"),
    ZoneSegment(BodyZone.ARMS, "Arms"),
    ZoneSegment(BodyZone.LEGS, "Legs"),
)

/**
 * Open-canvas 3D porcelain-sage anatomical body sculpture matching web's IllustrativeBodyMap.tsx.
 * Intentionally rendered directly on the page background without an enclosing card container.
 */
@Composable
fun AnatomicalBodyStage(
    latest: BodyMeasurement?,
    regional: RegionalBiometrics,
    workouts: List<WorkoutSetEntry>,
    unitSystem: UnitSystem,
    selectedZone: BodyZone?,
    onSelectZone: (BodyZone?) -> Unit,
    modifier: Modifier = Modifier,
) {
    val isDark = MaterialTheme.colorScheme.background.luminance() < 0.5f
    val isImp = unitSystem == UnitSystem.IMPERIAL

    val setsByZone = remember(workouts) {
        val map = mutableMapOf<BodyZone, Int>()
        BodyZone.entries.forEach { map[it] = 0 }
        for (w in workouts) {
            map[w.zone] = (map[w.zone] ?: 0) + w.sets
        }
        map
    }

    val activeNode = remember(selectedZone) { HOTSPOT_NODES.find { it.zone == selectedZone } }
    val headerTitle = activeNode?.fullLabel ?: "Full-Body Overview"

    val auraTargetY = activeNode?.auraY ?: 0.40f
    val animatedAuraY by animateFloatAsState(
        targetValue = auraTargetY,
        animationSpec = spring(
            stiffness = Spring.StiffnessLow,
            dampingRatio = 0.82f,
        ),
        label = "ambientAuraY",
    )

    val readout = remember(selectedZone, latest, regional, isImp, setsByZone) {
        fun fmtLen(cm: Double?): String? {
            if (cm == null || cm <= 0.0) return null
            return if (isImp) "%.1f\"".format(VitalisMath.cmToInches(cm)) else "%.1f cm".format(cm)
        }
        when (selectedZone) {
            null -> latest?.let { "BMI %.1f".format(it.bmi) } ?: "BMI --"
            BodyZone.HEAD -> {
                fmtLen(regional.neckCm)?.let { "Neck $it" }
                    ?: latest?.let {
                        if (isImp) {
                            val (ft, inch) = VitalisMath.cmToFeetInches(it.heightCm)
                            "$ft' $inch\""
                        } else {
                            "%.0f cm".format(it.heightCm)
                        }
                    } ?: "Height --"
            }
            BodyZone.CHEST -> {
                fmtLen(regional.chestCm)?.let { "Chest $it" }
                    ?: if (regional.systolicBp != null && regional.diastolicBp != null) {
                        "${regional.systolicBp}/${regional.diastolicBp} mmHg"
                    } else null
                    ?: latest?.restingHrBpm?.let { "$it bpm" }
                    ?: "Chest --"
            }
            BodyZone.CORE -> {
                fmtLen(latest?.waistCm)?.let { "Waist $it" }
                    ?: latest?.let {
                        if (isImp) "%.1f lb".format(VitalisMath.kgToLbs(it.weightKg))
                        else "%.1f kg".format(it.weightKg)
                    } ?: "Waist --"
            }
            BodyZone.ARMS -> {
                val sets = setsByZone[BodyZone.ARMS] ?: 0
                if (sets > 0) "$sets sets" else "Arms --"
            }
            BodyZone.LEGS -> {
                val sets = setsByZone[BodyZone.LEGS] ?: 0
                if (sets > 0) "$sets sets" else "Legs --"
            }
        }
    }

    val auraColor = if (isDark) {
        MaterialTheme.colorScheme.primary.copy(alpha = 0.20f)
    } else {
        Color(0xFF4CAF50).copy(alpha = 0.18f)
    }

    val darkImageFilter = remember(isDark) {
        if (!isDark) {
            null
        } else {
            // Subtle brightness (0.88) + contrast (1.04) tune for dark canvas harmony
            val s = 0.88f * 1.04f
            val t = 255f * (0.5f - 0.5f * 1.04f) * 0.88f
            ColorFilter.colorMatrix(
                ColorMatrix(
                    floatArrayOf(
                        s, 0f, 0f, 0f, t,
                        0f, s, 0f, 0f, t,
                        0f, 0f, s, 0f, t,
                        0f, 0f, 0f, 1f, 0f,
                    ),
                ),
            )
        }
    }

    val context = LocalContext.current
    val motionEnabled = remember(context) { isAnimatorScaleEnabled(context) }
    val pulseProgress: Float
    val breatheFloat: Float
    if (motionEnabled) {
        val infiniteTransition = rememberInfiniteTransition(label = "hotspotPulse")
        pulseProgress = infiniteTransition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 1500, easing = LinearEasing),
                repeatMode = RepeatMode.Restart,
            ),
            label = "pulseProgress",
        ).value
        breatheFloat = infiniteTransition.animateFloat(
            initialValue = 0f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = 3200, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "sculptureBreathe",
        ).value
    } else {
        pulseProgress = 0f
        breatheFloat = 0.5f
    }
    val focusScale by animateFloatAsState(
        targetValue = if (selectedZone != null) 1.055f else 1f,
        animationSpec = spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessLow),
        label = "focusScale",
    )
    val focusShiftYPx by animateFloatAsState(
        targetValue = when (selectedZone) {
            BodyZone.HEAD -> 16f
            BodyZone.CHEST -> 8f
            BodyZone.CORE -> 0f
            BodyZone.ARMS -> 4f
            BodyZone.LEGS -> -12f
            null -> 0f
        },
        animationSpec = spring(dampingRatio = 0.8f, stiffness = Spring.StiffnessLow),
        label = "focusShiftY",
    )

    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 4.dp),
    ) {
        // Unclipped soft radial emerald ambient aura directly on the open canvas
        Canvas(modifier = Modifier.matchParentSize()) {
            val radius = (size.minDimension * 0.44f).coerceAtLeast(110.dp.toPx())
            val center = Offset(size.width / 2f, size.height * animatedAuraY)
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        auraColor,
                        auraColor.copy(alpha = auraColor.alpha * 0.35f),
                        Color.Transparent,
                    ),
                    center = center,
                    radius = radius,
                ),
                radius = radius,
                center = center,
            )
        }

        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            // Quiet Open-Canvas Region Label + Frosted Readout Pill
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 4.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                AnimatedContent(
                    targetState = headerTitle,
                    transitionSpec = {
                        (fadeIn(tween(180)) + slideInVertically(tween(180)) { it / 3 }) togetherWith
                            (fadeOut(tween(120)) + slideOutVertically(tween(120)) { -it / 3 })
                    },
                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                    label = "headerTitleAnim",
                ) { title ->
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Surface(
                    shape = RoundedCornerShape(50),
                    color = MaterialTheme.colorScheme.surface.copy(alpha = if (isDark) 0.85f else 0.90f),
                    shadowElevation = if (isDark) 0.dp else 2.dp,
                    border = BorderStroke(
                        1.dp,
                        MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (isDark) 0.35f else 0.22f),
                    ),
                ) {
                    AnimatedContent(
                        targetState = readout,
                        transitionSpec = {
                            (fadeIn(tween(160)) + slideInVertically(tween(160)) { it / 2 }) togetherWith
                                (fadeOut(tween(100)) + slideOutVertically(tween(100)) { -it / 2 })
                        },
                        label = "readoutAnim",
                    ) { text ->
                        Text(
                            text = text,
                            fontFamily = VitalisMono,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp),
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(10.dp))

            // Free-Standing 3D Porcelain-Sage Sculpture (NO enclosing card box)
            BoxWithConstraints(
                modifier = Modifier
                    .widthIn(max = 228.dp)
                    .fillMaxWidth(0.62f)
                    .aspectRatio(414f / 1064f),
                contentAlignment = Alignment.Center,
            ) {
                val containerW = maxWidth
                val containerH = maxHeight

                // Natural oval floor contact shadow beneath the feet (inversely breathes)
                Canvas(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .offset(y = 8.dp)
                        .fillMaxWidth(0.76f)
                        .height(22.dp)
                        .graphicsLayer {
                            val shadowScale = 1.0f - (breatheFloat - 0.5f) * 0.14f
                            scaleX = shadowScale
                            scaleY = shadowScale
                            alpha = 0.85f + breatheFloat * 0.15f
                        },
                ) {
                    if (size.width <= 0f || size.height <= 0f) return@Canvas
                    val shadowPeak = if (isDark) {
                        Color.Black.copy(alpha = 0.62f)
                    } else {
                        Color(0xFF14331A).copy(alpha = 0.16f)
                    }
                    drawOval(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                shadowPeak,
                                shadowPeak.copy(alpha = shadowPeak.alpha * 0.40f),
                                Color.Transparent,
                            ),
                            center = Offset(size.width / 2f, size.height / 2f),
                            radius = (size.width / 2f).coerceAtLeast(1f),
                        ),
                        topLeft = Offset.Zero,
                        size = Size(size.width, size.height),
                    )
                }

                // Breathing + spring-zoomed sculpture layer holding image and pins together
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .graphicsLayer {
                            val breathScale = 1.0f + breatheFloat * 0.012f
                            scaleX = focusScale * breathScale
                            scaleY = focusScale * breathScale
                            translationY = (-3.5f + breatheFloat * 7.0f) * density + focusShiftYPx * density
                        },
                ) {
                    // 3D Porcelain-Sage Anatomical Sculpture
                    Image(
                        painter = painterResource(id = R.drawable.anatomical_figure),
                        contentDescription = "3D sculptural anatomical body model",
                        contentScale = ContentScale.Fit,
                        colorFilter = darkImageFilter,
                        modifier = Modifier.fillMaxSize(),
                    )

                    // 5 Glowing Tactile Biometric Nodes (44.dp tap targets)
                    HOTSPOT_NODES.forEach { node ->
                        val isActive = selectedZone == node.zone
                        val dotSize by animateDpAsState(
                            targetValue = if (isActive) 14.dp else 10.dp,
                            animationSpec = spring(
                                dampingRatio = 0.55f,
                                stiffness = Spring.StiffnessMedium,
                            ),
                            label = "dotSize_${node.zone}",
                        )
                        val ringColor = if (isActive) {
                            if (isDark) Color(0xFF152018) else Color.White
                        } else {
                            MaterialTheme.colorScheme.primary.copy(alpha = 0.48f)
                        }
                        val dotColor = if (isActive) {
                            MaterialTheme.colorScheme.primary
                        } else {
                            if (isDark) Color(0xFFD8EBD6) else Color.White.copy(alpha = 0.95f)
                        }
                        val secondPulse = (pulseProgress + 0.5f) % 1f

                        Box(
                            modifier = Modifier
                                .align(Alignment.TopStart)
                                .offset(
                                    x = containerW * node.pinX - 22.dp,
                                    y = containerH * node.pinY - 22.dp,
                                )
                                .size(44.dp)
                                .clip(CircleShape)
                                .semantics {
                                    contentDescription = "Inspect ${node.fullLabel}"
                                    selected = isActive
                                }
                                .clickable(
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                    role = Role.Button,
                                    onClick = {
                                        onSelectZone(if (isActive) null else node.zone)
                                    },
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            if (isActive) {
                                Box(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .graphicsLayer {
                                            val s = 0.72f + pulseProgress * 1.02f
                                            scaleX = s
                                            scaleY = s
                                            alpha = (1f - pulseProgress) * 0.52f
                                        }
                                        .clip(CircleShape)
                                        .background(MaterialTheme.colorScheme.primary),
                                )
                                Box(
                                    modifier = Modifier
                                        .size(28.dp)
                                        .graphicsLayer {
                                            val s = 0.72f + secondPulse * 1.02f
                                            scaleX = s
                                            scaleY = s
                                            alpha = (1f - secondPulse) * 0.36f
                                        }
                                        .clip(CircleShape)
                                        .background(MaterialTheme.colorScheme.primary),
                                )
                            }

                            Box(
                                modifier = Modifier
                                    .size(dotSize)
                                    .then(
                                        if (isActive) {
                                            Modifier.shadow(elevation = 4.dp, shape = CircleShape)
                                        } else {
                                            Modifier
                                        },
                                    )
                                    .clip(CircleShape)
                                    .background(dotColor)
                                    .border(
                                        width = if (isActive) 3.5.dp else 2.dp,
                                        color = ringColor,
                                        shape = CircleShape,
                                    ),
                            )
                        }
                    }
                }
            }

            Spacer(modifier = Modifier.height(16.dp))

            // Floating 6-Segment Sliding Spring Pill Bar directly beneath the sculpture
            Surface(
                shape = RoundedCornerShape(50),
                color = MaterialTheme.colorScheme.surface.copy(alpha = if (isDark) 0.90f else 0.94f),
                shadowElevation = if (isDark) 0.dp else 5.dp,
                border = BorderStroke(
                    1.dp,
                    MaterialTheme.colorScheme.outlineVariant.copy(alpha = if (isDark) 0.35f else 0.22f),
                ),
                modifier = Modifier
                    .widthIn(max = 340.dp)
                    .fillMaxWidth(),
            ) {
                val activeIndex = ZONE_SEGMENTS.indexOfFirst { it.zone == selectedZone }.coerceAtLeast(0)
                BoxWithConstraints(modifier = Modifier.padding(4.dp)) {
                    val segGap = 2.dp
                    val segCount = ZONE_SEGMENTS.size
                    val segWidth = (maxWidth - segGap * (segCount - 1)) / segCount
                    val pillOffset by animateDpAsState(
                        targetValue = (segWidth + segGap) * activeIndex,
                        animationSpec = spring(
                            dampingRatio = 0.72f,
                            stiffness = Spring.StiffnessMediumLow,
                        ),
                        label = "zonePillOffset",
                    )

                    Box(
                        modifier = Modifier
                            .offset(x = pillOffset)
                            .width(segWidth)
                            .height(32.dp)
                            .clip(RoundedCornerShape(50))
                            .background(MaterialTheme.colorScheme.primary),
                    )

                    Row(
                        modifier = Modifier.fillMaxWidth().height(32.dp),
                        horizontalArrangement = Arrangement.spacedBy(segGap),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        ZONE_SEGMENTS.forEach { seg ->
                            val active = selectedZone == seg.zone
                            val labelColor by animateColorAsState(
                                targetValue = if (active) {
                                    MaterialTheme.colorScheme.onPrimary
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                animationSpec = tween(180),
                                label = "zoneLabel_${seg.label}",
                            )
                            Box(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxHeight()
                                    .clip(RoundedCornerShape(50))
                                    .clickable(
                                        role = Role.Tab,
                                        onClick = { onSelectZone(seg.zone) },
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = seg.label,
                                    fontSize = 11.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = labelColor,
                                    textAlign = TextAlign.Center,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
