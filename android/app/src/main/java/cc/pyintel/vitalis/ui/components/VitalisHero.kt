package cc.pyintel.vitalis.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.ui.theme.VitalisMono
import kotlin.math.max

/** Brand motif colors borrowed from the lime / black sticker language. */
object VitalisBrand {
    val Lime = Color(0xFFC7F23A)
    val LimeGreen = Color(0xFF5CD94F)
    val Ink = Color(0xFF0B0F0C)
}

/**
 * Rotated capsule "sticker" used as the identity motif (e.g. `HR 94`, `BMI 32.1`).
 */
@Composable
fun VitalisSticker(
    text: String,
    modifier: Modifier = Modifier,
    background: Color = VitalisBrand.Lime,
    contentColor: Color = VitalisBrand.Ink,
    rotation: Float = 0f,
) {
    Box(
        modifier = modifier
            .rotate(rotation)
            .clip(RoundedCornerShape(50))
            .background(background)
            .padding(horizontal = 14.dp, vertical = 7.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = text,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            color = contentColor,
            maxLines = 1,
        )
    }
}

/**
 * Soft vertical gradient wrapper that holds the hero. Content below it sits on the plain canvas.
 */
@Composable
fun VitalisGradientHero(
    modifier: Modifier = Modifier,
    tint: Color = MaterialTheme.colorScheme.primary,
    content: @Composable () -> Unit,
) {
    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(
                Brush.verticalGradient(
                    0f to tint.copy(alpha = 0.16f),
                    0.65f to tint.copy(alpha = 0.05f),
                    1f to Color.Transparent,
                ),
            ),
    ) {
        content()
    }
}

/**
 * One confident number: small label, huge value, quiet delta line.
 */
@Composable
fun HeroValue(
    label: String,
    value: String,
    unit: String?,
    deltaLine: String?,
    modifier: Modifier = Modifier,
    deltaColor: Color = MaterialTheme.colorScheme.onSurfaceVariant,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = label,
            fontSize = 15.sp,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                text = value,
                fontFamily = FontFamily.SansSerif,
                fontSize = 60.sp,
                lineHeight = 64.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = (-2.5).sp,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
            )
            if (unit != null) {
                Text(
                    text = unit,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.Medium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(bottom = 12.dp),
                )
            }
        }
        if (deltaLine != null) {
            Text(
                text = deltaLine,
                fontFamily = VitalisMono,
                fontSize = 12.sp,
                fontWeight = FontWeight.Medium,
                color = deltaColor,
            )
        }
    }
}

/**
 * Edge-to-edge sparkline: no axes, no grid, single stroke, touch-and-drag scrubs a value.
 * [onScrub] receives the point index while a finger is down and `null` on release.
 */
@Composable
fun EdgeSparkline(
    values: List<Double>,
    modifier: Modifier = Modifier,
    height: Dp = 150.dp,
    lineColor: Color = VitalisBrand.LimeGreen,
    bleed: Dp = 0.dp,
    onScrub: (Int?) -> Unit = {},
) {
    var scrubIdx by remember(values) { mutableStateOf<Int?>(null) }
    val guide = MaterialTheme.colorScheme.onSurface

    Box(
        modifier = modifier
            .layout { measurable, constraints ->
                val extra = (bleed * 2).roundToPx()
                val placeable = measurable.measure(
                    constraints.copy(
                        minWidth = constraints.maxWidth + extra,
                        maxWidth = constraints.maxWidth + extra,
                    ),
                )
                layout(constraints.maxWidth, placeable.height) {
                    placeable.place(-extra / 2, 0)
                }
            }
            .fillMaxWidth()
            .height(height)
            .pointerInput(values) {
                if (values.size < 2) return@pointerInput
                fun idxFor(x: Float): Int {
                    val frac = (x / size.width).coerceIn(0f, 1f)
                    return (frac * (values.size - 1)).toInt().coerceIn(0, values.size - 1)
                }
                detectHorizontalDragGestures(
                    onDragStart = { o -> idxFor(o.x).also { scrubIdx = it; onScrub(it) } },
                    onDragEnd = { scrubIdx = null; onScrub(null) },
                    onDragCancel = { scrubIdx = null; onScrub(null) },
                    onHorizontalDrag = { change, _ ->
                        idxFor(change.position.x).also { scrubIdx = it; onScrub(it) }
                    },
                )
            }
            .pointerInput(values) {
                if (values.size < 2) return@pointerInput
                detectTapGestures(
                    onPress = { o ->
                        val frac = (o.x / size.width).coerceIn(0f, 1f)
                        val i = (frac * (values.size - 1)).toInt().coerceIn(0, values.size - 1)
                        scrubIdx = i
                        onScrub(i)
                        tryAwaitRelease()
                        scrubIdx = null
                        onScrub(null)
                    },
                )
            },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            if (values.size < 2) return@Canvas
            val minV = values.min()
            val maxV = values.max()
            val span = max(0.001, maxV - minV)
            val padY = 14.dp.toPx()
            val h = size.height - padY * 2
            val stepX = size.width / (values.size - 1)
            val pts = values.mapIndexed { i, v ->
                Offset(i * stepX, padY + h - (((v - minV) / span).toFloat() * h))
            }
            val path = Path().apply {
                pts.forEachIndexed { i, p ->
                    if (i == 0) moveTo(p.x, p.y) else {
                        val prev = pts[i - 1]
                        val cx = (prev.x + p.x) / 2f
                        cubicTo(cx, prev.y, cx, p.y, p.x, p.y)
                    }
                }
            }
            drawPath(
                path = path,
                color = lineColor,
                style = Stroke(width = 3.5.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round),
            )
            scrubIdx?.let { i ->
                val p = pts[i]
                drawLine(
                    color = guide,
                    start = Offset(p.x, 0f),
                    end = Offset(p.x, size.height),
                    strokeWidth = 1.5.dp.toPx(),
                )
                drawCircle(color = guide, radius = 5.dp.toPx(), center = p)
                drawCircle(color = lineColor, radius = 3.dp.toPx(), center = p)
            }
        }
    }
}

/**
 * Gray pill row (`1W 1M 3M 1Y ALL`); active option is a darker capsule.
 */
@Composable
fun RangePills(
    options: List<String>,
    selected: String,
    onSelect: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
    ) {
        options.forEach { opt ->
            val active = opt == selected
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(
                        if (active) {
                            MaterialTheme.colorScheme.onSurface.copy(alpha = 0.14f)
                        } else {
                            MaterialTheme.colorScheme.onSurface.copy(alpha = 0.06f)
                        },
                    )
                    .clickable { onSelect(opt) }
                    .padding(horizontal = 16.dp, vertical = 9.dp),
                contentAlignment = Alignment.Center,
            ) {
                Text(
                    text = opt,
                    fontSize = 13.sp,
                    fontWeight = if (active) FontWeight.Bold else FontWeight.Medium,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }
}
