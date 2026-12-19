import type { Language } from '@masi/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from '@/components/ui/Toast';
import { sessionStore } from '@/lib/session';
import { I18nProvider } from '@/providers/i18n';
import { SessionProvider } from '@/providers/session';
import { USER_ID } from './fixtures';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

/**
 * Renders a screen with the real providers (query cache, language, session,
 * toasts); the API is the `@/test/api` stand-in.
 */
export async function renderScreen(
  ui: ReactElement,
  { language = 'ur-Latn', signedIn = true }: { language?: Language; signedIn?: boolean } = {},
) {
  if (signedIn) {
    await sessionStore.set({
      accessToken: 'token',
      refreshToken: 'refresh',
      expiresAt: Date.now() + 3_600_000,
      userId: USER_ID,
    });
  } else {
    await sessionStore.clear();
  }
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false, gcTime: Infinity },
    },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <QueryClientProvider client={client}>
          <I18nProvider initialLanguage={language}>
            <SessionProvider>
              <ToastProvider>{children}</ToastProvider>
            </SessionProvider>
          </I18nProvider>
        </QueryClientProvider>
      </SafeAreaProvider>
    );
  }
  const result = await render(ui, { wrapper: Wrapper });
  return { ...result, client };
}
