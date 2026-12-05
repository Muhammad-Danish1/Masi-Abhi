import type { PaymentPurpose } from '@masi/core';
import { duesPurpose } from './dues';
import { topupPurpose } from './topup';
import type { PaymentPurposeHandler } from './types';

/**
 * Every payment purpose and the module that settles it. Modules add their
 * handler here as they land (bookings ⑤, placement fees ③, salary ④,
 * subscriptions ⑥, receivables ⑤).
 */
export const PAYMENT_PURPOSE_HANDLERS: Partial<Record<PaymentPurpose, PaymentPurposeHandler>> = {
  topup: topupPurpose,
  dues: duesPurpose,
};

export type { PaymentPurposeHandler, PaymentRow } from './types';
