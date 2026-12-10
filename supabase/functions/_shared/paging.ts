// PostgREST answers at most `max_rows` rows (1,000 on Supabase) per request
// and says nothing about the rest. Mirrors apps/web/src/lib/fetch-all.ts,
// which the functions cannot import.

export const PAGE_SIZE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/** `page` builds a fresh query per call, ordered by a unique key last. */
export async function fetchAll<T>(
  page: (from: number, to: number) => Page<T>,
  pageSize: number = PAGE_SIZE,
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return rows;
  }
}
