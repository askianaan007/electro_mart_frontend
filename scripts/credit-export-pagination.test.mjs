import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAllPages, PaginationConsistencyError } from '../src/lib/api/fetch-all-pages.ts';

const rows = (...ids) => ids.map((id) => ({ id }));
const checks = { rowKey: (row) => row.id, maxRows: 10 };

function fetchPages(...pages) {
  return async (page) => pages[page - 1];
}

const first = { data: rows('a', 'b'), meta: { page: 1, total: 3, totalPages: 2 } };
const second = { data: rows('c'), meta: { page: 2, total: 3, totalPages: 2 } };

test('exports all rows when the page totals and row keys agree', async () => {
  assert.deepEqual(await fetchAllPages(fetchPages(first, second), checks), rows('a', 'b', 'c'));
});

test('rejects a total that changes during the download', async () => {
  const changed = { ...second, meta: { ...second.meta, total: 4 } };
  await assert.rejects(fetchAllPages(fetchPages(first, changed), checks), PaginationConsistencyError);
});

test('rejects repeated or missing rows', async () => {
  await assert.rejects(
    fetchAllPages(fetchPages(first, { ...second, data: rows('b') }), checks),
    PaginationConsistencyError,
  );
  await assert.rejects(
    fetchAllPages(fetchPages(first, { ...second, data: [] }), checks),
    PaginationConsistencyError,
  );
});

test('uses the first export response to enforce the row limit', async () => {
  await assert.rejects(
    fetchAllPages(async (page) => {
      assert.equal(page, 1);
      return first;
    }, { ...checks, maxRows: 2 }),
    PaginationConsistencyError,
  );
});
