import type { catalog, identity } from '@masi/contracts';

const L = (text: string) => ({ 'ur-Latn': text, en: text, ur: text });

export const USER_ID = '00000000-0000-4000-8000-000000000001';

export function meFixture(over: Partial<identity.Me> = {}): identity.Me {
  return {
    id: USER_ID,
    role: 'customer',
    status: 'active',
    phone: '+923001234567',
    email: null,
    language: 'ur-Latn',
    prefs: {},
    unreadNotifications: 0,
    customer: {
      customerNumber: 'CU-1001',
      fullName: 'Ayesha Khan',
      email: null,
      city: 'lahore',
      photoUrl: null,
      cnicStatus: 'verified',
      cnicMasked: '35202-•••••••-1',
      referralCode: 'AYESHA1234',
    },
    customerStep: 'done',
    worker: null,
    staff: null,
    pendingPolicies: [],
    ...over,
  };
}

export function serviceFixture(over: Partial<catalog.Service> = {}): catalog.Service {
  return {
    id: '00000000-0000-4000-8000-0000000000a1',
    code: 'safai',
    name: L('Ghar ki safai'),
    summary: L('Jharu, pocha, dusting, washroom'),
    includes: [L('Jharu pocha'), L('Dusting')],
    icon: 'sparkles',
    tasks: ['jharu_pocha', 'dusting', 'washroom'],
    offersMonthly: true,
    offersOneTime: true,
    monthlyAddonPaisa: { partTime: 0, fullDay: 0, liveIn: 0 },
    minLevel: 1,
    trialFeePaisa: 150_000,
    hourlyRatePaisa: 30_000,
    packages: [],
    ...over,
  };
}

export const services = () => [
  serviceFixture(),
  serviceFixture({
    id: '00000000-0000-4000-8000-0000000000a2',
    code: 'deep_clean',
    name: L('Deep cleaning'),
    summary: L('Poora ghar'),
    icon: 'spray-can',
    tasks: ['deep_clean'],
    offersMonthly: false,
    packages: [
      {
        id: '00000000-0000-4000-8000-0000000000b1',
        serviceId: '00000000-0000-4000-8000-0000000000a2',
        code: 'deep_clean_home',
        name: L('Poora ghar'),
        description: L('3 kamre, kitchen, washroom'),
        durationMinutes: 300,
        workers: 2,
        perWorker: false,
        pricePaisa: 650_000,
        isAddon: false,
        tasks: ['deep_clean'],
      },
    ],
  }),
];

export function addressFixture(over: Partial<identity.Address> = {}): identity.Address {
  return {
    id: '00000000-0000-4000-8000-0000000000c1',
    label: 'home',
    name: null,
    line1: 'House 24, Street 7',
    areaText: 'DHA Phase 5',
    landmark: null,
    lat: 31.4697,
    lng: 74.4105,
    isDefault: true,
    area: { id: '00000000-0000-4000-8000-0000000000d1', name: 'DHA Phase 5', status: 'live' },
    served: true,
    household: {
      homeType: null,
      rooms: null,
      washrooms: null,
      familyMembers: null,
      children: null,
      elderly: null,
      pets: null,
      instructions: null,
    },
    ...over,
  };
}

export const configFixture = () => ({
  minVersion: '1.0.0',
  maintenance: false,
  helplines: { customer: '042-111-6274', worker: '042-111-6275', safety: '1122' },
  supportHours: '9–9',
  pricing: { fairRatePerHourPaisa: 19_200, salaryRoundingPaisa: 50_000 },
  cities: [
    { code: 'lahore', name: 'Lahore', live: true },
    { code: 'karachi', name: 'Karachi', live: false },
  ],
  areas: [
    {
      id: '00000000-0000-4000-8000-0000000000d1',
      name: 'DHA Phase 5',
      status: 'live' as const,
      instantEnabled: true,
      center: { lat: 31.4697, lng: 74.4105 },
    },
    {
      id: '00000000-0000-4000-8000-0000000000d2',
      name: 'Bahria Town',
      status: 'coming_soon' as const,
      instantEnabled: false,
      center: { lat: 31.3656, lng: 74.1857 },
    },
  ],
});
