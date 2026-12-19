import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { AppBlocker } from '@/components/app/AppBlocker';
import { Gate } from '@/components/app/Gate';
import { OfflineBanner, OfflineSpace } from '@/components/app/OfflineBanner';
import { AppProviders } from '@/providers/AppProviders';
import { colors } from '@/theme';
import { fontAssets } from '@/theme/fontAssets';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(fontAssets);
  const ready = fontsLoaded || fontError !== null;

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <AppProviders>
      <StatusBar style="dark" />
      <OfflineSpace>
        <Stack
          screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}
        />
        <Gate />
        <AppBlocker />
      </OfflineSpace>
      <OfflineBanner />
    </AppProviders>
  );
}
