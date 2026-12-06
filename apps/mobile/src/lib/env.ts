/**
 * Public build-time configuration. Expo inlines `process.env.EXPO_PUBLIC_*`
 * only when accessed statically, so each variable is read by name.
 */
export const env = {
  apiUrl: process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000/api',
} as const;
