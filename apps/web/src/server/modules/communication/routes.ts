import { communication } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as broadcasts from './broadcasts';
import * as chat from './chat';
import * as crm from './crm';
import * as notifications from './notifications';

export function registerCommunicationRoutes(app: Hono<AppEnv>): void {
  // Notifications
  route(app, communication.listNotifications, ({ ctx, principal, input }) =>
    notifications.listNotifications(ctx, principal, input),
  );
  route(app, communication.markNotificationsRead, ({ ctx, principal, input }) =>
    notifications.markRead(ctx, principal, input),
  );

  // Chat and calls
  route(app, communication.listConversations, ({ ctx, principal }) =>
    chat.listConversations(ctx, principal),
  );
  route(app, communication.openConversation, ({ ctx, principal, input }) =>
    chat.openConversation(ctx, principal, input),
  );
  route(app, communication.listMessages, ({ ctx, principal, params, input }) =>
    chat.listMessages(ctx, principal, params.conversationId, input),
  );
  route(app, communication.sendMessage, ({ ctx, principal, params, input }) =>
    chat.sendMessage(ctx, principal, params.conversationId, input),
  );
  route(app, communication.readConversation, ({ ctx, principal, params }) =>
    chat.readConversation(ctx, principal, params.conversationId),
  );
  route(app, communication.startCall, ({ ctx, principal, input }) =>
    chat.startCall(ctx, principal, input),
  );

  // CRM
  route(app, communication.listCrmThreads, ({ ctx, principal, input }) =>
    crm.listThreads(ctx, principal, input),
  );
  route(app, communication.getCrmThread, ({ ctx, params }) => crm.getThread(ctx, params.threadId));
  route(app, communication.replyCrm, ({ ctx, principal, params, input }) =>
    crm.reply(ctx, principal, params.threadId, input),
  );
  route(app, communication.updateCrmThread, ({ ctx, principal, params, input }) =>
    crm.updateThread(ctx, principal, params.threadId, input),
  );
  route(app, communication.createCallLog, ({ ctx, principal, input }) =>
    crm.logCall(ctx, principal, input),
  );
  route(app, communication.lookupUser, ({ ctx, input }) => crm.lookup(ctx, input.phone));

  // Broadcasts
  route(app, communication.listBroadcasts, ({ ctx, input }) => broadcasts.list(ctx, input));
  route(app, communication.estimateBroadcast, async ({ ctx, input }) => ({
    count: await broadcasts.estimate(ctx.db, ctx, input),
  }));
  route(app, communication.createBroadcast, ({ ctx, principal, input }) =>
    broadcasts.create(ctx, principal, input),
  );
  route(app, communication.updateBroadcast, ({ ctx, params, input }) =>
    broadcasts.update(ctx, params.broadcastId, input),
  );
  route(app, communication.testBroadcast, ({ ctx, params, input }) =>
    broadcasts.test(ctx, params.broadcastId, input.phone),
  );
  route(app, communication.scheduleBroadcast, ({ ctx, principal, params, input }) =>
    broadcasts.schedule(ctx, principal, params.broadcastId, input),
  );
  route(app, communication.cancelBroadcast, ({ ctx, params }) =>
    broadcasts.cancel(ctx, params.broadcastId),
  );
}
