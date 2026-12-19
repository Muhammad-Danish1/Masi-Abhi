import { router } from 'expo-router';
import { identity, workers } from '@masi/contracts';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import LanguageScreen from '@/app/(public)/language';
import WorkerProfile from '@/app/worker/(tabs)/profile';
import { callsTo, onCall } from '@/test/api';
import { meFixture } from '@/test/fixtures';
import { renderScreen } from '@/test/screen';

describe('w-profile', () => {
  it('shows stats and the state of each verification check', async () => {
    onCall(identity.getMe, meFixture({ role: 'worker', customer: null }));
    onCall(workers.getProfile, {
      workerNumber: 'WK-1001',
      fullName: 'Shazia Bibi',
      photoUrl: null,
      level: 2,
      verificationStatus: 'approved',
      skills: ['jharu_pocha'],
      languages: [],
      experience: null,
      workTypes: [],
      areas: [{ id: '00000000-0000-4000-8000-0000000000d1', name: 'Cantt' }],
      serviceRadiusKm: 5,
      rating: 4.9,
      ratingCount: 40,
      jobsCompleted: 312,
      attendanceRateBps: 9_800,
      referralCode: 'SHAZIA1',
      memberSince: '2026-10-01T00:00:00.000Z',
    });
    onCall(workers.getVerification, {
      status: 'approved',
      level: 2,
      submittedAt: null,
      approvedAt: null,
      rejectionReason: null,
      checks: [
        { kind: 'documents', status: 'passed' },
        { kind: 'nadra', status: 'passed' },
        { kind: 'guarantor', status: 'passed' },
        { kind: 'references', status: 'passed' },
        { kind: 'police', status: 'in_progress' },
      ],
      fixRequest: null,
      interview: null,
      police: null,
    });
    await renderScreen(<WorkerProfile />, { language: 'en' });
    expect(await screen.findByText('Shazia Bibi')).toBeTruthy();
    expect(screen.getByText('312')).toBeTruthy();
    expect(screen.getByText('98%')).toBeTruthy();
    expect(screen.getByText('4.9')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText('Verified')).toHaveLength(2));
    expect(screen.getByText('In progress')).toBeTruthy();
  });
});

describe('c-language', () => {
  it('saves the language to the account when signed in', async () => {
    onCall(identity.getMe, meFixture());
    onCall(identity.updateSettings, ({ input }: { input?: Record<string, unknown> }) =>
      meFixture({ language: input?.language as 'en' }),
    );
    await renderScreen(<LanguageScreen />);
    await fireEvent.press(screen.getByTestId('language-en'));
    await fireEvent.press(screen.getByTestId('language-continue'));
    await waitFor(() => expect(callsTo(identity.updateSettings)).toHaveLength(1));
    expect(callsTo(identity.updateSettings)[0]?.input).toEqual({
      language: 'en',
      prefs: { voiceHelp: true },
    });
    expect(await screen.findByText('Choose your language')).toBeTruthy();
  });

  it('moves a first-time visitor on to the intro', async () => {
    await renderScreen(<LanguageScreen />, { signedIn: false });
    await fireEvent.press(screen.getByTestId('language-ur'));
    await fireEvent.press(screen.getByTestId('language-continue'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/intro'));
    expect(callsTo(identity.updateSettings)).toHaveLength(0);
  });
});
