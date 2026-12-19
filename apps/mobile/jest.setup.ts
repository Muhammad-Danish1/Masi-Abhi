import 'react-native-gesture-handler/jestSetup';

jest.mock('expo-haptics', () => ({
  selectionAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));

/**
 * Bottom sheets: Reanimated 4 can't initialise under Jest, so the sheet is a
 * plain view that renders its content while presented.
 */
jest.mock('@gorhom/bottom-sheet', () => {
  const React = require('react');
  const { View, ScrollView } = require('react-native');
  const BottomSheetModal = React.forwardRef(function BottomSheetModal(
    props: { children: React.ReactNode; onDismiss?: () => void },
    ref: React.Ref<unknown>,
  ) {
    const [open, setOpen] = React.useState(false);
    React.useImperativeHandle(ref, () => ({
      present: () => setOpen(true),
      dismiss: () => {
        setOpen(false);
        props.onDismiss?.();
      },
    }));
    return open ? React.createElement(View, { testID: 'bottom-sheet' }, props.children) : null;
  });
  const Passthrough = ({ children }: { children: React.ReactNode }) => children;
  return {
    __esModule: true,
    BottomSheetModal,
    BottomSheetModalProvider: Passthrough,
    BottomSheetBackdrop: () => null,
    BottomSheetScrollView: ScrollView,
    BottomSheetView: View,
    BottomSheetTextInput: require('react-native').TextInput,
  };
});

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

/** Keychain stand-in: an in-memory map. */
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});

/** Online unless a test says otherwise (`setNetwork`). */
jest.mock('expo-network', () => {
  const listeners = new Set<(mockNext: unknown) => void>();
  let state = { isConnected: true, isInternetReachable: true, type: 'WIFI' };
  const React = require('react');
  return {
    __setState(next: { isConnected: boolean; isInternetReachable: boolean; type: string }) {
      state = next;
      listeners.forEach((l) => l(state));
    },
    getNetworkStateAsync: jest.fn(async () => state),
    addNetworkStateListener: jest.fn((l: (mockNext: unknown) => void) => {
      listeners.add(l);
      return { remove: () => listeners.delete(l) };
    }),
    useNetworkState: () => {
      const [s, setS] = React.useState(state);
      React.useEffect(() => {
        listeners.add(setS);
        return () => listeners.delete(setS);
      }, []);
      return s;
    },
    NetworkStateType: { WIFI: 'WIFI', CELLULAR: 'CELLULAR', NONE: 'NONE' },
  };
});

jest.mock('expo-location', () => ({
  PermissionStatus: { GRANTED: 'granted', DENIED: 'denied', UNDETERMINED: 'undetermined' },
  Accuracy: { Balanced: 3, High: 4 },
  getForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'undetermined',
    canAskAgain: true,
  })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({
    status: 'granted',
    canAskAgain: true,
  })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: { latitude: 31.4697, longitude: 74.4105, accuracy: 12 },
  })),
  hasServicesEnabledAsync: jest.fn(async () => true),
}));

jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
}));

/** Screens talk to `@/test/api` instead of the network. */
jest.mock('@/lib/api', () => ({
  api: { call: (...args: unknown[]) => require('@/test/api').mockCall(...args) },
  setApiLanguage: () => undefined,
  reachableUrl: (url: string) => url,
}));

/** Navigation is asserted through these spies; params come from `mockParams`. */
jest.mock('expo-router', () => {
  const router = {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    canGoBack: jest.fn(() => true),
    navigate: jest.fn(),
  };
  return {
    router,
    useRouter: () => router,
    useLocalSearchParams: () => require('@/test/params').mockParams.current,
    usePathname: () => require('@/test/params').mockParams.pathname,
    Redirect: () => null,
    Stack: Object.assign(() => null, { Screen: () => null }),
    Tabs: Object.assign(() => null, { Screen: () => null }),
    Link: ({ children }: { children: unknown }) => children,
  };
});

afterEach(() => {
  require('@/test/api').resetApi();
  require('@/test/params').mockParams.current = {};
  require('@/test/params').mockParams.pathname = '/';
  jest.clearAllMocks();
});
