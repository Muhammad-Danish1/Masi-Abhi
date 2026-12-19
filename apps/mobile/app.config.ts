import type { ConfigContext, ExpoConfig } from 'expo/config';
import { colors } from '@masi/ui-tokens';

/**
 * One app, two experiences: customers (ghar wale) and workers (masi). The role
 * chosen at sign-in decides which route group opens.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Masi Abhi',
  slug: 'masi-abhi',
  scheme: 'masiabhi',
  version: '1.0.0',
  orientation: 'portrait',
  userInterfaceStyle: 'light',
  backgroundColor: colors.bg,
  ios: {
    bundleIdentifier: 'pk.masiabhi.app',
    supportsTablet: false,
  },
  android: {
    package: 'pk.masiabhi.app',
  },
  plugins: [
    'expo-router',
    'expo-font',
    'expo-localization',
    'expo-secure-store',
    ['expo-splash-screen', { backgroundColor: colors.primary, resizeMode: 'contain' }],
  ],
  experiments: {
    typedRoutes: true,
  },
});
