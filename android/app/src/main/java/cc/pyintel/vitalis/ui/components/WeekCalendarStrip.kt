package cc.pyintel.vitalis.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.pyintel.vitalis.ui.theme.VitalisMono
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

/**
 * Compact 7-day horizontal calendar strip (inspired by Ref 1 & Ref 3).
 * Shows the rolling week ending today with dot indicators for days that have logs.
 */
@Composable
fun WeekCalendarStrip(
    selectedDate: LocalDate,
    onSelectDate: (LocalDate) -> Unit,
    loggedDates: Set<LocalDate> = emptySet(),
    modifier: Modifier = Modifier,
) {
    val today = remember { LocalDate.now() }
    val days = remember(today) { (6 downTo 0).map { today.minusDays(it.toLong()) } }

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        days.forEach { day ->
            val isSelected = day == selectedDate
            val isToday = day == today
            val hasLog = day in loggedDates
            val dayLabel = if (isToday) {
                "Today"
            } else {
                day.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.US)
            }

            Surface(
                shape = RoundedCornerShape(10.dp),
                color = when {
                    isSelected -> MaterialTheme.colorScheme.primary
                    else -> MaterialTheme.colorScheme.surface
                },
                border = BorderStroke(
                    width = 1.dp,
                    color = when {
                        isSelected -> MaterialTheme.colorScheme.primary
                        isToday -> MaterialTheme.colorScheme.primary.copy(alpha = 0.55f)
                        else -> MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.55f)
                    },
                ),
                modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(10.dp))
                    .clickable { onSelectDate(day) },
            ) {
                Column(
                    modifier = Modifier.padding(vertical = 8.dp, horizontal = 2.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = dayLabel,
                        fontSize = 9.sp,
                        fontWeight = if (isSelected || isToday) FontWeight.Bold else FontWeight.Medium,
                        color = if (isSelected) {
                            MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.85f)
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        maxLines = 1,
                    )
                    Text(
                        text = "${day.dayOfMonth}",
                        fontFamily = VitalisMono,
                        fontSize = 13.sp,
                        fontWeight = FontWeight.Bold,
                        color = if (isSelected) {
                            MaterialTheme.colorScheme.onPrimary
                        } else {
                            MaterialTheme.colorScheme.onSurface
                        },
                    )
                    Box(
                        modifier = Modifier
                            .size(4.dp)
                            .clip(CircleShape)
                            .background(
                                when {
                                    hasLog && isSelected -> MaterialTheme.colorScheme.onPrimary
                                    hasLog -> MaterialTheme.colorScheme.primary
                                    else -> MaterialTheme.colorScheme.surface.copy(alpha = 0f)
                                },
                            ),
                    )
                }
            }
        }
    }
}
