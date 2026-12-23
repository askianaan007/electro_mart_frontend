'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowRight, Repeat2, Search, Undo2 } from 'lucide-react';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import { ClearFiltersButton, SearchField } from '@/components/filters/list-filters';
import { HighlightedSerial } from '@/components/scan/highlighted-serial';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useSalesReturns } from '@/hooks/use-sales-returns';
import { useWarrantyReplacements } from '@/hooks/use-product-units';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { SalesReturn, WarrantyReplacement } from '@/lib/api/types';

type Tab = 'credit' | 'warranty';

export default function SalesReturnsPage() {
  return (
    <Suspense>
      <ReturnsScreen />
    </Suspense>
  );
}

function ReturnsScreen() {
  const params = useSearchParams();
  const [tab, setTabState] = useState<Tab>(params.get('tab') === 'warranty' ? 'warranty' : 'credit');
  const [search, setSearch] = useState(params.get('q') ?? '');
  const [page, setPage] = useState(1);
  const q = useDebouncedValue(search.trim());

  function setUrl(next: { tab?: Tab; q?: string }) {
    const url = new URLSearchParams(window.location.search);
    const t = next.tab ?? tab;
    const text = next.q ?? search;
    if (t === 'warranty') url.set('tab', 'warranty');
    else url.delete('tab');
    if (text) url.set('q', text);
    else url.delete('q');
    const query = url.toString();
    window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname);
  }
  function setTab(next: Tab) {
    setTabState(next);
    setPage(1);
    setUrl({ tab: next });
  }
  function onSearch(text: string) {
    setSearch(text);
    setPage(1);
    setUrl({ q: text });
  }

  const returns = useSalesReturns({ page: tab === 'credit' ? page : 1, limit: 20, search: q || undefined });
  const swaps = useWarrantyReplacements({ page: tab === 'warranty' ? page : 1, limit: 20, search: q || undefined });
  const credited = Number(returns.data?.summary?.totalAmount ?? 0);
  const active = tab === 'credit' ? returns : swaps;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Customer returns"
        description="Items taken back for credit, and defective units replaced under warranty"
      />

      <CountTiles
        className="grid-cols-2 lg:grid-cols-2"
        tiles={[
          {
            key: 'credit',
            label: 'Returns for credit',
            note: returns.data ? `${formatCurrency(credited)} credited` : undefined,
            value: returns.data?.meta.total ?? 0,
            icon: Undo2,
            tone: 'warning',
            active: tab === 'credit',
            onClick: () => setTab('credit'),
          },
          {
            key: 'warranty',
            label: 'Warranty replacements',
            note: 'Defective unit swapped for a new one',
            value: swaps.data?.meta.total ?? 0,
            icon: Repeat2,
            tone: 'primary',
            active: tab === 'warranty',
            onClick: () => setTab('warranty'),
          },
        ]}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex w-fit rounded-full border border-border bg-card p-1 shadow-xs" role="tablist">
          {(
            [
              ['credit', 'Returns for credit', Undo2],
              ['warranty', 'Warranty replacements', Repeat2],
            ] as const
          ).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
                tab === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <Icon className="size-4" />
              <span className="max-sm:hidden">{label}</span>
              <span className="sm:hidden">{value === 'credit' ? 'Credit' : 'Warranty'}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 sm:w-96">
          <SearchField
            value={search}
            onChange={onSearch}
            label="Search returns"
            placeholder={tab === 'credit' ? 'Return, order or customer' : 'Serial, product, order or customer'}
            className="flex-1"
          />
          <ClearFiltersButton count={search ? 1 : 0} onClear={() => onSearch('')} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title={tab === 'credit' ? 'Returns for credit' : 'Warranty replacements'}
          description={
            tab === 'credit'
              ? 'Back to stock, with the customer credited at the price paid'
              : 'No stock or money changes; the new unit keeps the old warranty'
          }
          isFetching={active.isFetching && !active.isLoading}
          className="pb-3"
        />
        {active.isLoading ? (
          <TableSkeleton rows={6} />
        ) : active.isError ? (
          <QueryErrorState error={active.error} onRetry={() => active.refetch()} />
        ) : tab === 'credit' ? (
          <CreditList rows={returns.data?.data ?? []} search={q} />
        ) : (
          <WarrantyList rows={swaps.data?.data ?? []} search={q} />
        )}
        {active.data && active.data.meta.totalPages > 1 && (
          <PaginationBar meta={active.data.meta} onPageChange={setPage} />
        )}
      </div>
    </div>
  );
}

function Empty({ search, kind }: { search: string; kind: string }) {
  return search ? (
    <EmptyState icon={Search} title={`No matching ${kind}`} description="Try another search" />
  ) : (
    <EmptyState
      icon={kind === 'returns' ? Undo2 : Repeat2}
      title={`No ${kind} yet`}
      description="Open an order and use Customer return"
    />
  );
}

function ReturnedSerials({ salesReturn, search }: { salesReturn: SalesReturn; search: string }) {
  if (!salesReturn.serials?.length) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {salesReturn.serials.map((unit) => (
        <Link
          key={unit.unitId}
          href={`/admin/units/${unit.unitId}`}
          title={unit.faultNote ?? undefined}
          className={cn(
            'rounded-md border px-1.5 py-0.5 font-mono text-[11px] hover:border-primary/50',
            unit.condition === 'DEFECTIVE' ? 'border-warning/40 bg-warning/10' : 'border-border bg-muted/40',
          )}
        >
          <HighlightedSerial serial={unit.serialNumber} search={search} />
          <span className="font-sans text-muted-foreground">
            {' '}
            · {unit.condition === 'DEFECTIVE' ? 'Defective' : 'Good'}
          </span>
        </Link>
      ))}
    </div>
  );
}

function itemsLine(salesReturn: SalesReturn) {
  return salesReturn.items.map((item) => `${item.quantity} × ${item.product?.name ?? 'Product'}`).join(', ');
}

function CreditList({ rows, search }: { rows: SalesReturn[]; search: string }) {
  if (rows.length === 0) return <Empty search={search} kind="returns" />;
  return (
    <>
      <div className="hidden lg:block">
        <Table className="table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="w-44">Return</TableHead>
              <TableHead>Customer and items</TableHead>
              <TableHead className="w-[26%]">Reason</TableHead>
              <TableHead className="w-36 text-right">Credit</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <p className="font-medium tabular-nums text-foreground">{r.returnNumber}</p>
                  <p className="text-xs text-muted-foreground">{formatDate(r.returnDate)}</p>
                  {r.order && (
                    <Link
                      href={`/admin/orders/${r.order.id}`}
                      className="text-xs font-medium tabular-nums text-primary hover:underline"
                    >
                      {r.order.orderNumber}
                    </Link>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {r.dealer ? (
                    <Link
                      href={`/admin/dealers/${r.dealer.id}`}
                      className="break-words font-medium text-primary hover:underline"
                    >
                      {r.dealer.businessName}
                    </Link>
                  ) : null}
                  <p className="text-xs text-muted-foreground">{itemsLine(r)}</p>
                  <ReturnedSerials salesReturn={r} search={search} />
                </TableCell>
                <TableCell className="whitespace-normal break-words text-sm text-muted-foreground">
                  {r.reason}
                </TableCell>
                <TableCell className="text-right font-semibold tabular-nums text-foreground">
                  {formatCurrency(r.totalAmount)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <ul className="divide-y divide-border border-t border-border lg:hidden">
        {rows.map((r) => (
          <li key={r.id} className="space-y-1 p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium tabular-nums text-foreground">{r.returnNumber}</p>
                <p className="text-xs text-muted-foreground">
                  {formatDate(r.returnDate)}
                  {r.order && (
                    <>
                      {' · '}
                      <Link href={`/admin/orders/${r.order.id}`} className="font-medium text-primary">
                        {r.order.orderNumber}
                      </Link>
                    </>
                  )}
                </p>
              </div>
              <span className="shrink-0 font-semibold tabular-nums text-foreground">
                {formatCurrency(r.totalAmount)}
              </span>
            </div>
            {r.dealer && (
              <Link href={`/admin/dealers/${r.dealer.id}`} className="block text-sm font-medium text-primary">
                {r.dealer.businessName}
              </Link>
            )}
            <p className="text-xs text-muted-foreground">{itemsLine(r)}</p>
            <p className="text-sm text-foreground">{r.reason}</p>
            <ReturnedSerials salesReturn={r} search={search} />
          </li>
        ))}
      </ul>
    </>
  );
}

function SerialLink({ id, serial, search }: { id: string | null; serial: string; search: string }) {
  const body = <HighlightedSerial serial={serial} search={search} />;
  return id ? (
    <Link href={`/admin/units/${id}`} className="font-mono text-sm font-medium text-foreground hover:text-primary">
      {body}
    </Link>
  ) : (
    <span className="font-mono text-sm font-medium text-foreground">{body}</span>
  );
}

function WarrantyList({ rows, search }: { rows: WarrantyReplacement[]; search: string }) {
  if (rows.length === 0) return <Empty search={search} kind="warranty replacements" />;
  return (
    <ul className="divide-y divide-border border-t border-border">
      {rows.map((r) => (
        <li
          key={r.id}
          className="grid gap-3 p-4 sm:px-5 lg:grid-cols-[11rem_minmax(0,1fr)_minmax(0,1.6fr)] lg:items-center"
        >
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{formatDate(r.date)}</p>
            {r.order && (
              <Link
                href={`/admin/orders/${r.order.id}`}
                className="text-xs font-medium tabular-nums text-primary hover:underline"
              >
                {r.order.orderNumber}
              </Link>
            )}
            {r.order?.invoice && (
              <Link
                href={`/admin/invoices/${r.order.invoice.id}`}
                className="block text-xs tabular-nums text-muted-foreground hover:text-primary"
              >
                {r.order.invoice.invoiceNumber}
              </Link>
            )}
          </div>
          <div className="min-w-0">
            {r.order && (
              <Link
                href={`/admin/dealers/${r.order.dealer.id}`}
                className="break-words text-sm font-medium text-primary hover:underline"
              >
                {r.order.dealer.businessName}
              </Link>
            )}
            <p className="text-xs text-muted-foreground">{r.product.name}</p>
            {(r.faultNote || r.reason) && <p className="mt-0.5 text-xs text-foreground">{r.faultNote ?? r.reason}</p>}
          </div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-lg bg-muted/40 px-3 py-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-warning-foreground dark:text-warning">
                Defective back
              </p>
              <div className="truncate">
                <SerialLink id={r.defective.id} serial={r.defective.serialNumber} search={search} />
              </div>
            </div>
            <ArrowRight aria-hidden="true" className="size-4 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-success">Given</p>
              <div className="truncate">
                {r.replacement ? (
                  <SerialLink id={r.replacement.id} serial={r.replacement.serialNumber} search={search} />
                ) : (
                  <span className="text-sm text-muted-foreground">Not recorded</span>
                )}
              </div>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
