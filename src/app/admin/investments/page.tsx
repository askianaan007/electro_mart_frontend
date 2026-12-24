'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  FileText,
  ListFilter,
  Mail,
  Pencil,
  Phone,
  PiggyBank,
  Plus,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  TrendingUp,
  UserPlus,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { ChequeStatusBadge } from '@/components/status-badge';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import { RowActionsMenu } from '@/components/row-actions';
import { ChoiceChips, ClearFiltersButton, DateRangeField, SearchField } from '@/components/filters/list-filters';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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
import { ACCENTS, ShareSplit, initials, type Accent } from '@/components/admin/investor-accents';
import { InvestorFormDialog } from '@/components/admin/investor-form-dialog';
import { InvestmentFormDialog } from '@/components/admin/investment-form-dialog';
import { InvestorStatementDialog } from '@/components/admin/investor-statement-dialog';
import { useAllInvestors, useDeleteInvestor } from '@/hooks/use-investors';
import { useDeleteInvestment, useInvestments, useUpdateInvestmentChequeStatus } from '@/hooks/use-investments';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { getErrorMessage } from '@/lib/api/error';
import { PRIMARY_ACTION } from '@/lib/action-classes';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { ChequeStatus, Investment, Investor, PaymentMode } from '@/lib/api/types';

// Mirrors the backend: a cleared or bounced cheque goes back to pending only within a day.
const CHEQUE_REVERT_WINDOW_MS = 24 * 60 * 60 * 1000;

type Direction = 'DEPOSIT' | 'WITHDRAWAL';
type ChequeState = 'PENDING' | 'RETURNED';
const MODE_LABEL: Record<PaymentMode, string> = { CASH: 'Cash', CHEQUE: 'Cheque', BANK_TRANSFER: 'Bank transfer' };

function canRevertCheque(investment: Investment, now: number) {
  if (investment.chequeStatus !== 'CLEARED' && investment.chequeStatus !== 'RETURNED') return false;
  if (!investment.chequeStatusUpdatedAt) return false;
  return now - new Date(investment.chequeStatusUpdatedAt).getTime() <= CHEQUE_REVERT_WINDOW_MS;
}

/** Cheque status for cheque entries; a cheque with no status predates tracking and counts as cleared. */
function InvestmentChequeBadge({ investment }: { investment: Investment }) {
  if (investment.mode !== 'CHEQUE') return null;
  if (!investment.chequeStatus) {
    return (
      <Badge variant="muted" title="Recorded before cheque tracking; counts as cleared">
        Cleared, older entry
      </Badge>
    );
  }
  return <ChequeStatusBadge status={investment.chequeStatus} />;
}

export default function InvestmentsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Investments />
    </Suspense>
  );
}

/** Filters live in the URL, so links from elsewhere (such as Liquid Cash with ?type=) open pre-filtered. */
function Investments() {
  const params = useSearchParams();
  const search = params.get('q') ?? '';
  const investorFilter = params.get('investor') ?? 'all';
  const rawType = params.get('type');
  const type: Direction | 'all' = rawType === 'DEPOSIT' || rawType === 'WITHDRAWAL' ? rawType : 'all';
  const rawMode = params.get('mode') as PaymentMode | null;
  const mode: PaymentMode | 'all' = rawMode && rawMode in MODE_LABEL ? rawMode : 'all';
  const rawCheque = params.get('cheque');
  const cheque: ChequeState | 'all' = rawCheque === 'PENDING' || rawCheque === 'RETURNED' ? rawCheque : 'all';
  const dateFrom = params.get('from') ?? '';
  const dateTo = params.get('to') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());

  const [investorFormOpen, setInvestorFormOpen] = useState(false);
  const [editingInvestor, setEditingInvestor] = useState<Investor | undefined>(undefined);
  const [deletingInvestor, setDeletingInvestor] = useState<Investor | null>(null);
  const [statementInvestor, setStatementInvestor] = useState<Investor | null>(null);
  const [entryForm, setEntryForm] = useState<{
    open: boolean;
    investment?: Investment;
    investorId?: string;
    direction?: 'IN' | 'OUT';
  }>({ open: false });
  const [deletingInvestment, setDeletingInvestment] = useState<Investment | null>(null);

  const investorsQuery = useAllInvestors();
  const investors = investorsQuery.data?.data ?? [];
  const totalShare = investors.reduce((sum, i) => sum + Number(i.profitSharePercentage), 0);

  const { data, isLoading, isFetching, isError, error, refetch, dataUpdatedAt } = useInvestments({
    page,
    limit: 20,
    investorId: investorFilter === 'all' ? undefined : investorFilter,
    type: type === 'all' ? undefined : type,
    mode: mode === 'all' ? undefined : mode,
    chequeState: cheque === 'all' ? undefined : cheque,
    search: debouncedSearch || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  });
  const summary = data?.summary;
  const activeFilters =
    Number(!!search) +
    Number(investorFilter !== 'all') +
    Number(type !== 'all') +
    Number(mode !== 'all') +
    Number(cheque !== 'all') +
    Number(!!(dateFrom || dateTo));

  const deleteInvestor = useDeleteInvestor();
  const deleteInvestment = useDeleteInvestment();
  const updateChequeStatus = useUpdateInvestmentChequeStatus();

  function setFilters(updates: {
    q?: string;
    investor?: string;
    type?: Direction | 'all';
    mode?: PaymentMode | 'all';
    cheque?: ChequeState | 'all';
    from?: string;
    to?: string;
    page?: number;
  }) {
    const url = new URL(window.location.href);
    for (const key of ['q', 'investor', 'type', 'mode', 'cheque', 'from', 'to'] as const) {
      if (!(key in updates)) continue;
      const value = updates[key];
      if (value && value !== 'all') url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (updates.page && updates.page > 1) url.searchParams.set('page', String(updates.page));
    else url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  const clearAll = () =>
    setFilters({ q: '', investor: 'all', type: 'all', mode: 'all', cheque: 'all', from: '', to: '' });

  function confirmDeleteInvestor() {
    if (!deletingInvestor) return;
    deleteInvestor.mutate(deletingInvestor.id, {
      onSuccess: () => toast.success(`${deletingInvestor.name} removed`),
      onError: (e) => toast.error(getErrorMessage(e)),
      onSettled: () => setDeletingInvestor(null),
    });
  }

  function confirmDeleteInvestment() {
    if (!deletingInvestment) return;
    deleteInvestment.mutate(deletingInvestment.id, {
      onSuccess: () => toast.success('Entry deleted'),
      onError: (e) => toast.error(getErrorMessage(e)),
      onSettled: () => setDeletingInvestment(null),
    });
  }

  function changeChequeStatus(investment: Investment, status: ChequeStatus) {
    updateChequeStatus.mutate(
      { id: investment.id, status },
      {
        onSuccess: () =>
          toast.success(
            status === 'PENDING'
              ? 'Cheque back to pending'
              : status === 'CLEARED'
                ? 'Cheque cleared, it now counts in cash on hand and capital'
                : 'Cheque marked bounced',
          ),
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );
  }

  const openEntry = (state: Omit<typeof entryForm, 'open'> = {}) => setEntryForm({ open: true, ...state });

  function entryMenu(investment: Investment, className?: string) {
    const pendingCheque = investment.mode === 'CHEQUE' && investment.chequeStatus === 'PENDING';
    const revertable = investment.mode === 'CHEQUE' && canRevertCheque(investment, dataUpdatedAt);
    return (
      <RowActionsMenu
        label="Entry actions"
        className={className}
        groups={[
          [
            {
              label: 'Mark cleared',
              icon: CheckCircle2,
              hidden: !pendingCheque,
              onSelect: () => changeChequeStatus(investment, 'CLEARED'),
            },
            {
              label: 'Mark bounced',
              icon: XCircle,
              destructive: true,
              hidden: !pendingCheque,
              onSelect: () => changeChequeStatus(investment, 'RETURNED'),
            },
            {
              label: 'Back to pending',
              icon: RotateCcw,
              hidden: !revertable,
              onSelect: () => changeChequeStatus(investment, 'PENDING'),
            },
          ],
          [
            { label: 'Edit entry', icon: Pencil, onSelect: () => openEntry({ investment }) },
            {
              label: 'Delete entry',
              icon: Trash2,
              destructive: true,
              onSelect: () => setDeletingInvestment(investment),
            },
          ],
        ]}
      />
    );
  }

  function investorMenu(investor: Investor) {
    return (
      <RowActionsMenu
        label={`Actions for ${investor.name}`}
        className="-mr-2 -mt-1 shrink-0 text-white hover:bg-white/15 hover:text-white data-[state=open]:bg-white/15 data-[state=open]:text-white"
        groups={[
          [
            {
              label: 'Money in',
              icon: ArrowDownLeft,
              onSelect: () => openEntry({ investorId: investor.id, direction: 'IN' }),
            },
            {
              label: 'Money out',
              icon: ArrowUpRight,
              onSelect: () => openEntry({ investorId: investor.id, direction: 'OUT' }),
            },
            { label: 'Show their entries', icon: ListFilter, onSelect: () => setFilters({ investor: investor.id }) },
            { label: 'Statement', icon: FileText, onSelect: () => setStatementInvestor(investor) },
          ],
          [
            {
              label: 'Edit investor',
              icon: Pencil,
              onSelect: () => {
                setEditingInvestor(investor);
                setInvestorFormOpen(true);
              },
            },
            {
              label: 'Delete investor',
              icon: Trash2,
              destructive: true,
              onSelect: () => setDeletingInvestor(investor),
            },
          ],
        ]}
      />
    );
  }

  const amountCell = (investment: Investment) => {
    const value = Number(investment.amount);
    const uncounted = investment.mode === 'CHEQUE' && investment.chequeStatus && investment.chequeStatus !== 'CLEARED';
    return (
      <div className="min-w-0 tabular-nums">
        <p
          className={cn(
            'font-semibold',
            value >= 0 ? 'text-success' : 'text-destructive',
            investment.chequeStatus === 'RETURNED' && 'text-muted-foreground line-through',
          )}
        >
          {formatCurrency(Math.abs(value))}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {value >= 0 ? 'Money in' : 'Money out'}
          {uncounted ? ', not counted' : ''}
        </p>
      </div>
    );
  };

  const details = (investment: Investment) => (
    <div className="min-w-0">
      <p className="font-medium text-foreground [overflow-wrap:anywhere]">{investment.reason}</p>
      {(investment.remarks || investment.chequeNumber) && (
        <p className="truncate text-xs text-muted-foreground">
          {[
            investment.chequeNumber && `Cheque No ${investment.chequeNumber}`,
            investment.bankName,
            investment.chequeDate && `dated ${formatDate(investment.chequeDate)}`,
            investment.remarks,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      )}
    </div>
  );

  const showInvestorChips = investors.length > 0 && investors.length <= 5;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Investments"
        description="Money partners put into the business, and what they take out"
        actions={
          <>
            <Button
              variant="outline"
              onClick={() => {
                setEditingInvestor(undefined);
                setInvestorFormOpen(true);
              }}
            >
              <UserPlus />
              Add investor
            </Button>
            <Button className={PRIMARY_ACTION} onClick={() => openEntry()} disabled={investors.length === 0}>
              <Plus />
              Money in or out
            </Button>
          </>
        }
      />

      {/* Totals follow the investor, search and date filters; the tiles filter the ledger. */}
      <CountTiles
        tiles={[
          {
            key: 'in',
            label: 'Money in',
            note: summary ? `${summary.deposited.count} entries` : 'Capital put in',
            value: Number(summary?.deposited.amount ?? 0),
            display: formatCurrency(summary?.deposited.amount ?? 0),
            icon: ArrowDownLeft,
            tone: 'success',
            onClick: () => setFilters({ type: type === 'DEPOSIT' ? 'all' : 'DEPOSIT' }),
            active: type === 'DEPOSIT',
          },
          {
            key: 'out',
            label: 'Money out',
            note: summary ? `${summary.withdrawn.count} entries` : 'Taken out',
            value: Number(summary?.withdrawn.amount ?? 0),
            display: formatCurrency(summary?.withdrawn.amount ?? 0),
            icon: ArrowUpRight,
            tone: 'destructive',
            onClick: () => setFilters({ type: type === 'WITHDRAWAL' ? 'all' : 'WITHDRAWAL' }),
            active: type === 'WITHDRAWAL',
          },
          {
            key: 'net',
            label: 'Capital in the business',
            note: 'Money in less money out',
            value: Number(summary?.net ?? 0),
            display: formatCurrency(summary?.net ?? 0),
            icon: PiggyBank,
            tone: 'primary',
          },
          {
            key: 'cheques',
            label: 'Cheques to clear',
            note: summary?.pendingCheques.count
              ? `${summary.pendingCheques.count} not counted yet`
              : 'Counted once cleared',
            value: Number(summary?.pendingCheques.amount ?? 0),
            display: formatCurrency(summary?.pendingCheques.amount ?? 0),
            icon: ReceiptText,
            tone: 'warning',
            onClick: () => setFilters({ cheque: cheque === 'PENDING' ? 'all' : 'PENDING' }),
            active: cheque === 'PENDING',
          },
        ]}
      />

      {/* Investors */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="Investors"
          description={
            investors.length > 0
              ? `${investors.length} ${investors.length === 1 ? 'partner' : 'partners'}, ${totalShare}% of profit shared out`
              : 'Partners and their share of profit'
          }
          className="pb-3"
        />
        {investorsQuery.isLoading ? (
          <TableSkeleton rows={2} />
        ) : investorsQuery.isError ? (
          <QueryErrorState error={investorsQuery.error} onRetry={() => investorsQuery.refetch()} />
        ) : investors.length === 0 ? (
          <EmptyState
            icon={TrendingUp}
            title="No investors yet"
            description="Add a partner to start recording their capital"
            action={
              <Button size="sm" onClick={() => setInvestorFormOpen(true)}>
                <UserPlus />
                Add investor
              </Button>
            }
          />
        ) : (
          <div className="space-y-4 p-4 pt-0 sm:p-5 sm:pt-0">
            <ShareSplit investors={investors} />
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {investors.map((investor, index) => (
                <InvestorCard
                  key={investor.id}
                  investor={investor}
                  accent={ACCENTS[index % ACCENTS.length]}
                  totalCapital={investors.reduce((sum, i) => sum + Math.max(0, Number(i.netCapital ?? 0)), 0)}
                  selected={investorFilter === investor.id}
                  menu={investorMenu(investor)}
                  onMoneyIn={() => openEntry({ investorId: investor.id, direction: 'IN' })}
                  onMoneyOut={() => openEntry({ investorId: investor.id, direction: 'OUT' })}
                />
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Ledger */}
      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="All money in and out"
          description={
            data ? `${data.meta.total} ${data.meta.total === 1 ? 'entry' : 'entries'}, newest first` : undefined
          }
          isFetching={isFetching && !isLoading}
          className="pb-3"
          actions={<ClearFiltersButton count={activeFilters} onClear={clearAll} />}
        />
        <div className="flex flex-col gap-3 px-4 pb-4 sm:px-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <SearchField
              value={search}
              onChange={(value) => setFilters({ q: value })}
              placeholder="Reason, note, cheque number or investor"
              label="Search entries"
              className="lg:max-w-sm"
            />
            {!showInvestorChips && investors.length > 0 && (
              <Select value={investorFilter} onValueChange={(value) => setFilters({ investor: value })}>
                <SelectTrigger className="lg:w-56" aria-label="Investor">
                  <SelectValue placeholder="All investors" />
                </SelectTrigger>
                <SelectContent searchable searchPlaceholder="Search investors…">
                  <SelectItem value="all">All investors</SelectItem>
                  {investors.map((investor) => (
                    <SelectItem key={investor.id} value={investor.id}>
                      {investor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <DateRangeField from={dateFrom} to={dateTo} onChange={(from, to) => setFilters({ from, to })} />
          </div>
          <div className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-center xl:gap-x-5">
            {showInvestorChips && (
              <ChoiceChips
                label="Investor"
                value={investorFilter}
                onChange={(value) => setFilters({ investor: value })}
                options={[{ value: 'all', label: 'All' }, ...investors.map((i) => ({ value: i.id, label: i.name }))]}
              />
            )}
            <ChoiceChips
              label="Show"
              value={type}
              onChange={(value) => setFilters({ type: value })}
              options={[
                { value: 'all', label: 'All' },
                { value: 'DEPOSIT', label: 'Money in', dot: 'bg-success' },
                { value: 'WITHDRAWAL', label: 'Money out', dot: 'bg-destructive' },
              ]}
            />
            <ChoiceChips
              label="By"
              value={mode}
              onChange={(value) => setFilters({ mode: value, ...(value !== 'CHEQUE' && { cheque: 'all' }) })}
              options={[
                { value: 'all', label: 'Any' },
                { value: 'CASH', label: 'Cash' },
                { value: 'BANK_TRANSFER', label: 'Bank' },
                { value: 'CHEQUE', label: 'Cheque' },
              ]}
            />
            {(mode === 'CHEQUE' || cheque !== 'all') && (
              <ChoiceChips
                label="Cheque"
                value={cheque}
                onChange={(value) => setFilters({ cheque: value })}
                options={[
                  { value: 'all', label: 'Any' },
                  { value: 'PENDING', label: 'To clear', dot: 'bg-warning' },
                  { value: 'RETURNED', label: 'Bounced', dot: 'bg-destructive' },
                ]}
              />
            )}
          </div>
        </div>

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : !data || data.data.length === 0 ? (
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
              icon={TrendingUp}
              title="No entries yet"
              description="Record money an investor puts in or takes out"
            />
          )
        ) : (
          <>
            <div className={cn('hidden md:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Date</TableHead>
                    <TableHead className="w-44">Investor</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead className="w-40">Paid by</TableHead>
                    <TableHead className="w-36 text-right">Amount</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((investment) => (
                    <TableRow key={investment.id}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDate(investment.investmentDate)}
                      </TableCell>
                      <TableCell>
                        <p className="truncate font-medium">{investment.investor?.name ?? 'Investor'}</p>
                      </TableCell>
                      <TableCell className="whitespace-normal">{details(investment)}</TableCell>
                      <TableCell>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm">{MODE_LABEL[investment.mode]}</span>
                          <InvestmentChequeBadge investment={investment} />
                        </div>
                      </TableCell>
                      <TableCell className="text-right">{amountCell(investment)}</TableCell>
                      <TableCell>{entryMenu(investment)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 md:hidden', isFetching && 'opacity-60')}>
              {data.data.map((investment) => (
                <li key={investment.id} className="rounded-xl border border-border bg-card p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-muted-foreground">
                        {investment.investor?.name ?? 'Investor'}
                      </p>
                      {details(investment)}
                    </div>
                    {entryMenu(investment, '-mr-2 -mt-1 shrink-0')}
                  </div>
                  <div className="mt-2.5 flex items-end justify-between gap-3 rounded-lg bg-muted/50 p-2.5">
                    <div className="min-w-0 text-xs text-muted-foreground">
                      <p>{formatDate(investment.investmentDate)}</p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>{MODE_LABEL[investment.mode]}</span>
                        <InvestmentChequeBadge investment={investment} />
                      </div>
                    </div>
                    <div className="shrink-0 text-right">{amountCell(investment)}</div>
                  </div>
                </li>
              ))}
            </ul>

            <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />
          </>
        )}
      </div>

      <InvestorFormDialog open={investorFormOpen} onOpenChange={setInvestorFormOpen} investor={editingInvestor} />
      <InvestorStatementDialog
        open={!!statementInvestor}
        onOpenChange={(open) => !open && setStatementInvestor(null)}
        investor={statementInvestor}
      />
      <InvestmentFormDialog
        open={entryForm.open}
        onOpenChange={(open) => setEntryForm((prev) => ({ ...prev, open }))}
        investment={entryForm.investment}
        investorId={entryForm.investorId}
        direction={entryForm.direction}
      />

      <AlertDialog open={!!deletingInvestor} onOpenChange={(open) => !open && setDeletingInvestor(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {deletingInvestor?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              They are removed for good. This only works when they have no money in or out recorded
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deletingInvestor && (deletingInvestor.entryCount ?? 0) > 0 && (
            <p className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
              {deletingInvestor.name} has {deletingInvestor.entryCount}{' '}
              {deletingInvestor.entryCount === 1 ? 'entry' : 'entries'}, so this will be refused. Delete those first
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteInvestor}
              disabled={deleteInvestor.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Remove investor
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deletingInvestment} onOpenChange={(open) => !open && setDeletingInvestment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed for good, and cash on hand and the investor&apos;s capital change back
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deletingInvestment && (
            <dl className="space-y-1.5 rounded-xl border border-border bg-muted/40 p-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Investor</dt>
                <dd className="truncate font-medium">{deletingInvestment.investor?.name}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Reason</dt>
                <dd className="truncate font-medium">{deletingInvestment.reason}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Date</dt>
                <dd className="font-medium">{formatDate(deletingInvestment.investmentDate)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-border pt-1.5">
                <dt className="text-muted-foreground">
                  {Number(deletingInvestment.amount) >= 0 ? 'Money in' : 'Money out'}
                </dt>
                <dd className="font-semibold tabular-nums">
                  {formatCurrency(Math.abs(Number(deletingInvestment.amount)))}
                </dd>
              </div>
            </dl>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteInvestment}
              disabled={deleteInvestment.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete entry
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function InvestorCard({
  investor,
  accent,
  totalCapital,
  selected,
  menu,
  onMoneyIn,
  onMoneyOut,
}: {
  investor: Investor;
  accent: Accent;
  totalCapital: number;
  selected: boolean;
  menu: React.ReactNode;
  onMoneyIn: () => void;
  onMoneyOut: () => void;
}) {
  const capital = Number(investor.netCapital ?? 0);
  const part = totalCapital > 0 ? Math.round((Math.max(0, capital) / totalCapital) * 100) : 0;
  const pendingCount = investor.pendingChequeCount ?? 0;
  return (
    <li
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-xs transition-shadow hover:shadow-md',
        selected ? 'border-primary ring-2 ring-primary/30' : 'border-border',
      )}
    >
      <div className={cn('relative isolate bg-gradient-to-br px-4 pb-4 pt-3.5 text-white', accent.band)}>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-6 -top-10 -z-10 size-32 rounded-full bg-white/10"
        />
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-full bg-white/20 text-sm font-bold ring-2 ring-white/40"
            >
              {initials(investor.name)}
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold">{investor.name}</p>
              <span className="mt-0.5 inline-flex items-center rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                {Number(investor.profitSharePercentage)}% of profit
              </span>
            </div>
          </div>
          {menu}
        </div>
      </div>

      <div className="flex flex-1 flex-col p-4">
        <p className="text-xs font-medium text-muted-foreground">Capital in the business</p>
        <p className="mt-0.5 text-2xl font-bold tracking-tight tabular-nums">{formatCurrency(capital)}</p>
        <div className="mt-2 flex items-center gap-2">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
            <div className={cn('h-full rounded-full', accent.bar)} style={{ width: `${part}%` }} />
          </div>
          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{part}% of all capital</span>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="min-w-0 rounded-lg bg-success/10 px-2.5 py-2">
            <p className="flex items-center gap-1 text-[11px] font-medium text-success">
              <ArrowDownLeft aria-hidden="true" className="size-3" /> Put in
            </p>
            <p className="truncate text-sm font-semibold tabular-nums">{formatCurrency(investor.contributed ?? 0)}</p>
          </div>
          <div className="min-w-0 rounded-lg bg-destructive/10 px-2.5 py-2">
            <p className="flex items-center gap-1 text-[11px] font-medium text-destructive">
              <ArrowUpRight aria-hidden="true" className="size-3" /> Taken out
            </p>
            <p className="truncate text-sm font-semibold tabular-nums">{formatCurrency(investor.withdrawn ?? 0)}</p>
          </div>
        </div>

        {pendingCount > 0 && (
          <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-warning/10 px-2.5 py-1.5 text-xs text-warning-foreground dark:text-warning">
            <ReceiptText aria-hidden="true" className="size-3.5 shrink-0" />
            {pendingCount} {pendingCount === 1 ? 'cheque' : 'cheques'} to clear,{' '}
            {formatCurrency(investor.pendingCheques ?? 0)}
          </p>
        )}

        <div className="mt-3 space-y-1 text-xs text-muted-foreground">
          {investor.phone && (
            <a href={`tel:${investor.phone}`} className="flex items-center gap-1.5 hover:text-foreground">
              <Phone aria-hidden="true" className="size-3.5 shrink-0" />
              {investor.phone}
            </a>
          )}
          {investor.email && (
            <a href={`mailto:${investor.email}`} className="flex min-w-0 items-center gap-1.5 hover:text-foreground">
              <Mail aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{investor.email}</span>
            </a>
          )}
          <p className={cn('inline-flex rounded-full px-2 py-0.5 font-medium', accent.soft)}>
            {investor.entryCount ?? 0} {investor.entryCount === 1 ? 'entry' : 'entries'}
            {investor.lastEntryAt ? `, last ${formatDate(investor.lastEntryAt)}` : ''}
          </p>
        </div>

        <div className="mt-auto grid grid-cols-2 gap-2 pt-4">
          <Button
            variant="outline"
            size="sm"
            onClick={onMoneyIn}
            className="border-success/30 text-success hover:bg-success/10 hover:text-success"
          >
            <ArrowDownLeft />
            Money in
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onMoneyOut}
            className="border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <ArrowUpRight />
            Money out
          </Button>
        </div>
      </div>
    </li>
  );
}
