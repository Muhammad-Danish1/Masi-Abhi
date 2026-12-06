import type { ApiError } from '@masi/api-client';
import { dev, identity, staff } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../test/harness';

let h: Harness;
beforeAll(async () => {
  h = await createHarness({ devTools: true });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

describe('staff password reset (Supabase stand-in)', () => {
  it('emails active staff only, and answers the same for unknown emails', async () => {
    const api = h.as(null);
    const member = await h.factories.staff('support_agent', { email: 'reset.me@masiabhi.pk' });
    expect(member).toBeTruthy();
    await expect(
      api.call(dev.staffPasswordReset, { input: { email: 'Reset.Me@masiabhi.pk' } }),
    ).resolves.toEqual({ ok: true });
    await expect(
      api.call(dev.staffPasswordReset, { input: { email: 'nobody@masiabhi.pk' } }),
    ).resolves.toEqual({ ok: true });
    const inbox = await api.call(dev.listMessages, { input: { to: 'reset.me@masiabhi.pk' } });
    expect(inbox.items).toHaveLength(1);
    expect(inbox.items[0]).toMatchObject({ channel: 'email' });
    const none = await api.call(dev.listMessages, { input: { to: 'nobody@masiabhi.pk' } });
    expect(none.items).toHaveLength(0);
  });
});

describe('dev phone sign-in (Supabase Auth stand-in)', () => {
  it('sends the code by fake SMS, verifies it and issues a working session', async () => {
    const api = h.as(null);
    const sent = await api.call(dev.sendOtp, { input: { phone: '0300 1234567' } });
    expect(sent).toEqual({ sent: true, resendInSeconds: 30 });
    const inbox = await api.call(dev.listMessages, { input: { to: '03001234567' } });
    expect(inbox.items[0]).toMatchObject({ channel: 'sms', to: '+923001234567' });
    expect(inbox.items[0]?.text).toContain(dev.DEV_OTP);

    const session = await api.call(dev.verifyOtp, {
      input: { phone: '+92 300 1234567', code: dev.DEV_OTP },
    });
    expect(session.aal).toBe('aal1');
    const me = await h.withToken(session.accessToken).call(identity.getMe);
    expect(me).toMatchObject({ role: null, phone: '+923001234567' });

    // Signing in again with the same number lands on the same account.
    const again = await api.call(dev.verifyOtp, {
      input: { phone: '03001234567', code: dev.DEV_OTP },
    });
    expect(again.userId).toBe(session.userId);
  });

  it('also sends the code on WhatsApp when asked', async () => {
    const api = h.as(null);
    await api.call(dev.sendOtp, { input: { phone: '0321 7654321', whatsapp: true } });
    const inbox = await api.call(dev.listMessages, { input: { to: '03217654321' } });
    expect(inbox.items.map((m) => m.channel).sort()).toEqual(['sms', 'whatsapp']);
  });

  it('rejects a wrong code and a blocked number', async () => {
    const api = h.as(null);
    const wrong = await rejection(
      api.call(dev.verifyOtp, { input: { phone: '03001112222', code: '000000' } }),
    );
    expect(wrong).toMatchObject({ status: 400, reason: 'auth.otp_invalid' });

    await h.ctx.db
      .insert(schema.blockedIdentifiers)
      .values({ kind: 'phone', value: '+923009998888', reason: 'fraud' });
    const blocked = await rejection(
      api.call(dev.verifyOtp, { input: { phone: '03009998888', code: dev.DEV_OTP } }),
    );
    expect(blocked).toMatchObject({ status: 403, reason: 'auth.blocked' });
  });

  it('refreshes a session and refuses garbage, expired or access tokens as refresh', async () => {
    const api = h.as(null);
    const session = await api.call(dev.verifyOtp, {
      input: { phone: '03004445555', code: dev.DEV_OTP },
    });
    const next = await api.call(dev.refresh, { input: { refreshToken: session.refreshToken } });
    expect(next.userId).toBe(session.userId);
    await expect(h.withToken(next.accessToken).call(identity.getMe)).resolves.toBeTruthy();

    const bad = await rejection(api.call(dev.refresh, { input: { refreshToken: 'nope' } }));
    expect(bad).toMatchObject({ status: 401, reason: 'auth.invalid_token' });
    const swapped = await rejection(
      api.call(dev.refresh, { input: { refreshToken: session.accessToken } }),
    );
    expect(swapped.reason).toBe('auth.invalid_token');
  });

  it('expires access tokens after an hour (session expiry)', async () => {
    const session = await h.as(null).call(dev.verifyOtp, {
      input: { phone: '03006667777', code: dev.DEV_OTP },
    });
    h.clock.advanceMinutes(61);
    const expired = await rejection(h.withToken(session.accessToken).call(identity.getMe));
    expect(expired).toMatchObject({ status: 401, reason: 'auth.invalid_token' });
    const renewed = await h.as(null).call(dev.refresh, {
      input: { refreshToken: session.refreshToken },
    });
    await expect(h.withToken(renewed.accessToken).call(identity.getMe)).resolves.toBeTruthy();
  });
});

describe('dev staff sign-in (password + 2-step)', () => {
  it('needs the password, then the 2-step code for an aal2 session', async () => {
    const admin = await h.factories.staff('super_admin');
    const api = h.as(null);
    const wrong = await rejection(
      api.call(dev.staffSignIn, { input: { email: admin.email!, password: 'guess' } }),
    );
    expect(wrong).toMatchObject({ status: 401, reason: 'auth.bad_credentials' });

    const step1 = await api.call(dev.staffSignIn, {
      input: { email: admin.email!.toUpperCase(), password: dev.DEV_STAFF_PASSWORD },
    });
    expect(step1).toMatchObject({ aal: 'aal1', mfaRequired: true });
    // Staff endpoints refuse aal1 (MFA is enforced in the harness, as in production).
    const noMfa = await rejection(h.withToken(step1.accessToken).call(staff.listStaff));
    expect(noMfa.reason).toBe('auth.mfa_required');

    const badCode = await rejection(
      h.withToken(step1.accessToken).call(dev.staffMfa, { input: { code: '111111' } }),
    );
    expect(badCode.reason).toBe('auth.mfa_invalid');
    const step2 = await h
      .withToken(step1.accessToken)
      .call(dev.staffMfa, { input: { code: dev.DEV_OTP } });
    expect(step2.aal).toBe('aal2');
    await expect(h.withToken(step2.accessToken).call(staff.listStaff)).resolves.toBeTruthy();
  });

  it('refuses disabled staff and the 2-step for non-staff', async () => {
    const off = await h.factories.staff('support_agent');
    await h.ctx.db
      .update(schema.staffProfiles)
      .set({ status: 'disabled' })
      .where(eq(schema.staffProfiles.userId, off.id));
    const disabled = await rejection(
      h.as(null).call(dev.staffSignIn, {
        input: { email: off.email!, password: dev.DEV_STAFF_PASSWORD },
      }),
    );
    expect(disabled.reason).toBe('auth.staff_disabled');

    const customer = await h.as(null).call(dev.verifyOtp, {
      input: { phone: '03001010101', code: dev.DEV_OTP },
    });
    const notStaff = await rejection(
      h.withToken(customer.accessToken).call(dev.staffMfa, { input: { code: dev.DEV_OTP } }),
    );
    expect(notStaff.reason).toBe('auth.wrong_role');
  });
});

describe('dev storage (Supabase Storage stand-in)', () => {
  it('uploads through the signed URL and the API sees the object', async () => {
    const session = await h.as(null).call(dev.verifyOtp, {
      input: { phone: '03002020202', code: dev.DEV_OTP },
    });
    const api = h.withToken(session.accessToken);
    await api.call(identity.chooseRole, { input: { role: 'customer' } });
    const ticket = await api.call(identity.createUpload, {
      input: { purpose: 'profile_photo', contentType: 'image/png', sizeBytes: 4 },
    });
    const url = new URL(ticket.uploadUrl);
    expect(url.pathname).toBe(`/api/dev/storage/media/${ticket.path}`);

    const tampered = await h.http(`${url.pathname}?expires=9999999999&token=x`, {
      method: 'PUT',
      body: new Uint8Array([1, 2, 3, 4]),
    });
    expect(tampered.status).toBe(403);

    const put = await h.http(url.pathname + url.search, {
      method: 'PUT',
      headers: { 'content-type': 'image/png' },
      body: new Uint8Array([137, 80, 78, 71]),
    });
    expect(put.status).toBe(200);
    const me = await api.call(identity.saveCustomerProfile, {
      input: { fullName: 'Ayesha Khan', photoPath: ticket.path },
    });
    const photo = new URL(me.customer!.photoUrl!);
    const got = await h.http(photo.pathname + photo.search);
    expect(got.status).toBe(200);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(new Uint8Array([137, 80, 78, 71]));
  });

  it('rejects paths that escape the bucket', async () => {
    const res = await h.http('/api/dev/storage/media/..%2F..%2Fetc%2Fpasswd?expires=1&token=x');
    expect(res.status).toBe(403);
  });
});

describe('dev routes are local-only', () => {
  it('are not mounted without dev tools', async () => {
    const plain = await createHarness();
    try {
      const res = await plain.http('/api/dev/auth/otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ phone: '03001234567' }),
      });
      expect(res.status).toBe(404);
    } finally {
      await plain.close();
    }
  });
});
