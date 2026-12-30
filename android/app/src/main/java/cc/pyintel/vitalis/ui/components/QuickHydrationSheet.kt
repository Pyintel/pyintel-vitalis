package cc.pyintel.vitalis.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.LocalDrink
import androidx.compose.material.icons.rounded.WaterDrop
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.ui.theme.VitalisMono

/**
 * Tap-grid hydration quick-log bottom sheet (inspired by Ref 4, zero mascot clutter).
 */
@Composable
fun QuickHydrationSheet(
    currentLiters: Double,
    goalLiters: Double = 3.0,
    isImperial: Boolean,
    onAddLiters: (Double) -> Unit,
    onDismiss: () -> Unit,
) {
    val waterColor = VitalisVizColors.hydration()
    val presetsLiters = remember(isImperial) {
        if (isImperial) {
            listOf(0.237, 0.355, 0.473, 0.591, 0.710, 0.946) // 8, 12, 16, 20, 24, 32 oz
        } else {
            listOf(0.1, 0.2, 0.3, 0.4, 0.5, 0.6) // 100..600 ml
        }
    }
    var selectedLiters by remember { mutableDoubleStateOf(presetsLiters[2]) }

    fun formatAmount(liters: Double): String = if (isImperial) {
        "${(liters * 33.814).toInt()} oz"
    } else {
        "${(liters * 1000).toInt()} ml"
    }

    VitalisDetailSheet(
        title = "Log Water",
        subtitle = if (isImperial) {
            "Today: ${(currentLiters * 33.814).formatUs(0)} / ${(goalLiters * 33.814).formatUs(0)} oz"
        } else {
            "Today: ${currentLiters.formatUs(2)} / ${goalLiters.formatUs(1)} L"
        },
        onDismiss = onDismiss,
    ) {
        GradientProgressBar(
            progress = (currentLiters / goalLiters.coerceAtLeast(0.1)).toFloat(),
            height = 10.dp,
            startColor = waterColor.copy(alpha = 0.75f),
            endColor = waterColor,
            thumbIcon = Icons.Rounded.WaterDrop,
        )

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            presetsLiters.chunked(3).forEach { rowItems ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    rowItems.forEach { amountL ->
                        val selected = selectedLiters == amountL
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (selected) {
                                waterColor.copy(alpha = 0.14f)
                            } else {
                                MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)
                            },
                            border = BorderStroke(
                                width = if (selected) 1.5.dp else 1.dp,
                                color = if (selected) {
                                    waterColor
                                } else {
                                    MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)
                                },
                            ),
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(12.dp))
                                .clickable { selectedLiters = amountL },
                        ) {
                            Column(
                                modifier = Modifier.padding(vertical = 14.dp, horizontal = 6.dp),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(
                                    imageVector = Icons.Rounded.LocalDrink,
                                    contentDescription = null,
                                    tint = if (selected) waterColor else MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.size(22.dp),
                                )
                                Text(
                                    text = formatAmount(amountL),
                                    fontFamily = VitalisMono,
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                            }
                        }
                    }
                }
            }
        }

        Button(
            onClick = {
                onAddLiters(selectedLiters)
                onDismiss()
            },
            shape = RoundedCornerShape(10.dp),
            colors = ButtonDefaults.buttonColors(containerColor = waterColor),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = "Add ${formatAmount(selectedLiters)}",
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(vertical = 4.dp),
            )
        }
    }
}
