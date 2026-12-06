import { support } from '@masi/contracts';
import type { Hono } from 'hono';
import { route } from '../../http/route';
import type { AppEnv } from '../../http/types';
import * as blocks from './blocks';
import * as claims from './claims';
import * as fraud from './fraud';
import * as sos from './sos';
import * as tickets from './tickets';

export function registerSupportRoutes(app: Hono<AppEnv>): void {
  // Customers and workers
  route(app, support.createTicket, ({ ctx, principal, input }) =>
    tickets.createTicket(ctx, principal, input),
  );
  route(app, support.listTickets, ({ ctx, principal }) => tickets.listTickets(ctx, principal));
  route(app, support.getTicket, ({ ctx, principal, params }) =>
    tickets.getTicket(ctx, principal, params.ticketId),
  );
  route(app, support.postTicketMessage, ({ ctx, principal, params, input }) =>
    tickets.postMessage(ctx, principal, params.ticketId, input),
  );
  route(app, support.respondProposal, ({ ctx, principal, params, input }) =>
    tickets.respondProposal(ctx, principal, params.ticketId, input),
  );
  route(app, support.triggerSos, ({ ctx, principal, input }) => sos.trigger(ctx, principal, input));
  route(app, support.pingSos, ({ ctx, principal, params, input }) =>
    sos.locate(ctx, principal, params.sosId, input),
  );
  route(app, support.markSafe, ({ ctx, principal, params }) =>
    sos.markSafe(ctx, principal, params.sosId),
  );

  // Complaints
  route(app, support.listAdminTickets, ({ ctx, input }) => tickets.listAdmin(ctx, input));
  route(app, support.getAdminTicket, ({ ctx, params }) => tickets.getAdmin(ctx, params.ticketId));
  route(app, support.updateTicket, ({ ctx, principal, params, input }) =>
    tickets.update(ctx, principal, params.ticketId, input),
  );
  route(app, support.replyTicket, ({ ctx, principal, params, input }) =>
    tickets.reply(ctx, principal, params.ticketId, input),
  );
  route(app, support.decideClaim, ({ ctx, principal, params, input }) =>
    claims.decideClaim(ctx, principal, params.ticketId, input),
  );

  // Safety
  route(app, support.getSafety, ({ ctx }) => sos.board(ctx));
  route(app, support.acknowledgeSos, ({ ctx, principal, params }) =>
    sos.acknowledge(ctx, principal, params.sosId),
  );
  route(app, support.closeSos, ({ ctx, principal, params, input }) =>
    sos.close(ctx, principal, params.sosId, input),
  );
  route(app, support.createBlock, ({ ctx, principal, params, input }) =>
    blocks.create(ctx, principal, params.userId, input),
  );
  route(app, support.liftBlock, ({ ctx, principal, params }) =>
    blocks.lift(ctx, principal, params.blockId),
  );

  // Fraud
  route(app, support.listFraudFlags, ({ ctx, input }) => fraud.listFlags(ctx, input));
  route(app, support.updateFraudFlag, ({ ctx, principal, params, input }) =>
    fraud.updateFlag(ctx, principal, params.flagId, input),
  );
  route(app, support.listFraudRules, ({ ctx }) => fraud.listRules(ctx));
  route(app, support.updateFraudRule, ({ ctx, principal, params, input }) =>
    fraud.updateRule(ctx, principal, params.code, input),
  );
}
