import { addDays, toLocalDate, type FraudRuleCode } from '@masi/core';
import type { support } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { count, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { enqueue } from '../../platform/outbox';
import { topic } from '../../platform/realtime';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';
import { flagViews } from './views';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const fr = schema.fraudRules;
const ff = schema.fraudFlags;

/** Thresholds each rule starts with; a-fraud can tune them. */
export const DEFAULT_RULES: Record<FraudRuleCode, Record<string, number>> = {
  /** Phone numbers typed in chat (to take the work off the platform). */
  phone_in_chat: { messages: 1, windowDays: 30 },
  /** More than this many accounts on one device. */
  shared_device: { maxAccounts: 2 },
  /** Placement ended, yet the masi is still at that home and does no jobs. */
  bypass_after_end: { days: 7, radiusM: 150 },
  /** Approved claims by one household. */
  repeat_claims: { claims: 2, windowDays: 30 },
};

const clampRisk = (n: number) => Math.max(1, Math.min(100, Math.round(n)));

interface Finding {
  subjectKey: string;
  subjectIds: string[];
  evidence: Record<string, unknown>;
  risk: number;
}

type Detector = (executor: Executor, now: Date, p: Record<string, number>) => Promise<Finding[]>;

const pick = (p: Record<string, number>, code: FraudRuleCode, key: string) =>
  p[key] ?? DEFAULT_RULES[code][key] ?? 0;

const DETECTORS: Record<FraudRuleCode, Detector> = {
  async phone_in_chat(executor, now, p) {
    const since = new Date(now.getTime() - pick(p, 'phone_in_chat', 'windowDays') * 86_400_000);
    const rows = await executor.execute<{
      sender_id: string;
      n: number;
      conversations: string[];
    }>(sql`
      select m.sender_id, count(*)::int as n, array_agg(distinct m.conversation_id::text) as conversations
      from messages m
      where m.contained_phone and m.sender_id is not null and m.created_at >= ${since.toISOString()}::timestamptz
      group by m.sender_id
      having count(*) >= ${pick(p, 'phone_in_chat', 'messages')}::int`);
    return rows.map((r) => ({
      subjectKey: r.sender_id,
      subjectIds: [r.sender_id],
      evidence: { messages: r.n, conversationIds: r.conversations },
      risk: clampRisk(30 + 15 * r.n),
    }));
  },

  async shared_device(executor, _now, p) {
    const max = pick(p, 'shared_device', 'maxAccounts');
    const rows = await executor.execute<{ fingerprint: string; users: string[] }>(sql`
      select d.fingerprint, array_agg(distinct d.user_id::text) as users
      from devices d
      where d.fingerprint is not null
      group by d.fingerprint
      having count(distinct d.user_id) > ${max}::int`);
    return rows.map((r) => ({
      subjectKey: r.fingerprint,
      subjectIds: [...r.users].sort(),
      evidence: { fingerprint: r.fingerprint, accounts: r.users.length },
      risk: clampRisk(50 + 10 * (r.users.length - max)),
    }));
  },

  async bypass_after_end(executor, now, p) {
    const days = pick(p, 'bypass_after_end', 'days');
    const today = toLocalDate(now);
    const rows = await executor.execute<{
      placement_id: string;
      worker_id: string;
      customer_id: string;
      ended_on: string;
      distance_m: number;
    }>(sql`
      select pl.id as placement_id, pl.worker_id, pl.customer_id, pl.ended_on::text as ended_on,
        extensions.st_distance(wp.last_location, ad.location)::int as distance_m
      from placements pl
      join addresses ad on ad.id = pl.address_id
      join worker_profiles wp on wp.user_id = pl.worker_id
      where pl.status = 'ended'
        and pl.ended_on <= ${addDays(today, -days)}::date
        and pl.ended_on >= ${addDays(today, -60)}::date
        and wp.last_location_at > (pl.ended_on + ${days}::int)::timestamptz
        and extensions.st_dwithin(wp.last_location, ad.location, ${pick(p, 'bypass_after_end', 'radiusM')}::float8)
        and not exists (
          select 1 from booking_assignments ba
          where ba.worker_id = pl.worker_id and ba.status = 'completed'
            and ba.check_out_at > pl.ended_on::timestamptz)
        and not exists (
          select 1 from placements p2
          where p2.worker_id = pl.worker_id and p2.status = 'active')`);
    return rows.map((r) => ({
      subjectKey: r.placement_id,
      subjectIds: [r.worker_id, r.customer_id],
      evidence: { placementId: r.placement_id, endedOn: r.ended_on, distanceM: r.distance_m },
      risk: 70,
    }));
  },

  async repeat_claims(executor, now, p) {
    const since = new Date(now.getTime() - pick(p, 'repeat_claims', 'windowDays') * 86_400_000);
    const rows = await executor.execute<{
      raised_by: string;
      n: number;
      paisa: number;
      refs: string[];
    }>(sql`
      select t.raised_by, count(*)::int as n, sum(t.claim_approved_paisa)::bigint as paisa,
        array_agg(t.reference order by t.created_at) as refs
      from tickets t
      where t.claim_approved_paisa > 0 and t.resolved_at >= ${since.toISOString()}::timestamptz
      group by t.raised_by
      having count(*) >= ${pick(p, 'repeat_claims', 'claims')}::int`);
    return rows.map((r) => ({
      subjectKey: r.raised_by,
      subjectIds: [r.raised_by],
      evidence: { claims: r.n, paidPaisa: Number(r.paisa), references: r.refs },
      risk: clampRisk(40 + 15 * r.n),
    }));
  },
};

/** Stored rules, with any missing ones created from the defaults. */
async function rules(executor: Executor) {
  await executor
    .insert(fr)
    .values(Object.entries(DEFAULT_RULES).map(([code, params]) => ({ code, params })))
    .onConflictDoNothing();
  const rows = await executor.select().from(fr);
  return rows
    .filter((r): r is typeof r & { code: FraudRuleCode } => r.code in DEFAULT_RULES)
    .map((r) => ({
      code: r.code,
      enabled: r.enabled,
      params: { ...DEFAULT_RULES[r.code], ...r.params },
    }))
    .sort((a, b) => a.code.localeCompare(b.code));
}

/**
 * Part of `safety.daily`: runs each enabled rule and raises a flag per new
 * finding. A subject with an open or investigating flag isn't raised twice.
 */
export async function scan(ctx: AppContext) {
  const now = ctx.clock.now();
  let raised = 0;
  for (const rule of await rules(ctx.db)) {
    if (!rule.enabled) continue;
    const findings = await DETECTORS[rule.code](ctx.db, now, rule.params);
    if (findings.length === 0) continue;
    await inTransaction(ctx, async (tx) => {
      const inserted = await tx
        .insert(ff)
        .values(
          findings.map((f) => ({
            ruleCode: rule.code,
            subjectKey: f.subjectKey,
            subjectIds: f.subjectIds,
            evidence: f.evidence,
            risk: f.risk,
            createdAt: now,
            updatedAt: now,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: ff.id });
      raised += inserted.length;
      if (inserted.length > 0) {
        await enqueue(tx, {
          channel: 'realtime',
          topic: topic.staff('fraud'),
          event: 'fraud.flags',
          payload: { rule: rule.code, count: inserted.length },
        });
      }
    });
  }
  return raised;
}

// ─── Staff ───────────────────────────────────────────────────────────────────

export async function listFlags(ctx: AppContext, input: In<typeof support.listFraudFlags>) {
  const where = input.status ? eq(ff.status, input.status) : undefined;
  const [rows, [total]] = await Promise.all([
    ctx.db
      .select()
      .from(ff)
      .where(where)
      .orderBy(desc(ff.risk), desc(ff.createdAt))
      .limit(input.pageSize)
      .offset((input.page - 1) * input.pageSize),
    ctx.db.select({ n: count() }).from(ff).where(where),
  ]);
  return {
    items: await flagViews(ctx.db, rows),
    page: input.page,
    pageSize: input.pageSize,
    total: total?.n ?? 0,
  };
}

export async function updateFlag(
  ctx: AppContext,
  principal: Principal,
  flagId: string,
  input: In<typeof support.updateFraudFlag>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    const [flag] = await tx.select().from(ff).where(eq(ff.id, flagId)).for('update');
    if (!flag) throw notFound('fraud flag');
    const closing = input.status === 'dismissed' || input.status === 'actioned';
    const updated = firstRow(
      await tx
        .update(ff)
        .set({
          status: input.status,
          note: input.note ?? flag.note,
          resolvedBy: closing ? principal.userId : null,
          resolvedAt: closing ? ctx.clock.now() : null,
          updatedAt: ctx.clock.now(),
        })
        .where(eq(ff.id, flag.id))
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'fraud.flag_updated',
      entityType: 'fraud_flag',
      entityId: flag.id,
      summary: `${flag.ruleCode} → ${input.status}`,
      metadata: { note: input.note ?? null },
    });
    return updated;
  });
  return firstRow(await flagViews(ctx.db, [row]), 'flag view');
}

export async function listRules(ctx: AppContext) {
  return { items: await rules(ctx.db) };
}

export async function updateRule(
  ctx: AppContext,
  principal: Principal,
  code: FraudRuleCode,
  input: In<typeof support.updateFraudRule>,
) {
  await inTransaction(ctx, async (tx) => {
    const current = (await rules(tx)).find((r) => r.code === code);
    if (!current) throw notFound('fraud rule');
    // Only the rule's own thresholds can be set.
    const params = Object.fromEntries(
      Object.entries(input.params ?? {}).filter(([k]) => k in DEFAULT_RULES[code]),
    );
    await tx
      .update(fr)
      .set({
        enabled: input.enabled ?? current.enabled,
        params: { ...current.params, ...params },
        updatedAt: ctx.clock.now(),
      })
      .where(eq(fr.code, code));
    await audit(tx, {
      actorId: principal.userId,
      action: 'fraud.rule_updated',
      entityType: 'fraud_rule',
      entityId: null,
      summary: `${code} updated`,
      metadata: { ...input, code },
    });
  });
  const updated = (await rules(ctx.db)).find((r) => r.code === code);
  if (!updated) throw notFound('fraud rule');
  return updated;
}
