import {
  BLOCK_REASONS,
  BLOCK_SCOPES,
  CLAIM_DECISIONS,
  FRAUD_FLAG_STATUSES,
  FRAUD_RULE_CODES,
  PROPOSAL_RESPONSES,
  SOS_OUTCOMES,
  SOS_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STAGES,
  TICKET_STATUSES,
  TICKET_TEAMS,
  USER_ROLES,
} from '@masi/core';
import { z } from 'zod';
import * as s from './common';
import { endpoint } from './endpoint';

/**
 * ⑧ Tickets and claims, SOS, blocks and fraud.
 * Paths follow docs/backend/08-support-safety.md.
 */

// ─── Tickets ─────────────────────────────────────────────────────────────────

export const ticketMessage = z.object({
  id: s.id,
  author: z.enum(['me', 'masi_abhi', 'system']),
  body: z.string(),
  attachmentUrls: z.array(z.url()),
  internal: z.boolean(),
  proposal: z
    .object({
      text: z.string(),
      amountPaisa: s.paisa.nullable(),
      response: z.enum(PROPOSAL_RESPONSES).nullable(),
    })
    .nullable(),
  createdAt: s.timestamp,
});

export const ticket = z.object({
  id: s.id,
  reference: z.string(),
  category: z.enum(TICKET_CATEGORIES),
  description: z.string(),
  bookingId: s.id.nullable(),
  placementId: s.id.nullable(),
  claimPaisa: s.paisa.nullable(),
  claimApprovedPaisa: s.paisa.nullable(),
  priority: z.enum(TICKET_PRIORITIES),
  status: z.enum(TICKET_STATUSES),
  stage: z.enum(TICKET_STAGES),
  createdAt: s.timestamp,
  resolvedAt: s.timestamp.nullable(),
});

export const ticketDetail = ticket.extend({
  voiceUrl: z.url().nullable(),
  photoUrls: z.array(z.url()),
  messages: z.array(ticketMessage),
});

const ticketParams = z.object({ ticketId: s.id });

export const createTicket = endpoint({
  method: 'POST',
  path: '/v1/tickets',
  audience: 'authenticated',
  input: z
    .object({
      category: z.enum(TICKET_CATEGORIES),
      description: z.string().trim().min(1).max(2000),
      bookingId: s.id.optional(),
      placementId: s.id.optional(),
      voicePath: z.string().max(300).optional(),
      photoPaths: z.array(z.string().max(300)).max(5).default([]),
      /** Damage/theft/poor work: how much the customer asks back. */
      claimPaisa: s.paisa.min(1).max(50_000_000).optional(),
      /** w-report "Is ghar mein dobara na bhejein". */
      blockHousehold: z.boolean().default(false),
    })
    .refine((v) => !(v.bookingId && v.placementId), {
      message: 'Choose a booking or a placement',
      path: ['placementId'],
    }),
  output: ticketDetail,
  summary: 'c-report (TK-) / w-report (WR-, confidential).',
});

export const listTickets = endpoint({
  method: 'GET',
  path: '/v1/tickets',
  audience: 'authenticated',
  output: z.object({ items: z.array(ticket) }),
  summary: 'c-help / w-help "Meri shikayatein".',
});

export const getTicket = endpoint({
  method: 'GET',
  path: '/v1/tickets/:ticketId',
  audience: 'authenticated',
  params: ticketParams,
  output: ticketDetail,
  summary: 'c-ticket.',
});

export const postTicketMessage = endpoint({
  method: 'POST',
  path: '/v1/tickets/:ticketId/messages',
  audience: 'authenticated',
  params: ticketParams,
  input: z.object({
    body: z.string().trim().min(1).max(2000),
    attachments: z.array(z.string().max(300)).max(5).default([]),
  }),
  output: ticketDetail,
  summary: 'c-ticket reply.',
});

export const respondProposal = endpoint({
  method: 'POST',
  path: '/v1/tickets/:ticketId/proposal',
  audience: 'authenticated',
  params: ticketParams,
  input: z.object({ messageId: s.id, accept: z.boolean() }),
  output: ticketDetail,
  summary: '"Haan, theek hai" / "Nahi".',
});

// ─── SOS ─────────────────────────────────────────────────────────────────────

export const sos = z.object({
  id: s.id,
  reference: z.string(),
  status: z.enum(SOS_STATUSES),
  contactsNotified: z.int(),
  acknowledged: z.boolean(),
  userSafe: z.boolean(),
  createdAt: s.timestamp,
});

const sosParams = z.object({ sosId: s.id });
const point = {
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(10_000).optional(),
};

export const triggerSos = endpoint({
  method: 'POST',
  path: '/v1/sos',
  audience: 'authenticated',
  input: z.object({ ...point, bookingId: s.id.optional(), placementId: s.id.optional() }),
  output: sos,
  summary: 'c-sos / w-sos after the 3-second countdown.',
});

export const pingSos = endpoint({
  method: 'POST',
  path: '/v1/sos/:sosId/locations',
  audience: 'authenticated',
  params: sosParams,
  input: z.object(point),
  output: s.ok,
  summary: 'Live location every 10 s while the SOS is on.',
});

export const markSafe = endpoint({
  method: 'POST',
  path: '/v1/sos/:sosId/safe',
  audience: 'authenticated',
  params: sosParams,
  output: sos,
  summary: '"Main theek hoon".',
});

// ─── Admin: complaints ───────────────────────────────────────────────────────

export const adminTicket = ticket.extend({
  raisedBy: s.personRef,
  raiserRole: z.enum(USER_ROLES),
  against: s.personRef.nullable(),
  confidential: z.boolean(),
  team: z.enum(TICKET_TEAMS),
  owner: s.personRef.nullable(),
  firstReplyAt: s.timestamp.nullable(),
  overdue: z.boolean(),
});

export const listAdminTickets = endpoint({
  method: 'GET',
  path: '/v1/admin/tickets',
  audience: 'staff',
  permission: 'complaints.view',
  input: s.pageQuery.extend({
    status: z.enum(TICKET_STATUSES).optional(),
    team: z.enum(TICKET_TEAMS).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
  }),
  output: s.paged(adminTicket).extend({
    kpis: z.object({
      open: z.int(),
      critical: z.int(),
      overdue: z.int(),
      /** Median hours to the first reply over the last 30 days. */
      firstReplyHours: z.number().nullable(),
    }),
  }),
  summary: 'a-complaints queue, most urgent first.',
});

export const getAdminTicket = endpoint({
  method: 'GET',
  path: '/v1/admin/tickets/:ticketId',
  audience: 'staff',
  permission: 'complaints.view',
  params: ticketParams,
  output: adminTicket.extend({
    voiceUrl: z.url().nullable(),
    photoUrls: z.array(z.url()),
    messages: z.array(ticketMessage.extend({ authorRef: s.personRef.nullable() })),
  }),
  summary: 'a-complaints detail with internal notes.',
});

export const updateTicket = endpoint({
  method: 'PATCH',
  path: '/v1/admin/tickets/:ticketId',
  audience: 'staff',
  permission: 'complaints.respond',
  params: ticketParams,
  input: z.object({
    status: z.enum(TICKET_STATUSES).optional(),
    stage: z.enum(TICKET_STAGES).optional(),
    priority: z.enum(TICKET_PRIORITIES).optional(),
    team: z.enum(TICKET_TEAMS).optional(),
    ownerId: s.id.nullable().optional(),
  }),
  output: adminTicket,
  summary: 'Triage: owner, team, priority, status.',
});

export const replyTicket = endpoint({
  method: 'POST',
  path: '/v1/admin/tickets/:ticketId/messages',
  audience: 'staff',
  permission: 'complaints.respond',
  params: ticketParams,
  input: z.object({
    body: z.string().trim().min(1).max(2000),
    internal: z.boolean().default(false),
    proposal: z
      .object({ text: z.string().trim().min(1).max(300), amountPaisa: s.paisa.optional() })
      .optional(),
  }),
  output: adminTicket,
  summary: 'Reply, internal note, or a proposal for the user to accept.',
});

export const decideClaim = endpoint({
  method: 'POST',
  path: '/v1/admin/tickets/:ticketId/claim',
  audience: 'staff',
  permission: 'refunds.approve',
  params: ticketParams,
  input: z.object({
    decision: z.enum(CLAIM_DECISIONS),
    /** For `partial`. */
    amountPaisa: s.paisa.min(1).optional(),
    /** The masi's share, recovered from her in qist; the rest from the damage fund. */
    workerSharePaisa: s.paisa.default(0),
    installments: z.int().min(1).max(5).default(3),
    note: z.string().trim().max(500).optional(),
  }),
  output: adminTicket,
  summary: 'a-modal-refund: approve, part or reject; money to the customer’s wallet.',
});

// ─── Admin: safety ───────────────────────────────────────────────────────────

export const adminSos = sos.extend({
  user: s.personRef,
  role: z.enum(USER_ROLES),
  otherParty: s.personRef.nullable(),
  bookingId: s.id.nullable(),
  placementId: s.id.nullable(),
  lat: z.number(),
  lng: z.number(),
  lastPingAt: s.timestamp,
  outcome: z.enum(SOS_OUTCOMES).nullable(),
  report: z.string().nullable(),
  resolvedAt: s.timestamp.nullable(),
});

export const block = z.object({
  id: s.id,
  user: s.personRef,
  scope: z.enum(BLOCK_SCOPES),
  reason: z.enum(BLOCK_REASONS),
  until: s.timestamp.nullable(),
  cancelledBookings: z.int(),
  identifiersBlocked: z.boolean(),
  note: z.string().nullable(),
  createdAt: s.timestamp,
  liftedAt: s.timestamp.nullable(),
});

export const getSafety = endpoint({
  method: 'GET',
  path: '/v1/admin/safety',
  audience: 'staff',
  permission: 'safety.manage',
  output: z.object({
    live: z.array(adminSos),
    recent: z.array(adminSos),
    blocks: z.array(block),
  }),
  summary: 'a-safety: live SOS, incidents of the last 30 days, active blocks.',
});

export const acknowledgeSos = endpoint({
  method: 'POST',
  path: '/v1/admin/sos/:sosId/acknowledge',
  audience: 'staff',
  permission: 'safety.manage',
  params: sosParams,
  output: adminSos,
  summary: '"I’m on it".',
});

export const closeSos = endpoint({
  method: 'POST',
  path: '/v1/admin/sos/:sosId/close',
  audience: 'staff',
  permission: 'safety.manage',
  params: sosParams,
  input: z.object({
    outcome: z.enum(SOS_OUTCOMES),
    report: z.string().trim().min(1).max(4000),
    /** Suspend the other party for 7 days (opens a block). */
    suspendOther: z.boolean().default(false),
    /** Pay the masi for the day she lost (incident pay). */
    incidentPayPaisa: s.paisa.max(1_000_000).default(0),
    wellbeingCall: z.boolean().default(false),
  }),
  output: adminSos,
  summary: 'a-modal-incident: outcome and next steps.',
});

export const createBlock = endpoint({
  method: 'POST',
  path: '/v1/admin/users/:userId/blocks',
  audience: 'staff',
  permission: 'blocks.manage',
  params: z.object({ userId: s.id }),
  input: z
    .object({
      scope: z.enum(BLOCK_SCOPES),
      reason: z.enum(BLOCK_REASONS),
      /** Suspensions: 7 or 30 days. */
      days: z.union([z.literal(7), z.literal(30)]).optional(),
      cancelBookings: z.boolean().default(true),
      blockIdentifiers: z.boolean().default(false),
      notify: z.boolean().default(true),
      note: z.string().trim().max(1000).optional(),
    })
    .refine((v) => v.scope !== 'suspend' || v.days, {
      message: 'Choose how long',
      path: ['days'],
    }),
  output: block,
  summary: 'a-modal-block: suspend or blacklist.',
});

export const liftBlock = endpoint({
  method: 'POST',
  path: '/v1/admin/blocks/:blockId/lift',
  audience: 'staff',
  permission: 'blocks.manage',
  params: z.object({ blockId: s.id }),
  output: block,
  summary: 'Lift a suspension or blacklist.',
});

// ─── Admin: fraud ────────────────────────────────────────────────────────────

export const fraudFlag = z.object({
  id: s.id,
  ruleCode: z.enum(FRAUD_RULE_CODES),
  subjects: z.array(s.personRef),
  evidence: z.record(z.string(), z.unknown()),
  risk: z.int(),
  status: z.enum(FRAUD_FLAG_STATUSES),
  note: z.string().nullable(),
  createdAt: s.timestamp,
});

export const listFraudFlags = endpoint({
  method: 'GET',
  path: '/v1/admin/fraud/flags',
  audience: 'staff',
  permission: 'fraud.manage',
  input: s.pageQuery.extend({ status: z.enum(FRAUD_FLAG_STATUSES).optional() }),
  output: s.paged(fraudFlag),
  summary: 'a-fraud flags, riskiest first.',
});

export const updateFraudFlag = endpoint({
  method: 'PATCH',
  path: '/v1/admin/fraud/flags/:flagId',
  audience: 'staff',
  permission: 'fraud.manage',
  params: z.object({ flagId: s.id }),
  input: z.object({
    status: z.enum(FRAUD_FLAG_STATUSES),
    note: z.string().trim().max(1000).optional(),
  }),
  output: fraudFlag,
  summary: 'Investigate, dismiss or mark actioned.',
});

export const fraudRule = z.object({
  code: z.enum(FRAUD_RULE_CODES),
  enabled: z.boolean(),
  params: z.record(z.string(), z.number()),
});

export const listFraudRules = endpoint({
  method: 'GET',
  path: '/v1/admin/fraud/rules',
  audience: 'staff',
  permission: 'fraud.manage',
  output: z.object({ items: z.array(fraudRule) }),
  summary: 'Detection rules and their thresholds.',
});

export const updateFraudRule = endpoint({
  method: 'PATCH',
  path: '/v1/admin/fraud/rules/:code',
  audience: 'staff',
  permission: 'fraud.manage',
  params: z.object({ code: z.enum(FRAUD_RULE_CODES) }),
  input: z.object({
    enabled: z.boolean().optional(),
    params: z.record(z.string(), z.number().min(0)).optional(),
  }),
  output: fraudRule,
  summary: 'Turn a rule on or off, tune its thresholds.',
});
