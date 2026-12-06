import { randomUUID } from 'node:crypto';
import type { ApiError } from '@masi/api-client';
import { identity } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DHA5 } from '../../test/factories';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

describe('app config', () => {
  it('is public and lists served areas', async () => {
    const area = await h.factories.area({ name: 'DHA Phase 5' });
    const config = await h.as(null).call(identity.getAppConfig);
    expect(config.minVersion).toBe('1.0.0');
    expect(config.maintenance).toBe(false);
    expect(config.pricing).toEqual({ fairRatePerHourPaisa: 19_200, salaryRoundingPaisa: 50_000 });
    expect(config.areas).toContainEqual(expect.objectContaining({ id: area.id, status: 'live' }));
    const listed = config.areas.find((a) => a.id === area.id);
    expect(listed?.center?.lat).toBeCloseTo(DHA5.lat, 3);
    expect(listed?.center?.lng).toBeCloseTo(DHA5.lng, 3);
    // Lahore is live; other cities are listed for the waitlist.
    expect(config.cities.filter((c) => c.live).map((c) => c.code)).toEqual(['lahore']);
    expect(config.cities.length).toBeGreaterThan(1);
  });
});

describe('signup', () => {
  it('creates the user on first request and walks profile → address → done', async () => {
    const user = await h.factories.user();
    const api = h.as(user.id);

    const fresh = await api.call(identity.getMe);
    expect(fresh).toMatchObject({ role: null, customerStep: null, language: 'ur-Latn' });

    const chosen = await api.call(identity.chooseRole, { input: { role: 'customer' } });
    expect(chosen).toMatchObject({ role: 'customer', customerStep: 'profile' });

    const profiled = await api.call(identity.saveCustomerProfile, {
      input: { fullName: 'Ayesha Khan', email: 'ayesha@example.com' },
    });
    expect(profiled.customerStep).toBe('address');
    expect(profiled.customer).toMatchObject({ fullName: 'Ayesha Khan', cnicStatus: 'none' });
    expect(profiled.customer?.customerNumber).toMatch(/^CU-\d+$/);
    expect(profiled.customer?.referralCode).toMatch(/^AYESHA\d{4}$/);

    await api.call(identity.addAddress, {
      input: { line1: 'House 12, Street 4', areaText: 'DHA Phase 5', lat: DHA5.lat, lng: DHA5.lng },
    });
    expect((await api.call(identity.getMe)).customerStep).toBe('done');
  });

  it('allows a role only once', async () => {
    const customer = await h.factories.customer();
    const error = await rejection(
      h.as(customer.id).call(identity.chooseRole, { input: { role: 'worker' } }),
    );
    expect(error).toMatchObject({ status: 409, reason: 'auth.role_already_set' });
  });

  it('applies a valid referral code and rejects an unknown one', async () => {
    const referrer = await h.factories.customer();
    const [profile] = await h.ctx.db
      .select({ code: schema.customerProfiles.referralCode })
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.userId, referrer.id));

    const bad = await h.factories.user({ role: 'customer' });
    const error = await rejection(
      h.as(bad.id).call(identity.saveCustomerProfile, {
        input: { fullName: 'Sana', referralCode: 'NOPE1234' },
      }),
    );
    expect(error.reason).toBe('referral.invalid_code');

    const good = await h.factories.user({ role: 'customer' });
    await h.as(good.id).call(identity.saveCustomerProfile, {
      input: { fullName: 'Sana', referralCode: profile!.code.toLowerCase() },
    });
    const [saved] = await h.ctx.db
      .select({ referredBy: schema.customerProfiles.referredBy })
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.userId, good.id));
    expect(saved?.referredBy).toBe(referrer.id);
  });

  it('only accepts profile photos the caller uploaded', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const ticket = await api.call(identity.createUpload, {
      input: { purpose: 'profile_photo', contentType: 'image/jpeg', sizeBytes: 200_000 },
    });
    expect(ticket.path.startsWith(`${customer.id}/profile_photo/`)).toBe(true);

    const notYet = await rejection(
      api.call(identity.saveCustomerProfile, {
        input: { fullName: 'Ayesha', photoPath: ticket.path },
      }),
    );
    expect(notYet.reason).toBe('upload.missing');

    h.fakes.upload(ticket.bucket as 'media', ticket.path);
    const me = await api.call(identity.saveCustomerProfile, {
      input: { fullName: 'Ayesha', photoPath: ticket.path },
    });
    expect(me.customer?.photoUrl).toContain(ticket.path);

    const other = await h.factories.customer();
    const stolen = await rejection(
      h.as(other.id).call(identity.saveCustomerProfile, {
        input: { fullName: 'Xena', photoPath: ticket.path },
      }),
    );
    expect(stolen.reason).toBe('upload.invalid_path');
  });

  it('enforces upload type and size limits', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const type = await rejection(
      api.call(identity.createUpload, {
        input: { purpose: 'cnic_front', contentType: 'text/plain', sizeBytes: 10 },
      }),
    );
    expect(type.reason).toBe('upload.unsupported_type');
    const size = await rejection(
      api.call(identity.createUpload, {
        input: { purpose: 'cnic_front', contentType: 'image/jpeg', sizeBytes: 50 * 1024 * 1024 },
      }),
    );
    expect(size.reason).toBe('upload.too_large');
    const role = await rejection(
      api.call(identity.createUpload, {
        input: { purpose: 'intro_audio', contentType: 'audio/mp4', sizeBytes: 10 },
      }),
    );
    expect(role.reason).toBe('upload.purpose_not_allowed');
  });
});

describe('settings & devices', () => {
  it('merges preferences and switches language', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    await api.call(identity.updateSettings, { input: { prefs: { push: false, promos: false } } });
    const me = await api.call(identity.updateSettings, {
      input: { language: 'en', prefs: { promos: true } },
    });
    expect(me.language).toBe('en');
    expect(me.prefs).toEqual({ push: false, promos: true });
  });

  it('moves a push token to whoever registered it last', async () => {
    const a = await h.factories.customer();
    const b = await h.factories.customer();
    const token = `ExponentPushToken[${randomUUID()}]`;
    await h
      .as(a.id)
      .call(identity.registerDevice, { input: { platform: 'android', pushToken: token } });
    const device = await h.as(b.id).call(identity.registerDevice, {
      input: { platform: 'android', pushToken: token, appVersion: '1.0.1' },
    });
    const rows = await h.ctx.db
      .select()
      .from(schema.devices)
      .where(eq(schema.devices.pushToken, token));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(b.id);

    await h.as(a.id).call(identity.removeDevice, { params: { deviceId: device.id } });
    expect(
      await h.ctx.db.select().from(schema.devices).where(eq(schema.devices.id, device.id)),
    ).toHaveLength(1);
    await h.as(b.id).call(identity.removeDevice, { params: { deviceId: device.id } });
    expect(
      await h.ctx.db.select().from(schema.devices).where(eq(schema.devices.id, device.id)),
    ).toHaveLength(0);
  });
});

describe('emergency contacts', () => {
  it('keeps exactly one primary and at most three contacts', async () => {
    const customer = await h.factories.customer();
    const api = h.as(customer.id);
    const first = await api.call(identity.addEmergencyContact, {
      input: { name: 'Bilal', relation: 'husband', phone: '0301 2345678' },
    });
    expect(first).toMatchObject({ isPrimary: true, phone: '+923012345678', notifyOnSos: true });
    const second = await api.call(identity.addEmergencyContact, {
      input: { name: 'Hamza', relation: 'brother', phone: '03022345678', isPrimary: true },
    });
    await api.call(identity.addEmergencyContact, {
      input: { name: 'Sara', relation: 'friend', phone: '03032345678' },
    });
    const limit = await rejection(
      api.call(identity.addEmergencyContact, {
        input: { name: 'Zara', relation: 'friend', phone: '03042345678' },
      }),
    );
    expect(limit.reason).toBe('emergency_contacts.limit');

    let { items } = await api.call(identity.listEmergencyContacts);
    expect(items.filter((c) => c.isPrimary).map((c) => c.id)).toEqual([second.id]);

    await api.call(identity.removeEmergencyContact, { params: { contactId: second.id } });
    ({ items } = await api.call(identity.listEmergencyContacts));
    expect(items.filter((c) => c.isPrimary).map((c) => c.id)).toEqual([first.id]);
  });
});

describe('addresses', () => {
  it('resolves the area, keeps one default and soft-deletes', async () => {
    const area = await h.factories.area({ name: 'Gulberg', center: { lat: 31.52, lng: 74.35 } });
    const customer = await h.factories.customer();
    const api = h.as(customer.id);

    const home = await api.call(identity.addAddress, {
      input: {
        line1: '22-B Main Boulevard',
        areaText: 'Gulberg III',
        lat: 31.521,
        lng: 74.351,
        household: { homeType: 'house', rooms: 4, washrooms: 3, children: 1 },
      },
    });
    expect(home).toMatchObject({
      isDefault: true,
      served: true,
      area: { id: area.id, name: 'Gulberg' },
    });
    expect(home.household).toMatchObject({ homeType: 'house', rooms: 4, children: 1, pets: null });

    const far = await api.call(identity.addAddress, {
      input: { label: 'office', line1: 'Clifton', areaText: 'Karachi', lat: 24.81, lng: 67.03 },
    });
    expect(far).toMatchObject({ isDefault: false, served: false, area: null });

    await api.call(identity.setDefaultAddress, { params: { addressId: far.id } });
    let { items } = await api.call(identity.listAddresses);
    expect(items.map((a) => [a.id, a.isDefault])).toEqual([
      [far.id, true],
      [home.id, false],
    ]);

    await api.call(identity.removeAddress, { params: { addressId: far.id } });
    ({ items } = await api.call(identity.listAddresses));
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ id: home.id, isDefault: true });

    const moved = await api.call(identity.updateAddress, {
      params: { addressId: home.id },
      input: { lat: 24.81, lng: 67.03, household: { pets: true } },
    });
    expect(moved).toMatchObject({ area: null, served: false, household: { pets: true, rooms: 4 } });
  });

  it('hides other customers’ addresses', async () => {
    const owner = await h.factories.customer();
    const address = await h.as(owner.id).call(identity.addAddress, {
      input: { line1: 'House 1', areaText: 'DHA', lat: DHA5.lat, lng: DHA5.lng },
    });
    const other = await h.factories.customer();
    const error = await rejection(
      h.as(other.id).call(identity.updateAddress, {
        params: { addressId: address.id },
        input: { line1: 'House 2' },
      }),
    );
    expect(error).toMatchObject({ status: 404, reason: 'address.not_found' });
  });

  it('is customer-only', async () => {
    const staffUser = await h.factories.staff('support_agent');
    const error = await rejection(h.as(staffUser.id).call(identity.listAddresses));
    expect(error).toMatchObject({ status: 403, reason: 'auth.wrong_role' });
  });
});

describe('waitlist', () => {
  it('records other cities, anonymously or signed in', async () => {
    await h
      .as(null)
      .call(identity.joinWaitlist, { input: { phone: '03211234567', city: 'Karachi' } });
    const customer = await h.factories.customer();
    await h
      .as(customer.id)
      .call(identity.joinWaitlist, { input: { city: 'Islamabad', areaText: 'F-7' } });
    const rows = await h.ctx.db.select().from(schema.cityWaitlist);
    expect(rows.map((r) => [r.city, r.phone])).toEqual(
      expect.arrayContaining([
        ['karachi', '+923211234567'],
        ['islamabad', customer.phone],
      ]),
    );
    const anonymous = await rejection(
      h.as(null).call(identity.joinWaitlist, { input: { city: 'Multan' } }),
    );
    expect(anonymous.reason).toBe('waitlist.phone_required');
  });
});
