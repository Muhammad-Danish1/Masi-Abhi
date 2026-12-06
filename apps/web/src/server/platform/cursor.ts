import { badRequest } from '../http/errors';

/**
 * Keyset position in a newest-first feed: the last item's time and its
 * tie-breaker (a uuid, or a sequence number for ledger feeds).
 */
export interface FeedPosition {
  at: Date;
  id: string;
}

export function encodeCursor(position: FeedPosition): string {
  return Buffer.from(`${position.at.toISOString()}|${position.id}`).toString('base64url');
}

export function decodeCursor(cursor: string | undefined): FeedPosition | null {
  if (!cursor) return null;
  const [iso, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const at = iso ? new Date(iso) : null;
  if (!at || Number.isNaN(at.getTime()) || !id || !/^[0-9a-f-]{1,36}$/i.test(id)) {
    throw badRequest('cursor.invalid', 'Invalid cursor');
  }
  return { at, id };
}

/**
 * Turns `limit + 1` fetched rows into a page: the extra row only tells us
 * there is more, and the last returned row becomes the next cursor.
 */
export function pageOf<T>(
  rows: T[],
  limit: number,
  positionOf: (row: T) => FeedPosition,
): { items: T[]; nextCursor: string | null } {
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last ? encodeCursor(positionOf(last)) : null,
  };
}
