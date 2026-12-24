'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleCheck,
  FileText,
  HandCoins,
  ReceiptText,
  Search,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { PageHeader } from '@/components/page-header';
import { SectionHeader } from '@/components/section-header';
import { TableSkeleton } from '@/components/loading-state';
import { RowActionsMenu } from '@/components/row-actions';
import { ChoiceChips, ClearFiltersButton, SearchField } from '@/components/filters/list-filters';
import { SettlementFormDialog } from '@/components/admin/settlement-form-dialog';
import { useCreditsSummary } from '@/hooks/use-credits';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { cn, formatCurrency } from '@/lib/utils';
import type { CreditState, CreditSummaryEntry } from '@/lib/api/types';

const STATES: CreditState[] = ['OWE', 'OWED', 'EVEN'];

export default function CreditsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Credits />
    </Suspense>
  );
}

function Credits() {
  const params = useSearchParams();
  const search = params.get('q') ?? '';
  const rawState = params.get('state') as CreditState | null;
  // Old links used ?outstanding=1.
  const state: CreditState | 'all' =
    rawState && STATES.includes(rawState) ? rawState : params.get('outstanding') ? 'OWE' : 'all';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());
  const [paying, setPaying] = useState<CreditSummaryEntry | null>(null);

  const { data, isLoading, isFetching, isError, error, refetch } = useCreditsSummary({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    state: state === 'all' ? undefined : state,
  });
  const summary = data?.summary;
  const counts = summary?.counts;
  const rows = data?.entries ?? [];
  const activeFilters = Number(!!search) + Number(state !== 'all');

  function setFilters(updates: { q?: string; state?: CreditState | 'all'; page?: number }) {
    const url = new URL(window.location.href);
    url.searchParams.delete('outstanding');
    if ('q' in updates) {
      if (updates.q) url.searchParams.set('q', updates.q);
      else url.searchParams.delete('q');
    }
    if ('state' in updates) {
      if (updates.state && updates.state !== 'all') url.searchParams.set('state', updates.state);
      else url.searchParams.delete('state');
    }
    if (updates.page && updates.page > 1) url.searchParams.set('page', String(updates.page));
    else url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  const toggleState = (next: CreditState) => setFilters({ state: state === next ? 'all' : next });

  function menu(entry: CreditSummaryEntry, className?: string) {
    return (
      <RowActionsMenu
        label={`Actions for ${entry.supplierName}`}
        className={className}
        groups={[
          [
            { label: 'Open account', icon: Wallet, href: `/admin/credits/${entry.supplierId}` },
            { label: 'Pay supplier', icon: HandCoins, onSelect: () => setPaying(entry) },
            { label: 'Statement', icon: FileText, href: `/admin/suppliers/${entry.supplierId}/statement` },
          ],
        ]}
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Supplier credit" description="What you owe each supplier, and what any of them owe you" />

      <CountTiles
        tiles={[
          {
            key: 'owe',
            label: 'You owe suppliers',
            note: counts ? `${counts.owe} ${counts.owe === 1 ? 'supplier' : 'suppliers'} to pay` : 'Still to pay',
            value: Number(summary?.owedToSuppliers ?? 0),
            display: formatCurrency(summary?.owedToSuppliers ?? 0),
            icon: ArrowUpRight,
            tone: 'destructive',
            onClick: () => toggleState('OWE'),
            active: state === 'OWE',
          },
          {
            key: 'owed',
            label: 'Suppliers owe you',
            note: counts ? `${counts.owed} to collect from` : 'Credit to collect',
            value: Number(summary?.owedBySuppliers ?? 0),
            display: formatCurrency(summary?.owedBySuppliers ?? 0),
            icon: ArrowDownLeft,
            tone: 'success',
            onClick: () => toggleState('OWED'),
            active: state === 'OWED',
          },
          {
            key: 'cheques',
            label: 'Cheques to clear',
            note: 'Counted as paid already',
            value: Number(summary?.pendingCheques ?? 0),
            display: formatCurrency(summary?.pendingCheques ?? 0),
            icon: ReceiptText,
            tone: 'warning',
          },
          {
            key: 'even',
            label: 'Settled up',
            note: 'Nothing owed either way',
            value: counts?.even ?? 0,
            icon: CircleCheck,
            tone: 'primary',
            onClick: () => toggleState('EVEN'),
            active: state === 'EVEN',
          },
        ]}
      />

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="Suppliers"
          description={
            data ? `${data.meta.total} ${data.meta.total === 1 ? 'supplier' : 'suppliers'}, A to Z` : undefined
          }
          isFetching={isFetching && !isLoading}
          className="pb-3"
          actions={<ClearFiltersButton count={activeFilters} onClear={() => setFilters({ q: '', state: 'all' })} />}
        />
        <div className="flex flex-col gap-3 px-4 pb-4 sm:px-5 lg:flex-row lg:items-center">
          <SearchField
            value={search}
            onChange={(value) => setFilters({ q: value })}
            placeholder="Supplier name"
            label="Search suppliers"
            className="lg:max-w-xs"
          />
          <ChoiceChips
            label="Show"
            value={state}
            onChange={(value) => setFilters({ state: value })}
            options={[
              { value: 'all', label: 'All' },
              { value: 'OWE', label: 'You owe', dot: 'bg-destructive' },
              { value: 'OWED', label: 'Owes you', dot: 'bg-success' },
              { value: 'EVEN', label: 'Settled up', dot: 'bg-muted-foreground' },
            ]}
          />
        </div>

        {isLoading ? (
          <TableSkeleton rows={5} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : rows.length === 0 ? (
          activeFilters > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching suppliers"
              description="Try other filters"
              action={
                <Button variant="outline" size="sm" onClick={() => setFilters({ q: '', state: 'all' })}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={HandCoins}
              title="No suppliers yet"
              description="Add a supplier and record a purchase to start"
            />
          )
        ) : (
          <>
            <div className={cn('hidden md:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="w-40 text-right">Bought</TableHead>
                    <TableHead className="w-40 text-right">Taken off</TableHead>
                    <TableHead className="w-40 text-right">Paid</TableHead>
                    <TableHead className="w-44 text-right">Balance</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((entry) => (
                    <TableRow key={entry.supplierId}>
                      <TableCell className="whitespace-normal">
                        <SupplierCell entry={entry} />
                      </TableCell>
                      <TableCell className="text-right">
                        <BoughtCell entry={entry} />
                      </TableCell>
                      <TableCell className="text-right">
                        <TakenOffCell entry={entry} />
                      </TableCell>
                      <TableCell className="text-right">
                        <PaidCell entry={entry} />
                      </TableCell>
                      <TableCell className="text-right">
                        <BalanceCell balance={entry.creditBalance} />
                      </TableCell>
                      <TableCell>{menu(entry)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 md:hidden', isFetching && 'opacity-60')}>
              {rows.map((entry) => (
                <li key={entry.supplierId} className="rounded-xl border border-border bg-card p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <SupplierCell entry={entry} />
                    </div>
                    {menu(entry, '-mr-2 -mt-1 shrink-0')}
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-2.5 text-xs">
                    <div className="min-w-0">
                      <p className="text-muted-foreground">Bought</p>
                      <BoughtCell entry={entry} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-muted-foreground">Taken off</p>
                      <TakenOffCell entry={entry} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-muted-foreground">Paid</p>
                      <PaidCell entry={entry} />
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-3">
                    <Button variant="outline" size="sm" onClick={() => setPaying(entry)}>
                      <HandCoins />
                      Pay
                    </Button>
                    <BalanceCell balance={entry.creditBalance} />
                  </div>
                </li>
              ))}
            </ul>

            {data && <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />}
          </>
        )}
      </div>

      <SettlementFormDialog
        open={!!paying}
        onOpenChange={(open) => !open && setPaying(null)}
        supplierId={paying?.supplierId ?? ''}
        supplierName={paying?.supplierName ?? ''}
        creditBalance={paying?.creditBalance ?? '0'}
      />
    </div>
  );
}

function SupplierCell({ entry }: { entry: CreditSummaryEntry }) {
  const pending = entry.pendingChequeCount ?? 0;
  return (
    <div className="min-w-0">
      <Link
        href={`/admin/credits/${entry.supplierId}`}
        className="block font-medium text-foreground [overflow-wrap:anywhere] hover:text-primary hover:underline"
      >
        {entry.supplierName}
      </Link>
      {pending > 0 && (
        <p className="mt-0.5 flex items-center gap-1 text-xs text-warning-foreground dark:text-warning">
          <ReceiptText aria-hidden="true" className="size-3" />
          {pending} {pending === 1 ? 'cheque' : 'cheques'} to clear, {formatCurrency(entry.pendingCheques ?? 0)}
        </p>
      )}
    </div>
  );
}

function BoughtCell({ entry }: { entry: CreditSummaryEntry }) {
  const replacements = Number(entry.totalReplacements ?? 0);
  return (
    <div className="min-w-0 tabular-nums">
      <p className="truncate font-medium text-foreground">{formatCurrency(entry.totalPurchases)}</p>
      {replacements > 0 && (
        <p className="truncate text-[11px] text-muted-foreground">{formatCurrency(replacements)} replaced</p>
      )}
    </div>
  );
}

function TakenOffCell({ entry }: { entry: CreditSummaryEntry }) {
  const returns = Number(entry.totalReturns);
  const transport = Number(entry.totalTransportCharges);
  if (returns + transport === 0) return <span className="text-muted-foreground">None</span>;
  return (
    <div className="min-w-0 tabular-nums">
      <p className="truncate font-medium text-foreground">{formatCurrency(returns + transport)}</p>
      {returns > 0 && <p className="truncate text-[11px] text-muted-foreground">{formatCurrency(returns)} returned</p>}
      {transport > 0 && (
        <p className="truncate text-[11px] text-muted-foreground">{formatCurrency(transport)} transport</p>
      )}
    </div>
  );
}

function PaidCell({ entry }: { entry: CreditSummaryEntry }) {
  const refunds = Number(entry.totalRefundsReceived ?? 0);
  return (
    <div className="min-w-0 tabular-nums">
      <p className="truncate font-medium text-foreground">{formatCurrency(entry.totalSettled)}</p>
      {refunds > 0 && <p className="truncate text-[11px] text-muted-foreground">{formatCurrency(refunds)} paid back</p>}
    </div>
  );
}

function BalanceCell({ balance }: { balance: string }) {
  const value = Number(balance);
  if (value === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-sm text-muted-foreground">
        <CircleCheck aria-hidden="true" className="size-3.5" /> Settled up
      </span>
    );
  }
  return (
    <div className="min-w-0 tabular-nums">
      <p className={cn('truncate font-semibold', value > 0 ? 'text-destructive' : 'text-success')}>
        {formatCurrency(Math.abs(value))}
      </p>
      <p className="text-[11px] text-muted-foreground">{value > 0 ? 'You owe' : 'Owes you'}</p>
    </div>
  );
}
