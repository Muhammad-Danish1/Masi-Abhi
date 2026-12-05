/**
 * The single row an `insert … returning()` / `update … returning()` /
 * primary-key select produced. Throws (a bug, not a user error) when absent.
 */
export function firstRow<T>(rows: readonly T[], what = 'row'): T {
  const [row] = rows;
  if (row === undefined) throw new Error(`Expected a ${what}`);
  return row;
}
