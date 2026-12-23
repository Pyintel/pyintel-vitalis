package cc.pyintel.vitalis.ui.theme

import android.app.Activity
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.core.view.WindowCompat
import cc.pyintel.vitalis.domain.ThemeMode

private val LightColors = lightColorScheme(
    primary = Color(0xFF145323),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFCDEEC9),
    onPrimaryContainer = Color(0xFF0A2E12),
    secondary = Color(0xFF1F7A34),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFDCF5DC),
    onSecondaryContainer = Color(0xFF0E3916),
    tertiary = Color(0xFF9E2A56),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFCDDE7),
    onTertiaryContainer = Color(0xFF3E081E),
    background = Color(0xFFF4F8F1),
    onBackground = Color(0xFF141C16),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF141C16),
    surfaceVariant = Color(0xFFEAF1E6),
    onSurfaceVariant = Color(0xFF475548),
    outline = Color(0xFF6B7B6B),
    outlineVariant = Color(0xFFCED8CB),
    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFDAD6),
    onErrorContainer = Color(0xFF410002),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF7EE081),
    onPrimary = Color(0xFF06290C),
    primaryContainer = Color(0xFF184420),
    onPrimaryContainer = Color(0xFFBDF7BD),
    secondary = Color(0xFF67D471),
    onSecondary = Color(0xFF05270A),
    secondaryContainer = Color(0xFF1B3A20),
    onSecondaryContainer = Color(0xFFB8F5BA),
    tertiary = Color(0xFFF48FB1),
    onTertiary = Color(0xFF44001E),
    tertiaryContainer = Color(0xFF660E32),
    onTertiaryContainer = Color(0xFFFFD9E3),
    background = Color(0xFF0B100C),
    onBackground = Color(0xFFE7F0E4),
    surface = Color(0xFF111813),
    onSurface = Color(0xFFE7F0E4),
    surfaceVariant = Color(0xFF19241B),
    onSurfaceVariant = Color(0xFFAAB9A8),
    outline = Color(0xFF768775),
    outlineVariant = Color(0xFF28352A),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF93000A),
    onErrorContainer = Color(0xFFFFDAD6),
)

val VitalisMono = FontFamily.Monospace

private val VitalisTypography = Typography(
    headlineMedium = TextStyle(fontSize = 26.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.4).sp),
    titleLarge = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.Bold),
    titleMedium = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.Bold),
    bodyMedium = TextStyle(fontSize = 13.sp, lineHeight = 19.sp),
    labelMedium = TextStyle(fontSize = 12.sp, fontWeight = FontWeight.SemiBold),
    labelSmall = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold),
)

@Composable
fun VitalisTheme(
    themeMode: ThemeMode = ThemeMode.AUTO,
    content: @Composable () -> Unit,
) {
    val isDark = when (themeMode) {
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
        ThemeMode.AUTO -> isSystemInDarkTheme()
    }
    val view = LocalView.current
    if (!view.isInEditMode) {
        SideEffect {
            val window = (view.context as? Activity)?.window ?: return@SideEffect
            val controller = WindowCompat.getInsetsController(window, view)
            controller.isAppearanceLightStatusBars = !isDark
            controller.isAppearanceLightNavigationBars = !isDark
        }
    }
    MaterialTheme(
        colorScheme = if (isDark) DarkColors else LightColors,
        typography = VitalisTypography,
        content = content,
    )
}
