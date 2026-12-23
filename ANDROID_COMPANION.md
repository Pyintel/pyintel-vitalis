# PyIntel Vitalis — Native Kotlin Jetpack Compose Android App (`android/`)

PyIntel Vitalis now includes a **100% native Kotlin + Jetpack Compose Android app** (`cc.pyintel.vitalis`) under `android/`, built to use native Android performance and hardware directly—no WebView wrapper.

## Native Stack
- **UI:** Jetpack Compose + Material 3 (Organic Tech Harmony light & dark themes)
- **Camera:** CameraX (`1.4.1`) with live `PreviewView`, `ImageCapture`, `ImageAnalysis`, Ghost Guide overlay, front/rear switch, and EXIF rotation handling
- **On-Device AI:** ML Kit Pose Detection (`18.0.0-beta5`) for live A-pose readiness HUD and Dual-View Caliper Lab plane auto-detection
- **Sensors:** `PitchLevelSensor` (gravity/accelerometer) for real-time vertical camera tilt guidance (`LEVEL 0°`)
- **Health Connect:** Native `HealthConnectClient` integration for one-tap import of weight, height, resting heart rate, body fat %, and daily steps
- **Security & Privacy:** `BiometricPrompt` (fingerprint / face / device PIN) scan vault lock; scan JPEGs stored privately in `filesDir/vitalis_scans/` (never added to Gallery, never uploaded, `allowBackup="false"`)
- **Interoperability:** Native HL7 FHIR R4 JSON `Bundle` export via Android Share sheet

## Build & Run

From `p:\Projects\Pyintel\Pyintel\pyintel-vitalis\android`:

```powershell
# Run JUnit unit tests + build debug APK
.\gradlew.bat testDebugUnitTest assembleDebug

# Install directly onto a connected Android phone
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

Or open `p:\Projects\Pyintel\Pyintel\pyintel-vitalis\android` directly in **Android Studio**.
