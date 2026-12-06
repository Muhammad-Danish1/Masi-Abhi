import { policiesFor, type UserRole } from '@masi/core';
import type { content } from '@masi/contracts';
import { schema, type Executor } from '@masi/db';
import { and, count, desc, eq, inArray, max, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, conflict, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { audit } from '../../platform/audit';
import { firstRow } from '../../platform/rows';
import { inTransaction } from '../../platform/tx';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const pd = schema.policyDocuments;
const pa = schema.policyAcceptances;
type PolicyRow = typeof pd.$inferSelect;

/**
 * Live versions the user still has to accept: any they never accepted a
 * version of, and new versions published with "requires re-acceptance".
 */
export async function pendingPolicies(executor: Executor, userId: string, role: UserRole | null) {
  const kinds = policiesFor(role);
  if (kinds.length === 0) return [];
  const rows = await executor
    .select({ id: pd.id, kind: pd.kind, version: pd.version })
    .from(pd)
    .where(
      and(
        eq(pd.status, 'live'),
        inArray(pd.kind, [...kinds]),
        sql`not exists (select 1 from policy_acceptances a where a.user_id = ${userId} and a.document_id = ${pd.id})`,
        sql`(${pd.requiresReacceptance} or not exists (
          select 1 from policy_acceptances a join policy_documents d on d.id = a.document_id
          where a.user_id = ${userId} and d.kind = ${pd.kind}))`,
      ),
    )
    .orderBy(pd.kind);
  return rows;
}

const publicView = (p: PolicyRow) => ({
  id: p.id,
  kind: p.kind,
  version: p.version,
  content: p.content,
  publishedAt: (p.publishedAt ?? p.createdAt).toISOString(),
});

export async function getLive(ctx: AppContext, kind: PolicyRow['kind']) {
  const [row] = await ctx.db
    .select()
    .from(pd)
    .where(and(eq(pd.kind, kind), eq(pd.status, 'live')));
  if (!row) throw notFound('policy');
  return publicView(row);
}

export async function accept(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof content.acceptPolicies>,
) {
  const live = await ctx.db
    .select({ id: pd.id })
    .from(pd)
    .where(and(inArray(pd.id, input.documentIds), eq(pd.status, 'live')));
  if (live.length !== new Set(input.documentIds).size) {
    throw conflict('policy.not_live', 'This version has been replaced. Please read the new one.');
  }
  await ctx.db
    .insert(pa)
    .values(
      live.map((d) => ({
        userId: principal.userId,
        documentId: d.id,
        acceptedAt: ctx.clock.now(),
      })),
    )
    .onConflictDoNothing();
  return { ok: true as const };
}

// ─── Staff ───────────────────────────────────────────────────────────────────

async function adminViews(executor: Executor, rows: readonly PolicyRow[]) {
  const counts = rows.length
    ? await executor
        .select({ documentId: pa.documentId, n: count() })
        .from(pa)
        .where(
          inArray(
            pa.documentId,
            rows.map((r) => r.id),
          ),
        )
        .groupBy(pa.documentId)
    : [];
  const byId = new Map(counts.map((c) => [c.documentId, c.n]));
  return rows.map((p) => ({
    id: p.id,
    kind: p.kind,
    version: p.version,
    content: p.content,
    status: p.status,
    requiresReacceptance: p.requiresReacceptance,
    publishedAt: p.publishedAt?.toISOString() ?? null,
    acceptances: byId.get(p.id) ?? 0,
    createdAt: p.createdAt.toISOString(),
  }));
}

const adminView = async (executor: Executor, row: PolicyRow) =>
  firstRow(await adminViews(executor, [row]), 'policy view');

export async function list(ctx: AppContext) {
  const rows = await ctx.db.select().from(pd).orderBy(pd.kind, desc(pd.version));
  return { items: await adminViews(ctx.db, rows) };
}

export async function create(
  ctx: AppContext,
  principal: Principal,
  input: In<typeof content.createPolicy>,
) {
  const row = await inTransaction(ctx, async (tx) => {
    // Serialise version numbers per kind.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`policy:${input.kind}`}))`);
    const [latest] = await tx
      .select({ v: max(pd.version) })
      .from(pd)
      .where(eq(pd.kind, input.kind));
    const created = firstRow(
      await tx
        .insert(pd)
        .values({
          kind: input.kind,
          version: (latest?.v ?? 0) + 1,
          content: input.content,
          requiresReacceptance: input.requiresReacceptance,
          createdAt: ctx.clock.now(),
          updatedAt: ctx.clock.now(),
        })
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'policy.drafted',
      entityType: 'policy',
      entityId: created.id,
      summary: `${input.kind} v${created.version} drafted`,
    });
    return created;
  });
  return adminView(ctx.db, row);
}

export async function update(
  ctx: AppContext,
  policyId: string,
  input: In<typeof content.updatePolicy>,
) {
  const [current] = await ctx.db.select().from(pd).where(eq(pd.id, policyId));
  if (!current) throw notFound('policy');
  if (current.status !== 'draft') {
    throw badRequest('policy.published', 'A published version can’t change; draft a new one');
  }
  const row = firstRow(
    await ctx.db
      .update(pd)
      .set({
        ...(input.content ? { content: input.content } : {}),
        ...(input.requiresReacceptance !== undefined
          ? { requiresReacceptance: input.requiresReacceptance }
          : {}),
        updatedAt: ctx.clock.now(),
      })
      .where(eq(pd.id, current.id))
      .returning(),
  );
  return adminView(ctx.db, row);
}

/** The draft goes live; the version it replaces is archived. */
export async function publish(ctx: AppContext, principal: Principal, policyId: string) {
  const row = await inTransaction(ctx, async (tx) => {
    const [draft] = await tx.select().from(pd).where(eq(pd.id, policyId)).for('update');
    if (!draft) throw notFound('policy');
    if (draft.status !== 'draft')
      throw conflict('policy.not_draft', 'Only a draft can be published');
    const now = ctx.clock.now();
    await tx
      .update(pd)
      .set({ status: 'archived', updatedAt: now })
      .where(and(eq(pd.kind, draft.kind), eq(pd.status, 'live')));
    const published = firstRow(
      await tx
        .update(pd)
        .set({ status: 'live', publishedAt: now, publishedBy: principal.userId, updatedAt: now })
        .where(eq(pd.id, draft.id))
        .returning(),
    );
    await audit(tx, {
      actorId: principal.userId,
      action: 'policy.published',
      entityType: 'policy',
      entityId: draft.id,
      summary: `${draft.kind} v${draft.version} published${draft.requiresReacceptance ? ' (re-acceptance)' : ''}`,
    });
    return published;
  });
  return adminView(ctx.db, row);
}
