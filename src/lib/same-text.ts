import 'server-only';

/**
 * The rows whose text equals `value` exactly, in any case (S44 and S41 reopens, 2026-12-13). Prisma's
 * case-insensitive `equals` is ILIKE on Postgres, where `_` and `%` match any character, so it can return
 * look-alikes ('a_b' finds 'axb'). `find` runs that broad query with the filter it's given; the exact
 * comparison happens here. Every case-insensitive match in src goes through this (tests/integration/lookalike-text).
 */
export async function sameText<T>(
  value: string,
  find: (filter: { equals: string; mode: 'insensitive' }) => Promise<T[]>,
  text: (row: T) => string | null | undefined,
): Promise<T[]> {
  const wanted = value.toLowerCase();
  const rows = await find({ equals: value, mode: 'insensitive' });
  return rows.filter((row) => text(row)?.toLowerCase() === wanted);
}
