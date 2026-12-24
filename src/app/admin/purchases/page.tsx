'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Ban,
  Eye,
  MoreHorizontal,
  Package,
  Pencil,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  Truck,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { QueryErrorState } from '@/components/query-error-state';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import {
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  InvalidRangeNote,
  SearchField,
} from '@/components/filters/list-filters';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StandalonePurchaseReturnFormDialog } from '@/components/admin/standalone-purchase-return-form-dialog';
import { PurchaseReturnsTab, type PurchaseListFilters } from '@/components/admin/purchase-returns-tab';
import { useDeletePurchase, usePurchases } from '@/hooks/use-purchases';
import { useAllSuppliers } from '@/hooks/use-suppliers';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { getErrorMessage } from '@/lib/api/error';
import { PRIMARY_ACTION, SECONDARY_ACTION } from '@/lib/action-classes';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Purchase, PurchaseState } from '@/lib/api/types';

function purchaseTotals(purchase: Purchase) {
  const grossValue = Number(purchase.totalValue);
  const returnedValue = (purchase.purchaseReturns ?? []).reduce((sum, r) => sum + Number(r.totalAmount), 0);
  const transportCharges = Number(purchase.transportCharges);
  return {
    grossValue,
    returnedValue,
    transportCharges,
    netValue: grossValue - returnedValue - transportCharges,
    hasReturns: returnedValue > 0,
    // Judged on returned value against gross: transport alone can push net below zero.
    isFullyReturned: returnedValue >= grossValue && grossValue > 0,
  };
}

function StatusBadge({ purchase }: { purchase: Purchase }) {
  const { hasReturns, isFullyReturned } = purchaseTotals(purchase);
  if (purchase.cancelledAt) return <Badge variant="destructive">Cancelled</Badge>;
  if (isFullyReturned) return <Badge variant="destructive">All returned</Badge>;
  if (hasReturns) return <Badge variant="warning">Part returned</Badge>;
  return <Badge variant="success">Received</Badge>;
}

/** The net cost, with what came off it underneath. */
function ValueCell({ purchase }: { purchase: Purchase }) {
  const { grossValue, returnedValue, transportCharges, netValue } = purchaseTotals(purchase);
  const changed = returnedValue > 0 || transportCharges > 0;
  return (
    <div className="tabular-nums">
      <p
        className={cn('font-semibold', purchase.cancelledAt ? 'text-muted-foreground line-through' : 'text-foreground')}
      >
        {formatCurrency(changed ? netValue : grossValue)}
      </p>
      {changed && <p className="text-[11px] text-muted-foreground">of {formatCurrency(grossValue)}</p>}
      {returnedValue > 0 && <p className="text-[11px] text-destructive">Returned {formatCurrency(returnedValue)}</p>}
      {transportCharges > 0 && (
        <p className="text-[11px] text-warning-foreground dark:text-warning">
          Transport {formatCurrency(transportCharges)}
        </p>
      )}
    </div>
  );
}

function itemsLine(purchase: Purchase) {
  const units = purchase.items.reduce((sum, item) => sum + Number(item.quantity), 0);
  const products = purchase.items.length;
  return `${units} ${units === 1 ? 'unit' : 'units'} · ${products} ${products === 1 ? 'product' : 'products'}`;
}

type FilterKey = 'tab' | 'q' | 'supplierId' | 'dateFrom' | 'dateTo' | 'state' | 'kind' | 'page';

export default function PurchasesPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Purchases />
    </Suspense>
  );
}

/** Filters live in the URL, so `?tab=returns` and `?supplierId=` links from other pages open filtered. */
function Purchases() {
  const params = useSearchParams();
  const tab = params.get('tab') === 'returns' ? 'returns' : 'purchases';
  const search = params.get('q') ?? '';
  const supplierId = params.get('supplierId') ?? '';
  const dateFrom = params.get('dateFrom') ?? '';
  const dateTo = params.get('dateTo') ?? '';
  const stateParam = params.get('state');
  const state: PurchaseState | '' =
    stateParam === 'ACTIVE' || stateParam === 'RETURNS' || stateParam === 'CANCELLED' ? stateParam : '';
  const kindParam = params.get('kind');
  const kind = kindParam === 'linked' || kindParam === 'standalone' ? kindParam : 'all';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  const [deletingPurchase, setDeletingPurchase] = useState<Purchase | null>(null);
  const [returnFormOpen, setReturnFormOpen] = useState(false);
  const deletePurchase = useDeletePurchase();
  const { data: suppliers } = useAllSuppliers();

  function setFilters(updates: Partial<Record<FilterKey, string | number>>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all' && !(key === 'page' && value === 1)) url.searchParams.set(key, String(value));
      else url.searchParams.delete(key);
    }
    if (!('page' in updates)) url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  const shared: PurchaseListFilters = {
    search: debouncedSearch,
    supplierId,
    dateFrom: invalidRange ? '' : dateFrom,
    dateTo: invalidRange ? '' : dateTo,
    kind,
    page,
    onPage: (next) => setFilters({ page: next }),
    onKind: (next) => setFilters({ kind: next }),
    onClear: clearFilters,
    filterCount: 0,
  };
  const sharedCount = [search, supplierId, dateFrom || dateTo].filter(Boolean).length;
  const filterCount = sharedCount + (tab === 'purchases' ? (state ? 1 : 0) : kind !== 'all' ? 1 : 0);
  shared.filterCount = filterCount;

  function clearFilters() {
    setFilters({ q: '', supplierId: '', dateFrom: '', dateTo: '', state: '', kind: '' });
  }

  const { data, isLoading, isFetching, isError, error, refetch } = usePurchases({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    supplierId: supplierId || undefined,
    dateFrom: shared.dateFrom || undefined,
    dateTo: shared.dateTo || undefined,
    state: state || undefined,
  });
  const summary = data?.summary;
  const rows = data?.data ?? [];

  function confirmDelete() {
    if (!deletingPurchase) return;
    deletePurchase.mutate(deletingPurchase.id, {
      onSuccess: () => {
        toast.success('Purchase deleted, stock taken back out');
        setDeletingPurchase(null);
      },
      onError: (error) => {
        toast.error(getErrorMessage(error));
        setDeletingPurchase(null);
      },
    });
  }

  function menu(purchase: Purchase, className?: string) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className={cn('size-8', className)} aria-label="Purchase actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/admin/purchases/${purchase.id}`}>
              <Eye />
              View
            </Link>
          </DropdownMenuItem>
          {!purchase.cancelledAt && (
            <>
              <DropdownMenuItem asChild>
                <Link href={`/admin/purchases/${purchase.id}/edit`}>
                  <Pencil />
                  Edit
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/admin/purchases/${purchase.id}`}>
                  <Undo2 />
                  Return goods
                </Link>
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeletingPurchase(purchase)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const filterSection = (
    <section
      aria-label="Purchase filters"
      className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
    >
      <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem] xl:grid-cols-[minmax(0,1fr)_14rem_auto]">
        <SearchField
          value={search}
          onChange={(value) => setFilters({ q: value })}
          placeholder={tab === 'purchases' ? 'Bill number or supplier' : 'Return number, reason, bill or supplier'}
          label="Search"
        />
        <Select value={supplierId || 'all'} onValueChange={(value) => setFilters({ supplierId: value })}>
          <SelectTrigger aria-label="Supplier">
            <SelectValue placeholder="All suppliers" />
          </SelectTrigger>
          <SelectContent searchable searchPlaceholder="Search suppliers">
            <SelectItem value="all">All suppliers</SelectItem>
            {suppliers?.data.map((supplier) => (
              <SelectItem key={supplier.id} value={supplier.id}>
                {supplier.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DateRangeField
          from={dateFrom}
          to={dateTo}
          onChange={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
          className="md:col-span-2 xl:col-span-1"
        />
      </div>
      <InvalidRangeNote from={dateFrom} to={dateTo} />
      <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
        <DateChips from={dateFrom} to={dateTo} onChange={(from, to) => setFilters({ dateFrom: from, dateTo: to })} />
        <ClearFiltersButton count={filterCount} onClear={clearFilters} />
      </div>
    </section>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Purchases"
        description="Stock bought from suppliers, and goods sent back to them"
        actions={
          <>
            <Button variant="outline" className={SECONDARY_ACTION} onClick={() => setReturnFormOpen(true)}>
              <Undo2 />
              Return to supplier
            </Button>
            <Button asChild className={PRIMARY_ACTION}>
              <Link href="/admin/purchases/new">
                <Plus />
                Record purchase
              </Link>
            </Button>
          </>
        }
      />

      <div role="tablist" aria-label="Purchases or returns" className="inline-flex rounded-xl bg-muted p-1">
        {(
          [
            { value: 'purchases', label: 'Purchases', icon: ShoppingBag },
            { value: 'returns', label: 'Returns to suppliers', icon: Undo2 },
          ] as const
        ).map((option) => (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={tab === option.value}
            onClick={() => setFilters({ tab: option.value === 'purchases' ? '' : option.value, state: '', kind: '' })}
            className={cn(
              'inline-flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30',
              tab === option.value
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <option.icon className="size-4" />
            {option.label}
          </button>
        ))}
      </div>

      {tab === 'purchases' && (
        <CountTiles
          tiles={[
            {
              key: 'active',
              label: 'Purchases',
              note: summary ? `${formatCurrency(summary.active.value)} bought` : undefined,
              value: summary?.active.count ?? 0,
              icon: Package,
              tone: 'primary',
              active: state === 'ACTIVE',
              onClick: () => setFilters({ state: state === 'ACTIVE' ? '' : 'ACTIVE' }),
            },
            {
              key: 'returns',
              label: 'Sent back',
              note: summary ? `${formatCurrency(summary.withReturns.value)} returned` : undefined,
              value: summary?.withReturns.count ?? 0,
              icon: Undo2,
              tone: 'warning',
              active: state === 'RETURNS',
              onClick: () => setFilters({ state: state === 'RETURNS' ? '' : 'RETURNS' }),
            },
            {
              key: 'cancelled',
              label: 'Cancelled',
              note: 'Called off, goods sent back',
              value: summary?.cancelled.count ?? 0,
              icon: Ban,
              tone: 'destructive',
              active: state === 'CANCELLED',
              onClick: () => setFilters({ state: state === 'CANCELLED' ? '' : 'CANCELLED' }),
            },
          ]}
        />
      )}

      {tab === 'purchases' && filterSection}

      {tab === 'returns' ? (
        <PurchaseReturnsTab filters={shared}>{filterSection}</PurchaseReturnsTab>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <SectionHeader
            title="Purchases"
            description={
              data ? `${data.meta.total} ${data.meta.total === 1 ? 'purchase' : 'purchases'}, newest first` : undefined
            }
            isFetching={isFetching && !isLoading}
            className="pb-3"
          />
          {isLoading ? (
            <TableSkeleton rows={6} />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : rows.length === 0 ? (
            filterCount > 0 ? (
              <EmptyState
                icon={Search}
                title="No matching purchases"
                description="Try other filters"
                action={
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Truck}
                title="No purchases yet"
                description="Record stock bought from a supplier"
                action={
                  <Button size="sm" asChild>
                    <Link href="/admin/purchases/new">
                      <Plus />
                      Record purchase
                    </Link>
                  </Button>
                }
              />
            )
          ) : (
            <>
              <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-48">Bill</TableHead>
                      <TableHead>Supplier</TableHead>
                      <TableHead className="w-44">Items</TableHead>
                      <TableHead className="w-44 text-right">Cost</TableHead>
                      <TableHead className="w-36">Status</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((purchase) => (
                      <TableRow key={purchase.id} className={cn(purchase.cancelledAt && 'bg-muted/30')}>
                        <TableCell>
                          <Link
                            href={`/admin/purchases/${purchase.id}`}
                            className="block truncate font-medium tabular-nums text-primary hover:underline"
                          >
                            {purchase.invoiceNumber}
                          </Link>
                          <p className="text-xs text-muted-foreground">{formatDate(purchase.purchaseDate)}</p>
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <Link
                            href={`/admin/suppliers/${purchase.supplier.id}/statement`}
                            className="break-words font-medium text-foreground hover:text-primary hover:underline"
                          >
                            {purchase.supplier.name}
                          </Link>
                          {purchase.cancelReason && (
                            <p className="break-words text-xs text-muted-foreground">{purchase.cancelReason}</p>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{itemsLine(purchase)}</TableCell>
                        <TableCell className="text-right">
                          <ValueCell purchase={purchase} />
                        </TableCell>
                        <TableCell>
                          <StatusBadge purchase={purchase} />
                        </TableCell>
                        <TableCell>{menu(purchase)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <ul className={cn('space-y-2 border-t border-border p-3 lg:hidden', isFetching && 'opacity-60')}>
                {rows.map((purchase) => (
                  <li
                    key={purchase.id}
                    className={cn(
                      'rounded-xl border border-border bg-card p-3.5',
                      purchase.cancelledAt && 'bg-muted/30',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <Link
                          href={`/admin/purchases/${purchase.id}`}
                          className="break-words font-medium text-foreground hover:text-primary"
                        >
                          {purchase.supplier.name}
                        </Link>
                        <p className="text-xs tabular-nums text-muted-foreground">
                          {purchase.invoiceNumber} · {formatDate(purchase.purchaseDate)}
                        </p>
                      </div>
                      {menu(purchase, '-mr-2 -mt-1 shrink-0')}
                    </div>
                    <div className="mt-2.5 flex items-end justify-between gap-3 rounded-lg bg-muted/50 p-2.5">
                      <div className="min-w-0 space-y-1">
                        <StatusBadge purchase={purchase} />
                        <p className="text-xs text-muted-foreground">{itemsLine(purchase)}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <ValueCell purchase={purchase} />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {data && <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />}
            </>
          )}
        </div>
      )}

      <AlertDialog open={!!deletingPurchase} onOpenChange={(open) => !open && setDeletingPurchase(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete purchase {deletingPurchase?.invoiceNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Only for a purchase entered by mistake. To call off a real order, open it and use Cancel order so its
              history stays.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deletingPurchase && (
            <dl className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-muted/40 p-3 text-sm">
              <div className="min-w-0">
                <dt className="text-xs text-muted-foreground">Supplier</dt>
                <dd className="break-words font-medium">{deletingPurchase.supplier.name}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Cost</dt>
                <dd className="font-medium tabular-nums">{formatCurrency(deletingPurchase.totalValue)}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-muted-foreground">What happens</dt>
                <dd>
                  The {itemsLine(deletingPurchase).split(' · ')[0]} it added come back out of stock, with any returns on
                  it. If some were already sold, it stops instead of going below zero.
                </dd>
              </div>
            </dl>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deletePurchase.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete purchase
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <StandalonePurchaseReturnFormDialog open={returnFormOpen} onOpenChange={setReturnFormOpen} />
    </div>
  );
}
