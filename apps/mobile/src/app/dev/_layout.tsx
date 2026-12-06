import { Redirect, Stack } from 'expo-router';

/** Developer-only screens (component gallery, tools). Not reachable in release builds. */
export default function DevLayout() {
  if (!__DEV__) return <Redirect href="/" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
