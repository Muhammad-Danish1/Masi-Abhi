import type { Language } from '@masi/core';
import { schema, type Executor } from '@masi/db';
import type { NotificationAction, UserPrefs } from '@masi/db/schema';
import { eq, sql } from 'drizzle-orm';
import { enqueue, type OutboxItem } from '../outbox';
import { NOTIFICATIONS, type NotificationParams, type NotificationType } from './catalog';
import type { NotificationTemplate } from './template';

export interface NotifyOptions<T extends NotificationType> {
  userId: string;
  type: T;
  params: NotificationParams<T>;
  /** Deep link + ids for the app (`{ screen: 'booking', bookingId }`). */
  data?: Record<string, string>;
  actions?: NotificationAction[];
  /** Turns the template's voice call on or off for this one message. */
  voice?: boolean;
}

/**
 * The single way domain code tells a user something: stores the in-app
 * notification (in the user's language) and queues push and any extra
 * channels the template and the user's preferences allow — all inside the
 * caller's transaction.
 */
export async function notify<T extends NotificationType>(
  executor: Executor,
  options: NotifyOptions<T>,
): Promise<void> {
  const [user] = await executor
    .select({
      language: schema.users.language,
      phone: schema.users.phone,
      prefs: schema.userSettings.prefs,
    })
    .from(schema.users)
    .leftJoin(schema.userSettings, eq(schema.userSettings.userId, schema.users.id))
    .where(eq(schema.users.id, options.userId));
  if (!user) return;

  const tpl = NOTIFICATIONS[options.type] as NotificationTemplate<NotificationParams<T>>;
  const prefs: UserPrefs = user.prefs ?? {};
  const language: Language = user.language;
  const { title, body } = tpl.render[language](options.params);
  const data = options.data ?? {};

  if (tpl.promo && prefs.promos === false) return;

  await executor.insert(schema.notifications).values({
    userId: options.userId,
    type: options.type,
    title,
    body,
    data,
    actions: options.actions ?? [],
  });
  await executor
    .insert(schema.userCounters)
    .values({ userId: options.userId, unreadNotifications: 1 })
    .onConflictDoUpdate({
      target: schema.userCounters.userId,
      set: { unreadNotifications: sql`${schema.userCounters.unreadNotifications} + 1` },
    });

  const items: OutboxItem[] = [];
  if (prefs.push !== false || tpl.critical) {
    items.push({
      channel: 'push',
      userId: options.userId,
      title,
      body,
      data: { type: options.type, ...data },
      pushChannel: tpl.pushChannel,
    });
  }
  if (user.phone) {
    if (tpl.sms) items.push({ channel: 'sms', to: user.phone, text: `${title}\n${body}` });
    if (tpl.whatsapp && (prefs.whatsappUpdates !== false || tpl.critical)) {
      items.push({
        channel: 'whatsapp',
        to: user.phone,
        template: tpl.whatsapp,
        params: { title, body },
      });
    }
    if ((options.voice ?? tpl.voice) && prefs.voiceHelp !== false)
      items.push({ channel: 'voice', to: user.phone, text: body });
  }
  await enqueue(executor, items);
}
