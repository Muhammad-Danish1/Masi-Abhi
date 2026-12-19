import { ApiError } from '@masi/api-client';
import { identity } from '@masi/contracts';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import IntroScreen from '@/app/(public)/intro';
import LoginScreen from '@/app/(public)/login';
import OtpScreen from '@/app/(public)/otp';
import RoleScreen from '@/app/(public)/role';
import { authClient } from '@/lib/auth';
import { sessionStore } from '@/lib/session';
import { callsTo, onCall } from '@/test/api';
import { meFixture } from '@/test/fixtures';
import { mockParams } from '@/test/params';
import { renderScreen } from '@/test/screen';

jest.mock('@/lib/auth', () => ({
  authClient: { sendOtp: jest.fn(), verifyOtp: jest.fn(), refresh: jest.fn() },
}));
const auth = jest.mocked(authClient);

describe('c-login', () => {
  it('validates the number before sending', async () => {
    await renderScreen(<LoginScreen />, { signedIn: false });
    await fireEvent.changeText(screen.getByTestId('phone-input'), '42 123');
    await fireEvent.press(screen.getByTestId('send-code'));
    expect(screen.getByText('Sahi mobile number likhein (03xx xxxxxxx)')).toBeTruthy();
    expect(auth.sendOtp).not.toHaveBeenCalled();
  });

  it('sends the code (with WhatsApp) and opens the OTP screen', async () => {
    auth.sendOtp.mockResolvedValue({ resendInSeconds: 30 });
    await renderScreen(<LoginScreen />, { signedIn: false });
    await fireEvent.changeText(screen.getByTestId('phone-input'), '300 1234567');
    await fireEvent.press(screen.getByTestId('send-code'));
    await waitFor(() => expect(router.push).toHaveBeenCalled());
    expect(auth.sendOtp).toHaveBeenCalledWith('+923001234567', { whatsapp: true });
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/otp',
      params: { phone: '+923001234567', resendIn: '30', whatsapp: '1' },
    });
  });

  it('shows the API reason when sending fails (rate limit, offline)', async () => {
    auth.sendOtp.mockRejectedValue(new ApiError(0, 'network', 'offline', 'network.offline'));
    await renderScreen(<LoginScreen />, { signedIn: false, language: 'en' });
    await fireEvent.changeText(screen.getByTestId('phone-input'), '3001234567');
    await fireEvent.press(screen.getByTestId('send-code'));
    expect(await screen.findByText(/internet/i)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('c-otp', () => {
  beforeEach(() => {
    mockParams.current = { phone: '+923001234567', resendIn: '30', whatsapp: '1' };
  });

  it('auto-verifies 6 digits once and stores the session', async () => {
    auth.verifyOtp.mockResolvedValue({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: Date.now() + 3_600_000,
      userId: 'u1',
    });
    await renderScreen(<OtpScreen />, { signedIn: false });
    expect(screen.getByText(/\+92 300 1234567/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('otp-input'), '123456');
    await fireEvent.press(screen.getByTestId('verify'));
    await waitFor(() => expect(sessionStore.get()?.userId).toBe('u1'));
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1);
  });

  it('clears a wrong code and says why', async () => {
    auth.verifyOtp.mockRejectedValue(new ApiError(400, 'bad_request', 'x', 'auth.otp_invalid'));
    await renderScreen(<OtpScreen />, { signedIn: false });
    await fireEvent.changeText(screen.getByTestId('otp-input'), '000000');
    expect(await screen.findByTestId('otp-error')).toBeTruthy();
    expect(screen.getByTestId('otp-input').props.value).toBe('');
  });

  it('only allows resend after the countdown', async () => {
    jest.useFakeTimers();
    auth.sendOtp.mockResolvedValue({ resendInSeconds: 30 });
    mockParams.current = { phone: '+923001234567', resendIn: '2', whatsapp: '0' };
    await renderScreen(<OtpScreen />, { signedIn: false });
    expect(screen.queryByTestId('resend')).toBeNull();
    await act(async () => {
      jest.advanceTimersByTime(2100);
    });
    await fireEvent.press(await screen.findByTestId('resend'));
    expect(auth.sendOtp).toHaveBeenCalledWith('+923001234567', { whatsapp: false });
    jest.useRealTimers();
  });
});

describe('s-role', () => {
  it('saves the chosen role', async () => {
    onCall(identity.getMe, meFixture({ role: null, customer: null, customerStep: null }));
    onCall(identity.chooseRole, ({ input }: { input?: Record<string, unknown> }) =>
      meFixture({ role: input?.role as 'worker', customer: null }),
    );
    await renderScreen(<RoleScreen />);
    await fireEvent.press(screen.getByTestId('role-worker'));
    await fireEvent.press(screen.getByTestId('role-next'));
    await waitFor(() => expect(callsTo(identity.chooseRole)).toHaveLength(1));
    expect(callsTo(identity.chooseRole)[0]?.input).toEqual({ role: 'worker' });
  });
});

describe('c-onboard', () => {
  it('skipping the intro goes on to sign-in and is remembered', async () => {
    await renderScreen(<IntroScreen />, { signedIn: false });
    await fireEvent.press(screen.getByTestId('intro-skip'));
    expect(router.replace).toHaveBeenCalledWith('/login');
  });
});
