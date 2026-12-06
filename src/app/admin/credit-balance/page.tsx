'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  ChevronDown,
  Clock,
  Download,
  FileDown,
  HandCoins,
  Info,
  Landmark,
  Loader2,
  Package,
  PackageCheck,
  PiggyBank,
  Search,
  Truck,
  Undo2,
  Wallet as WalletIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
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
import { useCreditBalanceSummary, useCreditBalanceHistory } from '@/hooks/use-credit-balance';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api } from '@/lib/api/endpoints';
import { fetchAllPages, PaginationConsistencyError } from '@/lib/api/fetch-all-pages';
import { downloadCsvLines } from '@/lib/csv';
import { formatStatementDate } from '@/lib/statement-pdf';
import { downloadCreditBalanceStatementPdf } from '@/lib/credit-balance-pdf';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { CreditBalanceEntryType, CreditBalanceHistoryEntry } from '@/lib/api/types';

type TypeFilter = 'all' | CreditBalanceEntryType;
type StatusKey = 'PENDING' | 'CLEARED' | 'RETURNED';

const EXPORT_CAP = 10_000;

/** `tone` colors the icon+label inline; `box` is the matching soft-color background for the icon chip. */
const TYPE_META: Record<CreditBalanceEntryType, { label: string; icon: typeof Package; tone: string; box: string }> = {
  PURCHASE: { label: 'Purchase', icon: Package, tone: 'text-primary', box: 'bg-primary/10 text-primary' },
  TRANSPORT_CHARGE: {
    label: 'Transport Charge',
    icon: Truck,
    tone: 'text-destructive',
    box: 'bg-destructive/10 text-destructive',
  },
  PURCHASE_RETURN: {
    label: 'Purchase Return',
    icon: Undo2,
    tone: 'text-destructive',
    box: 'bg-destructive/10 text-destructive',
  },
  // Goods received in place of returned ones; adds back to the payable.
  REPLACEMENT: { label: 'Replacement', icon: PackageCheck, tone: 'text-primary', box: 'bg-primary/10 text-primary' },
  SETTLEMENT: { label: 'Settlement', icon: HandCoins, tone: 'text-destructive', box: 'bg-destructive/10 text-destructive' },
  // Cash a supplier paid back to clear a credit they owed us; adds back.
  REFUND: { label: 'Refund Received', icon: Banknote, tone: 'text-primary', box: 'bg-primary/10 text-primary' },
  // Extra a customer paid, kept in their wallet; owed back to them.
  WALLET_CREDIT: { label: 'Wallet Credit', icon: PiggyBank, tone: 'text-primary', box: 'bg-primary/10 text-primary' },
  WALLET_USED: {
    label: 'Wallet Used',
    icon: WalletIcon,
    tone: 'text-destructive',
    box: 'bg-destructive/10 text-destructive',
  },
  WALLET_REFUND: {
    label: 'Wallet Refund',
    icon: Banknote,
    tone: 'text-destructive',
    box: 'bg-destructive/10 text-destructive',
  },
  // An overdrawn wallet is owed by the customer, so it's taken back out.
  WALLET_ADJUSTMENT: { label: 'Wallet Overdrawn', icon: AlertTriangle, tone: 'text-warning', box: 'bg-warning/10 text-warning' },
};

const STATUS_META: Record<StatusKey, { label: string; variant: 'warning' | 'success' | 'destructive' }> = {
  PENDING: { label: 'Pending', variant: 'warning' },
  CLEARED: { label: 'Cleared', variant: 'success' },
  RETURNED: { label: 'Returned', variant: 'destructive' },
};

const FLOW_TONES = {
  default: { icon: 'bg-primary/10 text-primary', tint: 'from-primary/[0.09]' },
  success: { icon: 'bg-success/10 text-success', tint: 'from-success/[0.09]' },
  warning: { icon: 'bg-warning/10 text-warning', tint: 'from-warning/[0.10]' },
  info: { icon: 'bg-info/10 text-info', tint: 'from-info/[0.09]' },
  purple: { icon: 'bg-purple/10 text-purple', tint: 'from-purple/[0.09]' },
} as const;

function FlowTile({
  label,
  value,
  icon: Icon,
  tone,
  direction,
  footnote,
  href,
}: {
  label: string;
  value: string;
  icon: typeof Package;
  tone: keyof typeof FLOW_TONES;
  direction: 'adds' | 'reduces';
  footnote: string;
  href: string;
}) {
  const styles = FLOW_TONES[tone];
  const DirectionIcon = direction === 'adds' ? ArrowUpRight : ArrowDownLeft;

  return (
    <Link
      href={href}
      className={cn(
        'group flex min-w-0 flex-col rounded-lg border border-border bg-card bg-linear-to-br to-transparent to-65% p-3 shadow-xs transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
        styles.tint,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className={cn('grid size-7 shrink-0 place-items-center rounded-md', styles.icon)}>
            <Icon aria-hidden="true" className="size-4" />
          </span>
          <h3 className="text-sm font-semibold leading-snug">{label}</h3>
        </div>
        <ArrowRight aria-hidden="true" className="mt-1.5 size-4 shrink-0 text-muted-foreground motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 group-hover:text-primary" />
      </div>
      <p className="mt-2 text-lg font-semibold leading-tight tracking-tight tabular-nums [overflow-wrap:anywhere] sm:text-xl">
        {value}
      </p>
      <div className="mt-1 flex flex-1 flex-col justify-between gap-2">
        <p className="text-xs text-muted-foreground">{footnote}</p>
        <div className="border-t border-border/70 pt-1.5">
          <span className={cn(
            'inline-flex items-center gap-1.5 text-xs font-medium',
            direction === 'adds' ? 'text-destructive' : 'text-success',
          )}>
            <DirectionIcon aria-hidden="true" className="size-3.5 shrink-0" />
            {direction === 'adds' ? 'Increases payable' : 'Reduces payable'}
          </span>
        </div>
      </div>
    </Link>
  );
}

const CREDIT_BALANCE_INFO_POINTS = [
  'Starts from purchases made on credit',
  'Adds transport charges and refunds received from suppliers',
  'Subtracts settlements paid and purchase returns',
  'Replacements add back what a return took off',
  'Customer wallet credit is tracked separately, never mixed into what you owe suppliers',
];

/** "(i)" button next to the page title explaining how the balance is built, so the subtitle can stay short. */
function CreditBalanceInfo() {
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
          {CREDIT_BALANCE_INFO_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

const CREDIT_HISTORY_INFO_POINTS = [
  'A settlement cheque reduces the balance as soon as it is recorded, with a status badge',
  'If that cheque is later returned, its before and after balance match, showing it never actually settled the debt',
  'Customer wallet money is included: extra paid adds to the balance, using or refunding it takes it back off',
];

/** "(i)" button next to "History" explaining cheque and wallet rows, so the section description can stay short. */
function CreditHistoryInfo() {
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
          {CREDIT_HISTORY_INFO_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Some descriptions come from older data separated by an em dash, e.g.
 * "Mubarak — najeela credit return". Split into a main part and note(s) so
 * "najeela credit return" can render like a muted subtitle in parentheses,
 * since this project never displays an em dash.
 */
function splitHistoryDescription(description: string): { main: string; notes: string[] } {
  const [main, ...notes] = description.split(/\s*—\s*/);
  return { main, notes };
}

const LONG_DESCRIPTION_LENGTH = 90;

/** Keeps a long description on one line with a "See more" toggle, instead of stretching the row. */
function HistoryDescription({ text, className }: { text: string; className?: string }) {
  const [expanded, setExpanded] = useState(false);
  const { main, notes } = splitHistoryDescription(text);
  const isLong = (main + notes.join(' ')).length > LONG_DESCRIPTION_LENGTH;

  return (
    <div>
      <p className={cn(className, !expanded && isLong && 'truncate')}>
        {main}
        {notes.map((note, i) => (
          <span key={i} className="text-muted-foreground">
            {' '}
            ({note})
          </span>
        ))}
      </p>
      {isLong && (
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          className="mt-0.5 text-xs font-medium text-primary hover:underline"
        >
          {expanded ? 'See less' : 'See more'}
        </button>
      )}
    </div>
  );
}

interface HistoryCsvMeta {
  filterSummary: string;
  dateFrom?: string;
  dateTo?: string;
  currentBalance?: number;
}

function downloadHistoryCsv(filename: string, rows: CreditBalanceHistoryEntry[], meta: HistoryCsvMeta) {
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
    ['CREDIT BALANCE STATEMENT'],
    [`Statement Period: ${periodLabel}`],
    [`Filter: ${meta.filterSummary}`],
    [`Generated On: ${generatedOn}`],
    ['Currency: LKR'],
    [],
    ['Date', 'Type', 'Status', 'Description', 'Mode', 'Previous Balance', 'Face Amount', 'Balance Impact', 'Balance After'],
    ...rows.map((row) => [
      formatDate(row.date),
      TYPE_META[row.type].label,
      row.status ?? '',
      row.description,
      row.mode ? row.mode.replace('_', ' ') : '',
      Number(row.balanceBefore),
      Number(row.faceAmount),
      Number(row.amount),
      Number(row.balanceAfter),
    ]),
    ...(meta.currentBalance !== undefined ? [[], ['Current Credit Balance (All Activity)', meta.currentBalance]] : []),
  ]);
}

export default function CreditBalancePage() {
  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    error: summaryErrorObj,
    refetch: refetchSummary,
  } = useCreditBalanceSummary();

  const [breakdownOpen, setBreakdownOpen] = useState(false);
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
  } = useCreditBalanceHistory({ page, limit: 20, ...historyFilters });

  const history = historyResult?.data ?? [];
  const canExport = history.length > 0 && !historyError && !historyFetching &&
    search === debouncedSearch && !isExportingCsv && !isExportingPdf;
  const customerWallets = summary?.customerWallets ?? 0;
  const hasWallets = customerWallets > 0;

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
    if (typeFilter !== 'all') parts.push(TYPE_META[typeFilter].label);
    if (dateFrom || dateTo) parts.push(`${dateFrom || 'start'} to ${dateTo || 'now'}`);
    if (debouncedSearch) parts.push(`search "${debouncedSearch}"`);
    return parts.length > 0 ? parts.join(' · ') : 'All transactions';
  }

  function fetchHistoryForExport() {
    return fetchAllPages(
      (page, limit) => api.creditBalance.history({ ...historyFilters, page, limit }),
      { rowKey: (row) => `${row.type}:${row.id}`, maxRows: EXPORT_CAP },
    );
  }

  async function handleExportCsv() {
    if (!historyResult || !canExport) return;
    if (historyResult.meta.total > EXPORT_CAP) {
      setExportError(
        `This filter matches ${historyResult.meta.total.toLocaleString()} rows. Narrow the date range to under ${EXPORT_CAP.toLocaleString()} before exporting.`,
      );
      return;
    }
    setExportError(null);
    setIsExportingCsv(true);
    try {
      const allRows = await fetchHistoryForExport();
      downloadHistoryCsv(`credit-balance-history-${new Date().toISOString().slice(0, 10)}.csv`, allRows, {
        filterSummary: filterSummaryLabel(),
        dateFrom,
        dateTo,
        currentBalance: summary?.totalOwed ?? summary?.balance,
      });
    } catch (error) {
      setExportError(error instanceof PaginationConsistencyError ? error.message : 'Could not download the CSV. Try again.');
    } finally {
      setIsExportingCsv(false);
    }
  }

  async function handleExportPdf() {
    if (!historyResult || !summary || !canExport) return;
    if (historyResult.meta.total > EXPORT_CAP) {
      setExportError(
        `This filter matches ${historyResult.meta.total.toLocaleString()} rows. Narrow the date range to under ${EXPORT_CAP.toLocaleString()} before exporting.`,
      );
      return;
    }
    setExportError(null);
    setIsExportingPdf(true);
    try {
      const allRows = await fetchHistoryForExport();
      await downloadCreditBalanceStatementPdf(
        `credit-balance-statement-${new Date().toISOString().slice(0, 10)}.pdf`,
        allRows,
        {
          filterSummary: filterSummaryLabel(),
          dateFrom,
          dateTo,
          filtered: filtersActive,
          summary,
        },
      );
    } catch (error) {
      setExportError(error instanceof PaginationConsistencyError ? error.message : 'Could not download the PDF. Try again.');
    } finally {
      setIsExportingPdf(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Credit Balance"
        description="What you owe suppliers, plus money held in customer wallets."
        meta={<CreditBalanceInfo />}
        backHref="/admin/dashboard"
        backLabel="Back to Dashboard"
      />

      {summaryLoading ? (
        <div
          className={cn(
            '-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0',
            hasWallets ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2',
          )}
        >
          {Array.from({ length: hasWallets ? 4 : 2 }).map((_, i) => (
            <Skeleton key={i} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 rounded-xl sm:w-auto" />
          ))}
        </div>
      ) : summaryError ? (
        <QueryErrorState error={summaryErrorObj} onRetry={() => refetchSummary()} className="rounded-xl border border-border bg-card py-10" />
      ) : (
        summary && (
          <div
            className={cn(
              '-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 snap-x snap-mandatory sm:mx-0 sm:grid sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0',
              hasWallets ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-2',
            )}
          >
            <Rise step={1} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
              <HeroKpiCard
                label="Credit Balance"
                value={summary.totalOwed ?? summary.balance}
                formatValue={formatCurrency}
                icon={Landmark}
                gradient="red"
                solid
                subtitle={hasWallets ? 'Net supplier position plus customer wallets' : 'Net supplier position'}
              />
            </Rise>
            {hasWallets && (
              <Rise step={2} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
                <HeroKpiCard
                  label="Net Supplier Position"
                  value={summary.balance}
                  formatValue={formatCurrency}
                  icon={Truck}
                  gradient="red"
                  subtitle="Payables less supplier credits"
                  href="/admin/credits"
                />
              </Rise>
            )}
            {hasWallets && (
              <Rise step={3} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
                <HeroKpiCard
                  label="Customer Wallets"
                  value={customerWallets}
                  formatValue={formatCurrency}
                  icon={PiggyBank}
                  gradient="purple"
                  subtitle="Held for customers, owed back"
                  href="/admin/dealers"
                />
              </Rise>
            )}
            <Rise step={hasWallets ? 4 : 2} className="h-[136px] w-[calc(100vw-2rem)] shrink-0 snap-center sm:h-full sm:w-auto">
              <HeroKpiCard
                label="Pending Settlements"
                value={summary.pendingChequeSettlements}
                formatValue={formatCurrency}
                icon={Clock}
                gradient="orange"
                subtitle="At risk if a cheque bounces"
                href="/admin/cheque-flow"
              />
            </Rise>
          </div>
        )
      )}

      {summary?.supplierPayables !== undefined && summary.supplierReceivables !== undefined && (
        <dl className="grid gap-3 rounded-xl border border-border bg-card p-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Supplier payables</dt>
            <dd className="font-semibold tabular-nums">{formatCurrency(summary.supplierPayables)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Supplier receivables</dt>
            <dd className="font-semibold tabular-nums">{formatCurrency(summary.supplierReceivables)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Customer wallets</dt>
            <dd className="font-semibold tabular-nums">{formatCurrency(customerWallets)}</dd>
          </div>
        </dl>
      )}

      {/* Breakdown */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <button
          type="button"
          onClick={() => setBreakdownOpen((open) => !open)}
          aria-expanded={breakdownOpen}
          aria-controls="payable-flow-breakdown"
          className="flex w-full items-center justify-between gap-3 p-3 text-left transition-colors hover:bg-muted/35 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-4"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <HandCoins aria-hidden="true" className="size-4" />
            </span>
            <div>
              <p className="text-[15px] font-semibold tracking-tight">Payable Flow Breakdown</p>
              <p className="mt-0.5 text-xs text-muted-foreground">What changes the amount you owe suppliers</p>
            </div>
          </div>
          <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground">
            <ChevronDown aria-hidden="true" className={cn('size-4 motion-safe:transition-transform', breakdownOpen && 'rotate-180')} />
          </span>
        </button>

        <div id="payable-flow-breakdown" hidden={!breakdownOpen}>
          {breakdownOpen && (summaryLoading || summary) && !summaryError && (
            <div className="grid gap-2.5 border-t border-border bg-muted/25 p-3 sm:grid-cols-2 sm:px-4 xl:grid-cols-3">
              {summaryLoading ? (
                Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-lg" />)
              ) : summary && (
                <>
                  <FlowTile
                    label="Purchases"
                    value={formatCurrency(summary.totalPurchases)}
                    icon={Package}
                    tone="default"
                    direction="adds"
                    footnote="Goods bought on credit"
                    href="/admin/purchases?tab=purchases"
                  />
                  <FlowTile
                    label="Settlements Paid"
                    value={`-${formatCurrency(summary.totalSettled)}`}
                    icon={HandCoins}
                    tone="success"
                    direction="reduces"
                    footnote="Cash, bank & cheque settlements"
                    href="/admin/credits"
                  />
                  <FlowTile
                    label="Purchase Returns"
                    value={`-${formatCurrency(summary.totalReturns)}`}
                    icon={Undo2}
                    tone="warning"
                    direction="reduces"
                    footnote="Goods sent back to suppliers"
                    href="/admin/purchases?tab=returns"
                  />
                  {!!summary.totalReplacements && (
                    <FlowTile
                      label="Replacements"
                      value={`+${formatCurrency(summary.totalReplacements)}`}
                      icon={PackageCheck}
                      tone="default"
                      direction="adds"
                      footnote="Goods received in place of returns"
                      href="/admin/purchases?tab=returns"
                    />
                  )}
                  {!!summary.totalRefundsReceived && (
                    <FlowTile
                      label="Refunds Received"
                      value={`+${formatCurrency(summary.totalRefundsReceived)}`}
                      icon={Banknote}
                      tone="purple"
                      direction="adds"
                      footnote="Cash suppliers paid back to us"
                      href="/admin/refunds?party=SUPPLIER"
                    />
                  )}
                  <FlowTile
                    label="Transport Charges"
                    value={`-${formatCurrency(summary.totalTransportCharges)}`}
                    icon={Truck}
                    tone="info"
                    direction="reduces"
                    footnote="Shipping costs deducted from what you owe"
                    href="/admin/purchases?tab=purchases"
                  />
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* History */}
      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="History"
          description="Every entry behind your current balance"
          meta={<CreditHistoryInfo />}
          isFetching={historyFetching && !historyLoading}
          className="pb-3"
          actions={
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportCsv}
                disabled={!canExport}
              >
                {isExportingCsv ? <Loader2 className="animate-spin" /> : <Download />}
                CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportPdf}
                disabled={!canExport || !summary}
              >
                {isExportingPdf ? <Loader2 className="animate-spin" /> : <FileDown />}
                PDF
              </Button>
            </>
          }
        />

        {exportError && (
          <div className="px-4 pb-3 sm:px-5">
            <p className="rounded-lg border border-warning/25 bg-warning/10 px-3 py-2 text-xs font-medium text-warning-foreground dark:text-warning">
              {exportError}
            </p>
          </div>
        )}

        <FilterBar>
          <div className="relative flex-1 sm:min-w-[12rem]">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search description, supplier, customer, invoice..."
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
              {(Object.keys(TYPE_META) as CreditBalanceEntryType[]).map((type) => (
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

        <div>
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
                icon={HandCoins}
                title="No history yet"
                description="Purchases, returns, settlements and wallet movements will appear here"
              />
            )
          ) : (
            <>
              <div className={cn('hidden lg:block', historyFetching && 'opacity-60 transition-opacity')}>
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-28">Date</TableHead>
                      <TableHead className="w-44">Type</TableHead>
                      <TableHead>Description</TableHead>
                      <TableHead className="w-40 text-right">Previous Balance</TableHead>
                      <TableHead className="w-36 text-right">Amount</TableHead>
                      <TableHead className="w-36 text-right">Balance After</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.map((row) => {
                      const meta = TYPE_META[row.type];
                      const Icon = meta.icon;
                      const faceAmount = Number(row.faceAmount);
                      const statusMeta = row.status ? STATUS_META[row.status] : null;
                      return (
                        <TableRow key={row.id}>
                          <TableCell className="py-3.5 text-muted-foreground tabular-nums">
                            {formatDate(row.date)}
                          </TableCell>
                          <TableCell className="whitespace-normal py-3.5">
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
                                {statusMeta && (
                                  <Badge variant={statusMeta.variant} className="w-fit">
                                    {statusMeta.label}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-normal break-words py-3.5">
                            <HistoryDescription text={row.description} />
                            {row.mode && <p className="text-xs text-muted-foreground">{row.mode.replace('_', ' ')}</p>}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words py-3.5 text-right tabular-nums text-muted-foreground">
                            {formatCurrency(row.balanceBefore)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              'whitespace-normal break-words py-3.5 text-right font-medium tabular-nums',
                              faceAmount > 0
                                ? 'text-success'
                                : faceAmount < 0
                                  ? 'text-destructive'
                                  : 'text-muted-foreground',
                            )}
                          >
                            {faceAmount >= 0 ? '+' : ''}
                            {formatCurrency(faceAmount)}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words py-3.5 text-right">
                            <span className="inline-flex rounded-md bg-muted px-2 py-1 text-sm font-semibold text-foreground">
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
                  const meta = TYPE_META[row.type];
                  const Icon = meta.icon;
                  const faceAmount = Number(row.faceAmount);
                  const statusMeta = row.status ? STATUS_META[row.status] : null;
                  return (
                    <div key={row.id} className="rounded-xl border border-border bg-card p-4 shadow-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg', meta.box)}>
                            <Icon className="size-4" />
                          </div>
                          <span className="text-sm font-medium text-foreground">{meta.label}</span>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 break-words font-medium tabular-nums',
                            faceAmount > 0
                              ? 'text-success'
                              : faceAmount < 0
                                ? 'text-destructive'
                                : 'text-muted-foreground',
                          )}
                        >
                          {faceAmount >= 0 ? '+' : ''}
                          {formatCurrency(faceAmount)}
                        </span>
                      </div>
                      {statusMeta && (
                        <Badge variant={statusMeta.variant} className="mt-2 w-fit">
                          {statusMeta.label}
                        </Badge>
                      )}
                      <div className="mt-2">
                        <HistoryDescription text={row.description} className="break-words text-sm font-medium" />
                      </div>
                      {row.mode && <p className="text-xs text-muted-foreground">{row.mode.replace('_', ' ')}</p>}
                      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
                        <span>{formatDate(row.date)}</span>
                        <span className="flex items-center gap-1.5 tabular-nums">
                          {formatCurrency(row.balanceBefore)}
                          <ArrowRight className="size-3" />
                          <span className="rounded-md bg-muted px-1.5 py-0.5 font-semibold text-foreground">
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
      </section>
    </div>
  );
}
