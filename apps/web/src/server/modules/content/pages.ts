import { faqAudienceOf } from '@masi/core';
import type { content } from '@masi/contracts';
import { schema } from '@masi/db';
import { and, asc, eq, gt, inArray, isNull, lte, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AppContext } from '../../context';
import { badRequest, notFound } from '../../http/errors';
import type { Principal } from '../../http/principal';
import { firstRow } from '../../platform/rows';
import { signedUrl } from '../../platform/uploads';

type In<E extends { input: z.ZodType }> = z.output<E['input']>;

const bn = schema.banners;
const fq = schema.faqs;
type BannerRow = typeof bn.$inferSelect;
type FaqRow = typeof fq.$inferSelect;

/** Content files are uploaded by staff to the public bucket (`content/…`). */
function assertContentPath(path: string | null | undefined) {
  if (path && (!path.startsWith('content/') || path.includes('..'))) {
    throw badRequest('content.invalid_path', 'Upload the file from the content library');
  }
}

// ─── Banners ─────────────────────────────────────────────────────────────────

async function bannerView(ctx: AppContext, b: BannerRow) {
  return {
    id: b.id,
    title: b.title,
    imageUrl: (await signedUrl(ctx, b.imagePath)) ?? '',
    deepLink: b.deepLink,
  };
}

async function adminBannerView(ctx: AppContext, b: BannerRow) {
  return {
    ...(await bannerView(ctx, b)),
    imagePath: b.imagePath,
    startsAt: b.startsAt?.toISOString() ?? null,
    endsAt: b.endsAt?.toISOString() ?? null,
    status: b.status,
    sort: b.sort,
    impressions: b.impressions,
    clicks: b.clicks,
  };
}

/** c-home: live banners inside their window, each shown counted once per load. */
export async function liveBanners(ctx: AppContext) {
  const now = ctx.clock.now();
  const rows = await ctx.db
    .select()
    .from(bn)
    .where(
      and(
        eq(bn.status, 'live'),
        or(isNull(bn.startsAt), lte(bn.startsAt, now)),
        or(isNull(bn.endsAt), gt(bn.endsAt, now)),
      ),
    )
    .orderBy(asc(bn.sort), asc(bn.createdAt))
    .limit(10);
  if (rows.length > 0) {
    await ctx.db
      .update(bn)
      .set({ impressions: sql`${bn.impressions} + 1` })
      .where(
        inArray(
          bn.id,
          rows.map((r) => r.id),
        ),
      );
  }
  return { items: await Promise.all(rows.map((b) => bannerView(ctx, b))) };
}

export async function clickBanner(ctx: AppContext, bannerId: string) {
  await ctx.db
    .update(bn)
    .set({ clicks: sql`${bn.clicks} + 1` })
    .where(eq(bn.id, bannerId));
  return { ok: true as const };
}

export async function listBanners(ctx: AppContext) {
  const rows = await ctx.db
    .select()
    .from(bn)
    .orderBy(asc(bn.status), asc(bn.sort), asc(bn.createdAt));
  return { items: await Promise.all(rows.map((b) => adminBannerView(ctx, b))) };
}

function checkWindow(startsAt: string | null | undefined, endsAt: string | null | undefined) {
  if (startsAt && endsAt && startsAt >= endsAt) {
    throw badRequest('banner.window', 'The banner must end after it starts');
  }
}

export async function createBanner(ctx: AppContext, input: In<typeof content.createBanner>) {
  assertContentPath(input.imagePath);
  checkWindow(input.startsAt, input.endsAt);
  const row = firstRow(
    await ctx.db
      .insert(bn)
      .values({
        ...input,
        startsAt: input.startsAt ? new Date(input.startsAt) : null,
        endsAt: input.endsAt ? new Date(input.endsAt) : null,
        createdAt: ctx.clock.now(),
        updatedAt: ctx.clock.now(),
      })
      .returning(),
  );
  return adminBannerView(ctx, row);
}

export async function updateBanner(
  ctx: AppContext,
  bannerId: string,
  input: In<typeof content.updateBanner>,
) {
  const [current] = await ctx.db.select().from(bn).where(eq(bn.id, bannerId));
  if (!current) throw notFound('banner');
  assertContentPath(input.imagePath);
  checkWindow(
    input.startsAt !== undefined ? input.startsAt : current.startsAt?.toISOString(),
    input.endsAt !== undefined ? input.endsAt : current.endsAt?.toISOString(),
  );
  const { startsAt, endsAt, ...rest } = input;
  const row = firstRow(
    await ctx.db
      .update(bn)
      .set({
        ...rest,
        ...(startsAt !== undefined ? { startsAt: startsAt ? new Date(startsAt) : null } : {}),
        ...(endsAt !== undefined ? { endsAt: endsAt ? new Date(endsAt) : null } : {}),
        updatedAt: ctx.clock.now(),
      })
      .where(eq(bn.id, current.id))
      .returning(),
  );
  return adminBannerView(ctx, row);
}

// ─── FAQs ────────────────────────────────────────────────────────────────────

async function faqView(ctx: AppContext, f: FaqRow) {
  return {
    id: f.id,
    question: f.question,
    answer: f.answer,
    audioUrl: await signedUrl(ctx, f.audioPath),
  };
}

async function adminFaqView(ctx: AppContext, f: FaqRow) {
  return {
    ...(await faqView(ctx, f)),
    audience: f.audience,
    audioPath: f.audioPath,
    sort: f.sort,
    published: f.published,
  };
}

/** c-help / w-help: the caller's audience, published only. */
export async function publishedFaqs(ctx: AppContext, principal: Principal) {
  const rows = await ctx.db
    .select()
    .from(fq)
    .where(and(eq(fq.audience, faqAudienceOf(principal.role)), eq(fq.published, true)))
    .orderBy(asc(fq.sort), asc(fq.createdAt));
  return { items: await Promise.all(rows.map((f) => faqView(ctx, f))) };
}

export async function listFaqs(ctx: AppContext, input: In<typeof content.listAdminFaqs>) {
  const rows = await ctx.db
    .select()
    .from(fq)
    .where(input.audience ? eq(fq.audience, input.audience) : undefined)
    .orderBy(asc(fq.audience), asc(fq.sort), asc(fq.createdAt));
  return { items: await Promise.all(rows.map((f) => adminFaqView(ctx, f))) };
}

export async function createFaq(ctx: AppContext, input: In<typeof content.createFaq>) {
  assertContentPath(input.audioPath);
  const row = firstRow(
    await ctx.db
      .insert(fq)
      .values({ ...input, createdAt: ctx.clock.now(), updatedAt: ctx.clock.now() })
      .returning(),
  );
  return adminFaqView(ctx, row);
}

export async function updateFaq(
  ctx: AppContext,
  faqId: string,
  input: In<typeof content.updateFaq>,
) {
  assertContentPath(input.audioPath);
  const [row] = await ctx.db
    .update(fq)
    .set({ ...input, updatedAt: ctx.clock.now() })
    .where(eq(fq.id, faqId))
    .returning();
  if (!row) throw notFound('faq');
  return adminFaqView(ctx, row);
}
