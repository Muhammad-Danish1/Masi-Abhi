import { act, screen } from '@testing-library/react-native';
import * as Network from 'expo-network';
import { Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OfflineBanner, OfflineSpace } from '@/components/app/OfflineBanner';
import { renderScreen } from '@/test/screen';

const setNetwork = (
  Network as unknown as {
    __setState: (s: { isConnected: boolean; isInternetReachable: boolean; type: string }) => void;
  }
).__setState;

function TopInset() {
  return <Text testID="top">{useSafeAreaInsets().top}</Text>;
}

afterEach(() =>
  act(() => setNetwork({ isConnected: true, isInternetReachable: true, type: 'WIFI' })),
);

describe('offline banner', () => {
  it('shows over the app and pushes every screen below it', async () => {
    await renderScreen(
      <>
        <OfflineSpace>
          <TopInset />
        </OfflineSpace>
        <OfflineBanner />
      </>,
    );
    const online = Number(screen.getByTestId('top').props.children);
    expect(screen.queryByTestId('offline-banner')).toBeNull();

    await act(() => setNetwork({ isConnected: false, isInternetReachable: false, type: 'NONE' }));
    expect(screen.getByTestId('offline-banner')).toBeTruthy();
    expect(screen.getByText('Aap offline hain — purana data dikh raha hai')).toBeTruthy();
    expect(Number(screen.getByTestId('top').props.children)).toBe(online + 30);
  });
});
