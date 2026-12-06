import { BOOKING_NOTIFICATIONS } from './bookings';
import { CONTENT_NOTIFICATIONS } from './content';
import { HIRING_NOTIFICATIONS } from './hiring';
import { MONEY_NOTIFICATIONS } from './money';
import { PLACEMENT_NOTIFICATIONS } from './placements';
import { SUPPORT_NOTIFICATIONS } from './support';
import { template } from './template';

/**
 * Every notification the platform sends, rendered in the recipient's
 * language. Modules add their types here; `notify()` is typed against it.
 */
export const NOTIFICATIONS = {
  'account.welcome': template<{ name: string }>({
    render: {
      'ur-Latn': ({ name }) => ({
        title: `Khush aamdeed, ${name}!`,
        body: 'Masi Abhi mein aap ka account tayyar hai.',
      }),
      en: ({ name }) => ({ title: `Welcome, ${name}!`, body: 'Your Masi Abhi account is ready.' }),
      ur: ({ name }) => ({
        title: `خوش آمدید، ${name}!`,
        body: 'ماسی ابھی میں آپ کا اکاؤنٹ تیار ہے۔',
      }),
    },
  }),
  'staff.invited': template<{ name: string; role: string; link: string }>({
    render: {
      'ur-Latn': ({ name, role, link }) => ({
        title: 'Masi Abhi admin invite',
        body: `${name}, aap ko ${role} ke taur par invite kiya gaya hai: ${link}`,
      }),
      en: ({ name, role, link }) => ({
        title: 'Masi Abhi admin invite',
        body: `${name}, you've been invited as ${role}. Accept within 48 hours: ${link}`,
      }),
      ur: ({ name, role, link }) => ({
        title: 'ماسی ابھی ایڈمن دعوت',
        body: `${name}، آپ کو ${role} کے طور پر مدعو کیا گیا ہے: ${link}`,
      }),
    },
  }),

  // ② Workers & verification
  'worker.submitted': template({
    render: {
      'ur-Latn': () => ({
        title: 'Form jama ho gaya',
        body: 'Hum 48 ghante mein aap ke kaghzaat check karenge.',
      }),
      en: () => ({
        title: 'Registration received',
        body: 'We will check your documents within 48 hours.',
      }),
      ur: () => ({ title: 'فارم جمع ہو گیا', body: 'ہم 48 گھنٹے میں آپ کے کاغذات چیک کریں گے۔' }),
    },
  }),
  'worker.fix_requested': template<{ items: string }>({
    sms: true,
    voice: true,
    critical: true,
    render: {
      'ur-Latn': ({ items }) => ({ title: 'Kuch cheezein theek karni hain', body: items }),
      en: ({ items }) => ({ title: 'Please fix a few things', body: items }),
      ur: ({ items }) => ({ title: 'کچھ چیزیں ٹھیک کرنی ہیں', body: items }),
    },
  }),
  'worker.interview_booked': template<{ when: string; place: string }>({
    sms: true,
    render: {
      'ur-Latn': ({ when, place }) => ({
        title: 'Interview tay ho gaya',
        body: `${when} — ${place}`,
      }),
      en: ({ when, place }) => ({ title: 'Interview booked', body: `${when} — ${place}` }),
      ur: ({ when, place }) => ({ title: 'انٹرویو طے ہو گیا', body: `${when} — ${place}` }),
    },
  }),
  'worker.approved': template<{ level: string }>({
    sms: true,
    critical: true,
    render: {
      'ur-Latn': ({ level }) => ({
        title: 'Mubarak ho! Aap approve ho gayi hain',
        body: `Level ${level} — ab aap ko kaam milna shuru hoga.`,
      }),
      en: ({ level }) => ({
        title: 'Congratulations! You are approved',
        body: `Level ${level} — you will start getting work now.`,
      }),
      ur: ({ level }) => ({
        title: 'مبارک ہو! آپ منظور ہو گئی ہیں',
        body: `لیول ${level} — اب آپ کو کام ملنا شروع ہو گا۔`,
      }),
    },
  }),
  'worker.level_up': template<{ level: string }>({
    render: {
      'ur-Latn': ({ level }) => ({
        title: `Level ${level} mil gaya!`,
        body: 'Ab aap ko naye kism ka kaam bhi mil sakta hai.',
      }),
      en: ({ level }) => ({
        title: `You reached level ${level}!`,
        body: 'New kinds of work are now open to you.',
      }),
      ur: ({ level }) => ({
        title: `لیول ${level} مل گیا!`,
        body: 'اب آپ کو نئی قسم کا کام بھی مل سکتا ہے۔',
      }),
    },
  }),
  'worker.police_issued': template({
    render: {
      'ur-Latn': () => ({
        title: 'Police certificate ban gaya',
        body: 'Aap ka police certificate tayyar hai.',
      }),
      en: () => ({ title: 'Police certificate issued', body: 'Your police certificate is ready.' }),
      ur: () => ({ title: 'پولیس سرٹیفکیٹ بن گیا', body: 'آپ کا پولیس سرٹیفکیٹ تیار ہے۔' }),
    },
  }),
  'worker.rejected': template<{ reason: string }>({
    sms: true,
    critical: true,
    render: {
      'ur-Latn': ({ reason }) => ({ title: 'Registration manzoor nahi hui', body: reason }),
      en: ({ reason }) => ({ title: 'Registration not approved', body: reason }),
      ur: ({ reason }) => ({ title: 'رجسٹریشن منظور نہیں ہوئی', body: reason }),
    },
  }),

  ...BOOKING_NOTIFICATIONS,
  ...HIRING_NOTIFICATIONS,
  ...PLACEMENT_NOTIFICATIONS,
  ...SUPPORT_NOTIFICATIONS,
  ...CONTENT_NOTIFICATIONS,
  ...MONEY_NOTIFICATIONS,
} as const;

export type NotificationCatalog = typeof NOTIFICATIONS;
export type NotificationType = keyof NotificationCatalog;
export type NotificationParams<T extends NotificationType> = NotificationCatalog[T] extends {
  render: { en: (p: infer P) => unknown };
}
  ? P
  : never;
