import { Platform } from 'react-native';

/**
 * Public build-time configuration. Expo inlines `process.env.EXPO_PUBLIC_*`
 * only when accessed statically, so each variable is read by name.
 * The Android emulator reaches the host machine at 10.0.2.2.
 */
const fallbackApi =
  Platform.OS === 'android' ? 'http://10.0.2.2:3000/api' : 'http://localhost:3000/api';

export const env = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? fallbackApi,
  helpline: '111-MASI-00',
} as const;
