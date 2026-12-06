'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Calendar,
  Download,
  ExternalLink,
  FileDown,
  Info,
  LineChart,
  PiggyBank,
  Receipt,
  Search,
  ShoppingBag,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { HeroKpiCard } from '@/components/admin/dashboard/hero-kpi-card';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { FilterBar } from '@/components/filter-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { MiniStatCard } from '@/components/admin/dashboard/mini-stat-card';
import { TableSkeleton } from '@/components/loading-state';
import { useAllCustomer } from '@/hooks/use-dealers';
import { useSalesAnalysis, useSalesAnalysisSummary } from '@/hooks/use-sales-analysis';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { api } from '@/lib/api/endpoints';
import { fetchAllPages, PaginationConsistencyError } from '@/lib/api/fetch-all-pages';
import { downloadCsv } from '@/lib/csv';
import { downloadSalesAnalysisPdf } from '@/lib/sales-analysis-pdf';
import { businessToday, cn, formatCurrency, formatDate } from '@/lib/utils';
import type { SalesAnalysisRow } from '@/lib/api/types';

const SUMMARY_LAYOUT = '-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3';
const SUMMARY_CARD = 'min-w-0 w-[calc(100vw-2rem)] shrink-0 snap-center sm:w-auto';
const SUMMARY_METRICS = 'contents sm:grid sm:min-w-0 sm:grid-cols-2 sm:gap-3 lg:col-span-2';

const EXPORT_LIMIT = 10_000;

function downloadSalesAnalysisCsv(filename: string, rows: SalesAnalysisRow[]) {
  const header = ['Order #', 'Invoice #', 'Customer', 'Completed on', 'Sales', 'Cost of goods', 'Gross profit'];
  downloadCsv(
    filename,
    header,
    rows.map((row) => [
      row.orderNumber,
      row.invoiceNumber ?? '-',
      row.dealerName,
      row.date ? formatDate(row.date) : '-',
      row.sellingPrice,
      row.buyingPrice,
      row.profit,
    ]),
  );
}

export default function SalesAnalysisPage() {
  return (
    <Suspense fallback={<Skeleton className="h-36 rounded-xl" />}>
      <SalesAnalysisContent />
    </Suspense>
  );
}

function SalesAnalysisContent() {
  const searchParams = useSearchParams();
  const dateFrom = searchParams.get('dateFrom') ?? '';
  const dateTo = searchParams.get('dateTo') ?? '';
  const dealerId = searchParams.get('dealerId') || 'all';
  const search = searchParams.get('search') ?? '';
  const requestedPage = Number(searchParams.get('page') ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const searchInput = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const searchTerm = search.trim();
  const debouncedSearch = useDebouncedValue(searchTerm);
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  const { data: dealers } = useAllCustomer();

  const filters = {
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
    dealerId: dealerId === 'all' ? undefined : dealerId,
    search: debouncedSearch || undefined,
  };
  const filtersActive = !!dateFrom || !!dateTo || dealerId !== 'all' || !!searchTerm;

  // Keep typing immediate while reflecting a restored URL or a cleared search.
  useEffect(() => {
    const currentSearch = new URLSearchParams(window.location.search).get('search') ?? '';
    if (searchInput.current && searchInput.current.value !== currentSearch) {
      searchInput.current.value = currentSearch;
    }
  }, [search]);

  function replaceReportParams(updates: Record<string, string>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
    setExportError(null);
  }

  function clearFilters() {
    if (searchInput.current) searchInput.current.value = '';
    replaceReportParams({ dateFrom: '', dateTo: '', dealerId: '', search: '', page: '' });
  }

  const {
    data: summary,
    isLoading: summaryLoading,
    isFetching: summaryFetching,
    isError: summaryError,
    error: summaryErrorObj,
    refetch: refetchSummary,
  } = useSalesAnalysisSummary(filters, !invalidRange);

  const {
    data: rows,
    isLoading: rowsLoading,
    isFetching: rowsFetching,
    isError: rowsError,
    error: rowsErrorObj,
    refetch: refetchRows,
  } = useSalesAnalysis({ ...filters, page, limit: 20 }, !invalidRange);

  const filtersUpdating = searchTerm !== debouncedSearch;
  const canExport = Boolean(rows?.data.length && !rowsError && !rowsFetching && !filtersUpdating && !invalidRange && !exporting);

  async function handleExport(kind: 'csv' | 'pdf') {
    if (!canExport) return;
    setExportError(null);
    setExporting(kind);
    try {
      const allRows = await fetchAllPages(
        (page, limit) => api.salesAnalysis.list({ ...filters, page, limit }),
        { maxRows: EXPORT_LIMIT, rowKey: (row) => row.orderId },
      );
      const filename = `sales-analysis-${businessToday()}`;
      if (kind === 'csv') {
        downloadSalesAnalysisCsv(`${filename}.csv`, allRows);
      } else {
        const reportSummary = await api.salesAnalysis.summary(filters);
        if (reportSummary.orderCount !== allRows.length) {
          throw new PaginationConsistencyError('Sales changed during the download. Try again.');
        }
        const dealerName = dealers?.data.find((dealer) => dealer.id === filters.dealerId)?.businessName;
        const filterLabel = [
          filters.dateFrom || filters.dateTo ? `${filters.dateFrom ?? 'Start'} to ${filters.dateTo ?? 'Today'}` : 'All dates',
          filters.dealerId ? dealerName ?? 'Selected customer' : 'All customers',
          filters.search ? `Search: ${filters.search}` : '',
        ].filter(Boolean).join(' | ');
        await downloadSalesAnalysisPdf(`${filename}.pdf`, allRows, reportSummary, filterLabel);
      }
    } catch (error) {
      setExportError(error instanceof PaginationConsistencyError ? error.message : 'Could not download the report. Try again.');
    } finally {
      setExporting(null);
    }
  }

  const expensesExcluded = summary?.expensesIncluded === false;
  const displayedProfit = expensesExcluded ? summary?.totalProfit : summary?.netProfit;

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader
        title="Sales Analysis"
        description="Track revenue, costs, and profit from completed orders."
        backHref="/admin/dashboard"
        backLabel="Back to Dashboard"
        meta={<SalesAnalysisInfo />}
      />

      <section aria-label="Sales filters" className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader title="Report filters" />
        <FilterBar className="border-b-0 sm:items-end">
          <label className="block min-w-0 flex-1 text-xs font-medium sm:min-w-48">
            Search
            <span className="relative mt-1 block">
              <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                aria-label="Search by order number or customer"
                placeholder="Order number or customer"
                ref={searchInput}
                defaultValue={search}
                onChange={(event) => replaceReportParams({ search: event.target.value, page: '' })}
                className="pl-9 max-sm:h-11"
              />
            </span>
          </label>

          <div>
            <label htmlFor="sales-analysis-customer" className="mb-1 block text-xs font-medium">Customer</label>
            <Select
              value={dealerId}
              onValueChange={(value) => replaceReportParams({ dealerId: value === 'all' ? '' : value, page: '' })}
            >
              <SelectTrigger id="sales-analysis-customer" className="w-full max-sm:min-h-11 sm:w-48">
                <SelectValue placeholder="All customers" />
              </SelectTrigger>
              <SelectContent searchable searchPlaceholder="Search customers…">
                <SelectItem value="all">All customers</SelectItem>
                {dealers?.data.map((dealer) => (
                  <SelectItem key={dealer.id} value={dealer.id}>
                    {dealer.businessName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:w-72">
            <label className="block min-w-0 text-xs font-medium">
              From date
              <Input
                type="date"
                aria-label="From date"
                value={dateFrom}
                onChange={(event) => replaceReportParams({ dateFrom: event.target.value, page: '' })}
                className="mt-1 min-w-0 w-full max-sm:h-11"
              />
            </label>
            <label className="block min-w-0 text-xs font-medium">
              To date
              <Input
                type="date"
                aria-label="To date"
                value={dateTo}
                onChange={(event) => replaceReportParams({ dateTo: event.target.value, page: '' })}
                className="mt-1 min-w-0 w-full max-sm:h-11"
              />
            </label>
          </div>

          {filtersActive && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="size-3.5" />
              Clear filters
            </Button>
          )}
        </FilterBar>

        {invalidRange && (
          <p role="alert" className="px-4 py-3 text-sm text-destructive">Choose an end date on or after the start date.</p>
        )}
      </section>

      {!invalidRange && (summaryLoading ? (
        <div className={SUMMARY_LAYOUT} aria-busy="true">
          <Skeleton className={cn(SUMMARY_CARD, 'h-36 rounded-xl lg:h-full')} />
          <div className={SUMMARY_METRICS}>
            {Array.from({ length: 4 }, (_, index) => (
              <Skeleton key={index} className={cn(SUMMARY_CARD, 'h-36 rounded-xl sm:h-24')} />
            ))}
          </div>
        </div>
      ) : summaryError ? (
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <QueryErrorState error={summaryErrorObj} onRetry={() => refetchSummary()} />
        </div>
      ) : summary && (
        <section aria-label="Profit summary" aria-busy={summaryFetching || filtersUpdating} className={cn(
          'min-w-0 space-y-2',
          (summaryFetching || filtersUpdating) && 'opacity-60 transition-opacity',
        )}>
          <div className={SUMMARY_LAYOUT}>
            <div className={SUMMARY_CARD}>
              <HeroKpiCard
                label={expensesExcluded ? 'Gross profit' : 'Net profit'}
                value={Number(displayedProfit ?? 0)}
                formatValue={formatCurrency}
                icon={PiggyBank}
                gradient={Number(displayedProfit) < 0 ? 'red' : 'green'}
                featured={Number(displayedProfit) >= 0}
                subtitle={expensesExcluded ? 'Before operating expenses' : 'After operating expenses'}
              />
            </div>
            <div className={SUMMARY_METRICS}>
              <div className={SUMMARY_CARD}>
                <MiniStatCard label="Sales revenue" value={formatCurrency(summary.totalSales)} icon={ShoppingBag} tone="primary" />
              </div>
              <div className={SUMMARY_CARD}>
                <MiniStatCard label="Cost of goods" value={formatCurrency(summary.totalBuying)} icon={TrendingDown} tone="purple" />
              </div>
              <div className={SUMMARY_CARD}>
                <MiniStatCard
                  label={expensesExcluded ? 'Completed orders' : 'Gross profit'}
                  value={expensesExcluded ? summary.orderCount.toLocaleString() : formatCurrency(summary.totalProfit)}
                  icon={TrendingUp}
                  tone={expensesExcluded || Number(summary.totalProfit) >= 0 ? 'success' : 'destructive'}
                />
              </div>
              <div className={SUMMARY_CARD}>
                <MiniStatCard
                  label="Operating expenses"
                  value={expensesExcluded ? 'Excluded' : formatCurrency(summary.totalExpenses)}
                  icon={Receipt}
                  tone="warning"
                />
              </div>
            </div>
          </div>
          {expensesExcluded && (
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <Info aria-hidden="true" className="size-4 shrink-0" />
              Operating expenses apply to the whole business. Customer and search filters show gross profit.
            </p>
          )}
        </section>
      ))}

      {!invalidRange && (
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <SectionHeader
            title="Sales history"
            description="Completed orders and their gross profit."
            isFetching={(rowsFetching || filtersUpdating) && !rowsLoading}
            className="pb-3"
            actions={
              <>
                <Button variant="outline" size="sm" onClick={() => handleExport('csv')} disabled={!canExport} loading={exporting === 'csv'}>
                  {exporting !== 'csv' && <Download />} CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => handleExport('pdf')} disabled={!canExport} loading={exporting === 'pdf'}>
                  {exporting !== 'pdf' && <FileDown />} PDF
                </Button>
              </>
            }
          />
          {exportError && <p role="alert" className="mx-4 mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{exportError}</p>}


          {rowsLoading ? (
            <TableSkeleton rows={6} />
          ) : rowsError ? (
            <QueryErrorState error={rowsErrorObj} onRetry={() => refetchRows()} />
          ) : !rows || rows.data.length === 0 ? (
            filtersActive ? (
              <EmptyState
                icon={Search}
                title="No matching sales records"
                description="Try a different search, customer, or date range."
                action={
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={LineChart}
                title="No completed orders yet"
                description="Completed orders will appear here."
              />
            )
          ) : (
            <>
              {/* Desktop table */}
              <div className={cn('hidden lg:block', rowsFetching && 'opacity-60 transition-opacity')}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order #</TableHead>
                      <TableHead>Invoice #</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Sales</TableHead>
                      <TableHead className="text-right">Cost of goods</TableHead>
                      <TableHead className="text-right">Gross Profit</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.data.map((row) => {
                      const isProfitPositive = Number(row.profit) >= 0;
                      return (
                        <TableRow key={row.orderId}>
                          <TableCell>
                            <Link
                              href={`/admin/orders/${row.orderId}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {row.orderNumber}
                            </Link>
                          </TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">
                            <InvoiceLink row={row} />
                          </TableCell>
                          <TableCell className="max-w-72 whitespace-normal font-medium [overflow-wrap:anywhere]">
                            <CustomerLink row={row} />
                          </TableCell>
                          <TableCell className="text-muted-foreground">{row.date ? formatDate(row.date) : '-'}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums">
                            {formatCurrency(row.sellingPrice)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {formatCurrency(row.buyingPrice)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              'text-right font-semibold tabular-nums',
                              isProfitPositive ? 'text-success' : 'text-destructive',
                            )}
                          >
                            {formatCurrency(row.profit)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile cards */}
              <div className={cn('space-y-3 p-4 lg:hidden', rowsFetching && 'opacity-60 transition-opacity')}>
                {rows.data.map((row) => {
                  const isProfitPositive = Number(row.profit) >= 0;
                  return (
                    <div key={row.orderId} className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3.5 [overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/admin/orders/${row.orderId}`}
                          className="text-sm font-medium text-primary hover:underline"
                        >
                          {row.orderNumber}
                        </Link>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Calendar className="size-3" />
                          {row.date ? formatDate(row.date) : '-'}
                        </span>
                      </div>

                      <div>
                        <p className="text-sm font-medium">
                          <CustomerLink row={row} />
                        </p>
                        {row.invoiceNumber && (
                          <div className="mt-1 font-mono text-xs">
                            <InvoiceLink row={row} />
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">Sales</p>
                          <p className="font-medium tabular-nums">{formatCurrency(row.sellingPrice)}</p>
                        </div>
                        <div className="min-w-0 text-right">
                          <p className="text-xs text-muted-foreground">Cost of goods</p>
                          <p className="tabular-nums text-muted-foreground">{formatCurrency(row.buyingPrice)}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-border pt-2.5">
                        <span className="text-xs text-muted-foreground">Gross profit</span>
                        <span
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            isProfitPositive ? 'text-success' : 'text-destructive',
                          )}
                        >
                          {formatCurrency(row.profit)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                meta={rows.meta}
                onPageChange={(nextPage) => replaceReportParams({ page: nextPage > 1 ? String(nextPage) : '' })}
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}

function CustomerLink({ row }: { row: SalesAnalysisRow }) {
  return (
    <Link href={`/admin/dealers/${row.dealerId}`} className="text-primary hover:underline">
      {row.dealerName}
    </Link>
  );
}

function InvoiceLink({ row }: { row: SalesAnalysisRow }) {
  if (!row.invoiceNumber || !row.invoiceId) return row.invoiceNumber || '-';

  return (
    <Link
      href={`/admin/invoices/${row.invoiceId}?view=invoice`}
      target="_blank"
      rel="noopener"
      prefetch={false}
      aria-label={`Open invoice ${row.invoiceNumber} in a new tab`}
      className="inline-flex items-center gap-1.5 text-primary hover:underline"
    >
      {row.invoiceNumber}
      <ExternalLink aria-hidden="true" className="size-3 shrink-0" />
    </Link>
  );
}

function SalesAnalysisInfo() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-7 rounded-full text-muted-foreground" aria-label="How sales profit is calculated">
          <Info aria-hidden="true" className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent collisionPadding={16} className="max-w-[calc(100vw-2rem)]">
        <p className="font-semibold">How sales profit is calculated</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
          <li>Sales and costs account for returned items.</li>
          <li>Gross profit is sales revenue minus the cost of goods.</li>
          <li>Net profit also subtracts operating expenses for the selected dates.</li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}
