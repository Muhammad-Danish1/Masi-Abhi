import type { ApiError } from '@masi/api-client';
import { identity } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

async function endedPlacementWithSalaryDue(customerId: string, workerId: string) {
  const area = await h.factories.area();
  const address = await h.factories.address(customerId, area.id);
  const [placement] = await h.ctx.db
    .insert(schema.placements)
    .values({
      reference: `MP-${Math.floor(Math.random() * 1e6)}`,
      status: 'ended',
      customerId,
      addressId: address.id,
      workerId,
      workType: 'part_time',
      tasks: ['jharu_pocha'],
      weekdays: [1, 2, 3, 4, 5, 6],
      startTime: '09:00',
      endTime: '12:00',
      startDate: '2026-11-01',
      preferences: {},
      requiredLevel: 1,
      salaryPaisa: 1_500_000,
    } as typeof schema.placements.$inferInsert)
    .returning();
  await h.ctx.db.insert(schema.salaryStatements).values({
    placementId: placement!.id,
    workerId,
    month: '2026-11',
    salaryPaisa: 1_500_000,
    basePaisa: 1_500_000,
    scheduledDays: 26,
    presentDays: 26,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
    absentDays: 0,
    deductionsPaisa: 0,
    advanceRecoveryPaisa: 0,
    netPaisa: 1_540_000,
    status: 'due',
    dueOn: '2026-11-30',
  });
}

describe('account deletion (c-modal-delete)', () => {
  it('lists the salary owed and the wallet balance as blockers', async () => {
    const customer = await h.factories.customer();
    const worker = await h.factories.worker({ level: 1, fullName: 'Shazia Bibi' });
    await h.factories.fundWallet(customer.id, 'customer', 85_000);
    await endedPlacementWithSalaryDue(customer.id, worker.id);

    const api = h.as(customer.id);
    const check = await api.call(identity.getDeletionCheck);
    expect(check.canDelete).toBe(false);
    expect(check.blockers).toEqual(
      expect.arrayContaining([
        { kind: 'wallet_balance', amountPaisa: 85_000, name: null },
        { kind: 'salary_due', amountPaisa: 1_540_000, name: 'Shazia Bibi' },
      ]),
    );

    const refused = await rejection(
      api.call(identity.deleteAccount, { input: { confirm: 'DELETE' } }),
    );
    expect(refused).toMatchObject({ status: 412, reason: 'account.has_blockers' });
    // Nothing changed.
    await expect(api.call(identity.getMe)).resolves.toMatchObject({ status: 'active' });
  });

  it('needs the typed confirmation', async () => {
    const customer = await h.factories.customer();
    const bad = await rejection(
      h.as(customer.id).call(identity.deleteAccount, {
        input: { confirm: 'delete' as 'DELETE' },
      }),
    );
    expect(bad.reason).toBe('input.invalid');
  });

  it('blocks a worker with dues', async () => {
    const worker = await h.factories.worker({ level: 1 });
    await h.factories.addDues(worker.id, 40_000);
    const check = await h.as(worker.id).call(identity.getDeletionCheck);
    expect(check.blockers).toEqual([{ kind: 'worker_dues', amountPaisa: 40_000, name: null }]);
  });

  it('erases personal data, signs the user out for good and frees the phone', async () => {
    const customer = await h.factories.customer({ fullName: 'Faisal Mehmood' });
    const area = await h.factories.area();
    await h.factories.address(customer.id, area.id);
    const api = h.as(customer.id);
    await api.call(identity.addEmergencyContact, {
      input: { name: 'Bhai', relation: 'brother', phone: '03214445566' },
    });
    expect((await api.call(identity.getDeletionCheck)).canDelete).toBe(true);

    await expect(
      api.call(identity.deleteAccount, { input: { confirm: 'DELETE' } }),
    ).resolves.toEqual({ ok: true });

    const [user] = await h.ctx.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, customer.id));
    expect(user).toMatchObject({ status: 'deleted', phone: null, email: null });
    const [profile] = await h.ctx.db
      .select()
      .from(schema.customerProfiles)
      .where(eq(schema.customerProfiles.userId, customer.id));
    expect(profile).toMatchObject({ fullName: 'Deleted user', cnicHash: null });
    const contacts = await h.ctx.db
      .select()
      .from(schema.emergencyContacts)
      .where(eq(schema.emergencyContacts.userId, customer.id));
    expect(contacts).toHaveLength(0);

    const after = await rejection(api.call(identity.getMe));
    expect(after).toMatchObject({ status: 403, reason: 'auth.deleted' });

    // The number can sign up again as a brand-new account.
    const again = await h.factories.user({ phone: customer.phone });
    expect(again.id).not.toBe(customer.id);
  });

  it('is not for staff', async () => {
    const staff = await h.factories.staff('support_agent');
    const denied = await rejection(h.as(staff.id).call(identity.getDeletionCheck));
    expect(denied.reason).toBe('auth.wrong_role');
  });
});
