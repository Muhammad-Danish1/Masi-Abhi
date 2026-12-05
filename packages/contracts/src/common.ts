import {
  isLocalDate,
  isTime,
  normalizeCnic,
  normalizePkPhone,
  parseTime,
  formatTime,
  USER_ROLES,
} from '@masi/core';
import { z } from 'zod';

/** UUID primary keys. */
export const id = z.uuid();

/** ISO-8601 UTC timestamp string. */
export const timestamp = z.iso.datetime({ offset: true });

/** Pakistan-local calendar date `YYYY-MM-DD`. */
export const localDate = z.string().refine(isLocalDate, 'Expected a date as YYYY-MM-DD');

/** Local time of day `HH:MM` (normalised from `HH:MM:SS`). */
export const timeOfDay = z
  .string()
  .refine(isTime, 'Expected a time as HH:MM')
  .transform((v) => formatTime(parseTime(v)));

/** ISO weekday: 1 = Pir (Monday) … 7 = Itwar (Sunday). */
export const weekday = z.int().min(1).max(7);

/** Non-negative integer amount in paisa. */
export const paisa = z.int().min(0);

/** Signed integer amount in paisa (ledger lines, adjustments). */
export const signedPaisa = z.int();

/** Pakistani mobile number in any common format → E.164 `+923001234567`. */
export const phone = z.string().transform((value, ctx) => {
  const normalized = normalizePkPhone(value);
  if (!normalized) {
    ctx.addIssue({ code: 'custom', message: 'Enter a valid Pakistani mobile number' });
    return z.NEVER;
  }
  return normalized;
});

/** CNIC in any format → 13 digits. */
export const cnic = z.string().transform((value, ctx) => {
  const normalized = normalizeCnic(value);
  if (!normalized) {
    ctx.addIssue({ code: 'custom', message: 'Enter a valid 13-digit CNIC' });
    return z.NEVER;
  }
  return normalized;
});

/** Geographic point (WGS84). */
export const geoPoint = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type GeoPoint = z.infer<typeof geoPoint>;

/** Language codes: Roman Urdu (default), English, Urdu (Nastaliq). */
export const language = z.enum(['ur-Latn', 'en', 'ur']);
export type Language = z.infer<typeof language>;

/** Text that exists in all three app languages. */
export const localizedText = z.object({ 'ur-Latn': z.string(), en: z.string(), ur: z.string() });
export type LocalizedText = z.infer<typeof localizedText>;

/** Comma-separated query value → string array (GET inputs must be flat). */
export const csv = <T extends z.ZodType<string, string>>(item: T) =>
  z
    .string()
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(item));

/** Query string boolean. */
export const queryBool = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

/** Admin table pagination. */
export const pageQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export function paged<T extends z.ZodType>(item: T) {
  return z.object({
    items: z.array(item),
    page: z.int(),
    pageSize: z.int(),
    total: z.int(),
  });
}

/** App feed pagination (keyset): pass the previous page's `nextCursor`. */
export const cursorQuery = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export function feed<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}

export function list<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item) });
}

/** Signed upload URL handed to the app; the app PUTs the file there. */
export const uploadTicket = z.object({
  bucket: z.string(),
  path: z.string(),
  uploadUrl: z.url(),
  expiresAt: timestamp,
});

export const ok = z.object({ ok: z.literal(true) });

/** Worker verification level (1 one-time · 2 monthly · 3 children/elderly/live-in). */
export const workerLevel = z.union([z.literal(1), z.literal(2), z.literal(3)]);

type PatchShape<T extends z.ZodRawShape> = {
  [K in keyof T]: z.ZodOptional<T[K] extends z.ZodDefault<infer Inner> ? Inner : T[K]>;
};

/**
 * PATCH input from a create schema: every field optional and — unlike
 * `.partial()` — without the create defaults, so omitted fields stay
 * untouched instead of being reset.
 */
export function patchOf<T extends z.ZodRawShape>(
  schema: z.ZodObject<T>,
): z.ZodObject<PatchShape<T>> {
  const shape = Object.fromEntries(
    Object.entries(schema.shape).map(([key, field]) => [
      key,
      ((field instanceof z.ZodDefault ? field.unwrap() : field) as z.ZodType).optional(),
    ]),
  );
  return z.object(shape) as unknown as z.ZodObject<PatchShape<T>>;
}

/** A user as shown in admin tables and timelines (name + WK-/CU- number). */
export const personRef = z.object({
  id,
  name: z.string().nullable(),
  role: z.enum(USER_ROLES).nullable(),
  number: z.string().nullable(),
});
export type PersonRef = z.infer<typeof personRef>;
