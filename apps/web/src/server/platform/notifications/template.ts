import type { Language } from '@masi/core';

export interface Rendered {
  title: string;
  body: string;
}

export interface NotificationTemplate<P> {
  /** Text per language; params are already formatted strings/numbers. */
  render: Record<Language, (params: P) => Rendered>;
  /** Extra channels beyond in-app + push. */
  sms?: boolean;
  whatsapp?: string;
  voice?: boolean;
  /** `jobs` = loud alarm channel (new job offers). */
  pushChannel?: 'alerts' | 'jobs';
  /** Sent even when the user turned push notifications off (safety, money). */
  critical?: boolean;
  /** Marketing — respects the promos opt-out. */
  promo?: boolean;
}

/** Declares a template with typed params. */
export const template = <P = Record<string, never>>(t: NotificationTemplate<P>) => t;
