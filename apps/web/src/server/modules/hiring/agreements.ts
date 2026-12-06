import {
  toLocalDate,
  firstWorkingDay,
  perDayDeduction,
  placementFeeInstallments,
  type AgreementParty,
  type AgreementTerms,
} from '@masi/core';
import type { Transaction } from '@masi/db';
import { and, eq, inArray, max } from 'drizzle-orm';
import type { AppContext } from '../../context';
import { conflict, precondition } from '../../http/errors';
import { notify } from '../../platform/notifications/notify';
import { issueOtp, consumeOtp } from '../../platform/otp';
import { firstRow } from '../../platform/rows';
import { signedUrl } from '../../platform/uploads';
import { activate } from './activation';
import {
  addressOf,
  addressText,
  ag,
  currentAgreement,
  customerName,
  feesOf,
  hhmm,
  lockPlacement,
  pf,
  setPlacement,
  tomorrow,
  userPhone,
  workerName,
  type AgreementRow,
  type FeeRow,
  type PlacementRow,
} from './repo';

/** Fees still to be paid before the placement can start (qist 1 / the bring-own fee). */
export const dueOnSigning = (fees: readonly FeeRow[]) =>
  fees.filter((f) => f.installment === 1 && f.status === 'due');

async function buildTerms(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  fee: { totalPaisa: number; installments: number[] },
): Promise<AgreementTerms> {
  if (!placement.workerId) throw precondition('placement.no_worker', 'No masi has been chosen');
  const { agreement: a, policy } = await ctx.settings.get();
  const start = placement.startDate > tomorrow(ctx) ? placement.startDate : tomorrow(ctx);
  return {
    customerName: await customerName(tx, placement.customerId),
    workerName: await workerName(tx, placement.workerId),
    addressText: addressText(await addressOf(tx, placement.addressId)),
    workType: placement.workType,
    tasks: placement.tasks,
    weekdays: placement.weekdays,
    startTime: hhmm(placement.startTime),
    endTime: hhmm(placement.endTime),
    startDate: firstWorkingDay(start, placement.weekdays),
    salaryPaisa: placement.salaryPaisa,
    payWindow: { startDay: a.payWindowStartDay, endDay: a.payWindowEndDay },
    paidLeavesPerMonth: a.paidLeavesPerMonth,
    eidLeaves: a.eidLeaves,
    perDayDeductionPaisa: perDayDeduction(placement.salaryPaisa),
    noticeDays: a.noticeDays,
    placementFee: fee,
    guaranteeDays: placement.kind === 'bring_own' ? 0 : policy.replacementGuaranteeDays,
  };
}

/**
 * Placement fee (README decision 3): new hires pay 50 % of the salary in two
 * qist — the first at signing, the second on day 30 if the same masi is still
 * working. Bring-own pays one flat fee at signing. A replacement's fee is
 * carried over from the placement it replaces (④).
 */
async function feeSchedule(ctx: AppContext, placement: PlacementRow) {
  const { pricing } = await ctx.settings.get();
  if (placement.kind === 'bring_own') return [pricing.bringOwnFeePaisa];
  if (placement.kind === 'replacement') return [];
  return placementFeeInstallments(placement.salaryPaisa, pricing.placementFeeBps);
}

/**
 * Draws up the agreement for the chosen masi (voiding any earlier draft),
 * renders the Urdu and English PDFs and schedules the fee.
 */
export async function createAgreement(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
): Promise<AgreementRow> {
  const previous = await currentAgreement(tx, placement.id);
  if (previous?.status === 'signed') {
    throw conflict('agreement.already_signed', 'The agreement is already signed');
  }
  if (previous) {
    await tx
      .update(ag)
      .set({ status: 'void', voidedAt: ctx.clock.now() })
      .where(eq(ag.id, previous.id));
  }
  const [last] = await tx
    .select({ version: max(ag.version) })
    .from(ag)
    .where(eq(ag.placementId, placement.id));
  const version = (last?.version ?? 0) + 1;

  const installments = await feeSchedule(ctx, placement);
  const terms = await buildTerms(tx, ctx, placement, {
    totalPaisa: installments.reduce((sum, x) => sum + x, 0),
    installments,
  });
  const base = `agreements/${placement.id}/v${version}`;
  const pdfPaths = {
    en: await ctx.providers.documents.renderPdf('agreement', { ...terms }, 'en', `${base}-en.pdf`),
    ur: await ctx.providers.documents.renderPdf('agreement', { ...terms }, 'ur', `${base}-ur.pdf`),
  };
  const agreement = firstRow(
    await tx
      .insert(ag)
      .values({
        placementId: placement.id,
        version,
        terms,
        pdfPaths,
        createdAt: ctx.clock.now(),
      })
      .returning(),
  );

  // A replacement carries over the fee of the placement it replaces (④).
  if (placement.kind === 'replacement') return agreement;

  // Unpaid fees follow the latest terms.
  await tx
    .delete(pf)
    .where(and(eq(pf.placementId, placement.id), inArray(pf.status, ['scheduled', 'due'])));
  const paid = new Set((await feesOf(tx, placement.id)).map((f) => f.installment));
  const rows = installments
    .map((amountPaisa, i) => ({ installment: i + 1, amountPaisa }))
    .filter((f) => f.amountPaisa > 0 && !paid.has(f.installment))
    .map((f) => ({
      placementId: placement.id,
      installment: f.installment,
      amountPaisa: f.amountPaisa,
      // Qist 1 is due at signing; qist 2's date is set when the placement starts.
      status: f.installment === 1 ? ('due' as const) : ('scheduled' as const),
      dueOn: f.installment === 1 ? toLocalDate(ctx.clock.now()) : null,
      createdAt: ctx.clock.now(),
    }));
  if (rows.length > 0) await tx.insert(pf).values(rows);
  return agreement;
}

export async function agreementView(ctx: AppContext, agreement: AgreementRow, fees: FeeRow[]) {
  const urls = agreement.pdfPaths
    ? {
        en: await signedUrl(ctx, agreement.pdfPaths.en),
        ur: await signedUrl(ctx, agreement.pdfPaths.ur),
      }
    : null;
  return {
    id: agreement.id,
    placementId: agreement.placementId,
    version: agreement.version,
    status: agreement.status,
    customerSignedAt: agreement.customerSignedAt?.toISOString() ?? null,
    workerSignedAt: agreement.workerSignedAt?.toISOString() ?? null,
    terms: agreement.terms,
    pdfUrls: urls?.en && urls.ur ? { en: urls.en, ur: urls.ur } : null,
    dueOnSigningPaisa: dueOnSigning(fees).reduce((sum, f) => sum + f.amountPaisa, 0),
  };
}

export async function requireAgreement(
  tx: Transaction | AppContext['db'],
  placement: PlacementRow,
) {
  const agreement = await currentAgreement(tx, placement.id);
  if (!agreement || !['agreement_pending', 'active'].includes(placement.status)) {
    throw precondition('agreement.not_ready', 'There is no agreement to sign yet');
  }
  return agreement;
}

const partyUser = (placement: PlacementRow, party: AgreementParty) =>
  party === 'customer' ? placement.customerId : placement.workerId;

/** Sends the signing code to one side. */
export async function sendSigningCode(
  ctx: AppContext,
  placement: PlacementRow,
  party: AgreementParty,
) {
  if (placement.status !== 'agreement_pending') {
    throw precondition('agreement.not_ready', 'There is no agreement to sign');
  }
  const agreement = await requireAgreement(ctx.db, placement);
  if (party === 'customer' ? agreement.customerSignedAt : agreement.workerSignedAt) {
    throw conflict('agreement.already_signed', 'You have already signed');
  }
  const userId = partyUser(placement, party);
  if (!userId) throw precondition('placement.no_worker', 'No masi has been chosen');
  return issueOtp(ctx, {
    userId,
    purpose: 'agreement_sign',
    subjectId: agreement.id,
    party,
    phone: await userPhone(ctx.db, userId),
    message: (code) =>
      `Masi Abhi: ${placement.reference} agreement sign karne ka code ${code} hai. 10 minute ke liye. Kisi ko na batayein.`,
  });
}

/**
 * Records one side's OTP signature. The placement starts once both have
 * signed and the fee due at signing is paid (see `activateIfReady`).
 */
export async function sign(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  party: AgreementParty,
  code: string,
): Promise<AgreementRow> {
  const agreement = await requireAgreement(tx, placement);
  const already = party === 'customer' ? agreement.customerSignedAt : agreement.workerSignedAt;
  if (already) return agreement;
  const userId = partyUser(placement, party);
  if (!userId) throw precondition('placement.no_worker', 'No masi has been chosen');
  await consumeOtp(ctx, tx, {
    userId,
    purpose: 'agreement_sign',
    subjectId: agreement.id,
    party,
    code,
  });

  const now = ctx.clock.now();
  const customerSignedAt = party === 'customer' ? now : agreement.customerSignedAt;
  const workerSignedAt = party === 'worker' ? now : agreement.workerSignedAt;
  const signed = firstRow(
    await tx
      .update(ag)
      .set({
        customerSignedAt,
        workerSignedAt,
        status: customerSignedAt && workerSignedAt ? 'signed' : 'partially_signed',
      })
      .where(eq(ag.id, agreement.id))
      .returning(),
  );
  if (signed.status !== 'signed') {
    const other = party === 'customer' ? placement.workerId : placement.customerId;
    if (other) {
      const name =
        party === 'customer'
          ? await customerName(tx, placement.customerId)
          : await workerName(tx, userId);
      await notify(tx, {
        userId: other,
        type: 'hiring.sign_waiting',
        params: { name: name.split(' ')[0] ?? name },
        data: { screen: 'agreement', placementId: placement.id },
      });
    }
  }
  await activateIfReady(tx, ctx, placement.id);
  return signed;
}

/** Both signatures in and nothing left to pay at signing → the placement starts. */
export async function activateIfReady(tx: Transaction, ctx: AppContext, placementId: string) {
  const placement = await lockPlacement(tx, placementId);
  if (placement.status !== 'agreement_pending') return placement;
  const agreement = await currentAgreement(tx, placement.id);
  if (agreement?.status !== 'signed') return placement;
  if (dueOnSigning(await feesOf(tx, placement.id)).length > 0) return placement;
  return activate(tx, ctx, placement, agreement);
}

/** Moves a placement to `agreement_pending` with its masi and a fresh agreement. */
export async function openAgreement(
  tx: Transaction,
  ctx: AppContext,
  placement: PlacementRow,
  workerId: string,
): Promise<PlacementRow> {
  const next = await setPlacement(tx, placement, { status: 'agreement_pending', workerId });
  await createAgreement(tx, ctx, next);
  return next;
}
