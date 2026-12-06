import type { Language } from '@masi/i18n';
import { render, type RenderOptions } from '@testing-library/react-native';
import type { ReactElement, ReactNode } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ToastProvider } from '@/components/ui/Toast';
import { I18nProvider } from '@/providers/i18n';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};

/** Renders with the providers every screen expects (safe area, language, toasts). */
export async function renderWithProviders(
  ui: ReactElement,
  { language = 'ur-Latn', ...options }: RenderOptions & { language?: Language } = {},
) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <SafeAreaProvider initialMetrics={metrics}>
        <I18nProvider initialLanguage={language}>
          <ToastProvider>{children}</ToastProvider>
        </I18nProvider>
      </SafeAreaProvider>
    );
  }
  return render(ui, { wrapper: Wrapper, ...options });
}
