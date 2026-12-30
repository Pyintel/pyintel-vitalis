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
    primaryContainer = Color(0xFFE2F5E5),
    onPrimaryContainer = Color(0xFF0A2E12),
    secondary = Color(0xFF1B662C),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFE3F0E5),
    onSecondaryContainer = Color(0xFF11451D),
    tertiary = Color(0xFF9E2A56),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFFFE0E8),
    onTertiaryContainer = Color(0xFF3D001B),
    background = Color(0xFFF5F6F4),
    onBackground = Color(0xFF141715),
    surface = Color(0xFFFFFFFF),
    onSurface = Color(0xFF141715),
    surfaceVariant = Color(0xFFF0F1EE),
    onSurfaceVariant = Color(0xFF555C57),
    outline = Color(0xFF79807A),
    outlineVariant = Color(0xFFD4D8D2),
    error = Color(0xFFB42318),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFEE4E2),
    onErrorContainer = Color(0xFF7A1811),
)

private val DarkColors = darkColorScheme(
    primary = Color(0xFF5CC46D),
    onPrimary = Color(0xFF06210B),
    primaryContainer = Color(0xFF1A4D24),
    onPrimaryContainer = Color(0xFFC9F0CE),
    secondary = Color(0xFF4FB360),
    onSecondary = Color(0xFF06210B),
    secondaryContainer = Color(0xFF18301D),
    onSecondaryContainer = Color(0xFFB5E6BC),
    tertiary = Color(0xFFEA8EB0),
    onTertiary = Color(0xFF3D001B),
    tertiaryContainer = Color(0xFF661D3B),
    onTertiaryContainer = Color(0xFFFFD9E3),
    background = Color(0xFF0E1110),
    onBackground = Color(0xFFECEDE9),
    surface = Color(0xFF141816),
    onSurface = Color(0xFFECEDE9),
    surfaceVariant = Color(0xFF1D221F),
    onSurfaceVariant = Color(0xFF9BA39D),
    outline = Color(0xFF6B736D),
    outlineVariant = Color(0xFF29302C),
    error = Color(0xFFF97066),
    onError = Color(0xFF490B08),
    errorContainer = Color(0xFF55160C),
    onErrorContainer = Color(0xFFFEE4E2),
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
