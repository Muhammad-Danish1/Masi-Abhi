import { ApiError } from '@masi/api-client';
import type { identity } from '@masi/contracts';
import { allowedAt, routeFor, type GateInput } from './gate';

const me = (over: Partial<identity.Me> = {}): identity.Me => ({
  id: 'u1',
  role: 'customer',
  status: 'active',
  phone: '+923001234567',
  email: null,
  language: 'ur-Latn',
  prefs: {},
  unreadNotifications: 0,
  customer: {
    customerNumber: 'CU-1',
    fullName: 'Ayesha Khan',
    email: null,
    city: 'lahore',
    photoUrl: null,
    cnicStatus: 'verified',
    cnicMasked: null,
    referralCode: 'AYESHA1',
  },
  customerStep: 'done',
  worker: null,
  staff: null,
  pendingPolicies: [],
  ...over,
});

const base: GateInput = {
  languageChosen: true,
  introSeen: true,
  status: 'signedIn',
  me: me(),
  meError: null,
};

describe('routeFor', () => {
  it('walks first launch: language → intro → login', () => {
    expect(routeFor({ ...base, languageChosen: false, status: 'loading' })).toBe('/language');
    expect(routeFor({ ...base, status: 'signedOut', introSeen: false })).toBe('/intro');
    expect(routeFor({ ...base, status: 'signedOut' })).toBe('/login');
    expect(routeFor({ ...base, status: 'loading' })).toBeNull();
  });

  it('asks for a role, then pending policies', () => {
    expect(routeFor({ ...base, me: me({ role: null, customer: null, customerStep: null }) })).toBe(
      '/role',
    );
    expect(
      routeFor({
        ...base,
        me: me({ pendingPolicies: [{ id: 'p', kind: 'privacy', version: 2 }] }),
      }),
    ).toBe('/legal/accept');
  });

  it('resumes customer signup where it stopped', () => {
    expect(routeFor({ ...base, me: me({ customer: null, customerStep: 'profile' }) })).toBe(
      '/customer/setup/profile',
    );
    expect(routeFor({ ...base, me: me({ customerStep: 'address' }) })).toBe(
      '/customer/setup/location',
    );
    expect(routeFor(base)).toBe('/customer');
  });

  it('sends workers to onboarding until they register', () => {
    const worker = me({ role: 'worker', customer: null, customerStep: null });
    expect(routeFor({ ...base, me: worker })).toBe('/worker/onboard');
    expect(
      routeFor({
        ...base,
        me: {
          ...worker,
          worker: {
            workerNumber: 'W-1',
            fullName: 'Shazia',
            photoUrl: null,
            level: 3,
            verificationStatus: 'approved',
            online: false,
          },
        },
      }),
    ).toBe('/worker');
  });

  it('stops blocked and suspended accounts', () => {
    expect(
      routeFor({
        ...base,
        me: undefined,
        meError: new ApiError(403, 'forbidden', 'x', 'auth.blocked'),
      }),
    ).toBe('/blocked');
    expect(routeFor({ ...base, me: me({ status: 'suspended' }) })).toBe('/blocked');
  });
});

describe('allowedAt', () => {
  it('keeps signed-out users on the public screens', () => {
    expect(allowedAt('/login', '/otp')).toBe(true);
    expect(allowedAt('/login', '/legal')).toBe(true);
    expect(allowedAt('/login', '/customer')).toBe(false);
    expect(allowedAt('/login', '/legal/accept')).toBe(false);
  });

  it('sends a deep link into the app back to signup until it is done', () => {
    expect(allowedAt('/customer/setup/location', '/customer/setup/address')).toBe(true);
    expect(allowedAt('/customer/setup/location', '/customer/bookings')).toBe(false);
    expect(allowedAt('/customer', '/customer/setup/profile')).toBe(false);
    expect(allowedAt('/customer', '/customer/services/safai')).toBe(true);
    expect(allowedAt('/customer', '/worker')).toBe(false);
  });

  it('keeps workers out of the customer app and vice versa', () => {
    expect(allowedAt('/worker', '/worker/jobs')).toBe(true);
    expect(allowedAt('/worker', '/worker/onboard')).toBe(false);
    expect(allowedAt('/worker/onboard', '/customer')).toBe(false);
  });

  it('lets blocked users see only the blocked screen', () => {
    expect(allowedAt('/blocked', '/blocked')).toBe(true);
    expect(allowedAt('/blocked', '/customer')).toBe(false);
  });
});
