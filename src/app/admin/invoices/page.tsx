'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Calendar, CalendarRange, FileDown, Receipt, ScanBarcode, Search, Users, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import { PaymentStatusBadge } from '@/components/status-badge';
import { ChequeDepositNote } from '@/components/admin/cheque-deposit-note';
import { displayPaymentStatus, invoiceMoney } from '@/lib/invoice-money';
import { useInvoices } from '@/hooks/use-invoices';
import { api } from '@/lib/api/endpoints';
import { fetchAllPages, PaginationConsistencyError } from '@/lib/api/fetch-all-pages';
import { downloadInvoicesReportPdf } from '@/lib/invoices-report-pdf';
import { formatStatementDate } from '@/lib/pdf-report-kit';
import { useAllCustomer } from '@/hooks/use-dealers';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { businessToday, cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Invoice, InvoiceStatusFilter } from '@/lib/api/types';

const EXPORT_LIMIT = 10_000;

const STATUSES: InvoiceStatusFilter[] = ['PENDING', 'PARTIAL', 'CHEQUE_PENDING', 'PAID', 'OVERDUE'];

const STATUS_CHIPS: { value: InvoiceStatusFilter | 'all'; label: string; dot?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'PENDING', label: 'Pending', dot: 'bg-muted-foreground' },
  { value: 'PARTIAL', label: 'Partial', dot: 'bg-warning' },
  { value: 'CHEQUE_PENDING', label: 'Cheque Pending', dot: 'bg-info' },
  { value: 'PAID', label: 'Paid', dot: 'bg-success' },
  { value: 'OVERDUE', label: 'Overdue', dot: 'bg-destructive' },
];

function shiftDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function getDatePresets() {
  const today = businessToday();
  return [
    { label: 'Any time', from: '', to: '' },
    { label: 'Today', from: today, to: today },
    { label: 'Last 7 days', from: shiftDays(today, -6), to: today },
    { label: 'This month', from: `${today.slice(0, 8)}01`, to: today },
  ];
}

function ChipGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 max-sm:h-9',
        active
          ? 'border-primary bg-primary text-primary-foreground shadow-xs [&>span]:bg-primary-foreground'
          : 'border-border bg-card text-foreground/80 hover:border-primary/40 hover:bg-primary/5 hover:text-primary',
      )}
    >
      {children}
    </button>
  );
}

export default function InvoicesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-36 rounded-xl" />}>
      <InvoicesContent />
    </Suspense>
  );
}

function InvoicesContent() {
  // Filters live in the URL, so going back from an invoice keeps them.
  const searchParams = useSearchParams();
  const search = searchParams.get('search') ?? '';
  const statusParam = searchParams.get('status') ?? '';
  const status = STATUSES.includes(statusParam as InvoiceStatusFilter) ? (statusParam as InvoiceStatusFilter) : 'all';
  const dealerId = searchParams.get('dealerId') || 'all';
  const dateFrom = searchParams.get('dateFrom') ?? '';
  const dateTo = searchParams.get('dateTo') ?? '';
  const requestedPage = Number(searchParams.get('page') ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const searchInput = useRef<HTMLInputElement>(null);
  const searchTerm = search.trim();
  const debouncedSearch = useDebouncedValue(searchTerm);
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const activeCount = [!!searchTerm, status !== 'all', dealerId !== 'all', !!dateFrom || !!dateTo].filter(Boolean).length;
  const filtersActive = activeCount > 0;
  const datePresets = getDatePresets();

  const { data: dealers } = useAllCustomer();

  const filters = {
    search: debouncedSearch || undefined,
    paymentStatus: status === 'all' ? undefined : status,
    dealerId: dealerId === 'all' ? undefined : dealerId,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  };
  const { data, isLoading, isFetching, isError, error, refetch } = useInvoices(
    { ...filters, page, limit: 20 },
    { enabled: !invalidRange },
  );
  const filtersUpdating = searchTerm !== debouncedSearch;

  // PDF of every invoice matching the filters, not just this page.
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const canExport = Boolean(data?.data.length && !isError && !isFetching && !filtersUpdating && !invalidRange && !exporting);

  async function handleExportPdf() {
    if (!canExport) return;
    setExportError(null);
    setExporting(true);
    try {
      const all = await fetchAllPages((page, limit) => api.invoices.list({ ...filters, page, limit }), {
        maxRows: EXPORT_LIMIT,
        rowKey: (invoice) => invoice.id,
      });
      const customerName = dealers?.data.find((dealer) => dealer.id === filters.dealerId)?.businessName;
      const statusLabel = STATUS_CHIPS.find((chip) => chip.value === status)?.label ?? 'All';
      const dateLabel =
        filters.dateFrom || filters.dateTo
          ? `${filters.dateFrom ? formatStatementDate(filters.dateFrom) : 'Start'} to ${
              filters.dateTo ? formatStatementDate(filters.dateTo) : 'Today'
            }`
          : 'All dates';
      await downloadInvoicesReportPdf(all, [
        ['Customer', filters.dealerId ? (customerName ?? 'Selected customer') : 'All customers'],
        ['Status', status === 'all' ? 'All statuses' : statusLabel],
        ['Dates', filters.search ? `${dateLabel}  |  Search: ${filters.search}` : dateLabel],
      ]);
    } catch (error) {
      setExportError(
        error instanceof PaginationConsistencyError ? error.message : 'Could not download the PDF. Try again.',
      );
    } finally {
      setExporting(false);
    }
  }

  // Suggestions while typing: matching customers (from the full customer list)
  // and the serial numbers the search found on this page of invoices.
  const [suggestOpen, setSuggestOpen] = useState(false);
  const needle = searchTerm.toLowerCase();
  const customerMatches = needle
    ? (dealers?.data ?? [])
        .filter(
          (dealer) =>
            dealer.businessName.toLowerCase().includes(needle) || dealer.ownerName?.toLowerCase().includes(needle),
        )
        .slice(0, 5)
    : [];
  const serialMatches =
    needle && !filtersUpdating
      ? (data?.data ?? [])
          .flatMap((invoice) =>
            (invoice.matchedSerials ?? []).map((serial) => ({ serial, invoiceNumber: invoice.invoiceNumber })),
          )
          .slice(0, 5)
      : [];

  // Keep typing immediate while reflecting a restored URL or a cleared search.
  useEffect(() => {
    const currentSearch = new URLSearchParams(window.location.search).get('search') ?? '';
    if (searchInput.current && searchInput.current.value !== currentSearch) {
      searchInput.current.value = currentSearch;
    }
  }, [search]);

  function replaceParams(updates: Record<string, string>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
  }

  function clearFilters() {
    if (searchInput.current) searchInput.current.value = '';
    replaceParams({ search: '', status: '', dealerId: '', dateFrom: '', dateTo: '', page: '' });
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader title="Invoices" description="All your sales invoices" />

      <section
        aria-label="Invoice filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
      >
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_15rem_auto]">
          <div
            className="relative"
            onFocus={() => setSuggestOpen(true)}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setSuggestOpen(false);
            }}
            onKeyDown={(event) => event.key === 'Escape' && setSuggestOpen(false)}
          >
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Search by invoice number, customer or serial number"
              placeholder="Invoice number, customer or TV serial"
              ref={searchInput}
              defaultValue={search}
              autoComplete="off"
              onChange={(event) => {
                replaceParams({ search: event.target.value, page: '' });
                setSuggestOpen(true);
              }}
              className="h-11 rounded-lg bg-muted/40 pl-10 pr-10 focus-visible:bg-card [&::-webkit-search-cancel-button]:hidden"
            />
            {searchTerm && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  if (searchInput.current) searchInput.current.value = '';
                  replaceParams({ search: '', page: '' });
                }}
                className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
            {suggestOpen && (customerMatches.length > 0 || serialMatches.length > 0) && (
              <div className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
                {customerMatches.length > 0 && (
                  <SuggestionGroup title="Customers">
                    {customerMatches.map((dealer) => (
                      <SuggestionItem
                        key={dealer.id}
                        icon={Users}
                        onPick={() => {
                          if (searchInput.current) searchInput.current.value = '';
                          replaceParams({ dealerId: dealer.id, search: '', page: '' });
                          setSuggestOpen(false);
                        }}
                      >
                        <Highlight text={dealer.businessName} search={searchTerm} />
                        {dealer.ownerName && (
                          <span className="ml-1.5 text-xs text-muted-foreground">
                            <Highlight text={dealer.ownerName} search={searchTerm} />
                          </span>
                        )}
                      </SuggestionItem>
                    ))}
                  </SuggestionGroup>
                )}
                {serialMatches.length > 0 && (
                  <SuggestionGroup title="TV serial numbers">
                    {serialMatches.map(({ serial, invoiceNumber }) => (
                      <SuggestionItem
                        key={serial}
                        icon={ScanBarcode}
                        onPick={() => {
                          if (searchInput.current) searchInput.current.value = serial;
                          replaceParams({ search: serial, page: '' });
                          setSuggestOpen(false);
                        }}
                      >
                        <span className="font-mono text-[13px]">
                          <HighlightedSerial serial={serial} search={searchTerm} />
                        </span>
                        <span className="ml-1.5 text-xs text-muted-foreground">{invoiceNumber}</span>
                      </SuggestionItem>
                    ))}
                  </SuggestionGroup>
                )}
              </div>
            )}
          </div>

          <Select
            value={dealerId}
            onValueChange={(value) => replaceParams({ dealerId: value === 'all' ? '' : value, page: '' })}
          >
            <SelectTrigger
              aria-label="Customer"
              className={cn('h-11 w-full rounded-lg', dealerId !== 'all' && 'border-primary/50 bg-primary/5')}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Users aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="All customers" />
              </span>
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

          <div
            className={cn(
              'flex h-11 items-center gap-1 rounded-lg border border-input bg-card px-2 shadow-xs',
              (dateFrom || dateTo) && 'border-primary/50 bg-primary/5',
              invalidRange && 'border-destructive/60 bg-destructive/5',
            )}
          >
            <CalendarRange aria-hidden="true" className="ml-1 size-4 shrink-0 text-muted-foreground" />
            <input
              type="date"
              aria-label="From date"
              value={dateFrom}
              onChange={(event) => replaceParams({ dateFrom: event.target.value, page: '' })}
              className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none lg:w-32 lg:flex-none"
            />
            <span className="text-xs text-muted-foreground">to</span>
            <input
              type="date"
              aria-label="To date"
              value={dateTo}
              onChange={(event) => replaceParams({ dateTo: event.target.value, page: '' })}
              className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none lg:w-32 lg:flex-none"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5">
            <ChipGroup label="Status">
              {STATUS_CHIPS.map((chip) => (
                <FilterChip
                  key={chip.value}
                  active={status === chip.value}
                  onClick={() => replaceParams({ status: chip.value === 'all' ? '' : chip.value, page: '' })}
                >
                  {chip.dot && <span aria-hidden="true" className={cn('size-2 rounded-full', chip.dot)} />}
                  {chip.label}
                </FilterChip>
              ))}
            </ChipGroup>
            <ChipGroup label="Date">
              {datePresets.map((preset) => (
                <FilterChip
                  key={preset.label}
                  active={dateFrom === preset.from && dateTo === preset.to}
                  onClick={() => replaceParams({ dateFrom: preset.from, dateTo: preset.to, page: '' })}
                >
                  {preset.label}
                </FilterChip>
              ))}
            </ChipGroup>
          </div>

          {filtersActive && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="self-start text-muted-foreground hover:text-destructive lg:self-auto"
            >
              <X className="size-3.5" />
              Clear all
              <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums">
                {activeCount}
              </span>
            </Button>
          )}
        </div>

        {invalidRange && (
          <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Choose an end date on or after the start date.
          </p>
        )}
      </section>

      {!invalidRange && (
        <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <SectionHeader
            title="All invoices"
            description="What each customer owes"
            isFetching={(isFetching || filtersUpdating) && !isLoading}
            className="pb-3"
            actions={
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportPdf}
                disabled={!canExport}
                loading={exporting}
                className="rounded-full px-4"
              >
                {!exporting && <FileDown />}
                PDF
              </Button>
            }
          />
          {exportError && (
            <p role="alert" className="mx-4 mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {exportError}
            </p>
          )}

          {isLoading ? (
            <TableSkeleton rows={6} />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : !data || data.data.length === 0 ? (
            filtersActive ? (
              <EmptyState
                icon={Search}
                title="No matching invoices"
                description="Try other filters"
                action={
                  <Button variant="outline" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                icon={Receipt}
                title="No invoices yet"
                description="Invoices show here once orders are approved"
              />
            )
          ) : (
            <>
              {/* Desktop table */}
              <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invoice No</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead className="text-right">Paid</TableHead>
                      <TableHead className="text-right">Left to pay</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.data.map((invoice) => {
                      const money = invoiceMoney(invoice);
                      return (
                        <TableRow key={invoice.id}>
                          <TableCell>
                            <InvoiceLink invoice={invoice} />
                            <MatchedSerials serials={invoice.matchedSerials} search={debouncedSearch} />
                          </TableCell>
                          <TableCell className="max-w-72 whitespace-normal font-medium [overflow-wrap:anywhere]">
                            <CustomerLink invoice={invoice} />
                          </TableCell>
                          <TableCell className="text-muted-foreground">{formatDate(invoice.createdAt)}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums">
                            {formatCurrency(money.net)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {formatCurrency(money.paid + money.credit)}
                          </TableCell>
                          <TableCell
                            className={cn(
                              'text-right font-semibold tabular-nums',
                              money.due > 0 ? 'text-destructive' : 'text-success',
                            )}
                          >
                            {formatCurrency(money.due)}
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-col items-start gap-1">
                              <PaymentStatusBadge status={displayPaymentStatus(invoice)} />
                              <ChequeDepositNote invoice={invoice} />
                            </div>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile cards */}
              <div className={cn('space-y-3 p-4 lg:hidden', isFetching && 'opacity-60 transition-opacity')}>
                {data.data.map((invoice) => {
                  const money = invoiceMoney(invoice);
                  return (
                    <div
                      key={invoice.id}
                      className="min-w-0 space-y-3 rounded-lg border border-border bg-card p-3.5 [overflow-wrap:anywhere]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <InvoiceLink invoice={invoice} className="text-sm" />
                          <MatchedSerials serials={invoice.matchedSerials} search={debouncedSearch} />
                        </div>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Calendar className="size-3" />
                          {formatDate(invoice.createdAt)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="min-w-0 text-sm font-medium">
                          <CustomerLink invoice={invoice} />
                        </p>
                        <div className="flex flex-col items-end gap-1">
                          <PaymentStatusBadge status={displayPaymentStatus(invoice)} />
                          <ChequeDepositNote invoice={invoice} />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-sm">
                        <div>
                          <p className="text-xs text-muted-foreground">Total</p>
                          <p className="font-medium tabular-nums">{formatCurrency(money.net)}</p>
                        </div>
                        <div className="min-w-0 text-right">
                          <p className="text-xs text-muted-foreground">Paid</p>
                          <p className="tabular-nums text-muted-foreground">
                            {formatCurrency(money.paid + money.credit)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between border-t border-border pt-2.5">
                        <span className="text-xs text-muted-foreground">Left to pay</span>
                        <span
                          className={cn(
                            'text-sm font-semibold tabular-nums',
                            money.due > 0 ? 'text-destructive' : 'text-success',
                          )}
                        >
                          {formatCurrency(money.due)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                meta={data.meta}
                onPageChange={(nextPage) => replaceParams({ page: nextPage > 1 ? String(nextPage) : '' })}
              />
            </>
          )}
        </section>
      )}

    </div>
  );
}

function MatchedSerials({ serials, search }: { serials?: string[]; search: string }) {
  if (!serials?.length || !search) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {serials.map((serial) => (
        <span
          key={serial}
          className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground"
        >
          <ScanBarcode aria-hidden="true" className="size-3" />
          <HighlightedSerial serial={serial} search={search} />
        </span>
      ))}
    </div>
  );
}

function SuggestionGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-border py-1.5 last:border-b-0">
      <p className="px-3 pb-1 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{title}</p>
      {children}
    </div>
  );
}

function SuggestionItem({
  icon: Icon,
  onPick,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  onPick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      // Keep focus in the search box so the list does not close before the click lands (Safari).
      onMouseDown={(event) => event.preventDefault()}
      onClick={onPick}
      className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm outline-none hover:bg-primary/5 focus-visible:bg-primary/10"
    >
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

/** Marks the part of a name that matches the search, ignoring case. */
function Highlight({ text, search }: { text: string; search: string }) {
  const at = search ? text.toLowerCase().indexOf(search.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-warning/25 px-0.5 font-semibold text-foreground">
        {text.slice(at, at + search.length)}
      </mark>
      {text.slice(at + search.length)}
    </>
  );
}

/** Marks the part of the serial that matches the search, ignoring case and spaces. */
function HighlightedSerial({ serial, search }: { serial: string; search: string }) {
  const key = search.replace(/\s+/g, '').toUpperCase();
  // Map each character of the compact, uppercase serial back to its index in the original.
  const positions: number[] = [];
  let compact = '';
  for (let i = 0; i < serial.length; i++) {
    if (/\s/.test(serial[i])) continue;
    compact += serial[i].toUpperCase();
    positions.push(i);
  }
  const at = key ? compact.indexOf(key) : -1;
  if (at < 0) return <>{serial}</>;
  const start = positions[at];
  const end = positions[at + key.length - 1] + 1;
  return (
    <>
      {serial.slice(0, start)}
      <mark className="rounded-sm bg-warning/25 px-0.5 font-semibold text-foreground">{serial.slice(start, end)}</mark>
      {serial.slice(end)}
    </>
  );
}

function InvoiceLink({ invoice, className }: { invoice: Invoice; className?: string }) {
  return (
    <Link href={`/admin/invoices/${invoice.id}`} className={cn('font-medium text-primary hover:underline', className)}>
      {invoice.invoiceNumber}
    </Link>
  );
}

function CustomerLink({ invoice }: { invoice: Invoice }) {
  if (!invoice.dealerId || !invoice.dealer?.businessName) return <>Unknown customer</>;
  return (
    <Link href={`/admin/dealers/${invoice.dealerId}`} className="text-primary hover:underline">
      {invoice.dealer.businessName}
    </Link>
  );
}
