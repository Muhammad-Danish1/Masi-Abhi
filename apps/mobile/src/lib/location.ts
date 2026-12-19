import * as Location from 'expo-location';
import { Linking } from 'react-native';

export type Point = { lat: number; lng: number };

export type LocateResult =
  | { kind: 'ok'; point: Point }
  | { kind: 'denied'; canAskAgain: boolean }
  | { kind: 'off' }
  | { kind: 'failed' };

/** Lahore city centre — where the pin starts when nothing better is known. */
export const LAHORE: Point = { lat: 31.5204, lng: 74.3587 };

/**
 * Asks for foreground location (once), then reads a fix. Never throws: the
 * caller shows the right message for denied / services off / timeout.
 */
export async function locate(timeoutMs = 12_000): Promise<LocateResult> {
  try {
    const permission = await Location.requestForegroundPermissionsAsync();
    if (permission.status !== Location.PermissionStatus.GRANTED) {
      return { kind: 'denied', canAskAgain: permission.canAskAgain };
    }
    if (!(await Location.hasServicesEnabledAsync())) return { kind: 'off' };
    const position = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs)),
    ]);
    if (!position) return { kind: 'failed' };
    return { kind: 'ok', point: { lat: position.coords.latitude, lng: position.coords.longitude } };
  } catch {
    return { kind: 'failed' };
  }
}

export function openAppSettings() {
  void Linking.openSettings();
}
