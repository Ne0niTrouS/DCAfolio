/**
 * PostgREST answers at most `max_rows` rows (1,000 on Supabase) per request
 * and says nothing about the rest. A query that does not page silently loses
 * every row past that, and nothing on screen says the figures are short.
 */
export const PAGE_SIZE = 1000;

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;

/**
 * Reads every row, one page at a time.
 *
 * `page` must build a fresh query for each call and order it by a unique key
 * last, so that rows neither repeat nor go missing between pages.
 */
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
