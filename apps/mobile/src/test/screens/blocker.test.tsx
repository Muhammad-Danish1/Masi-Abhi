import { identity } from '@masi/contracts';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { AppBlocker } from '@/components/app/AppBlocker';
import { isOlder } from '@/lib/version';
import { callsTo, onCall } from '@/test/api';
import { configFixture } from '@/test/fixtures';
import { renderScreen } from '@/test/screen';

jest.mock('expo-constants', () => ({
  __esModule: true,
  default: { expoConfig: { version: '1.0.0' } },
}));

describe('isOlder', () => {
  it('compares versions part by part', () => {
    expect(isOlder('1.0.0', '1.0.1')).toBe(true);
    expect(isOlder('1.2.0', '1.10.0')).toBe(true);
    expect(isOlder('2.0', '1.9.9')).toBe(false);
    expect(isOlder('1.0.0', '1.0.0')).toBe(false);
  });
});

describe('AppBlocker (a-settings → App)', () => {
  it('stays out of the way normally', async () => {
    onCall(identity.getAppConfig, configFixture());
    await renderScreen(<AppBlocker />);
    await waitFor(() => expect(callsTo(identity.getAppConfig)).toHaveLength(1));
    expect(screen.queryByTestId('blocker-maintenance')).toBeNull();
    expect(screen.queryByTestId('blocker-update')).toBeNull();
  });

  it('covers the app during maintenance, keeps helplines, and re-checks', async () => {
    onCall(identity.getAppConfig, { ...configFixture(), maintenance: true });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderScreen(<AppBlocker />);
    expect(await screen.findByTestId('blocker-maintenance')).toBeTruthy();
    expect(screen.getByText('Thori der mein wapas')).toBeTruthy();
    expect(screen.getByText('Emergency? Safety team: 1122')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('blocker-call'));
    expect(open).toHaveBeenCalledWith('tel:042-111-6274');

    onCall(identity.getAppConfig, configFixture());
    await fireEvent.press(screen.getByTestId('blocker-retry'));
    await waitFor(() => expect(screen.queryByTestId('blocker-maintenance')).toBeNull());
  });

  it('asks for an update when this build is below the minimum', async () => {
    onCall(identity.getAppConfig, { ...configFixture(), minVersion: '99.0.0' });
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderScreen(<AppBlocker />, { language: 'en' });
    expect(await screen.findByTestId('blocker-update')).toBeTruthy();
    expect(screen.getByText('Update required')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('blocker-store'));
    expect(open.mock.calls[0]?.[0]).toMatch(/play\.google\.com|apps\.apple\.com/);
  });
});
