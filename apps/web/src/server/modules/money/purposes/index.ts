import type { PaymentPurpose } from '@masi/core';
import { bookingPurpose } from './booking';
import { duesPurpose } from './dues';
import { placementFeePurpose } from './placement-fee';
import { receivablePurpose } from './receivable';
import { salaryPurpose } from './salary';
import { subscriptionPurpose } from './subscription';
import { topupPurpose } from './topup';
import type { PaymentPurposeHandler } from './types';

/**
 * Every payment purpose and the module that settles it. Modules add their
 * handler here as they land (bookings ⑤, placement fees ③, salary ④,
 * receivables ⑤).
 */
export const PAYMENT_PURPOSE_HANDLERS: Partial<Record<PaymentPurpose, PaymentPurposeHandler>> = {
  booking: bookingPurpose,
  placement_fee: placementFeePurpose,
  salary: salaryPurpose,
  receivable: receivablePurpose,
  topup: topupPurpose,
  dues: duesPurpose,
  subscription: subscriptionPurpose,
};

export type { PaymentPurposeHandler, PaymentRow } from './types';
