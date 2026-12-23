'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Boxes, CheckCircle2, History, PackageX, PencilLine, Plus, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import { StockStatusBadge } from '@/components/status-badge';
import { ChoiceChips, ClearFiltersButton, SearchField } from '@/components/filters/list-filters';
import { CountTiles } from '@/components/count-tiles';
import { StockAdjustmentDialog } from '@/components/admin/stock-adjustment-dialog';
import { InventoryLedgerSheet } from '@/components/admin/inventory-ledger-sheet';
import { useInventory } from '@/hooks/use-inventory';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { PRIMARY_ACTION } from '@/lib/action-classes';
import { cn, formatDate } from '@/lib/utils';
import type { InventoryStockRow } from '@/lib/api/types';

type StockFilter = 'IN_STOCK' | 'OUT_OF_STOCK';

const STATUS_CHIPS = [
  { value: 'all' as const, label: 'All' },
  { value: 'IN_STOCK' as const, label: 'In stock', dot: 'bg-success' },
  { value: 'OUT_OF_STOCK' as const, label: 'Out of stock', dot: 'bg-destructive' },
];

export default function InventoryPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Inventory />
    </Suspense>
  );
}

function Inventory() {
  const params = useSearchParams();
  // Filters live in the URL, so Back keeps them.
  const search = params.get('q') ?? '';
  const statusParam = params.get('status');
  const status: StockFilter | 'all' =
    statusParam === 'IN_STOCK' || statusParam === 'OUT_OF_STOCK' ? statusParam : 'all';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());

  const [adjust, setAdjust] = useState<{ productId?: string; direction?: 'IN' | 'OUT' } | null>(null);
  const [ledgerProduct, setLedgerProduct] = useState<{ id: string; name: string; stock: number } | null>(null);

  function setFilters(updates: { q?: string; status?: string; page?: number }) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all' && !(key === 'page' && value === 1)) url.searchParams.set(key, String(value));
      else url.searchParams.delete(key);
    }
    // A new filter starts again on page 1.
    if (!('page' in updates)) url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  const activeCount = [search.trim(), status !== 'all'].filter(Boolean).length;
  const filtersActive = activeCount > 0;

  const { data, isLoading, isFetching, isError, error, refetch } = useInventory({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    status: status === 'all' ? undefined : status,
  });
  // Counts for the cards cover every product, not just this page.
  const allCount = useInventory({ page: 1, limit: 1 });
  const inCount = useInventory({ page: 1, limit: 1, status: 'IN_STOCK' });
  const outCount = useInventory({ page: 1, limit: 1, status: 'OUT_OF_STOCK' });
  const totalProducts = allCount.data?.meta.total ?? 0;
  const inStock = inCount.data?.meta.total ?? 0;
  const outOfStock = outCount.data?.meta.total ?? 0;

  const openHistory = (row: InventoryStockRow) =>
    setLedgerProduct({ id: row.id, name: row.name, stock: row.currentStock });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory"
        description="Stock on hand for every product"
        actions={
          <Button onClick={() => setAdjust({})} className={PRIMARY_ACTION}>
            <Plus /> Adjust stock
          </Button>
        }
      />

      {/* Three small counts; each one filters the list. */}
      <CountTiles
        tiles={[
          {
            key: 'all',
            label: 'Products',
            note: 'All products',
            value: totalProducts,
            icon: Boxes,
            tone: 'primary',
            active: status === 'all',
            onClick: () => setFilters({ status: 'all' }),
          },
          {
            key: 'IN_STOCK',
            label: 'In stock',
            note: 'Ready to sell',
            value: inStock,
            icon: CheckCircle2,
            tone: 'success',
            active: status === 'IN_STOCK',
            onClick: () => setFilters({ status: 'IN_STOCK' }),
          },
          {
            key: 'OUT_OF_STOCK',
            label: 'Out of stock',
            note: outOfStock > 0 ? 'Need restocking' : 'Nothing to restock',
            value: outOfStock,
            icon: PackageX,
            tone: 'destructive',
            alert: true,
            active: status === 'OUT_OF_STOCK',
            onClick: () => setFilters({ status: 'OUT_OF_STOCK' }),
          },
        ]}
      />

      {/* One filter card: search, then status chips. */}
      <section
        aria-label="Inventory filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
      >
        <SearchField
          value={search}
          onChange={(value) => setFilters({ q: value })}
          placeholder="Product name or code"
          label="Search products"
        />
        <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
          <ChoiceChips
            label="Stock"
            value={status}
            options={STATUS_CHIPS}
            onChange={(value) => setFilters({ status: value })}
          />
          <ClearFiltersButton count={activeCount} onClear={() => setFilters({ q: '', status: 'all' })} />
        </div>
      </section>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="Stock levels"
          description={data ? `${data.meta.total} products, A to Z` : 'Every product, A to Z'}
          isFetching={isFetching && !isLoading}
          className="pb-3"
        />

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : !data || data.data.length === 0 ? (
          filtersActive ? (
            <EmptyState icon={Search} title="No matching products" description="Try other filters" />
          ) : (
            <EmptyState icon={Boxes} title="No products yet" description="Products show here once added" />
          )
        ) : (
          <>
            {/* Wide screens */}
            <div className={cn('hidden sm:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">In stock</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last change</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      onClick={(event) => {
                        // The row opens the history; its buttons keep their own click.
                        if ((event.target as HTMLElement).closest('button, a')) return;
                        openHistory(row);
                      }}
                    >
                      <TableCell>
                        <p className="font-medium text-foreground">{row.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {row.productCode ? `Code ${row.productCode}` : 'No code'}
                        </p>
                      </TableCell>
                      <TableCell className="text-right">
                        <StockAmount stock={row.currentStock} />
                      </TableCell>
                      <TableCell>
                        <StockStatusBadge status={row.status} />
                      </TableCell>
                      <TableCell className="text-muted-foreground">{formatDate(row.updatedAt)}</TableCell>
                      <TableCell className="text-right">
                        <RowActions
                          onAdjust={() => setAdjust({ productId: row.id })}
                          onHistory={() => openHistory(row)}
                        />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Phones */}
            <ul className={cn('divide-y divide-border sm:hidden', isFetching && 'opacity-60 transition-opacity')}>
              {data.data.map((row) => (
                <li key={row.id} className="space-y-3 px-4 py-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-foreground">{row.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {row.productCode ? `Code ${row.productCode}` : 'No code'}
                      </p>
                    </div>
                    <StockStatusBadge status={row.status} className="shrink-0" />
                  </div>
                  <div className="flex items-end justify-between gap-3">
                    <StockAmount stock={row.currentStock} large />
                    <span className="text-xs text-muted-foreground">Changed {formatDate(row.updatedAt)}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      variant="outline"
                      className="h-10 rounded-full"
                      onClick={() => setAdjust({ productId: row.id })}
                    >
                      <PencilLine /> Adjust
                    </Button>
                    <Button variant="outline" className="h-10 rounded-full" onClick={() => openHistory(row)}>
                      <History /> History
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />
          </>
        )}
      </div>

      <StockAdjustmentDialog
        open={!!adjust}
        onOpenChange={(open) => !open && setAdjust(null)}
        defaultProductId={adjust?.productId}
        defaultDirection={adjust?.direction}
      />
      <InventoryLedgerSheet
        productId={ledgerProduct?.id ?? null}
        productName={ledgerProduct?.name}
        currentStock={ledgerProduct?.stock}
        onOpenChange={(open) => !open && setLedgerProduct(null)}
        onAdjust={() => ledgerProduct && setAdjust({ productId: ledgerProduct.id })}
      />
    </div>
  );
}

function StockAmount({ stock, large }: { stock: number; large?: boolean }) {
  return (
    <span
      className={cn(
        'font-semibold tabular-nums',
        large ? 'text-2xl leading-none' : 'text-base',
        stock <= 0 ? 'text-destructive' : 'text-foreground',
      )}
    >
      {stock}
      <span className="ml-1 text-xs font-normal text-muted-foreground">{stock === 1 ? 'unit' : 'units'}</span>
    </span>
  );
}

function RowActions({ onAdjust, onHistory }: { onAdjust: () => void; onHistory: () => void }) {
  return (
    <div className="flex items-center justify-end gap-1.5">
      <Button variant="outline" size="sm" className="h-8 rounded-full" onClick={onAdjust}>
        <PencilLine /> Adjust
      </Button>
      <Button variant="ghost" size="sm" className="h-8 rounded-full" onClick={onHistory}>
        <History /> History
      </Button>
    </div>
  );
}
