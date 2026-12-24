'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  Download,
  FileText,
  History,
  MinusCircle,
  PieChart,
  Receipt,
  Search,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { TableSkeleton } from '@/components/loading-state';
import { Rise } from '@/components/admin/dashboard/rise';
import {
  ChoiceChips,
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  SearchField,
} from '@/components/filters/list-filters';
import { ShareSplit, accentFor, initials, type Accent } from '@/components/admin/investor-accents';
import { InvestorStatementDialog } from '@/components/admin/investor-statement-dialog';
import { useEquityHistory, useEquitySummary } from '@/hooks/use-equity';
import { useAllInvestors } from '@/hooks/use-investors';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api } from '@/lib/api/endpoints';
import { fetchAllPages } from '@/lib/api/fetch-all-pages';
import { downloadCsv } from '@/lib/csv';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { EquityEntry, EquityHistoryEntry, EquitySummary, Investor } from '@/lib/api/types';

type HistoryType = 'INVESTMENT' | 'WITHDRAWAL' | 'EXPENSE';

const TYPE_META: Record<
  HistoryType,
  { label: string; icon: typeof ArrowDownCircle; amount: string; badge: BadgeProps['variant']; dot: string }
> = {
  INVESTMENT: { label: 'Money in', icon: ArrowDownCircle, amount: 'text-success', badge: 'success', dot: 'bg-success' },
  WITHDRAWAL: {
    label: 'Money out',
    icon: ArrowUpCircle,
    amount: 'text-destructive',
    badge: 'destructive',
    dot: 'bg-destructive',
  },
  EXPENSE: {
    label: 'Expense',
    icon: MinusCircle,
    amount: 'text-warning-foreground dark:text-warning',
    badge: 'warning',
    dot: 'bg-warning',
  },
};

const abs = (value: string | number) => Math.abs(Number(value));

function downloadHistoryCsv(filename: string, rows: EquityHistoryEntry[]) {
  downloadCsv(
    filename,
    ['Date', 'Type', 'Description', 'Investor', 'Amount'],
    rows.map((row) => [
      formatDate(row.date),
      TYPE_META[row.type].label,
      row.description,
      row.investorName ?? 'All investors',
      row.amount,
    ]),
  );
}

export default function EquityPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Equity />
    </Suspense>
  );
}

/** History filters live in the URL, so a link can open one investor's history. */
function Equity() {
  const params = useSearchParams();
  const search = params.get('q') ?? '';
  const rawType = params.get('type');
  const type: HistoryType | 'all' =
    rawType === 'INVESTMENT' || rawType === 'WITHDRAWAL' || rawType === 'EXPENSE' ? rawType : 'all';
  const investorFilter = params.get('investor') ?? 'all';
  const dateFrom = params.get('from') ?? '';
  const dateTo = params.get('to') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  function setFilters(updates: {
    q?: string;
    type?: HistoryType | 'all';
    investor?: string;
    from?: string;
    to?: string;
    page?: number;
  }) {
    const url = new URL(window.location.href);
    for (const key of ['q', 'type', 'investor', 'from', 'to'] as const) {
      if (!(key in updates)) continue;
      const value = updates[key];
      if (value && value !== 'all') url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (updates.page && updates.page > 1) url.searchParams.set('page', String(updates.page));
    else url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }
  const clearAll = () => setFilters({ q: '', type: 'all', investor: 'all', from: '', to: '' });

  const { data: equity, isLoading, isError, error, refetch } = useEquitySummary();
  const { data: investorList } = useAllInvestors();
  const order = investorList?.data ?? equity?.entries.map((e) => ({ id: e.investorId })) ?? [];
  const [statementInvestor, setStatementInvestor] = useState<Investor | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const debouncedSearch = useDebouncedValue(search);
  const historyFilters = {
    search: debouncedSearch || undefined,
    type: type === 'all' ? undefined : type,
    investorId: investorFilter === 'all' ? undefined : investorFilter,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  };
  const history = useEquityHistory({ page, limit: 20, ...historyFilters });
  const rows = history.data?.data ?? [];
  const summary = history.data?.summary;
  const activeFilters =
    Number(!!search) + Number(type !== 'all') + Number(investorFilter !== 'all') + Number(!!(dateFrom || dateTo));
  const picked = equity?.entries.find((e) => e.investorId === investorFilter);

  function showHistoryOf(investorId: string) {
    setFilters({ investor: investorId, page: 1 });
    document.getElementById('equity-history')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function openStatement(entry: EquityEntry) {
    const investor = investorList?.data.find((i) => i.id === entry.investorId);
    setStatementInvestor(
      investor ?? {
        id: entry.investorId,
        name: entry.investorName,
        phone: null,
        email: null,
        profitSharePercentage: entry.profitSharePercentage,
        createdAt: '',
      },
    );
  }

  async function handleExport() {
    setIsExporting(true);
    try {
      const all = await fetchAllPages((p, limit) => api.equity.history({ ...historyFilters, page: p, limit }));
      downloadHistoryCsv(`equity-history-${new Date().toISOString().slice(0, 10)}.csv`, all);
    } finally {
      setIsExporting(false);
    }
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      {isLoading ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : isError ? (
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <QueryErrorState error={error} onRetry={() => refetch()} />
        </div>
      ) : (
        equity && <EquityHero equity={equity} onExport={handleExport} exporting={isExporting} />
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold tracking-tight">Each investor</h2>
            <p className="text-sm text-muted-foreground">What each one owns today, from their capital and share</p>
          </div>
        </div>
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-72 rounded-2xl" />
            ))}
          </div>
        ) : !equity || equity.entries.length === 0 ? (
          <div className="rounded-xl border border-border bg-card shadow-xs">
            <EmptyState
              icon={PieChart}
              title="No investors yet"
              description="Add investors on the Investments page"
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/investments">Open investments</Link>
                </Button>
              }
            />
          </div>
        ) : (
          <>
            <ShareSplit
              investors={equity.entries.map((e) => ({
                id: e.investorId,
                name: e.investorName,
                profitSharePercentage: e.profitSharePercentage,
              }))}
            />
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {equity.entries.map((entry, index) => (
                <Rise key={entry.investorId} step={index + 1}>
                  <EquityCard
                    entry={entry}
                    accent={accentFor(entry.investorId, order)}
                    positiveTotal={equity.entries.reduce((sum, e) => sum + Math.max(0, Number(e.equity)), 0)}
                    onHistory={() => showHistoryOf(entry.investorId)}
                    onStatement={() => openStatement(entry)}
                    active={investorFilter === entry.investorId}
                  />
                </Rise>
              ))}
            </div>
          </>
        )}
      </section>

      <div
        id="equity-history"
        className="scroll-mt-20 overflow-hidden rounded-xl border border-border bg-card shadow-xs"
      >
        <SectionHeader
          title={picked ? `${picked.investorName}, history` : 'Equity history'}
          description={
            picked
              ? `Their money in and out, and their ${Number(picked.profitSharePercentage)}% of every expense`
              : 'Every money in, money out and expense that changed the equity'
          }
          isFetching={history.isFetching && !history.isLoading}
          className="pb-3"
          actions={<ClearFiltersButton count={activeFilters} onClear={clearAll} />}
        />

        <div className="space-y-3 border-t border-border px-4 py-3 sm:px-5">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <SearchField
              value={search}
              onChange={(q) => setFilters({ q, page: 1 })}
              placeholder="What it was for or investor"
              label="Search history"
              className="lg:max-w-xs"
            />
            <DateRangeField from={dateFrom} to={dateTo} onChange={(from, to) => setFilters({ from, to, page: 1 })} />
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <DateChips from={dateFrom} to={dateTo} onChange={(from, to) => setFilters({ from, to, page: 1 })} />
            <ChoiceChips
              label="Show"
              value={type}
              onChange={(value) => setFilters({ type: value, page: 1 })}
              options={[
                { value: 'all', label: 'All' },
                { value: 'INVESTMENT', label: 'Money in', dot: TYPE_META.INVESTMENT.dot },
                { value: 'WITHDRAWAL', label: 'Money out', dot: TYPE_META.WITHDRAWAL.dot },
                { value: 'EXPENSE', label: 'Expenses', dot: TYPE_META.EXPENSE.dot },
              ]}
            />
          </div>
          {(equity?.entries.length ?? 0) > 1 &&
            ((equity?.entries.length ?? 0) <= 5 ? (
              <ChoiceChips
                label="Investor"
                value={investorFilter}
                onChange={(value) => setFilters({ investor: value, page: 1 })}
                options={[
                  { value: 'all', label: 'All' },
                  ...(equity?.entries ?? []).map((e) => ({
                    value: e.investorId,
                    label: e.investorName,
                    dot: accentFor(e.investorId, order).bar,
                  })),
                ]}
              />
            ) : (
              <Select value={investorFilter} onValueChange={(value) => setFilters({ investor: value, page: 1 })}>
                <SelectTrigger className="sm:w-56" aria-label="Investor">
                  <SelectValue placeholder="All investors" />
                </SelectTrigger>
                <SelectContent searchable searchPlaceholder="Find an investor">
                  <SelectItem value="all">All investors</SelectItem>
                  {(equity?.entries ?? []).map((e) => (
                    <SelectItem key={e.investorId} value={e.investorId}>
                      {e.investorName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ))}
        </div>

        {summary && (
          <div className="border-t border-border bg-muted/30 px-4 py-3 sm:px-5">
            <CountTiles
              className="grid-cols-1 sm:grid-cols-3"
              tiles={[
                {
                  key: 'in',
                  label: 'Money in',
                  note: `${summary.moneyIn.count} ${summary.moneyIn.count === 1 ? 'entry' : 'entries'}`,
                  value: summary.moneyIn.count,
                  display: formatCurrency(summary.moneyIn.amount),
                  icon: ArrowDownCircle,
                  tone: 'success',
                  active: type === 'INVESTMENT',
                  onClick: () => setFilters({ type: type === 'INVESTMENT' ? 'all' : 'INVESTMENT', page: 1 }),
                },
                {
                  key: 'out',
                  label: 'Money out',
                  note: `${summary.moneyOut.count} ${summary.moneyOut.count === 1 ? 'entry' : 'entries'}`,
                  value: summary.moneyOut.count,
                  display: formatCurrency(summary.moneyOut.amount),
                  icon: ArrowUpCircle,
                  tone: 'destructive',
                  active: type === 'WITHDRAWAL',
                  onClick: () => setFilters({ type: type === 'WITHDRAWAL' ? 'all' : 'WITHDRAWAL', page: 1 }),
                },
                {
                  key: 'exp',
                  label: summary.investorShare ? `Their expense share` : 'Expenses',
                  note: `${summary.expenses.count} ${summary.expenses.count === 1 ? 'expense' : 'expenses'}`,
                  value: summary.expenses.count,
                  display: formatCurrency(summary.expenses.amount),
                  icon: Receipt,
                  tone: 'warning',
                  active: type === 'EXPENSE',
                  onClick: () => setFilters({ type: type === 'EXPENSE' ? 'all' : 'EXPENSE', page: 1 }),
                },
              ]}
            />
          </div>
        )}

        {history.isLoading ? (
          <TableSkeleton rows={6} />
        ) : history.isError ? (
          <QueryErrorState error={history.error} onRetry={() => history.refetch()} />
        ) : rows.length === 0 ? (
          activeFilters > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching entries"
              description="Try other filters"
              action={
                <Button variant="outline" size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={History}
              title="No history yet"
              description="Money in, money out and expenses show here"
            />
          )
        ) : (
          <>
            <div className={cn('hidden border-t border-border md:block', history.isFetching && 'opacity-60')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-32">Date</TableHead>
                    <TableHead className="w-32">Type</TableHead>
                    <TableHead>What it was for</TableHead>
                    <TableHead className="w-44">Investor</TableHead>
                    <TableHead className="w-40 text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={`${row.type}-${row.id}`}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(row.date)}</TableCell>
                      <TableCell>
                        <TypeBadge type={row.type} />
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <Description row={row} share={summary?.investorShare ?? null} />
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <InvestorName row={row} order={order} />
                      </TableCell>
                      <TableCell className={cn('text-right font-semibold tabular-nums', TYPE_META[row.type].amount)}>
                        {formatCurrency(abs(row.amount))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 md:hidden', history.isFetching && 'opacity-60')}>
              {rows.map((row) => (
                <li key={`${row.type}-${row.id}`} className="rounded-xl border border-border bg-card p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <Description row={row} share={summary?.investorShare ?? null} />
                    </div>
                    <span className={cn('shrink-0 font-semibold tabular-nums', TYPE_META[row.type].amount)}>
                      {formatCurrency(abs(row.amount))}
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-2">
                      <TypeBadge type={row.type} />
                      {formatDate(row.date)}
                    </span>
                    <InvestorName row={row} order={order} />
                  </div>
                </li>
              ))}
            </ul>

            <PaginationBar meta={history.data?.meta} onPageChange={(p) => setFilters({ page: p })} />
          </>
        )}
      </div>

      <InvestorStatementDialog
        open={!!statementInvestor}
        onOpenChange={(open) => !open && setStatementInvestor(null)}
        investor={statementInvestor}
      />
    </div>
  );
}

/** Navy summary: total equity and how it is made up, step by step. */
function EquityHero({
  equity,
  onExport,
  exporting,
}: {
  equity: EquitySummary;
  onExport: () => void;
  exporting: boolean;
}) {
  const t = equity.totals;
  const given = Number(t.percentageTotal);
  const free = Math.max(0, 100 - given);
  const negative = Number(t.totalEquity) < 0;
  return (
    <Rise
      step={0}
      className="relative isolate rounded-2xl border border-white/10 bg-brand-navy p-4 text-white shadow-lg shadow-brand-navy/20 sm:p-6"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-2xl bg-[radial-gradient(ellipse_at_top_right,#2357e6_0%,transparent_70%)] opacity-35"
      />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20 sm:size-12"
          >
            <PieChart className="size-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Equity</h1>
            <p className="mt-1 max-w-xl text-sm text-white/75">
              What the {equity.investorCount} {equity.investorCount === 1 ? 'investor owns' : 'investors own'}: the
              capital they put in, plus their share of the profit, less their share of the expenses
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onExport}
            loading={exporting}
            className="bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
          >
            {!exporting && <Download />}
            Export history
          </Button>
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
          >
            <Link href="/admin/investments">
              <Wallet />
              Investments
            </Link>
          </Button>
        </div>
      </div>

      <div className="mt-5 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:items-end">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-white/60">Total equity</p>
          <p
            className={cn(
              'mt-1 text-3xl font-bold tabular-nums tracking-tight sm:text-4xl [overflow-wrap:anywhere]',
              negative && 'text-red-300',
            )}
          >
            {formatCurrency(abs(t.totalEquity))}
          </p>
          {negative && <p className="mt-1 text-sm text-red-200">Below zero: costs and money out exceed the rest</p>}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <HeroPart
            icon={Wallet}
            label={Number(t.totalInvestment) < 0 ? 'Capital taken out' : 'Capital put in'}
            note={Number(t.totalInvestment) < 0 ? 'More money out than in' : 'Money in less money out'}
            value={t.totalInvestment}
            tone={Number(t.totalInvestment) < 0 ? 'text-red-300' : undefined}
          />
          <HeroPart
            icon={TrendingUp}
            label="Profit share added"
            note="From completed sales"
            value={t.totalProfit}
            tone="text-emerald-300"
            href="/admin/sales-analysis"
          />
          <HeroPart
            icon={Receipt}
            label="Expense share taken off"
            note="From the expenses"
            value={t.totalExpenses}
            tone="text-amber-300"
            href="/admin/expenses"
          />
        </div>
      </div>

      {free > 0 && (
        <p className="mt-4 rounded-xl bg-white/10 px-3 py-2 text-xs text-white/80 ring-1 ring-white/15">
          {free}% of the profit share is not given to anyone yet, so that part of the profit and of the expenses is left
          out of the total. Set the shares on the Investments page
        </p>
      )}
      {given > 100 && (
        <p className="mt-4 rounded-xl bg-red-500/20 px-3 py-2 text-xs text-red-100 ring-1 ring-red-300/30">
          The profit shares add up to {given}%, more than 100. Fix them on the Investments page
        </p>
      )}
    </Rise>
  );
}

function HeroPart({
  icon: Icon,
  label,
  note,
  value,
  tone,
  href,
}: {
  icon: typeof Wallet;
  label: string;
  note: string;
  value: string;
  tone?: string;
  href?: string;
}) {
  const body = (
    <>
      <span className="min-w-0">
        <span className="inline-flex items-center gap-1.5 text-xs text-white/70">
          <Icon aria-hidden="true" className="size-3.5 shrink-0" />
          {label}
        </span>
        <span className="block text-[11px] text-white/55 sm:hidden">{note}</span>
      </span>
      <span
        className={cn(
          'shrink-0 text-base font-semibold tabular-nums [overflow-wrap:anywhere] sm:mt-1 sm:block sm:text-lg',
          tone,
        )}
      >
        {formatCurrency(abs(value))}
      </span>
      <span className="hidden text-[11px] text-white/55 sm:block">{note}</span>
    </>
  );
  const cls =
    'flex items-center justify-between gap-3 rounded-xl bg-white/[0.07] px-3 py-2.5 ring-1 ring-white/10 sm:block sm:p-3';
  return href ? (
    <Link href={href} className={cn(cls, 'transition-colors hover:bg-white/[0.12]')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function EquityCard({
  entry,
  accent,
  positiveTotal,
  onHistory,
  onStatement,
  active,
}: {
  entry: EquityEntry;
  accent: Accent;
  /** Sum of the equities above zero, so the parts add up to 100. */
  positiveTotal: number;
  onHistory: () => void;
  onStatement: () => void;
  active: boolean;
}) {
  const equity = Number(entry.equity);
  const part = positiveTotal > 0 && equity > 0 ? Math.min(100, (equity / positiveTotal) * 100) : 0;
  return (
    <article
      className={cn(
        'flex h-full flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-shadow hover:shadow-md',
        active ? 'border-primary ring-2 ring-primary/30' : 'border-border',
      )}
    >
      <div className={cn('flex items-center gap-3 bg-gradient-to-r px-4 py-3 text-white', accent.band)}>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/20 text-sm font-bold ring-1 ring-white/30">
          {initials(entry.investorName)}
        </span>
        <p className="min-w-0 flex-1 truncate font-semibold">{entry.investorName}</p>
        <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold tabular-nums">
          {Number(entry.profitSharePercentage)}% share
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">Equity today</p>
          <p
            className={cn(
              'text-2xl font-bold tabular-nums tracking-tight [overflow-wrap:anywhere]',
              equity < 0 ? 'text-destructive' : 'text-foreground',
            )}
          >
            {formatCurrency(abs(equity))}
          </p>
          {equity < 0 ? (
            <p className="text-xs text-destructive">Below zero: took out more than their capital and share</p>
          ) : (
            <div className="mt-2">
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                <div className={cn('h-full rounded-full', accent.bar)} style={{ width: `${part}%` }} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                {part.toFixed(1)}% of what the investors own
              </p>
            </div>
          )}
        </div>

        <dl className="space-y-1.5 rounded-xl bg-muted/40 p-3 text-sm">
          {Number(entry.totalInvestment) < 0 ? (
            <Line label="Took out more than put in" value={entry.totalInvestment} tone="text-destructive" />
          ) : (
            <Line label="Capital put in" value={entry.totalInvestment} />
          )}
          <Line label="Profit share added" value={entry.profitShare} tone="text-success" />
          <Line
            label="Expense share taken off"
            value={entry.expenseShare}
            tone="text-warning-foreground dark:text-warning"
          />
        </dl>

        <div className="mt-auto grid grid-cols-2 gap-2">
          <Button variant="outline" size="sm" className={accent.soft} onClick={onHistory}>
            <History />
            History
          </Button>
          <Button variant="outline" size="sm" onClick={onStatement}>
            <FileText />
            Statement
          </Button>
        </div>
      </div>
    </article>
  );
}

function Line({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('shrink-0 font-medium tabular-nums', tone)}>{formatCurrency(abs(value))}</dd>
    </div>
  );
}

function TypeBadge({ type }: { type: HistoryType }) {
  const meta = TYPE_META[type];
  const Icon = meta.icon;
  return (
    <Badge variant={meta.badge}>
      <Icon className="shrink-0" />
      {meta.label}
    </Badge>
  );
}

function Description({ row, share }: { row: EquityHistoryEntry; share: string | null }) {
  return (
    <div className="min-w-0">
      <p className="font-medium text-foreground [overflow-wrap:anywhere]">{row.description}</p>
      {row.type === 'EXPENSE' && share && row.fullAmount && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Their {Number(share)}% of {formatCurrency(row.fullAmount)}
        </p>
      )}
    </div>
  );
}

function InvestorName({ row, order }: { row: EquityHistoryEntry; order: { id: string }[] }) {
  if (!row.investorId || !row.investorName) {
    return (
      <span className="inline-flex items-center gap-1.5 text-muted-foreground">
        <BarChart3 aria-hidden="true" className="size-3.5" />
        All, by share
      </span>
    );
  }
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className={cn('size-2 shrink-0 rounded-full', accentFor(row.investorId, order).bar)} />
      <span className="truncate">{row.investorName}</span>
    </span>
  );
}
