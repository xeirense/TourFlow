/**
 * Reads every row of a query, page by page. Supabase returns at most 1,000 rows
 * per request whatever .limit() says, so totals over a longer list would
 * silently miss the rest. `page` must sort by a unique column last.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>,
  max = 20_000,
  size = 1000,
): Promise<T[]> {
  const out: T[] = [];
  while (out.length < max) {
    const { data, error } = await page(out.length, Math.min(out.length + size, max) - 1);
    // Half the rows would give wrong totals: fail instead of showing them
    if (error) throw new Error(`fetchAll: ${error.message}`);
    if (!data?.length) break;
    out.push(...(data as T[]));
    if (data.length < size) break;
  }
  return out;
}

/** Splits ids into groups small enough for one .in() filter. */
export function chunks<T>(list: T[], size = 150): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
