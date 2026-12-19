import { ApiError } from '@masi/api-client';
import { catalog, identity } from '@masi/contracts';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import CustomerHome from '@/app/customer/(tabs)/index';
import ServiceDetail from '@/app/customer/services/[code]';
import ServicesScreen from '@/app/customer/services/index';
import { apiError, callsTo, onCall } from '@/test/api';
import { addressFixture, configFixture, meFixture, services } from '@/test/fixtures';
import { mockParams } from '@/test/params';
import { renderScreen } from '@/test/screen';

const offline = () => new ApiError(0, 'network', 'offline', 'network.offline');

function happyPath() {
  onCall(identity.getMe, meFixture());
  onCall(identity.getAppConfig, configFixture());
  onCall(identity.listAddresses, { items: [addressFixture()] });
  onCall(catalog.listServices, { items: services() });
}

describe('c-home', () => {
  it('greets the customer with her default address, services and packages', async () => {
    happyPath();
    await renderScreen(<CustomerHome />);
    expect(await screen.findByText('Assalam-o-Alaikum, Ayesha')).toBeTruthy();
    expect(await screen.findByText('DHA Phase 5, Lahore')).toBeTruthy();
    expect(await screen.findByTestId('home-service-safai')).toBeTruthy();
    expect(screen.getByText('Poora ghar')).toBeTruthy();
    expect(screen.getByText('Rs 6,500 se · 5 ghante')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('home-service-safai'));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/customer/services/[code]',
      params: { code: 'safai' },
    });
  });

  it('explains when the default address is outside the served areas', async () => {
    happyPath();
    onCall(identity.listAddresses, {
      items: [
        addressFixture({
          areaText: 'Bahria Town',
          served: false,
          area: {
            id: '00000000-0000-4000-8000-0000000000d2',
            name: 'Bahria Town',
            status: 'coming_soon',
          },
        }),
      ],
    });
    await renderScreen(<CustomerHome />, { language: 'en' });
    expect(await screen.findByTestId('home-not-served')).toBeTruthy();
    expect(screen.getByText('Coming soon to Bahria Town')).toBeTruthy();
  });

  it('shows offline help with a retry when services cannot load', async () => {
    happyPath();
    onCall(catalog.listServices, () => {
      throw offline();
    });
    await renderScreen(<CustomerHome />, { language: 'en' });
    expect(await screen.findByTestId('error-state')).toBeTruthy();
    expect(screen.getByTestId('call-helpline')).toBeTruthy();
    onCall(catalog.listServices, { items: services() });
    await fireEvent.press(screen.getByTestId('retry'));
    expect(await screen.findByTestId('home-service-safai')).toBeTruthy();
  });
});

describe('c-services', () => {
  it('filters by kind and search, with an empty state', async () => {
    happyPath();
    await renderScreen(<ServicesScreen />);
    expect(await screen.findByTestId('service-safai')).toBeTruthy();
    // Monthly from the fair rate: 3 h × 26 days × Rs 192 → Rs 15k.
    expect(within(screen.getByTestId('service-safai')).getByText('Rs 15k/mo')).toBeTruthy();
    expect(within(screen.getByTestId('service-deep_clean')).getByText('Rs 6,500')).toBeTruthy();

    await fireEvent.press(screen.getByTestId('filter-monthly'));
    expect(screen.queryByTestId('service-deep_clean')).toBeNull();

    await fireEvent.press(screen.getByTestId('filter-all'));
    await fireEvent.changeText(screen.getByTestId('services-search'), 'zzz');
    expect(screen.getByTestId('services-empty')).toBeTruthy();
  });
});

describe('c-service-detail', () => {
  it('shows the fixed salaries and switches to one-time packages', async () => {
    happyPath();
    onCall(catalog.getService, ({ params }: { params?: Record<string, string> }) =>
      services().find((s) => s.code === params?.code),
    );
    mockParams.current = { code: 'safai' };
    await renderScreen(<ServiceDetail />);
    const tiers = await screen.findByTestId('salary-tiers');
    expect(within(tiers).getByText('Rs 15,000')).toBeTruthy();
    expect(within(tiers).getAllByText('Rs 40,000')).toHaveLength(2);
    expect(screen.getByText(/Rs 192 \/ ghanta/)).toBeTruthy();
  });

  it('says so when the service no longer exists', async () => {
    happyPath();
    onCall(catalog.getService, () => {
      throw apiError(404, 'not_found', 'service.not_found');
    });
    mockParams.current = { code: 'gone' };
    await renderScreen(<ServiceDetail />);
    expect(await screen.findByTestId('service-gone')).toBeTruthy();
    await waitFor(() => expect(callsTo(catalog.getService)).toHaveLength(1));
  });
});
