export interface NativeScanCapabilities {
  isNative: boolean;
  camera: boolean;
  healthConnect: boolean;
  biometricLock: boolean;
}

export interface NativeHealthConnectSummary {
  syncedAt: string;
  weightKg?: number;
  restingHrBpm?: number;
  dailySteps?: number;
  sleepHours?: number;
}

interface CapacitorLike {
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
}

function getCapacitor(): CapacitorLike | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as Window & { Capacitor?: CapacitorLike }).Capacitor;
  return cap && typeof cap === 'object' ? cap : null;
}

export function isNativeMobile(): boolean {
  const cap = getCapacitor();
  return Boolean(cap?.isNativePlatform?.() === true);
}

/**
 * Reports native capabilities so Capacitor Android plugins
 * (@capacitor/camera, Health Connect, biometric lock) drop in seamlessly.
 */
export function getNativeCapabilities(): NativeScanCapabilities {
  const cap = getCapacitor();
  const isNative = Boolean(cap?.isNativePlatform?.() === true);
  const webCamera =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

  return {
    isNative,
    camera: isNative ? Boolean(cap?.isPluginAvailable?.('Camera') || webCamera) : webCamera,
    healthConnect: isNative && Boolean(cap?.isPluginAvailable?.('HealthConnect')),
    biometricLock:
      isNative &&
      Boolean(
        cap?.isPluginAvailable?.('NativeBiometric') ||
          cap?.isPluginAvailable?.('BiometricAuth')
      ),
  };
}

/**
 * Opens the native Android camera via @capacitor/camera when running inside
 * the Capacitor wrapper and returns a JPEG data URL, or null on cancel/web.
 */
export async function captureNativePhoto(): Promise<string | null> {
  if (!isNativeMobile()) return null;
  try {
    const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
    const photo = await Camera.getPhoto({
      quality: 85,
      allowEditing: false,
      resultType: CameraResultType.DataUrl,
      source: CameraSource.Camera,
      saveToGallery: false,
    });
    return photo.dataUrl ?? null;
  } catch {
    return null;
  }
}
