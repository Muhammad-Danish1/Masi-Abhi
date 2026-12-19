import { content, identity } from '@masi/contracts';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { AddressEditor } from '@/components/app/AddressEditor';
import { Gate } from '@/components/app/Gate';
import AcceptPolicies from '@/app/legal/accept';
import AddressesScreen from '@/app/customer/addresses/index';
import ProfileEditScreen from '@/app/customer/profile-edit';
import CustomerSettings from '@/app/customer/settings';
import { sessionStore } from '@/lib/session';
import { apiError, callsTo, onCall } from '@/test/api';
import { addressFixture, configFixture, meFixture } from '@/test/fixtures';
import { mockParams } from '@/test/params';
import { renderScreen } from '@/test/screen';

beforeEach(() => {
  onCall(identity.getMe, meFixture());
  onCall(identity.getAppConfig, configFixture());
});

describe('c-address', () => {
  it('requires the house number, then saves the pin from GPS', async () => {
    const saved = jest.fn();
    onCall(identity.addAddress, ({ input }: { input?: Record<string, unknown> }) =>
      addressFixture({ line1: input?.line1 as string }),
    );
    await renderScreen(<AddressEditor start={{ lat: 31.4697, lng: 74.4105 }} onSaved={saved} />);
    expect(await screen.findByText('DHA Phase 5')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('address-save'));
    expect(screen.getByText('Ghar ka number likhein')).toBeTruthy();
    expect(callsTo(identity.addAddress)).toHaveLength(0);

    await fireEvent.changeText(screen.getByTestId('address-line1'), 'House 24, Street 7');
    await fireEvent.press(screen.getByTestId('label-office'));
    // A second tap within 600 ms is swallowed as a double tap; this one is later.
    const later = Date.now() + 1_000;
    jest.spyOn(Date, 'now').mockReturnValue(later);
    await fireEvent.press(screen.getByTestId('address-save'));
    jest.mocked(Date.now).mockRestore();
    await waitFor(() => expect(saved).toHaveBeenCalled());
    expect(callsTo(identity.addAddress)[0]?.input).toMatchObject({
      line1: 'House 24, Street 7',
      areaText: 'DHA Phase 5',
      label: 'office',
      lat: 31.4697,
      lng: 74.4105,
    });
  });

  it('warns before saving outside the served areas and picks areas from search', async () => {
    await renderScreen(<AddressEditor onSaved={jest.fn()} />);
    await fireEvent(screen.getByTestId('area-search'), 'focus');
    await fireEvent.changeText(screen.getByTestId('area-search'), 'bahria');
    await fireEvent.press(await screen.findByText('Bahria Town'));
    expect(screen.getByTestId('pin-area')).toHaveTextContent('Bahria Town');
    expect(screen.getByTestId('not-served')).toBeTruthy();
  });
});

describe('c-addresses', () => {
  it('deletes an address after confirming', async () => {
    const other = addressFixture({
      id: '00000000-0000-4000-8000-0000000000c2',
      isDefault: false,
      line1: '12-C, Block G',
      areaText: 'Model Town',
    });
    onCall(identity.listAddresses, { items: [addressFixture(), other] });
    onCall(identity.removeAddress, { ok: true });
    await renderScreen(<AddressesScreen />);
    await fireEvent.press(await screen.findByTestId(`menu-${other.id}`));
    await fireEvent.press(screen.getByTestId('menu-delete'));
    await fireEvent.press(screen.getByTestId('confirm-delete-address'));
    await waitFor(() => expect(callsTo(identity.removeAddress)).toHaveLength(1));
    expect(callsTo(identity.removeAddress)[0]?.params).toEqual({ addressId: other.id });
  });

  it('shows the empty state', async () => {
    onCall(identity.listAddresses, { items: [] });
    await renderScreen(<AddressesScreen />);
    expect(await screen.findByTestId('addresses-empty')).toBeTruthy();
  });
});

describe('c-settings', () => {
  it('flips a preference at once and puts it back when saving fails', async () => {
    onCall(identity.updateSettings, () => {
      throw apiError(500, 'internal');
    });
    await renderScreen(<CustomerSettings />);
    const promos = await screen.findByLabelText('Offers aur promos');
    expect(promos.props.accessibilityState?.checked).toBe(false);
    await fireEvent.press(promos);
    await waitFor(() => expect(callsTo(identity.updateSettings)).toHaveLength(1));
    expect(callsTo(identity.updateSettings)[0]?.input).toEqual({ prefs: { promos: true } });
    await waitFor(() =>
      expect(screen.getByLabelText('Offers aur promos').props.accessibilityState?.checked).toBe(
        false,
      ),
    );
  });

  it('lists what blocks account deletion and keeps the button inert', async () => {
    onCall(identity.getDeletionCheck, {
      canDelete: false,
      blockers: [
        { kind: 'salary_due', amountPaisa: 1_540_000, name: 'Shazia' },
        { kind: 'wallet_balance', amountPaisa: 85_000, name: null },
      ],
    });
    onCall(identity.deleteAccount, { ok: true });
    await renderScreen(<CustomerSettings />);
    await fireEvent.press(await screen.findByTestId('settings-delete'));
    expect(await screen.findByTestId('delete-blockers')).toBeTruthy();
    expect(screen.getByText('Shazia ki baqi salary Rs 15,400 ada karein')).toBeTruthy();
    expect(screen.getByText('Wallet ke Rs 850 nikal lein')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('confirm-delete'));
    expect(callsTo(identity.deleteAccount)).toHaveLength(0);
  });

  it('deletes once nothing blocks and DELETE is typed, then signs out', async () => {
    onCall(identity.getDeletionCheck, { canDelete: true, blockers: [] });
    onCall(identity.deleteAccount, { ok: true });
    await renderScreen(<CustomerSettings />);
    await fireEvent.press(await screen.findByTestId('settings-delete'));
    await waitFor(() => expect(callsTo(identity.getDeletionCheck)).toHaveLength(1));
    await fireEvent.changeText(screen.getByTestId('delete-confirm-input'), 'delete');
    await fireEvent.press(screen.getByTestId('confirm-delete'));
    await waitFor(() => expect(sessionStore.get()).toBeNull());
    expect(callsTo(identity.deleteAccount)[0]?.input).toEqual({ confirm: 'DELETE' });
  });
});

describe('policy acceptance', () => {
  it('accepts the pending versions', async () => {
    const pending = {
      id: '00000000-0000-4000-8000-0000000000e1',
      kind: 'privacy' as const,
      version: 2,
    };
    onCall(identity.getMe, meFixture({ pendingPolicies: [pending] }));
    onCall(content.getPolicy, {
      id: pending.id,
      kind: 'privacy',
      version: 2,
      content: { 'ur-Latn': '# Privacy\n\nNaya qaida', en: '# Privacy', ur: '# Privacy' },
      publishedAt: '2026-11-01T00:00:00.000Z',
    });
    onCall(content.acceptPolicies, { ok: true });
    await renderScreen(<AcceptPolicies />);
    expect(await screen.findByText('Naya qaida')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('accept-policies'));
    await waitFor(() => expect(callsTo(content.acceptPolicies)).toHaveLength(1));
    expect(callsTo(content.acceptPolicies)[0]?.input).toEqual({ documentIds: [pending.id] });
  });
});

describe('gate', () => {
  it('sends a deep link back to signup until the address is saved', async () => {
    onCall(identity.getMe, meFixture({ customerStep: 'address' }));
    mockParams.pathname = '/customer/bookings';
    await renderScreen(<Gate />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/customer/setup/location'));
  });

  it('moves a blocked account to /blocked', async () => {
    onCall(identity.getMe, () => {
      throw apiError(403, 'forbidden', 'auth.blocked');
    });
    mockParams.pathname = '/customer';
    await renderScreen(<Gate />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/blocked'));
  });

  it('leaves the user where they are when allowed', async () => {
    mockParams.pathname = '/customer/services/safai';
    await renderScreen(<Gate />);
    await waitFor(() => expect(callsTo(identity.getMe)).toHaveLength(1));
    expect(router.replace).not.toHaveBeenCalled();
  });
});

describe('c-profile edit', () => {
  it('fills in the saved name even when opened before the profile has loaded', async () => {
    await renderScreen(<ProfileEditScreen />);
    expect(await screen.findByDisplayValue(meFixture().customer?.fullName ?? '')).toBeTruthy();
  });
});
