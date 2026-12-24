'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, Ban, Clock, Plus, RotateCcw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import {
  ChoiceChips,
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  InvalidRangeNote,
  SearchField,
} from '@/components/filters/list-filters';
import { RefundFormDialog } from '@/components/admin/refund-form-dialog';
import { useRefundRowActions } from '@/components/admin/refund-row-actions';
import { ChequeViewButton, refundCheque, refundDetails } from '@/components/cheque/cheque-view';
import { useRefunds } from '@/hooks/use-refunds';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { PRIMARY_ACTION } from '@/lib/action-classes';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { PaymentMode, Refund, RefundParty, RefundState } from '@/lib/api/types';

const MODE_LABEL: Record<PaymentMode, string> = { CASH: 'Cash', CHEQUE: 'Cheque', BANK_TRANSFER: 'Bank transfer' };
const PARTY_CHIPS: { value: RefundParty | 'all'; label: string; dot?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'DEALER', label: 'To customers', dot: 'bg-destructive' },
  { value: 'SUPPLIER', label: 'From suppliers', dot: 'bg-success' },
];
const MODE_CHIPS: { value: PaymentMode | 'all'; label: string }[] = [
  { value: 'all', label: 'Any way' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
];
type FilterKey = 'q' | 'party' | 'mode' | 'state' | 'dateFrom' | 'dateTo' | 'page';

export default function RefundsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Refunds />
    </Suspense>
  );
}

/** Filters live in the URL, so links from elsewhere (Liquid Cash) can open pre-filtered with ?party=. */
function Refunds() {
  const params = useSearchParams();
  const search = params.get('q') ?? '';
  const partyParam = params.get('party');
  const party: RefundParty | 'all' = partyParam === 'DEALER' || partyParam === 'SUPPLIER' ? partyParam : 'all';
  const modeParam = params.get('mode') as PaymentMode | null;
  const mode: PaymentMode | 'all' = modeParam && modeParam in MODE_LABEL ? modeParam : 'all';
  const stateParam = params.get('state');
  const state: RefundState | '' =
    stateParam === 'CANCELLED' || stateParam === 'CHEQUE_PENDING' || stateParam === 'ACTIVE' ? stateParam : '';
  const dateFrom = params.get('dateFrom') ?? '';
  const dateTo = params.get('dateTo') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const [formOpen, setFormOpen] = useState(false);
  const refundActions = useRefundRowActions();

  function setFilters(updates: Partial<Record<FilterKey, string | number>>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all' && !(key === 'page' && value === 1)) url.searchParams.set(key, String(value));
      else url.searchParams.delete(key);
    }
    if (!('page' in updates)) url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }
  const filterCount = [search, party !== 'all', mode !== 'all', state, dateFrom || dateTo].filter(Boolean).length;
  function clearFilters() {
    setFilters({ q: '', party: '', mode: '', state: '', dateFrom: '', dateTo: '' });
  }

  const { data, isLoading, isFetching, isError, error, refetch } = useRefunds({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    party: party === 'all' ? undefined : party,
    mode: mode === 'all' ? undefined : mode,
    state: state || undefined,
    dateFrom: invalidRange ? undefined : dateFrom || undefined,
    dateTo: invalidRange ? undefined : dateTo || undefined,
  });
  const summary = data?.summary;
  const rows = data?.data ?? [];

  function toggleParty(next: RefundParty) {
    setFilters({ party: party === next && !state ? '' : next, state: '' });
  }
  function toggleState(next: RefundState) {
    setFilters({ state: state === next ? '' : next, party: '' });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Refunds"
        description="Money paid back to customers who hold a credit, and money suppliers pay back to you"
        actions={
          <Button className={PRIMARY_ACTION} onClick={() => setFormOpen(true)}>
            <Plus />
            Record refund
          </Button>
        }
      />

      <CountTiles
        tiles={[
          {
            key: 'out',
            label: 'Paid to customers',
            note: summary ? formatCurrency(summary.paidOut.amount) : undefined,
            value: summary?.paidOut.count ?? 0,
            icon: ArrowUpRight,
            tone: 'destructive',
            active: party === 'DEALER' && !state,
            onClick: () => toggleParty('DEALER'),
          },
          {
            key: 'in',
            label: 'From suppliers',
            note: summary ? formatCurrency(summary.received.amount) : undefined,
            value: summary?.received.count ?? 0,
            icon: ArrowDownLeft,
            tone: 'success',
            active: party === 'SUPPLIER' && !state,
            onClick: () => toggleParty('SUPPLIER'),
          },
          {
            key: 'cheques',
            label: 'Cheques not cleared',
            note: summary ? formatCurrency(summary.chequesPending.amount) : undefined,
            value: summary?.chequesPending.count ?? 0,
            icon: Clock,
            tone: 'warning',
            alert: true,
            active: state === 'CHEQUE_PENDING',
            onClick: () => toggleState('CHEQUE_PENDING'),
          },
          {
            key: 'cancelled',
            label: 'Cancelled',
            note: 'Not counted in totals',
            value: summary?.cancelled.count ?? 0,
            icon: Ban,
            tone: 'purple',
            active: state === 'CANCELLED',
            onClick: () => toggleState('CANCELLED'),
          },
        ]}
      />

      <section
        aria-label="Refund filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
      >
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <SearchField
            value={search}
            onChange={(value) => setFilters({ q: value })}
            placeholder="Refund, name, cheque number or reason"
            label="Search refunds"
          />
          <DateRangeField
            from={dateFrom}
            to={dateTo}
            onChange={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
          />
        </div>
        <InvalidRangeNote from={dateFrom} to={dateTo} />
        <div className="flex flex-col gap-3 border-t border-border pt-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <ChoiceChips
              label="Who"
              value={party}
              options={PARTY_CHIPS}
              onChange={(value) => setFilters({ party: value })}
            />
            <ChoiceChips
              label="Paid by"
              value={mode}
              options={MODE_CHIPS}
              onChange={(value) => setFilters({ mode: value })}
            />
            <DateChips
              from={dateFrom}
              to={dateTo}
              onChange={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
            />
          </div>
          <ClearFiltersButton count={filterCount} onClear={clearFilters} />
        </div>
      </section>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="Refunds"
          description={
            data ? `${data.meta.total} ${data.meta.total === 1 ? 'refund' : 'refunds'}, newest first` : undefined
          }
          isFetching={isFetching && !isLoading}
          className="pb-3"
        />
        {isLoading ? (
          <TableSkeleton rows={5} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : rows.length === 0 ? (
          filterCount > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching refunds"
              description="Try other filters"
              action={
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={RotateCcw}
              title="No refunds yet"
              description="A refund pays out a credit left after a return on an invoice or purchase that was already paid"
            />
          )
        ) : (
          <>
            <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-44">Refund</TableHead>
                    <TableHead>Who and why</TableHead>
                    <TableHead className="w-40 text-right">Amount</TableHead>
                    <TableHead className="w-56">Paid by</TableHead>
                    <TableHead className="w-40">Status</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((refund) => (
                    <TableRow key={refund.id} className={cn(refund.cancelledAt && 'bg-muted/30')}>
                      <TableCell>
                        <p className="whitespace-nowrap font-medium tabular-nums text-foreground">
                          {refund.refundNumber}
                        </p>
                        <p className="text-xs text-muted-foreground">{formatDate(refund.refundDate)}</p>
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <WhoAndWhy refund={refund} />
                      </TableCell>
                      <TableCell className="text-right">
                        <AmountCell refund={refund} />
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <PaidBy refund={refund} />
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {refundActions.statusControl(refund)}
                          {refundActions.cancelledBadge(refund)}
                        </div>
                      </TableCell>
                      <TableCell>{refundActions.menu(refund)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 lg:hidden', isFetching && 'opacity-60')}>
              {rows.map((refund) => (
                <li
                  key={refund.id}
                  data-cheque-row
                  className={cn('rounded-xl border border-border bg-card p-3.5', refund.cancelledAt && 'bg-muted/30')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <WhoAndWhy refund={refund} />
                    </div>
                    <div className="-mr-2 -mt-1 shrink-0">{refundActions.menu(refund)}</div>
                  </div>
                  <div className="mt-2.5 flex items-end justify-between gap-3 rounded-lg bg-muted/50 p-2.5">
                    <div className="min-w-0">
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        {refund.refundNumber} · {formatDate(refund.refundDate)}
                      </p>
                      <PaidBy refund={refund} />
                    </div>
                    <div className="shrink-0 text-right">
                      <AmountCell refund={refund} />
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {refundActions.statusControl(refund)}
                    {refundActions.cancelledBadge(refund)}
                  </div>
                </li>
              ))}
            </ul>
            {data && <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />}
          </>
        )}
      </div>

      <RefundFormDialog open={formOpen} onOpenChange={setFormOpen} />
      {refundActions.dialogs}
    </div>
  );
}

/** Customer or supplier, linked, with the reason and what it relates to. */
function WhoAndWhy({ refund }: { refund: Refund }) {
  const toCustomer = refund.party === 'DEALER';
  const name = (toCustomer ? refund.dealer?.businessName : refund.supplier?.name) ?? 'Unknown';
  const href = toCustomer
    ? refund.dealer && `/admin/dealers/${refund.dealer.id}`
    : refund.supplier && `/admin/suppliers/${refund.supplier.id}`;
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex flex-wrap items-center gap-2">
        {href ? (
          <Link href={href} className="break-words font-medium text-primary hover:underline">
            {name}
          </Link>
        ) : (
          <span className="break-words font-medium text-foreground">{name}</span>
        )}
        <span
          className={cn(
            'rounded-full px-2 py-0.5 text-[11px] font-medium',
            toCustomer ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success',
          )}
        >
          {toCustomer ? 'Customer' : 'Supplier'}
        </span>
      </div>
      <p className="break-words text-sm text-foreground">{refund.reason}</p>
      {(refund.purchase || refund.reference) && (
        <p className="text-xs text-muted-foreground">
          {refund.purchase && (
            <Link href={`/admin/purchases/${refund.purchase.id}`} className="text-primary hover:underline">
              Purchase {refund.purchase.invoiceNumber}
            </Link>
          )}
          {refund.purchase && refund.reference && ' · '}
          {refund.reference && `Ref ${refund.reference}`}
        </p>
      )}
      {refund.cancelledAt && (
        <p className="text-xs text-muted-foreground">
          Cancelled {formatDate(refund.cancelledAt)}
          {refund.cancelReason ? `, ${refund.cancelReason}` : ''}
        </p>
      )}
    </div>
  );
}

/** Customer refunds are money out, supplier refunds money in. */
function AmountCell({ refund }: { refund: Refund }) {
  const out = refund.party === 'DEALER';
  return (
    <>
      <p
        className={cn(
          'font-semibold tabular-nums',
          refund.cancelledAt ? 'text-muted-foreground line-through' : 'text-foreground',
        )}
      >
        {formatCurrency(refund.amount)}
      </p>
      <p
        className={cn(
          'inline-flex items-center gap-1 text-xs',
          refund.cancelledAt ? 'text-muted-foreground' : out ? 'text-destructive' : 'text-success',
        )}
      >
        {out ? <ArrowUpRight className="size-3.5" /> : <ArrowDownLeft className="size-3.5" />}
        {out ? 'Paid out' : 'Received'}
      </p>
    </>
  );
}

function PaidBy({ refund }: { refund: Refund }) {
  return (
    <div className="min-w-0 text-sm">
      <p className="font-medium text-foreground">{MODE_LABEL[refund.mode]}</p>
      {refund.mode === 'CHEQUE' && (
        <>
          <p className="break-words text-xs text-muted-foreground">
            {[
              refund.bankName || 'Bank not given',
              refund.chequeNumber && `No ${refund.chequeNumber}`,
              refund.chequeDate && formatDate(refund.chequeDate),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <ChequeViewButton
            className="mt-1"
            cheque={refundCheque(refund)}
            details={refundDetails(refund)}
            title={refund.chequeNumber ? `Cheque No ${refund.chequeNumber}` : 'Cheque'}
          />
        </>
      )}
    </div>
  );
}
