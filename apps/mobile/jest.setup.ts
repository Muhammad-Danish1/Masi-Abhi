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
