package cc.pyintel.vitalis.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.ui.theme.VitalisMono
import kotlin.math.max
import kotlin.math.min

/**
 * Semantic chart/data-viz colors used strictly inside gauges, arcs, and sparklines.
 * Surfaces and chrome remain neutral stone / slate-charcoal.
 */
object VitalisVizColors {
    @Composable
    fun calories(): Color = if (isDark()) Color(0xFFFB923C) else Color(0xFFEA580C)

    @Composable
    fun sleep(): Color = if (isDark()) Color(0xFF818CF8) else Color(0xFF4F46E5)

    @Composable
    fun heart(): Color = if (isDark()) Color(0xFFFB7185) else Color(0xFFBE123C)

    @Composable
    fun hydration(): Color = if (isDark()) Color(0xFF38BDF8) else Color(0xFF0284C7)

    @Composable
    fun protein(): Color = if (isDark()) Color(0xFF4ADE80) else Color(0xFF15803D)

    @Composable
    fun carbs(): Color = if (isDark()) Color(0xFF60A5FA) else Color(0xFF2563EB)

    @Composable
    fun fat(): Color = if (isDark()) Color(0xFFFBBF24) else Color(0xFFD97706)

    @Composable
    private fun isDark(): Boolean = MaterialTheme.colorScheme.background.luminance() < 0.5f
}

/**
 * Thick rounded open-arc hero ring (inspired by Ref 3) showing kcal left or consumed.
 */
@Composable
fun CalorieArcGauge(
    consumed: Double,
    target: Double,
    modifier: Modifier = Modifier,
    size: Dp = 200.dp,
    strokeWidth: Dp = 20.dp,
    accentColor: Color = MaterialTheme.colorScheme.primary,
) {
    val safeTarget = max(1.0, target)
    val rawRatio = (consumed / safeTarget).coerceIn(0.0, 1.0).toFloat()
    val animatedRatio by animateFloatAsState(
        targetValue = rawRatio,
        animationSpec = tween(durationMillis = 550, easing = FastOutSlowInEasing),
        label = "calorieArc",
    )
    val remaining = (safeTarget - consumed).toInt()
    val trackColor = MaterialTheme.colorScheme.surfaceVariant
    val isOver = consumed > safeTarget
    val activeColor = if (isOver) VitalisVizColors.heart() else accentColor

    Box(
        modifier = modifier.size(size),
        contentAlignment = Alignment.Center,
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val strokePx = strokeWidth.toPx()
            val inset = strokePx / 2f
            val arcSize = Size(this.size.width - strokePx, this.size.height - strokePx)
            val startAngle = 140f
            val totalSweep = 260f

            drawArc(
                color = trackColor,
                startAngle = startAngle,
                sweepAngle = totalSweep,
                useCenter = false,
                topLeft = Offset(inset, inset),
                size = arcSize,
                style = Stroke(width = strokePx, cap = StrokeCap.Round),
            )
            if (animatedRatio > 0.005f) {
                drawArc(
                    color = activeColor,
                    startAngle = startAngle,
                    sweepAngle = totalSweep * animatedRatio,
                    useCenter = false,
                    topLeft = Offset(inset, inset),
                    size = arcSize,
                    style = Stroke(width = strokePx, cap = StrokeCap.Round),
                )
            }
        }

        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                text = if (isOver) "+${(-remaining)}" else "$remaining",
                fontFamily = VitalisMono,
                fontSize = 36.sp,
                fontWeight = FontWeight.Bold,
                color = if (isOver) activeColor else MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = if (isOver) "kcal over ${target.toInt()}" else "kcal left of ${target.toInt()}",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

/**
 * Horizontal rounded progress bar with smooth semantic gradient fill and optional thumb icon.
 */
@Composable
fun GradientProgressBar(
    progress: Float,
    modifier: Modifier = Modifier,
    height: Dp = 10.dp,
    startColor: Color = VitalisVizColors.calories(),
    endColor: Color = MaterialTheme.colorScheme.primary,
    thumbIcon: ImageVector? = null,
) {
    val clamped = progress.coerceIn(0f, 1f)
    val animated by animateFloatAsState(
        targetValue = clamped,
        animationSpec = tween(durationMillis = 480, easing = FastOutSlowInEasing),
        label = "gradientProgress",
    )
    val trackColor = MaterialTheme.colorScheme.surfaceVariant
    val thumbBg = if (animated >= 0.9f) endColor else startColor

    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(maxOf(height, if (thumbIcon != null) 24.dp else height)),
        contentAlignment = Alignment.CenterStart,
    ) {
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(height)
                .clip(RoundedCornerShape(50)),
        ) {
            drawRoundRect(
                color = trackColor,
                size = size,
                cornerRadius = CornerRadius(size.height / 2f, size.height / 2f),
            )
            val fillWidth = (size.width * animated).coerceAtLeast(if (animated > 0f) size.height else 0f)
            if (fillWidth > 0f) {
                drawRoundRect(
                    brush = Brush.horizontalGradient(listOf(startColor, endColor)),
                    size = Size(fillWidth, size.height),
                    cornerRadius = CornerRadius(size.height / 2f, size.height / 2f),
                )
            }
        }
        if (thumbIcon != null) {
            Row(modifier = Modifier.fillMaxWidth()) {
                if (animated > 0.04f) {
                    Box(modifier = Modifier.weight(animated.coerceAtLeast(0.01f)))
                }
                Surface(
                    shape = CircleShape,
                    color = thumbBg,
                    modifier = Modifier.size(22.dp),
                ) {
                    Icon(
                        imageVector = thumbIcon,
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.padding(4.dp),
                    )
                }
                if (animated < 0.96f) {
                    Box(modifier = Modifier.weight((1f - animated).coerceAtLeast(0.01f)))
                }
            }
        }
    }
}

/**
 * Minimal vertical rounded bar equalizer for sleep duration rhythm.
 */
@Composable
fun SleepRhythmBars(
    hours: List<Double>,
    modifier: Modifier = Modifier,
    barColor: Color = VitalisVizColors.sleep(),
    targetHours: Double = 8.0,
) {
    val safeValues = if (hours.isEmpty()) listOf(0.0) else hours.takeLast(10)
    val maxVal = max(targetHours, safeValues.maxOrNull() ?: targetHours).coerceAtLeast(1.0)
    val trackColor = MaterialTheme.colorScheme.surfaceVariant

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(54.dp),
    ) {
        val count = safeValues.size
        val gapPx = 6.dp.toPx()
        val barWidth = ((size.width - gapPx * (count - 1)) / count).coerceAtLeast(4.dp.toPx())
        safeValues.forEachIndexed { idx, value ->
            val x = idx * (barWidth + gapPx)
            val fraction = (value / maxVal).toFloat().coerceIn(0.08f, 1f)
            val barH = size.height * fraction
            val y = (size.height - barH) / 2f
            drawRoundRect(
                color = if (value > 0.0) barColor else trackColor,
                topLeft = Offset(x, y),
                size = Size(barWidth, barH),
                cornerRadius = CornerRadius(barWidth / 2f, barWidth / 2f),
            )
        }
    }
}

/**
 * Two-tone horizontal comparison bar for Heart Rate / Range / Load.
 */
@Composable
fun RangeComparisonBar(
    current: Double,
    minVal: Double,
    maxVal: Double,
    modifier: Modifier = Modifier,
    accentColor: Color = VitalisVizColors.heart(),
    labelLeft: String? = null,
    labelRight: String? = null,
) {
    val span = (maxVal - minVal).coerceAtLeast(1.0)
    val ratio = ((current - minVal) / span).toFloat().coerceIn(0.12f, 0.92f)
    val animated by animateFloatAsState(
        targetValue = ratio,
        animationSpec = tween(durationMillis = 480, easing = FastOutSlowInEasing),
        label = "rangeBar",
    )
    val trackColor = MaterialTheme.colorScheme.surfaceVariant

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(30.dp)
                .clip(RoundedCornerShape(8.dp)),
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val splitX = size.width * animated
                drawRoundRect(
                    color = trackColor,
                    size = size,
                    cornerRadius = CornerRadius(8.dp.toPx(), 8.dp.toPx()),
                )
                drawRoundRect(
                    color = accentColor.copy(alpha = 0.92f),
                    size = Size(splitX, size.height),
                    cornerRadius = CornerRadius(8.dp.toPx(), 8.dp.toPx()),
                )
            }
            Row(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 10.dp),
                horizontalArrangement = Arrangement.Start,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = labelLeft ?: "${current.toInt()}",
                    fontFamily = VitalisMono,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                )
            }
        }
        if (labelRight != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = "${minVal.toInt()}",
                    fontFamily = VitalisMono,
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    text = "${maxVal.toInt()} bpm",
                    fontFamily = VitalisMono,
                    fontSize = 10.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

/**
 * Compact hairline sparkline with optional dashed target line for Weight & BMI bento tiles.
 */
@Composable
fun CompactSparkline(
    values: List<Double>,
    modifier: Modifier = Modifier,
    lineColor: Color = MaterialTheme.colorScheme.primary,
    targetValue: Double? = null,
    height: Dp = 56.dp,
) {
    if (values.size < 2) {
        Box(modifier = modifier.fillMaxWidth().height(height))
        return
    }
    val allVals = if (targetValue != null) values + targetValue else values
    val minV = allVals.minOrNull() ?: 0.0
    val maxV = allVals.maxOrNull() ?: 1.0
    val span = max(0.5, maxV - minV)
    val guideColor = MaterialTheme.colorScheme.outlineVariant

    Canvas(
        modifier = modifier
            .fillMaxWidth()
            .height(height),
    ) {
        val pad = 6.dp.toPx()
        val w = (size.width - pad * 2).coerceAtLeast(1f)
        val h = (size.height - pad * 2).coerceAtLeast(1f)
        val stepX = w / (values.size - 1).coerceAtLeast(1)

        if (targetValue != null) {
            val ty = pad + h - (((targetValue - minV) / span).toFloat().coerceIn(0f, 1f) * h)
            drawLine(
                color = guideColor,
                start = Offset(pad, ty),
                end = Offset(size.width - pad, ty),
                strokeWidth = 1.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f), 0f),
            )
        }

        val path = Path()
        val pts = values.mapIndexed { idx, v ->
            val x = pad + idx * stepX
            val y = pad + h - (((v - minV) / span).toFloat().coerceIn(0f, 1f) * h)
            Offset(x, y)
        }
        pts.forEachIndexed { idx, pt ->
            if (idx == 0) path.moveTo(pt.x, pt.y) else path.lineTo(pt.x, pt.y)
        }
        drawPath(
            path = path,
            color = lineColor,
            style = Stroke(width = 2.25.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
        )
        pts.forEachIndexed { idx, pt ->
            val r = if (idx == pts.lastIndex) 4.dp.toPx() else 2.2.dp.toPx()
            drawCircle(color = lineColor, radius = r, center = pt)
        }
    }
}

/**
 * Compact horizontal macro bar with label + logged / target g readout.
 */
@Composable
fun MacroProgressTile(
    label: String,
    loggedGrams: Double,
    targetGrams: Double,
    accentColor: Color,
    modifier: Modifier = Modifier,
) {
    val ratio = (loggedGrams / max(1.0, targetGrams)).toFloat().coerceIn(0f, 1f)
    val trackColor = MaterialTheme.colorScheme.surfaceVariant
    Column(
        modifier = modifier,
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(
            text = label,
            fontSize = 11.sp,
            fontWeight = FontWeight.Medium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(50)),
        ) {
            drawRoundRect(
                color = trackColor,
                size = size,
                cornerRadius = CornerRadius(size.height / 2f, size.height / 2f),
            )
            if (ratio > 0f) {
                drawRoundRect(
                    color = accentColor,
                    size = Size(min(size.width, (size.width * ratio).coerceAtLeast(size.height)), size.height),
                    cornerRadius = CornerRadius(size.height / 2f, size.height / 2f),
                )
            }
        }
        Row(
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(
                text = "${loggedGrams.toInt()}",
                fontFamily = VitalisMono,
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = "/${targetGrams.toInt()}g",
                fontFamily = VitalisMono,
                fontSize = 10.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
