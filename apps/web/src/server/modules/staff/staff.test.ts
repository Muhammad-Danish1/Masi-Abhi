import type { ApiError } from '@masi/api-client';
import { identity, staff } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, type Harness } from '../../test/harness';

let h: Harness;
let admin: { id: string };
beforeAll(async () => {
  h = await createHarness();
  admin = await h.factories.staff('super_admin', { fullName: 'Sadia Admin' });
});
afterAll(() => h.close());

const rejection = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected the call to fail');
    },
    (error: unknown) => error as ApiError,
  );

describe('staff access', () => {
  it('requires MFA and the right permission', async () => {
    const noMfa = await rejection(h.as(admin.id, { aal: 'aal1' }).call(staff.listStaff));
    expect(noMfa).toMatchObject({ status: 403, reason: 'auth.mfa_required' });

    const agent = await h.factories.staff('support_agent');
    const denied = await rejection(h.as(agent.id).call(staff.listStaff));
    expect(denied).toMatchObject({ status: 403, reason: 'auth.missing_permission' });

    const customer = await h.factories.customer();
    const wrongRole = await rejection(h.as(customer.id).call(staff.listStaff));
    expect(wrongRole.reason).toBe('auth.wrong_role');
  });

  it('returns staff info and permissions in /me', async () => {
    const finance = await h.factories.staff('finance', { fullName: 'Faisal' });
    const me = await h.as(finance.id).call(identity.getMe);
    expect(me.staff).toMatchObject({ fullName: 'Faisal', staffRole: 'finance' });
    expect(me.staff?.permissions).toContain('payouts.approve');
    expect(me.staff?.permissions).not.toContain('staff.manage');
  });
});

describe('invites', () => {
  it('invites by email, activates with the link, and expires after 48 h', async () => {
    const api = h.as(admin.id);
    const invited = await api.call(staff.inviteStaff, {
      input: { email: 'Hina@MasiAbhi.pk', fullName: 'Hina Malik', staffRole: 'hiring_manager' },
    });
    expect(invited).toMatchObject({ status: 'invited', email: 'hina@masiabhi.pk' });

    await h.flush();
    const email = h.fakes.sent.messages.find(
      (m) => m.channel === 'email' && m.to === 'hina@masiabhi.pk',
    );
    const token = email?.text.match(/\/invite\/([\w-]+)/)?.[1];
    expect(token).toBeDefined();

    // Not active yet: the account can't call staff endpoints.
    const early = await rejection(h.as(invited.userId).call(identity.getMe));
    expect(early.reason).toBe('auth.staff_disabled');

    await h.as(null).call(staff.acceptStaffInvite, { params: { token: token! } });
    const me = await h.as(invited.userId).call(identity.getMe);
    expect(me.staff?.staffRole).toBe('hiring_manager');

    const again = await rejection(
      h.as(null).call(staff.acceptStaffInvite, { params: { token: token! } }),
    );
    expect(again.status).toBe(404);

    const duplicate = await rejection(
      api.call(staff.inviteStaff, {
        input: { email: 'hina@masiabhi.pk', fullName: 'Hina', staffRole: 'finance' },
      }),
    );
    expect(duplicate.reason).toBe('staff.email_taken');

    const late = await api.call(staff.inviteStaff, {
      input: { email: 'late@masiabhi.pk', fullName: 'Late Person', staffRole: 'safety' },
    });
    await h.flush();
    const lateToken = h.fakes.sent.messages
      .find((m) => m.to === 'late@masiabhi.pk')
      ?.text.match(/\/invite\/([\w-]+)/)?.[1];
    h.clock.advanceMinutes(48 * 60 + 1);
    const expired = await rejection(
      h.as(null).call(staff.acceptStaffInvite, { params: { token: lateToken! } }),
    );
    expect(expired.reason).toBe('invite.expired');
    expect(late.status).toBe('invited');
  });

  it('changes roles, disables members and audits it all', async () => {
    const agent = await h.factories.staff('support_agent', { fullName: 'Usman' });
    const api = h.as(admin.id);
    await api.call(staff.updateStaff, {
      params: { userId: agent.id },
      input: { staffRole: 'safety' },
    });
    await api.call(staff.updateStaff, {
      params: { userId: agent.id },
      input: { status: 'disabled' },
    });

    const blocked = await rejection(h.as(agent.id).call(identity.getMe));
    expect(blocked.reason).toBe('auth.staff_disabled');

    const self = await rejection(
      api.call(staff.updateStaff, { params: { userId: admin.id }, input: { status: 'disabled' } }),
    );
    expect(self.reason).toBe('staff.self_change');

    const logs = await api.call(staff.listAuditLogs, { input: { entityId: agent.id } });
    expect(logs.items.map((l) => l.summary)).toEqual([
      'Usman: status active → disabled',
      'Usman: role Support agent → Safety officer',
    ]);
    expect(logs.items[0]?.actor).toEqual({ id: admin.id, name: 'Sadia Admin' });
    // No X-Forwarded-For in this client → no IP recorded.
    expect(logs.items[0]?.ip).toBeNull();

    const list = await api.call(staff.listStaff, { input: { q: 'usman' } });
    expect(list.items).toHaveLength(1);
    expect(list.total).toBe(1);
  });
});

describe('audit IP', () => {
  it('records the caller IP from X-Forwarded-For and shows it masked', async () => {
    const agent = await h.factories.staff('finance', { fullName: 'Iqra' });
    const res = await h.http(`/api/v1/admin/staff/${agent.id}`, {
      method: 'PATCH',
      headers: {
        authorization: `Bearer ${admin.id}:aal2`,
        'content-type': 'application/json',
        'x-forwarded-for': '39.45.112.8, 10.0.0.1',
      },
      body: JSON.stringify({ staffRole: 'safety' }),
    });
    expect(res.status).toBe(200);
    const [row] = await h.ctx.db
      .select({ ip: schema.auditLogs.ip })
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.entityId, agent.id));
    expect(row?.ip).toBe('39.45.112.8');
    const logs = await h.as(admin.id).call(staff.listAuditLogs, { input: { entityId: agent.id } });
    expect(logs.items[0]?.ip).toBe('39.45.•.•');
  });
});

describe('role permissions', () => {
  it('overrides the defaults and applies on the next request', async () => {
    const agent = await h.factories.staff('support_agent');
    const api = h.as(admin.id);
    const before = await api.call(staff.getRolePermissions, {
      params: { staffRole: 'support_agent' },
    });
    expect(before.isDefault).toBe(true);
    expect(before.permissions).not.toContain('phone.reveal');

    const customer = await h.factories.customer();
    const denied = await rejection(
      h.as(agent.id).call(staff.revealPhone, {
        params: { userId: customer.id },
        input: { reason: 'Call back' },
      }),
    );
    expect(denied.reason).toBe('auth.missing_permission');

    const after = await api.call(staff.setRolePermissions, {
      params: { staffRole: 'support_agent' },
      input: { permissions: [...before.permissions, 'phone.reveal'] as never },
    });
    expect(after).toMatchObject({ isDefault: false });

    const revealed = await h
      .as(agent.id)
      .call(staff.revealPhone, { params: { userId: customer.id }, input: { reason: 'Call back' } });
    expect(revealed.phone).toBe(customer.phone);
    const [log] = await h.ctx.db
      .select()
      .from(schema.auditLogs)
      .where(eq(schema.auditLogs.action, 'phone.revealed'));
    expect(log).toMatchObject({ actorId: agent.id, entityId: customer.id });

    const reset = await api.call(staff.setRolePermissions, {
      params: { staffRole: 'support_agent' },
      input: { permissions: before.permissions as never },
    });
    expect(reset.isDefault).toBe(true);

    const locked = await rejection(
      api.call(staff.setRolePermissions, {
        params: { staffRole: 'super_admin' },
        input: { permissions: [] },
      }),
    );
    expect(locked.reason).toBe('role.locked');
  });
});

describe('notes', () => {
  it('lets any staff add and read notes', async () => {
    const agent = await h.factories.staff('support_agent', { fullName: 'Nida' });
    const customer = await h.factories.customer();
    await h.as(agent.id).call(staff.addNote, {
      input: { entityType: 'customer', entityId: customer.id, body: 'Prefers calls after 5pm' },
    });
    const { items } = await h
      .as(admin.id)
      .call(staff.listNotes, { input: { entityType: 'customer', entityId: customer.id } });
    expect(items).toEqual([
      expect.objectContaining({
        body: 'Prefers calls after 5pm',
        author: { id: agent.id, name: 'Nida' },
      }),
    ]);
  });
});

describe('settings', () => {
  it('lets pricing managers read fees without all settings', async () => {
    const finance = await h.factories.staff('finance');
    const pricing = await h.as(finance.id).call(staff.getPricing);
    expect(pricing.fairRatePerHourPaisa).toBe(19_200);
    const settings = await rejection(h.as(finance.id).call(staff.getSettings));
    expect(settings.reason).toBe('auth.missing_permission');
  });

  it('patches sections, validates, keeps pricing separate and audits', async () => {
    const api = h.as(admin.id);
    const updated = await api.call(staff.updateSettings, {
      input: { policy: { replacementSlaHours: 36 }, app: { maintenance: true } },
    });
    expect(updated.policy.replacementSlaHours).toBe(36);
    expect(updated.policy.replacementGuaranteeDays).toBe(90);
    expect((await h.as(null).call(identity.getAppConfig)).maintenance).toBe(true);

    const invalid = await rejection(
      api.call(staff.updateSettings, { input: { policy: { replacementSlaHours: 0 } } }),
    );
    expect(invalid).toMatchObject({ status: 422, reason: 'settings.invalid' });

    const pricing = await api.call(staff.updatePricing, {
      input: { fairRatePerHourPaisa: 20_000 },
    });
    expect(pricing.pricing.fairRatePerHourPaisa).toBe(20_000);

    const ops = await h.factories.staff('operations_manager');
    const denied = await rejection(
      h.as(ops.id).call(staff.updatePricing, { input: { fairRatePerHourPaisa: 1 } }),
    );
    expect(denied.reason).toBe('auth.missing_permission');

    const logs = await api.call(staff.listAuditLogs, { input: { entityType: 'settings' } });
    expect(logs.items.map((l) => l.action)).toEqual(['pricing.updated', 'settings.updated']);
    await api.call(staff.updateSettings, { input: { app: { maintenance: false } } });
  });
});

describe('integrations', () => {
  it('lists every vendor integration and whether it is live', async () => {
    const result = await h.as(admin.id).call(staff.listIntegrations);
    expect(result.items.map((i) => i.key)).toEqual([...staff.INTEGRATIONS]);
    expect(result.items.every((i) => i.mode === 'fake')).toBe(true);
  });
});
