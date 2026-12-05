import { addMonths, CLAIM_CATEGORIES, formatRs, startOfMonth, toLocalDate } from '@masi/core';
import type { support } from '@masi/contracts';
import { schema } from '@masi/db';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, precondition } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { notify } from '../../platform/notifications/notify';
import { inTransaction } from '../../platform/tx';
import { account, credit, debit, post, type LedgerLine } from '../money/ledger';
import { addMessage, lockTicket, setTicket } from './tickets';
import { adminTicketView } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

/**
 * a-modal-refund. An approved claim goes to the customer's wallet at once:
 * the damage fund pays for it, except the masi's share (if any), which is
 * booked as a `claim_recovery` advance and taken from her earnings in qist
 * from the 1st of next month, like any other advance.
 */
export async function decideClaim(
  ctx: AppContext,
  principal: Principal,
  ticketId: string,
  input: In<typeof support.decideClaim>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const t = await lockTicket(tx, ticketId);
    if (t.claimPaisa === null || !CLAIM_CATEGORIES.includes(t.category)) {
      throw precondition('claim.none', 'This ticket has no claim');
    }
    if (t.claimApprovedPaisa !== null)
      throw conflict('claim.decided', 'This claim is already decided');

    const amount =
      input.decision === 'reject'
        ? 0
        : input.decision === 'approve'
          ? t.claimPaisa
          : input.amountPaisa;
    if (amount === undefined) throw badRequest('claim.amount', 'Enter the amount to pay');
    if (amount > t.claimPaisa) {
      throw badRequest('claim.too_much', 'Pay at most what the customer claimed');
    }
    const share = amount === 0 ? 0 : input.workerSharePaisa;
    if (share > amount) throw badRequest('claim.share', 'The masi’s share can’t exceed the payout');

    let workerId: string | null = null;
    if (share > 0) {
      const [against] = t.againstId
        ? await tx
            .select({ role: schema.users.role })
            .from(schema.users)
            .where(eq(schema.users.id, t.againstId))
        : [];
      if (against?.role !== 'worker' || !t.againstId) {
        throw precondition('claim.no_worker', 'No masi is linked to this claim');
      }
      workerId = t.againstId;
    }

    if (amount > 0) {
      const lines: LedgerLine[] = [credit(account.customerWallet(t.raisedBy), amount)];
      if (amount - share > 0) lines.push(debit(account.expense('damage_fund'), amount - share));
      if (workerId) lines.push(debit(account.workerAdvance(workerId), share));
      await post(tx, {
        kind: 'claim',
        at: ctx.clock.now(),
        lines,
        reference: t.reference,
        memo: input.note ?? `Claim ${t.reference}`,
        subject: { type: 'ticket', id: t.id },
        idempotencyKey: `claim:${t.id}`,
        createdBy: principal.userId,
      });
    }
    if (workerId) {
      const firstDueOn = startOfMonth(addMonths(toLocalDate(ctx.clock.now()), 1));
      await tx.insert(schema.workerAdvances).values({
        workerId,
        kind: 'claim_recovery',
        amountPaisa: share,
        purpose: `Claim ${t.reference}`,
        installments: input.installments,
        status: 'repaying',
        firstDueOn,
        nextDueOn: firstDueOn,
        decidedBy: principal.userId,
        decidedAt: ctx.clock.now(),
        createdAt: ctx.clock.now(),
        updatedAt: ctx.clock.now(),
      });
      await notify(tx, {
        userId: workerId,
        type: 'support.claim_recovery',
        params: {
          reference: t.reference,
          amount: formatRs(share),
          installments: input.installments,
        },
        data: { screen: 'advances' },
      });
    }

    await addMessage(tx, ctx, t, {
      authorId: null,
      authorRole: null,
      body:
        amount > 0
          ? `Claim manzoor: ${formatRs(amount)} aap ke wallet mein.`
          : 'Claim manzoor nahi hua.',
    });
    if (input.note) {
      await addMessage(tx, ctx, t, {
        authorId: principal.userId,
        authorRole: 'staff',
        body: input.note,
        internal: true,
      });
    }
    const next = await setTicket(tx, ctx, t, {
      claimApprovedPaisa: amount,
      claimWorkerSharePaisa: share,
      status: 'resolved',
      stage: amount > 0 ? 'payment' : 'decision',
      team: 'finance',
      firstReplyAt: t.firstReplyAt ?? ctx.clock.now(),
      resolvedAt: ctx.clock.now(),
    });
    await notify(tx, {
      userId: t.raisedBy,
      type: 'support.claim_decided',
      params: {
        reference: t.reference,
        amount: formatRs(amount),
        approved: amount > 0 ? 'yes' : 'no',
      },
      data: { screen: 'ticket', ticketId: t.id },
    });
    await audit(tx, {
      actorId: principal.userId,
      action: 'claim.decided',
      entityType: 'ticket',
      entityId: t.id,
      summary: `${t.reference}: ${input.decision} ${formatRs(amount)} (masi ${formatRs(share)})`,
      metadata: { decision: input.decision, amountPaisa: amount, workerSharePaisa: share },
    });
    return next;
  });
  return adminTicketView(ctx.db, ctx, row);
}
