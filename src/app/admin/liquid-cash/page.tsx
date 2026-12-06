'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowDownCircle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpCircle,
  ArrowUpRight,
  Banknote,
  ChevronDown,
  ChevronRight,
  Download,
  FileDown,
  HandCoins,
  Info,
  Landmark,
  Loader2,
  MinusCircle,
  PiggyBank,
  Plus,
  Receipt,
  RotateCcw,
  Scale,
  Search,
  TrendingUp,
  Undo2,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { HeroKpiCard } from '@/components/admin/dashboard/hero-kpi-card';
import { Rise } from '@/components/admin/dashboard/rise';
import { PageHeader } from '@/components/page-header';
import { SectionHeader } from '@/components/section-header';
import { FilterBar } from '@/components/filter-bar';
import { TableSkeleton } from '@/components/loading-state';
import { CashAdjustmentDialog, type CashAdjustmentKind } from '@/components/admin/cash-adjustment-dialog';
import { ReverseCashAdjustmentDialog } from '@/components/admin/reverse-cash-adjustment-dialog';
import { useLiquidCashSummary, useLiquidCashHistory } from '@/hooks/use-liquid-cash';
import { useCashAdjustments } from '@/hooks/use-cash-adjustments';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api } from '@/lib/api/endpoints';
import { fetchAllPages } from '@/lib/api/fetch-all-pages';
import { downloadCsvLines } from '@/lib/csv';
import { formatStatementDate } from '@/lib/statement-pdf';
import {
  downloadLiquidCashStatementPdf,
  LIQUID_CASH_TYPE_LABEL,
  liquidCashEventMeta,
} from '@/lib/liquid-cash-pdf';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type {
  CashAdjustment,
  CashAdjustmentType,
  LiquidCashEntryType,
  LiquidCashHistoryEntry,
} from '@/lib/api/types';

type TypeFilter = 'all' | LiquidCashEntryType;
type StatusKey = 'PENDING' | 'CLEARED' | 'RETURNED';

const EXPORT_CAP = 10_000;

/** `tone` colors the icon+label inline; `box` is the matching soft-color background for the icon chip. */
type TypeMeta = { label: string; icon: LucideIcon; tone: string; box: string };

const TYPE_META: Record<LiquidCashEntryType, TypeMeta> = {
  INVESTMENT: { label: LIQUID_CASH_TYPE_LABEL.INVESTMENT, icon: TrendingUp, tone: 'text-primary', box: 'bg-primary/10 text-primary' },
  DEALER_PAYMENT: {
    label: LIQUID_CASH_TYPE_LABEL.DEALER_PAYMENT,
    icon: ArrowDownCircle,
    tone: 'text-success',
    box: 'bg-success/10 text-success',
  },
  SUPPLIER_PAYMENT: {
    label: LIQUID_CASH_TYPE_LABEL.SUPPLIER_PAYMENT,
    icon: ArrowUpCircle,
    tone: 'text-destructive',
    box: 'bg-destructive/10 text-destructive',
  },
  EXPENSE: {
    label: LIQUID_CASH_TYPE_LABEL.EXPENSE,
    icon: MinusCircle,
    tone: 'text-destructive',
    box: 'bg-destructive/10 text-destructive',
  },
  // Either direction: paid out to a customer or received from a supplier.
  REFUND: { label: LIQUID_CASH_TYPE_LABEL.REFUND, icon: Undo2, tone: 'text-info', box: 'bg-info/10 text-info' },
  ADJUSTMENT: { label: LIQUID_CASH_TYPE_LABEL.ADJUSTMENT, icon: Scale, tone: 'text-purple', box: 'bg-purple/10 text-purple' },
};

/** Never crash on a type a newer backend adds. */
function typeMeta(type: string): TypeMeta {
  return (
    TYPE_META[type as LiquidCashEntryType] ?? {
      label: type,
      icon: Wallet,
      tone: 'text-foreground',
      box: 'bg-muted text-muted-foreground',
    }
  );
}

const ADJUSTMENT_TYPE_LABEL: Record<CashAdjustmentType, string> = {
  OPENING_BALANCE: 'Opening balance',
  ADJUSTMENT: 'Adjustment',
  SETTLEMENT_REVERSAL: 'Commission payout reversal',
};

const STATUS_META: Record<StatusKey, { label: string; variant: 'warning' | 'success' | 'destructive' }> = {
  PENDING: { label: 'Pending', variant: 'warning' },
  CLEARED: { label: 'Cleared', variant: 'success' },
  RETURNED: { label: 'Returned', variant: 'destructive' },
};

/** Animates from the previous value to `target` with an ease-out curve: the "futuristic" count-up on the headline balance. */
function useCountUp(target: number, durationMs = 900) {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const from = fromRef.current;
    const start = performance.now();
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    function tick(now: number) {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      setValue(from + (target - from) * eased);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
      }
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [target, durationMs]);

  return value;
}

interface HistoryCsvMeta {
  filterSummary: string;
  dateFrom?: string;
  dateTo?: string;
  closingValue?: number;
}

function downloadHistoryCsv(filename: string, rows: LiquidCashHistoryEntry[], meta: HistoryCsvMeta) {
  const periodLabel =
    meta.dateFrom || meta.dateTo
      ? `${meta.dateFrom ? formatStatementDate(meta.dateFrom) : 'Inception'} to ${meta.dateTo ? formatStatementDate(meta.dateTo) : 'Present'}`
      : 'All-Time';
  const generatedOn = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  downloadCsvLines(filename, [
    ['LIQUID CASH STATEMENT'],
    [`Statement Period: ${periodLabel}`],
    [`Filter: ${meta.filterSummary}`],
    [`Generated On: ${generatedOn}`],
    ['Currency: LKR'],
    [],
    [
      'Date',
      'Type',
      'Event',
      'Status',
      'Scheduled',
      'Description',
      'Mode',
      'Reference',
      'Previous Balance',
      'Face Amount',
      'Balance Impact',
      'Balance After',
    ],
    ...rows.map((row) => [
      formatDate(row.date),
      typeMeta(row.type).label,
      liquidCashEventMeta(row.event)?.label ?? 'Recorded',
      row.status ?? '',
      row.isFuture ? 'Yes' : '',
      row.description,
      row.mode ? row.mode.replace('_', ' ') : '',
      row.reference ?? '',
      Number(row.balanceBefore),
      Number(row.faceAmount),
      // What actually moved the balance - 0 on an uncleared/returned cheque's original row.
      Number(row.amount),
      Number(row.balanceAfter),
    ]),
    ...(meta.closingValue !== undefined ? [[], ['Closing Cash Position', meta.closingValue]] : []),
  ]);
}

/** "+1,000.00" / "-1,000.00" for a signed figure. */
function signedCurrency(value: string | number) {
  const n = Number(value);
  return `${n > 0 ? '+' : n < 0 ? '-' : ''}${formatCurrency(Math.abs(n))}`;
}

function amountTone(value: string | number) {
  const n = Number(value);
  return n > 0 ? 'text-success' : n < 0 ? 'text-destructive' : 'text-muted-foreground';
}

export default function LiquidCashPage() {
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    error: summaryErrorObj,
    refetch: refetchSummary,
  } = useLiquidCashSummary();

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const debouncedSearch = useDebouncedValue(search);
  const filtersActive = !!search || typeFilter !== 'all' || !!dateFrom || !!dateTo;

  const historyFilters = {
    search: debouncedSearch || undefined,
    type: typeFilter === 'all' ? undefined : typeFilter,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  };

  const {
    data: historyResult,
    isLoading: historyLoading,
    isFetching: historyFetching,
    isError: historyError,
    error: historyErrorObj,
    refetch: refetchHistory,
  } = useLiquidCashHistory({ page, limit: 20, ...historyFilters });

  const history = historyResult?.data ?? [];
  const animatedBalance = useCountUp(summary ? summary.balance : 0);

  function resetPageAnd<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setPage(1);
    };
  }

  function clearFilters() {
    setSearch('');
    setTypeFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  function filterSummaryLabel() {
    const parts: string[] = [];
    if (typeFilter !== 'all') parts.push(typeMeta(typeFilter).label);
    if (dateFrom || dateTo) parts.push(`${dateFrom || 'start'} to ${dateTo || 'now'}`);
    if (debouncedSearch) parts.push(`search "${debouncedSearch}"`);
    return parts.length > 0 ? parts.join(' · ') : 'All transactions';
  }

  async function handleExportCsv() {
    if (!historyResult) return;
    if (historyResult.meta.total > EXPORT_CAP) {
      setExportError(
        `This filter matches ${historyResult.meta.total.toLocaleString()} rows. Narrow the date range to under ${EXPORT_CAP.toLocaleString()} before exporting.`,
      );
      return;
    }
    setExportError(null);
    setIsExportingCsv(true);
    try {
      const allRows = await fetchAllPages((p, limit) => api.liquidCash.history({ ...historyFilters, page: p, limit }));
      downloadHistoryCsv(`liquid-cash-history-${new Date().toISOString().slice(0, 10)}.csv`, allRows, {
        filterSummary: filterSummaryLabel(),
        dateFrom,
        dateTo,
        closingValue: summary?.balance,
      });
    } finally {
      setIsExportingCsv(false);
    }
  }

  async function handleExportPdf() {
    if (!historyResult || !summary) return;
    if (historyResult.meta.total > EXPORT_CAP) {
      setExportError(
        `This filter matches ${historyResult.meta.total.toLocaleString()} rows. Narrow the date range to under ${EXPORT_CAP.toLocaleString()} before exporting.`,
      );
      return;
    }
    setExportError(null);
    setIsExportingPdf(true);
    try {
      const allRows = await fetchAllPages((p, limit) => api.liquidCash.history({ ...historyFilters, page: p, limit }));
      await downloadLiquidCashStatementPdf(
        `liquid-cash-statement-${new Date().toISOString().slice(0, 10)}.pdf`,
        allRows,
        {
          filterSummary: filterSummaryLabel(),
          dateFrom,
          dateTo,
          summary,
        },
      );
    } finally {
      setIsExportingPdf(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Liquid Cash"
        description="Your real cash and bank balance, built from every transaction that touches it."
        meta={<LiquidCashInfo />}
        backHref="/admin/dashboard"
        backLabel="Back to Dashboard"
      />

      {summaryLoading ? (
        <>
          <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 rounded-xl sm:w-auto" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Skeleton className="h-72 rounded-xl lg:col-span-2" />
            <Skeleton className="h-72 rounded-xl" />
          </div>
        </>
      ) : summaryError ? (
        <Card>
          <QueryErrorState
            error={summaryErrorObj}
            onRetry={() => refetchSummary()}
            title="Couldn't load the cash position"
          />
        </Card>
      ) : (
        summary && (
          <>
            {/* Dark, animated KPI cards (same style as the dashboard's own Liquid Cash tile). Colors carry
                meaning: navy/red for the health of the balance itself, blue matches investments in the History
                table below, green is money coming in, amber is money going out. */}
            <div className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 snap-x snap-mandatory sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
              <Rise step={1} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
                <HeroKpiCard
                  label="Cash Position"
                  value={summary.balance}
                  formatValue={formatCurrency}
                  icon={Landmark}
                  gradient="red"
                  featured={summary.balance >= 0}
                  subtitle="All cleared cash, right now"
                />
              </Rise>
              <Rise step={2} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
                <HeroKpiCard
                  label="Net Capital"
                  value={summary.totalInvestments}
                  formatValue={formatCurrency}
                  icon={PiggyBank}
                  gradient="blue"
                  subtitle="Invested minus withdrawn"
                />
              </Rise>
              {/* Incoming and outgoing are deliberately kept apart; adding them together means nothing. */}
              <Rise step={3} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
                <HeroKpiCard
                  label="Incoming"
                  value={summary.pendingIn}
                  formatValue={formatCurrency}
                  icon={ArrowDownLeft}
                  gradient="green"
                  subtitle="Cheques waiting to clear"
                />
              </Rise>
              <Rise step={4} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
                <HeroKpiCard
                  label="Outgoing"
                  value={summary.pendingOut}
                  formatValue={formatCurrency}
                  icon={ArrowUpRight}
                  gradient="orange"
                  subtitle="Cheques waiting to clear"
                />
              </Rise>
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              {/* Cash flow statement */}
              <Card className="lg:col-span-2">
                <CardHeader className="pb-3">
                  <CardTitle>Financial Flow Breakdown</CardTitle>
                  <CardDescription>How the current cash position is reached, all-time.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    {summary.openingBalance !== 0 && (
                      <StatementRow
                        icon={Landmark}
                        label="Opening Balance"
                        sub="Starting balance"
                        value={signedCurrency(summary.openingBalance)}
                        valueClassName={amountTone(summary.openingBalance)}
                        href="#cash-adjustments"
                      />
                    )}
                    <StatementRow
                      icon={TrendingUp}
                      label="Investor Deposits In"
                      sub="Money invested"
                      value={signedCurrency(summary.totalDeposits)}
                      valueClassName={amountTone(summary.totalDeposits)}
                      href="/admin/investments?type=DEPOSIT"
                    />
                    <StatementRow
                      icon={Banknote}
                      label="Investor Withdrawals Out"
                      sub="Money withdrawn"
                      value={signedCurrency(-summary.totalWithdrawals)}
                      valueClassName={amountTone(-summary.totalWithdrawals)}
                      href="/admin/investments?type=WITHDRAWAL"
                    />
                    <StatementRow
                      icon={Wallet}
                      label="Customer Collections In"
                      sub="Payments from customers"
                      value={signedCurrency(summary.totalCollected)}
                      valueClassName={amountTone(summary.totalCollected)}
                      href="/admin/payments?tab=history"
                    />
                    <StatementRow
                      icon={Undo2}
                      label="Refunds Received In"
                      sub="Refunds from suppliers"
                      value={signedCurrency(summary.totalRefundsReceived)}
                      valueClassName={amountTone(summary.totalRefundsReceived)}
                      href="/admin/refunds?party=SUPPLIER"
                    />
                    <StatementRow
                      icon={HandCoins}
                      label="Supplier Payments Out"
                      sub="Payments to suppliers"
                      value={signedCurrency(-summary.totalPaidToSuppliers)}
                      valueClassName={amountTone(-summary.totalPaidToSuppliers)}
                      href="/admin/credits"
                    />
                    <StatementRow
                      icon={Receipt}
                      label="Expenses Out"
                      sub="Business expenses"
                      value={signedCurrency(-summary.totalExpensesPaid)}
                      valueClassName={amountTone(-summary.totalExpensesPaid)}
                      href="/admin/expenses"
                    />
                    <StatementRow
                      icon={Undo2}
                      label="Refunds Paid Out"
                      sub="Refunds to customers"
                      value={signedCurrency(-summary.totalRefundsPaid)}
                      valueClassName={amountTone(-summary.totalRefundsPaid)}
                      href="/admin/refunds?party=DEALER"
                    />
                    {summary.totalAdjustments !== 0 && (
                      <StatementRow
                        icon={Scale}
                        label="Adjustments"
                        sub="Manual corrections"
                        value={signedCurrency(summary.totalAdjustments)}
                        valueClassName={amountTone(summary.totalAdjustments)}
                        href="#cash-adjustments"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/50 px-3 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">Current Cash Position</p>
                      <p className="text-xs text-muted-foreground">Total of everything above</p>
                    </div>
                    <p
                      className={cn(
                        'shrink-0 text-lg font-semibold tabular-nums',
                        summary.balance < 0 ? 'text-destructive' : 'text-foreground',
                      )}
                    >
                      {formatCurrency(animatedBalance)}
                    </p>
                  </div>
                  {summary.scheduled !== 0 && (
                    <p className="rounded-lg border border-info/20 bg-info/10 px-3 py-2 text-xs text-info">
                      {signedCurrency(summary.scheduled)} is scheduled for a future date, not in your balance yet.
                    </p>
                  )}
                </CardContent>
              </Card>

              {/* Uncleared cheques: in and out shown separately, never netted or summed. */}
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle>Uncleared Cheques</CardTitle>
                        <Badge variant="purple">Pending</Badge>
                      </div>
                      <CardDescription className="mt-1">Not counted in your balance yet</CardDescription>
                    </div>
                    <Button variant="outline" size="sm" asChild>
                      <Link href="/admin/cheque-flow">
                        View cheque flow
                        <ChevronRight />
                      </Link>
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ExpectedBlock
                    title="Incoming"
                    total={summary.pendingIn}
                    totalClassName="text-success"
                    lines={[
                      {
                        label: 'Customer cheques',
                        count: summary.pendingDealerChequeCount,
                        value: summary.pendingDealerCheques,
                      },
                      { label: 'Investment cheques', value: summary.pendingInvestmentCheques },
                      { label: 'Supplier refund cheques', value: summary.pendingRefundChequesIn },
                    ]}
                  />
                  <ExpectedBlock
                    title="Outgoing"
                    total={summary.pendingOut}
                    totalClassName="text-destructive"
                    lines={[
                      {
                        label: 'Supplier cheques',
                        count: summary.pendingSupplierChequeCount,
                        value: summary.pendingSupplierCheques,
                      },
                      { label: 'Withdrawal cheques', value: summary.pendingWithdrawalCheques },
                      { label: 'Customer refund cheques', value: summary.pendingRefundChequesOut },
                    ]}
                  />
                </CardContent>
              </Card>
            </div>
          </>
        )
      )}

      <CashAdjustmentsSection openingBalance={summary?.openingBalance} />

      {/* History */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="History"
          description="Every entry behind your current balance"
          meta={<HistoryInfo />}
          isFetching={historyFetching && !historyLoading}
          className="pb-3"
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={history.length === 0}
                loading={isExportingCsv}
              >
                {!isExportingCsv && <Download />}
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportPdf}
                disabled={history.length === 0 || !summary}
                loading={isExportingPdf}
              >
                {!isExportingPdf && <FileDown />}
                PDF
              </Button>
            </>
          }
        />

        {exportError && (
          <div className="px-4 pb-3 sm:px-5">
            <p className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-xs font-medium text-warning-foreground dark:text-warning">
              {exportError}
            </p>
          </div>
        )}

        <FilterBar>
          <div className="relative flex-1 sm:min-w-[12rem]">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search description, customer, supplier..."
              value={search}
              onChange={(e) => resetPageAnd(setSearch)(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={typeFilter} onValueChange={(value) => resetPageAnd(setTypeFilter)(value as TypeFilter)}>
            <SelectTrigger className="sm:w-48">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {(Object.keys(TYPE_META) as LiquidCashEntryType[]).map((type) => (
                <SelectItem key={type} value={type}>
                  {TYPE_META[type].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:flex">
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => resetPageAnd(setDateFrom)(e.target.value)}
              className="min-w-0 w-full sm:w-auto"
            />
            <span className="text-sm text-muted-foreground">to</span>
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => resetPageAnd(setDateTo)(e.target.value)}
              className="min-w-0 w-full sm:w-auto"
            />
          </div>
          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          )}
        </FilterBar>

        {historyLoading ? (
          <TableSkeleton rows={6} />
        ) : historyError ? (
          <QueryErrorState error={historyErrorObj} onRetry={() => refetchHistory()} />
        ) : history.length === 0 ? (
          filtersActive ? (
            <EmptyState
              icon={Search}
              title="No matching entries"
              description="Try adjusting or clearing your filters"
              action={
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Landmark}
              title="No history yet"
              description="Opening balance, investments, payments, expenses, refunds, and adjustments will appear here"
            />
          )
        ) : (
          <>
            <div className={cn('hidden lg:block', historyFetching && 'opacity-60 transition-opacity')}>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Date</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead className="text-right">Previous Balance</TableHead>
                    <TableHead className="text-right">Balance Impact</TableHead>
                    <TableHead className="text-right">Balance After</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.map((row) => {
                    const meta = typeMeta(row.type);
                    const Icon = meta.icon;
                    const amount = Number(row.amount);
                    const faceNote = faceAmountNote(row);
                    return (
                      <TableRow key={row.id} className={cn(row.isFuture && 'bg-info/5')}>
                        <TableCell className="py-3.5 text-muted-foreground tabular-nums">
                          {formatDate(row.date)}
                        </TableCell>
                        <TableCell className="py-3.5">
                          <div className="flex items-center gap-2.5">
                            <div
                              className={cn(
                                'flex size-8 shrink-0 items-center justify-center rounded-lg',
                                meta.box,
                              )}
                            >
                              <Icon className="size-4" />
                            </div>
                            <div className="flex flex-col items-start gap-1">
                              <span className="text-sm font-medium text-foreground">{meta.label}</span>
                              <HistoryRowBadges row={row} />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-normal break-words py-3.5">
                          <div>
                            <HistoryDescription text={row.description} />
                          </div>
                          {row.mode && (
                            <div className="text-xs text-muted-foreground">{row.mode.replace('_', ' ')}</div>
                          )}
                        </TableCell>
                        <TableCell className="py-3.5 text-right tabular-nums text-muted-foreground">
                          {formatCurrency(row.balanceBefore)}
                        </TableCell>
                        <TableCell className="py-3.5 text-right tabular-nums">
                          <div className={cn('font-semibold', amountTone(amount))}>{signedCurrency(amount)}</div>
                          {faceNote && (
                            <div className="mt-1">
                              <FaceAmountChip note={faceNote} />
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="py-3.5 text-right tabular-nums">
                          <span
                            className={cn(
                              'inline-flex rounded-md px-2 py-1 text-sm font-semibold',
                              Number(row.balanceAfter) < 0
                                ? 'bg-destructive/10 text-destructive'
                                : 'bg-muted text-foreground',
                            )}
                          >
                            {formatCurrency(row.balanceAfter)}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <div className={cn('space-y-3 p-4 lg:hidden', historyFetching && 'opacity-60 transition-opacity')}>
              {history.map((row) => {
                const meta = typeMeta(row.type);
                const Icon = meta.icon;
                const amount = Number(row.amount);
                const faceNote = faceAmountNote(row);
                return (
                  <div
                    key={row.id}
                    className={cn(
                      'rounded-xl border border-border bg-card p-4 shadow-xs',
                      row.isFuture && 'border-info/30 bg-info/5',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', meta.box)}
                        >
                          <Icon className="size-4" />
                        </div>
                        <span className="text-sm font-medium text-foreground">{meta.label}</span>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className={cn('break-words font-semibold tabular-nums', amountTone(amount))}>
                          {signedCurrency(amount)}
                        </span>
                        {faceNote && (
                          <div className="mt-1 flex justify-end">
                            <FaceAmountChip note={faceNote} />
                          </div>
                        )}
                      </div>
                    </div>
                    <HistoryRowBadges row={row} className="mt-2" />
                    <p className="mt-2 break-words text-sm font-medium">
                      <HistoryDescription text={row.description} />
                    </p>
                    {row.mode && <p className="text-xs text-muted-foreground">{row.mode.replace('_', ' ')}</p>}
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
                      <span>{formatDate(row.date)}</span>
                      <span className="flex items-center gap-1.5 tabular-nums">
                        {formatCurrency(row.balanceBefore)}
                        <ArrowRight className="size-3" />
                        <span
                          className={cn(
                            'rounded-md px-1.5 py-0.5 font-semibold',
                            Number(row.balanceAfter) < 0
                              ? 'bg-destructive/10 text-destructive'
                              : 'bg-muted text-foreground',
                          )}
                        >
                          {formatCurrency(row.balanceAfter)}
                        </span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <PaginationBar meta={historyResult?.meta} onPageChange={setPage} />
          </>
        )}
      </div>
    </div>
  );
}

const INFO_POINTS = [
  'Starts from the opening balance',
  'Adds investments, customer payments, and refunds received',
  'Subtracts withdrawals, supplier payments, expenses, and refunds paid',
  'Cheques only count once the bank clears them; pending ones are shown separately',
  'Corrections never rewrite history; they add a new dated entry',
];

/** "(i)" button next to the page title explaining how the balance is built, so the subtitle can stay short. */
function LiquidCashInfo() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-6 shrink-0 rounded-full text-muted-foreground"
          aria-label="How this balance is calculated"
        >
          <Info className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <p className="font-semibold text-foreground">How this balance is calculated</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
          {INFO_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

const HISTORY_INFO_POINTS = [
  'Pending and returned cheques show $0 impact until the bank clears them, with the cheque value shown underneath',
  'Edits, clearances and reversals show up as new dated rows linked to the original entry, never rewriting it',
  'Future-dated rows are marked Scheduled and are not in the balance yet',
];

/** "(i)" button next to "History" explaining cheque and correction rows, so the section description can stay short. */
function HistoryInfo() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-6 shrink-0 rounded-full text-muted-foreground"
          aria-label="How to read this history"
        >
          <Info className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent>
        <p className="font-semibold text-foreground">How to read this history</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
          {HISTORY_INFO_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** One label/value line in a statement-style card. */
function StatementRow({
  icon: Icon,
  label,
  sub,
  value,
  valueClassName,
  href,
}: {
  icon?: LucideIcon;
  label: string;
  sub?: string;
  value: string;
  valueClassName?: string;
  /** Where this kind of entry is recorded, so the tile opens straight to it. */
  href?: string;
}) {
  const content = (
    <>
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && (
          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <Icon className="size-4" />
          </div>
        )}
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{label}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <p className={cn('text-sm font-medium tabular-nums text-foreground', valueClassName)}>{value}</p>
        {href && <ChevronRight className="size-4 text-muted-foreground" />}
      </div>
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="-mx-2 flex items-center justify-between gap-3 rounded-lg border-b border-border px-2 py-2.5 transition-colors last:border-0 hover:bg-muted/50"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="flex items-center justify-between gap-3 border-b border-border py-2.5 last:border-0">{content}</div>
  );
}

/**
 * Some descriptions come from older data separated by an em dash, e.g.
 * "Mubarak — najeela credit return". Rendered as "Mubarak (najeela credit return)",
 * with the parenthesised part styled like a muted subtitle, since this project never
 * displays an em dash.
 */
function HistoryDescription({ text }: { text: string }) {
  const [main, ...notes] = text.split(/\s*—\s*/);
  return (
    <>
      {main}
      {notes.map((note, i) => (
        <span key={i} className="text-muted-foreground">
          {' '}
          ({note})
        </span>
      ))}
    </>
  );
}

/** "Cheque value 5,000.00" under an original cheque row whose balance impact differs (uncleared or returned). */
function faceAmountNote(row: LiquidCashHistoryEntry) {
  if (row.event !== 'RECORDED' || Number(row.faceAmount) === Number(row.amount)) return null;
  return `Cheque value ${formatCurrency(row.faceAmount)}`;
}

/** Small rounded chip for the cheque-value note, so it reads as a tag rather than a second stray number. */
function FaceAmountChip({ note }: { note: string }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
      <Banknote className="size-3" />
      {note}
    </span>
  );
}

/** Cheque status, correction/adjustment event and "Scheduled" badges for one history row. */
function HistoryRowBadges({ row, className }: { row: LiquidCashHistoryEntry; className?: string }) {
  const statusMeta = row.status ? STATUS_META[row.status] : null;
  const eventMeta = liquidCashEventMeta(row.event);
  if (!statusMeta && !eventMeta && !row.isFuture) return null;
  return (
    <div className={cn('flex flex-wrap gap-1', className)}>
      {eventMeta && <Badge variant={eventMeta.tone}>{eventMeta.label}</Badge>}
      {statusMeta && <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>}
      {row.isFuture && <Badge variant="info">Scheduled</Badge>}
    </div>
  );
}

/** One direction of uncleared cheques: a total plus its non-zero parts. */
function ExpectedBlock({
  title,
  total,
  totalClassName,
  lines,
}: {
  title: string;
  total: number;
  totalClassName?: string;
  lines: { label: string; value: number; count?: number }[];
}) {
  const visible = lines.filter((line) => line.value !== 0);
  return (
    <div>
      <div className="flex items-center justify-between gap-3 border-b-2 border-border pb-2">
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className={cn('text-sm font-semibold tabular-nums', total !== 0 ? totalClassName : 'text-muted-foreground')}>
          {formatCurrency(total)}
        </p>
      </div>
      {visible.length === 0 ? (
        <p className="py-2.5 text-xs text-muted-foreground">Nothing awaiting clearance.</p>
      ) : (
        visible.map((line) => (
          <StatementRow
            key={line.label}
            label={line.label}
            sub={line.count ? `${line.count} cheque${line.count === 1 ? '' : 's'}` : undefined}
            value={formatCurrency(line.value)}
          />
        ))
      )}
    </div>
  );
}

const ADJUSTMENTS_PAGE_SIZE = 20;

/** Opening balance and evidenced cash corrections: the only way to change Liquid Cash without a source record. */
function CashAdjustmentsSection({ openingBalance }: { openingBalance: number | undefined }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [dialogKind, setDialogKind] = useState<CashAdjustmentKind>('ADJUSTMENT');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [reverseTarget, setReverseTarget] = useState<CashAdjustment | null>(null);
  const [reverseOpen, setReverseOpen] = useState(false);

  const { data, isLoading, isFetching, isError, error, refetch } = useCashAdjustments({
    page,
    limit: ADJUSTMENTS_PAGE_SIZE,
  });
  const rows = data?.data ?? [];

  // The list is paginated, so an active opening balance may sit on another page; the summary's
  // net opening balance is non-zero exactly when one is active, which covers that case.
  // The backend enforces "only one" regardless; this just hides a button that would be refused.
  const hasActiveOpening =
    (openingBalance ?? 0) !== 0 ||
    rows.some((row) => row.type === 'OPENING_BALANCE' && !row.reversalOfId && !row.reversedBy);

  function openCreate(kind: CashAdjustmentKind) {
    setDialogKind(kind);
    setDialogOpen(true);
  }

  function openReverse(row: CashAdjustment) {
    setReverseTarget(row);
    setReverseOpen(true);
  }

  const canReverse = (row: CashAdjustment) =>
    !row.reversalOfId && !row.reversedBy && row.type !== 'SETTLEMENT_REVERSAL';

  return (
    <div id="cash-adjustments" className="scroll-mt-20 overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="cash-adjustments-panel"
        className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Scale aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-[15px] font-semibold tracking-tight">Opening balance & adjustments</p>
              {isFetching && !isLoading && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Refreshing" />}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">Record starting cash or correct a mistake by reversing an entry.</p>
          </div>
        </div>
        <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground">
          <ChevronDown aria-hidden="true" className={cn('size-4 motion-safe:transition-transform', open && 'rotate-180')} />
        </span>
      </button>

      <div id="cash-adjustments-panel" hidden={!open} className="border-t border-border">
        <div className="flex flex-wrap items-center justify-end gap-2 p-3 sm:px-4">
          {!hasActiveOpening && openingBalance !== undefined && (
            <Button className="min-h-10 w-full sm:min-h-0 sm:w-auto" variant="outline" size="sm" onClick={() => openCreate('OPENING_BALANCE')}>
              <Landmark />
              Set opening balance
            </Button>
          )}
          <Button className="min-h-10 w-full sm:min-h-0 sm:w-auto" size="sm" onClick={() => openCreate('ADJUSTMENT')}>
            <Plus />
            Add adjustment
          </Button>
        </div>

        {isLoading ? (
        <TableSkeleton rows={3} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Scale}
          title="No opening balance or adjustments"
          description="Add your starting cash or record a cash correction."
        />
      ) : (
        <>
          <div className={cn('hidden xl:block', isFetching && 'opacity-60 transition-opacity')}>
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-36">Entry</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead>Evidence</TableHead>
                  <TableHead className="w-32">Recorded by</TableHead>
                  <TableHead className="w-32 text-right">Amount</TableHead>
                  <TableHead className="w-24"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="align-top whitespace-normal">
                      <div className="font-medium [overflow-wrap:anywhere]">{row.adjustmentNumber}</div>
                      <div className="text-xs text-muted-foreground">{formatDate(row.adjustmentDate)}</div>
                    </TableCell>
                    <TableCell className="align-top whitespace-normal [overflow-wrap:anywhere]">
                      <div className="space-y-1">
                        <p className="text-sm font-medium">{adjustmentLabel(row)}</p>
                        <p className="text-sm text-muted-foreground">{adjustmentReason(row)}</p>
                        <AdjustmentBadges row={row} />
                      </div>
                    </TableCell>
                    <TableCell className="align-top whitespace-normal [overflow-wrap:anywhere] text-muted-foreground">
                      {row.evidenceReference || '-'}
                    </TableCell>
                    <TableCell className="align-top whitespace-normal [overflow-wrap:anywhere] text-muted-foreground">{row.admin?.name ?? '-'}</TableCell>
                    <TableCell className={cn('align-top text-right font-semibold tabular-nums whitespace-normal [overflow-wrap:anywhere]', amountTone(row.amount))}>
                      {signedCurrency(row.amount)}
                    </TableCell>
                    <TableCell className="align-top">
                      {canReverse(row) && (
                        <Button variant="ghost" size="sm" onClick={() => openReverse(row)}>
                          <RotateCcw />
                          Reverse
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className={cn('space-y-3 px-4 pb-4 sm:px-5 xl:hidden', isFetching && 'opacity-60 transition-opacity')}>
            {rows.map((row) => (
              <li key={row.id} className="min-w-0 rounded-lg border border-border bg-card p-3.5">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p className="text-sm font-semibold">{adjustmentLabel(row)}</p>
                    <p className="text-xs text-muted-foreground">{row.adjustmentNumber}</p>
                  </div>
                  <span className={cn('min-w-0 font-semibold tabular-nums [overflow-wrap:anywhere]', amountTone(row.amount))}>
                    {signedCurrency(row.amount)}
                  </span>
                </div>
                <AdjustmentBadges row={row} className="mt-2" />
                <p className="mt-2 text-sm [overflow-wrap:anywhere]">{adjustmentReason(row)}</p>
                {row.evidenceReference && (
                  <p className="mt-1 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    <span className="font-medium">Evidence</span> · {row.evidenceReference}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-2 text-xs text-muted-foreground">
                  <div className="min-w-0 [overflow-wrap:anywhere]">
                    <p>{formatDate(row.adjustmentDate)}</p>
                    {row.admin?.name && <p>Recorded by {row.admin.name}</p>}
                  </div>
                  {canReverse(row) && (
                    <Button className="min-h-10" variant="ghost" size="sm" onClick={() => openReverse(row)}>
                      <RotateCcw />
                      Reverse
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <PaginationBar meta={data?.meta} onPageChange={setPage} />
        </>
      )}
      </div>

      <CashAdjustmentDialog open={dialogOpen} onOpenChange={setDialogOpen} kind={dialogKind} />
      <ReverseCashAdjustmentDialog open={reverseOpen} onOpenChange={setReverseOpen} adjustment={reverseTarget} />
    </div>
  );
}

function adjustmentLabel(row: CashAdjustment) {
  return row.reversalOfId ? 'Reversal' : ADJUSTMENT_TYPE_LABEL[row.type] ?? row.type;
}

function adjustmentReason(row: CashAdjustment) {
  const originalNumber = row.reversalOf?.adjustmentNumber;
  if (!row.reversalOfId || !originalNumber) return row.reason;

  const prefix = `Reversal of ${originalNumber}: `;
  return row.reason.startsWith(prefix) ? row.reason.slice(prefix.length).trim() || row.reason : row.reason;
}

/** Links between an adjustment and its reversal, plus the settlement behind a payout reversal. */
function AdjustmentBadges({ row, className }: { row: CashAdjustment; className?: string }) {
  const reversalOf = row.reversalOfId ? (row.reversalOf?.adjustmentNumber ?? 'earlier entry') : null;
  const reversedBy = row.reversedBy?.adjustmentNumber ?? null;
  const settlement = row.type === 'SETTLEMENT_REVERSAL' ? (row.settlement?.settlementNumber ?? null) : null;
  if (!reversalOf && !reversedBy && !settlement) return null;
  return (
    <div className={cn('flex flex-wrap gap-1', className)}>
      {reversalOf && <Badge className="max-w-full whitespace-normal [overflow-wrap:anywhere]" variant="purple">Reverses {reversalOf}</Badge>}
      {reversedBy && <Badge className="max-w-full whitespace-normal [overflow-wrap:anywhere]" variant="muted">Reversed by {reversedBy}</Badge>}
      {settlement && <Badge className="max-w-full whitespace-normal [overflow-wrap:anywhere]" variant="secondary">Settlement {settlement}</Badge>}
    </div>
  );
}
