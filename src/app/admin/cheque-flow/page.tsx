'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  Building2,
  CalendarRange,
  Copy,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  FileText,
  Landmark,
  Printer,
  TriangleAlert,
  Truck,
} from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { PageHeader } from '@/components/page-header';
import { ChipGroup, ChoiceChips, ClearFiltersButton, FilterChip, SearchField } from '@/components/filters/list-filters';
import { SECONDARY_ACTION } from '@/lib/action-classes';
import { QueryErrorState } from '@/components/query-error-state';
import { useLiquidCashSummary } from '@/hooks/use-liquid-cash';
import { AlertsPanel } from '@/components/cheque-flow/alerts-panel';
import { ChequeFormDialog } from '@/components/cheque-flow/cheque-form-dialog';
import { ChequeSideTable, type ChequeRowActions } from '@/components/cheque-flow/cheque-side-table';
import { LinkedStatusDialog } from '@/components/cheque-flow/linked-status-dialog';
import { MonthlyChart } from '@/components/cheque-flow/monthly-chart';
import { SummaryCards } from '@/components/cheque-flow/summary-cards';
import { TimelineCard } from '@/components/cheque-flow/timeline-card';
import {
  useChequeFlow,
  useChequeFlowAlerts,
  useChequeFlowMonthly,
  useChequeFlowOptions,
  useDeleteChequeFlow,
  useRestoreChequeFlow,
  useSetChequeFlowStatus,
} from '@/hooks/use-cheque-flow';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { getErrorMessage } from '@/lib/api/error';
import {
  MONTH_NAMES,
  SIDE_META,
  STATUS_META,
  STATUS_ORDER,
  bySide,
  formatDay,
  groupByMonth,
  isMonth,
  monthLabel,
  shiftMonth,
  sideTotals,
} from '@/lib/cheque-flow';
import { businessToday, cn, formatCurrency } from '@/lib/utils';
import { aheadOrShort } from '@/components/cheque-flow/summary-cards';
import type {
  ChequeFlowDirection,
  ChequeFlowEntry,
  ChequeFlowFilters,
  ChequeFlowSource,
  ChequeFlowStatus,
} from '@/lib/api/types';

const ALL = '__all__';
const SOURCE_OPTIONS: Record<ChequeFlowSource, string> = {
  MANUAL: 'Added here',
  PAYMENT: 'Payments',
  SETTLEMENT: 'Supplier credit',
  REFUND: 'Refunds',
};
const STATUS_DOT: Record<ChequeFlowStatus, string> = {
  PENDING: 'bg-warning',
  CLEARED: 'bg-success',
  BOUNCED: 'bg-destructive',
  CANCELLED: 'bg-muted-foreground',
};
const STATUS_CHIPS = [
  { value: 'all' as const, label: 'All' },
  ...STATUS_ORDER.map((value) => ({ value, label: STATUS_META[value].label, dot: STATUS_DOT[value] })),
];
const SOURCE_CHIPS = [
  { value: 'all' as const, label: 'All' },
  ...(Object.keys(SOURCE_OPTIONS) as ChequeFlowSource[]).map((value) => ({ value, label: SOURCE_OPTIONS[value] })),
];
const FILTER_KEYS = ['q', 'bank', 'customer', 'supplier', 'status', 'source'] as const;
type FilterKey = (typeof FILTER_KEYS)[number] | 'month';
type SideView = 'both' | ChequeFlowDirection;

export default function ChequeFlowPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[480px] rounded-xl" />}>
      <ChequeFlow />
    </Suspense>
  );
}

function ChequeFlow() {
  const params = useSearchParams();
  const today = businessToday();
  const currentMonth = today.slice(0, 7);

  // Everything lives in the URL, so Back from a payment or credit keeps it.
  // ?month=YYYY-MM or ?month=all; anything else falls back to this month.
  const monthParam = params.get('month');
  const allMonths = monthParam === 'all';
  const month = allMonths ? null : isMonth(monthParam) ? monthParam : currentMonth;
  const search = params.get('q') ?? '';
  const bank = params.get('bank') ?? '';
  const customer = params.get('customer') ?? '';
  const supplier = params.get('supplier') ?? '';
  const statusParam = params.get('status') as ChequeFlowStatus | null;
  const status: ChequeFlowStatus | '' = statusParam && STATUS_ORDER.includes(statusParam) ? statusParam : '';
  const sourceParam = params.get('source') as ChequeFlowSource | null;
  const source: ChequeFlowSource | '' = sourceParam && sourceParam in SOURCE_OPTIONS ? sourceParam : '';
  const [sideView, setSideView] = useState<SideView>('both');
  const debouncedSearch = useDebouncedValue(search.trim());

  function setFilters(updates: Partial<Record<FilterKey, string>>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all' && value !== ALL) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
  }

  function setMonth(next: string | null) {
    // "all" is a real choice here, unlike the other filters.
    const url = new URL(window.location.href);
    url.searchParams.set('month', next ?? 'all');
    window.history.replaceState(null, '', url);
  }

  const filters: ChequeFlowFilters = {
    search: debouncedSearch || undefined,
    bank: bank || undefined,
    customer: customer || undefined,
    supplier: supplier || undefined,
    status: status ? [status] : undefined,
    source: source || undefined,
  };
  const filterParts = [
    debouncedSearch && `search "${debouncedSearch}"`,
    bank && `bank ${bank}`,
    customer && `customer ${customer}`,
    supplier && `supplier ${supplier}`,
    status && `status ${STATUS_META[status].label}`,
    source && `from ${SOURCE_OPTIONS[source]}`,
  ].filter(Boolean) as string[];
  const activeCount = [search.trim(), bank, customer, supplier, status, source].filter(Boolean).length;
  const isFiltered = filterParts.length > 0;
  const filterLabel = isFiltered ? `Filtered: ${filterParts.join(', ')}` : '';

  function clearFilters() {
    setFilters(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));
  }

  const liquidCash = useLiquidCashSummary();
  // Cash in hand is today's money: it only plans this month or later, for all cheques.
  const planCash = month && month >= currentMonth && !isFiltered ? liquidCash.data?.balance : undefined;
  const list = useChequeFlow({ ...filters, month: month ?? undefined });
  const alerts = useChequeFlowAlerts();
  const monthly = useChequeFlowMonthly(filters);
  const { data: options } = useChequeFlowOptions();

  const data = list.data;
  const periodLabel = month ? monthLabel(month) : 'All months';
  const entries = useMemo(() => data?.entries ?? [], [data]);
  const sections = useMemo(() => (allMonths ? groupByMonth(entries) : []), [allMonths, entries]);

  // ── Dialogs ────────────────────────────────────────────────────────────
  const [form, setForm] = useState<{ entry?: ChequeFlowEntry; direction?: ChequeFlowDirection } | null>(null);
  const [clearing, setClearing] = useState<ChequeFlowEntry | null>(null);
  // A cheque recorded in Payments / Credits / Refunds: its status changes go through that page's rules.
  const [linked, setLinked] = useState<{ entry: ChequeFlowEntry; status: ChequeFlowStatus | null } | null>(null);
  const [deleting, setDeleting] = useState<ChequeFlowEntry | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);

  const setStatusMutation = useSetChequeFlowStatus();
  const remove = useDeleteChequeFlow();
  const restore = useRestoreChequeFlow();

  function changeStatus(entry: ChequeFlowEntry, next: ChequeFlowStatus, clearedDate?: string) {
    setBusyId(entry.id);
    setStatusMutation.mutate(
      { id: entry.id, status: next, clearedDate },
      {
        onSuccess: () => {
          toast.success(
            `Cheque ${entry.chequeNumber ?? ''} marked ${STATUS_META[next].label.toLowerCase()}`.replace('  ', ' '),
          );
          setClearing(null);
        },
        onError: (e) => toast.error(getErrorMessage(e)),
        onSettled: () => setBusyId(null),
      },
    );
  }

  const actions: ChequeRowActions = {
    onEdit: (entry) => setForm({ entry }),
    onDelete: setDeleting,
    onStatus: (entry, next) => {
      if (entry.source !== 'MANUAL') setLinked({ entry, status: next });
      else if (next === 'CLEARED') setClearing(entry);
      else changeStatus(entry, next);
    },
    busyId,
  };

  function confirmDelete() {
    const target = deleting;
    if (!target) return;
    remove.mutate(target.id, {
      onSuccess: () => {
        setDeleting(null);
        toast.success('Cheque deleted', {
          action: {
            label: 'Undo',
            onClick: () =>
              restore.mutate(target.id, {
                onSuccess: () => toast.success('Cheque restored'),
                onError: (e) => toast.error(getErrorMessage(e)),
              }),
          },
        });
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  }

  async function exportAs(kind: 'excel' | 'pdf') {
    if (!data) return;
    setExporting(kind);
    try {
      const fileBase = `cheque-flow-${month ?? 'all-months'}`;
      // Manual copies of linked cheques are left out; the linked cheque is exported once.
      const entries = data.entries.filter((e) => !e.duplicateOf);
      const opts = { periodLabel, filterLabel, entries, summary: data.summary, fileBase, cash: planCash };
      if (kind === 'excel') {
        const { downloadChequeFlowExcel } = await import('@/lib/cheque-flow-export');
        await downloadChequeFlowExcel(opts);
      } else {
        const { downloadChequeFlowPdf } = await import('@/lib/cheque-flow-export');
        await downloadChequeFlowPdf(opts);
      }
    } catch (e) {
      toast.error(`Couldn't create the ${kind === 'excel' ? 'Excel file' : 'PDF'}: ${getErrorMessage(e)}`);
    } finally {
      setExporting(null);
    }
  }

  function openFromAlert(entry: ChequeFlowEntry) {
    const m = entry.chequeDate.slice(0, 7);
    if (!allMonths && m !== month) setMonth(m);
    if (entry.source !== 'MANUAL') setLinked({ entry, status: null });
    else setForm({ entry });
  }

  // ── Render ─────────────────────────────────────────────────────────────
  const year = Number((month ?? currentMonth).slice(0, 4));
  const years = Array.from({ length: 9 }, (_, i) => Number(currentMonth.slice(0, 4)) - 4 + i);
  if (!years.includes(year)) years.push(year);
  years.sort((a, b) => a - b);

  return (
    <div className="space-y-5 print:space-y-3 print:p-6">
      <PageHeader
        title="Cheque flow"
        description="Cheques coming in and going out"
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  loading={!!exporting}
                  disabled={!data || !!exporting}
                  className={SECONDARY_ACTION}
                >
                  {!exporting && <Download />} Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => exportAs('excel')}>
                  <FileSpreadsheet /> Excel file
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => exportAs('pdf')}>
                  <FileText /> PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => window.print()}>
                  <Printer /> Print
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* One filter card: month, then search and pickers, then chips. */}
      <section
        aria-label="Cheque filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5 print:hidden"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="icon"
              className="size-10 rounded-full"
              aria-label="Previous month"
              disabled={allMonths}
              onClick={() => month && setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft />
            </Button>
            <Select
              value={month ? String(Number(month.slice(5))) : ''}
              onValueChange={(m) => setMonth(`${year}-${m.padStart(2, '0')}`)}
              disabled={allMonths}
            >
              <SelectTrigger className="h-10 min-w-0 flex-1 sm:w-[9rem] sm:flex-none" aria-label="Month">
                <SelectValue placeholder="Month" />
              </SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map((name, i) => (
                  <SelectItem key={name} value={String(i + 1)}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={String(year)}
              onValueChange={(y) => setMonth(`${y}-${(month ?? currentMonth).slice(5)}`)}
              disabled={allMonths}
            >
              <SelectTrigger className="h-10 w-[6rem] shrink-0" aria-label="Year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {years.map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              className="size-10 rounded-full"
              aria-label="Next month"
              disabled={allMonths}
              onClick={() => month && setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight />
            </Button>
          </div>
          <ChipGroup label="Months">
            <FilterChip active={month === currentMonth} onClick={() => setMonth(currentMonth)}>
              This month
            </FilterChip>
            <FilterChip active={allMonths} onClick={() => setMonth(allMonths ? currentMonth : null)}>
              <CalendarRange className="size-3.5" /> All months
            </FilterChip>
          </ChipGroup>
        </div>

        <div className="grid gap-3 border-t border-border pt-4 md:grid-cols-2 xl:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
          <SearchField
            value={search}
            onChange={(value) => setFilters({ q: value })}
            placeholder="Cheque No, name, bank, invoice or note"
            label="Search cheques"
            className="md:col-span-2 xl:col-span-1"
          />
          <FilterSelect
            label="Bank"
            allLabel="All banks"
            icon={Landmark}
            value={bank}
            onChange={(value) => setFilters({ bank: value })}
            options={options?.banks?.map((b) => ({ value: b, label: b }))}
          />
          <FilterSelect
            label="Customer"
            allLabel="All customers"
            icon={Building2}
            value={customer}
            onChange={(value) => setFilters({ customer: value })}
            options={options?.customers?.map((c) => ({ value: c, label: c }))}
          />
          <FilterSelect
            label="Supplier"
            allLabel="All suppliers"
            icon={Truck}
            value={supplier}
            onChange={(value) => setFilters({ supplier: value })}
            options={options?.suppliers?.map((c) => ({ value: c, label: c }))}
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-border pt-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:gap-x-6">
            <ChoiceChips
              label="Status"
              value={status || 'all'}
              options={STATUS_CHIPS}
              onChange={(value) => setFilters({ status: value })}
            />
            <ChoiceChips
              label="Recorded in"
              value={source || 'all'}
              options={SOURCE_CHIPS}
              onChange={(value) => setFilters({ source: value })}
            />
          </div>
          <ClearFiltersButton count={activeCount} onClear={clearFilters} />
        </div>
      </section>

      <p className="hidden text-sm font-medium print:block">
        {periodLabel}
        {filterLabel && ` · ${filterLabel}`}
      </p>

      {list.isError && !data ? (
        <div className="rounded-xl border border-border bg-card">
          <QueryErrorState error={list.error} onRetry={() => list.refetch()} title="Couldn't load cheques" />
        </div>
      ) : (
        <>
          {data?.truncated && (
            <p className="flex items-start gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              Showing the first 5,000 cheques. Pick one month or add a filter to see the rest. Totals cover all of them.
            </p>
          )}

          {!!data?.duplicates && (
            <p className="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-sm text-muted-foreground print:hidden">
              <Copy className="mt-0.5 size-4 shrink-0" />
              {data.duplicates === 1
                ? '1 cheque you added here is also in Payments, Credits or Refunds.'
                : `${data.duplicates} cheques you added here are also in Payments, Credits or Refunds.`}{' '}
              They show greyed and are not counted. Remove the copy from its menu.
            </p>
          )}

          <SummaryCards summary={data?.summary} filtered={isFiltered} periodLabel={periodLabel} cash={planCash} />

          <div className="print:hidden">
            <AlertsPanel alerts={alerts.data} month={month} onOpen={openFromAlert} />
          </div>

          {/* Mobile: one side at a time, or both stacked */}
          <div className="flex rounded-lg border border-border bg-muted/40 p-1 lg:hidden print:hidden" role="tablist">
            {(['both', 'RECEIVABLE', 'PAYABLE'] as SideView[]).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={sideView === v}
                onClick={() => setSideView(v)}
                className={cn(
                  'flex-1 rounded-md px-2 py-2 text-sm font-medium transition-colors',
                  sideView === v ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground',
                )}
              >
                {v === 'both' ? 'Both' : SIDE_META[v].short}
              </button>
            ))}
          </div>

          <div className={cn('transition-opacity', list.isFetching && data && 'opacity-70')}>
            {!data ? (
              <div className="grid gap-4 lg:grid-cols-2">
                <Skeleton className="h-[360px] rounded-xl" />
                <Skeleton className="h-[360px] rounded-xl" />
              </div>
            ) : allMonths ? (
              sections.length === 0 ? (
                <SidePair entries={[]} actions={actions} sideView={sideView} filtered={isFiltered} />
              ) : (
                <div className="space-y-6">
                  {sections.map((s) => (
                    <MonthSection
                      key={s.month}
                      month={s.month}
                      entries={s.entries}
                      actions={actions}
                      sideView={sideView}
                      filtered={isFiltered}
                      onOpenMonth={() => setMonth(s.month)}
                    />
                  ))}
                </div>
              )
            ) : (
              <SidePair entries={entries} actions={actions} sideView={sideView} filtered={isFiltered} />
            )}
          </div>

          {month && data && <TimelineCard days={data.timeline} periodLabel={periodLabel} cash={planCash} />}
        </>
      )}

      <div className="print:hidden">
        {monthly.isError && !monthly.data ? (
          <div className="rounded-xl border border-border bg-card">
            <QueryErrorState error={monthly.error} onRetry={() => monthly.refetch()} title="Couldn't load the chart" />
          </div>
        ) : (
          <MonthlyChart data={monthly.data} selectedMonth={month} onSelectMonth={setMonth} />
        )}
      </div>

      <ChequeFormDialog
        open={!!form}
        onOpenChange={(o) => !o && setForm(null)}
        entry={form?.entry}
        direction={form?.direction}
        month={month ?? currentMonth}
      />
      <LinkedStatusDialog target={linked} onClose={() => setLinked(null)} />
      <ClearDialog
        entry={clearing}
        today={today}
        saving={setStatusMutation.isPending}
        onClose={() => setClearing(null)}
        onConfirm={(date) => clearing && changeStatus(clearing, 'CLEARED', date)}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && !remove.isPending && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this cheque?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting && (
                <>
                  {deleting.partyName}, {formatCurrency(deleting.amount)}
                  <br />
                  {deleting.chequeNumber ? `Cheque No ${deleting.chequeNumber}` : 'No number'}, dated{' '}
                  {formatDay(deleting.chequeDate)}
                  <br />
                  You can undo straight after.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Keep</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {remove.isPending ? 'Deleting' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function FilterSelect({
  label,
  allLabel,
  icon: Icon,
  value,
  onChange,
  options,
}: {
  label: string;
  allLabel: string;
  icon: typeof Landmark;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[] | undefined;
}) {
  return (
    <Select value={value || ALL} onValueChange={(v) => onChange(v === ALL ? '' : v)}>
      <SelectTrigger
        aria-label={label}
        className={cn('h-11 w-full min-w-0 rounded-lg', value && 'border-primary/50 bg-primary/5')}
      >
        <div className="flex min-w-0 items-center gap-2 [&>span]:truncate">
          <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <SelectValue />
        </div>
      </SelectTrigger>
      <SelectContent
        className="max-h-72"
        searchable={(options?.length ?? 0) > 6}
        searchPlaceholder={`Search ${label.toLowerCase()}s`}
      >
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options?.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SidePair({
  entries,
  actions,
  sideView,
  filtered,
  titleSuffix,
}: {
  entries: ChequeFlowEntry[];
  actions: ChequeRowActions;
  sideView: SideView;
  filtered: boolean;
  titleSuffix?: string;
}) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2 print:grid-cols-2">
      {(['RECEIVABLE', 'PAYABLE'] as const).map((d) => (
        <div key={d} className={cn('min-w-0', sideView !== 'both' && sideView !== d && 'max-lg:hidden print:block')}>
          <ChequeSideTable
            direction={d}
            entries={bySide(entries, d)}
            actions={actions}
            filtered={filtered}
            title={titleSuffix ? `${SIDE_META[d].title} · ${titleSuffix}` : undefined}
          />
        </div>
      ))}
    </div>
  );
}

function MonthSection({
  month,
  entries,
  actions,
  sideView,
  filtered,
  onOpenMonth,
}: {
  month: string;
  entries: ChequeFlowEntry[];
  actions: ChequeRowActions;
  sideView: SideView;
  filtered: boolean;
  onOpenMonth: () => void;
}) {
  const r = sideTotals(bySide(entries, 'RECEIVABLE'));
  const p = sideTotals(bySide(entries, 'PAYABLE'));
  const net = Math.round((r.pending - p.pending) * 100) / 100;
  return (
    <section className="space-y-3 break-inside-avoid-page">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b pb-2">
        <button type="button" onClick={onOpenMonth} className="text-base font-semibold hover:underline">
          {monthLabel(month)}
        </button>
        <p className={cn('text-xs font-semibold tabular-nums', net < 0 ? 'text-destructive' : 'text-success')}>
          {aheadOrShort(net)}
        </p>
      </div>
      <SidePair
        entries={entries}
        actions={actions}
        sideView={sideView}
        filtered={filtered}
        titleSuffix={monthLabel(month)}
      />
    </section>
  );
}

function ClearDialog({
  entry,
  today,
  saving,
  onClose,
  onConfirm,
}: {
  entry: ChequeFlowEntry | null;
  today: string;
  saving: boolean;
  onClose: () => void;
  onConfirm: (date: string) => void;
}) {
  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent title="Mark cheque cleared" className="sm:max-w-md">
        {/* Keyed so the date resets for each cheque. */}
        {entry && (
          <ClearForm
            key={entry.id}
            entry={entry}
            today={today}
            saving={saving}
            onClose={onClose}
            onConfirm={onConfirm}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ClearForm({
  entry,
  today,
  saving,
  onClose,
  onConfirm,
}: {
  entry: ChequeFlowEntry;
  today: string;
  saving: boolean;
  onClose: () => void;
  onConfirm: (date: string) => void;
}) {
  const future = entry.chequeDate > today;
  const [date, setDate] = useState(future ? '' : today);
  const error = !date
    ? 'Enter the date the cheque cleared.'
    : date > today
      ? "The cleared date can't be in the future."
      : date < entry.chequeDate
        ? `It can't clear before the cheque date, ${formatDay(entry.chequeDate)}.`
        : null;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!error) onConfirm(date);
      }}
    >
      <DialogHeader>
        <DialogTitle>Mark cheque cleared</DialogTitle>
        <DialogDescription>
          {entry.partyName}, {formatCurrency(entry.amount)}
          <br />
          {entry.chequeNumber ? `Cheque No ${entry.chequeNumber}` : 'No number'}, dated {formatDay(entry.chequeDate)}
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-1.5 py-4">
        <Label htmlFor="cleared-date">Cleared on</Label>
        <Input
          id="cleared-date"
          type="date"
          value={date}
          min={entry.chequeDate}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          aria-invalid={!!error}
        />
        {future ? (
          <p className="text-xs text-destructive">
            This cheque is dated {formatDay(entry.chequeDate)}. It can&apos;t clear before then.
          </p>
        ) : (
          error && date && <p className="text-xs text-destructive">{error}</p>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" variant="success" loading={saving} disabled={!!error || future}>
          Mark cleared
        </Button>
      </DialogFooter>
    </form>
  );
}
