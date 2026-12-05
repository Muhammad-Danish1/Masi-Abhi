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
} as const;

export type NotificationCatalog = typeof NOTIFICATIONS;
export type NotificationType = keyof NotificationCatalog;
export type NotificationParams<T extends NotificationType> = NotificationCatalog[T] extends {
  render: { en: (p: infer P) => unknown };
}
  ? P
  : never;
