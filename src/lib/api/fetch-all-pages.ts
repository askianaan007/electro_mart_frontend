import type { Paginated } from './types';

/** The backend caps `limit` at 100 per request, so full-period reports page through everything. */
const PAGE_SIZE = 100;

export class PaginationConsistencyError extends Error {}

export async function fetchAllPages<T>(
  fetchPage: (page: number, limit: number) => Promise<Paginated<T>>,
  check?: { rowKey: (row: T) => string; maxRows: number },
): Promise<T[]> {
  const first = await fetchPage(1, PAGE_SIZE);
  if (check && first.meta.total > check.maxRows) {
    throw new PaginationConsistencyError(
      `Choose a shorter date range to export up to ${check.maxRows.toLocaleString()} entries.`,
    );
  }
  const items = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page++) {
    const next = await fetchPage(page, PAGE_SIZE);
    if (check && (next.meta.total !== first.meta.total || next.meta.page !== page)) {
      throw new PaginationConsistencyError('History changed during the download. Try again.');
    }
    items.push(...next.data);
  }
  if (check && (items.length !== first.meta.total || new Set(items.map(check.rowKey)).size !== items.length)) {
    throw new PaginationConsistencyError('History changed during the download. Try again.');
  }
  return items;
}
