'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CalendarClock,
  CalendarDays,
  ExternalLink,
  HandCoins,
  Lock,
  Pencil,
  Plus,
  Receipt,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import { RowActionsMenu } from '@/components/row-actions';
import {
  ChoiceChips,
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  SearchField,
} from '@/components/filters/list-filters';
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
import { investorSplit } from '@/lib/investor-split';
import { ExpenseFormDialog } from '@/components/admin/expense-form-dialog';
import { ExpenseTypesDialog, typeOf } from '@/components/admin/expense-type-chips';
import { useDeleteExpense, useExpenseCategories, useExpenses } from '@/hooks/use-expenses';
import { useAllInvestors } from '@/hooks/use-investors';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { getErrorMessage } from '@/lib/api/error';
import { PRIMARY_ACTION } from '@/lib/action-classes';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Expense } from '@/lib/api/types';

type Kind = 'COMMISSION' | 'OTHER';

export default function ExpensesPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Expenses />
    </Suspense>
  );
}

function Expenses() {
  const params = useSearchParams();
  const search = params.get('q') ?? '';
  const rawKind = params.get('kind');
  const kind: Kind | 'all' = rawKind === 'COMMISSION' || rawKind === 'OTHER' ? rawKind : 'all';
  const category = params.get('cat') ?? '';
  const dateFrom = params.get('from') ?? '';
  const dateTo = params.get('to') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());

  const [form, setForm] = useState<{ open: boolean; expense?: Expense }>({ open: false });
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);
  const [typesOpen, setTypesOpen] = useState(false);
  const { data: types = [] } = useExpenseCategories();
  const deleteExpense = useDeleteExpense();
  const { data: investors } = useAllInvestors();
  const split = investorSplit(investors?.data ?? []);
  const partners = split.shares.length;
  // One "each" figure only makes sense when the shares are even.
  const showEach = partners > 1 && split.even;

  const { data, isLoading, isFetching, isError, error, refetch } = useExpenses({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    kind: kind === 'all' ? undefined : kind,
    category: category || undefined,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  });
  const summary = data?.summary;
  const activeFilters = Number(!!search) + Number(kind !== 'all') + Number(!!category) + Number(!!(dateFrom || dateTo));
  const pageTotal = (data?.data ?? []).reduce((sum, e) => sum + Number(e.amount), 0);

  const month = Number(summary?.thisMonth.amount ?? 0);
  const last = Number(summary?.lastMonth ?? 0);
  const monthNote =
    !summary || last === 0
      ? 'Since the 1st'
      : month > last
        ? `${formatCurrency(month - last)} more than last month`
        : month < last
          ? `${formatCurrency(last - month)} less than last month`
          : 'Same as last month';

  function setFilters(updates: {
    q?: string;
    kind?: Kind | 'all';
    cat?: string;
    from?: string;
    to?: string;
    page?: number;
  }) {
    const url = new URL(window.location.href);
    for (const key of ['q', 'kind', 'cat', 'from', 'to'] as const) {
      if (!(key in updates)) continue;
      const value = updates[key];
      if (value && value !== 'all') url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (updates.page && updates.page > 1) url.searchParams.set('page', String(updates.page));
    else url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }
  const clearAll = () => setFilters({ q: '', kind: 'all', cat: '', from: '', to: '' });

  function confirmDelete() {
    if (!deletingExpense) return;
    deleteExpense.mutate(deletingExpense.id, {
      onSuccess: () => toast.success('Expense deleted'),
      onError: (e) => toast.error(getErrorMessage(e)),
      onSettled: () => setDeletingExpense(null),
    });
  }

  // A commission settlement payout is locked: the backend refuses edits; the fix is reversing the settlement's payment.
  function menu(expense: Expense, className?: string) {
    const payout = expense.representativeSettlement;
    return (
      <RowActionsMenu
        label="Expense actions"
        className={className}
        groups={
          payout
            ? [
                [
                  {
                    label: `Open settlement ${payout.settlementNumber}`,
                    icon: ExternalLink,
                    href: `/admin/commission/settlements/${payout.id}`,
                  },
                ],
              ]
            : [
                [
                  { label: 'Edit expense', icon: Pencil, onSelect: () => setForm({ open: true, expense }) },
                  {
                    label: 'Delete expense',
                    icon: Trash2,
                    destructive: true,
                    onSelect: () => setDeletingExpense(expense),
                  },
                ],
              ]
        }
      />
    );
  }

  const what = (expense: Expense) => (
    <div className="min-w-0">
      <p className="font-medium text-foreground [overflow-wrap:anywhere]">
        {expense.description}
        {!expense.representativeSettlement && typeOf(expense.description, types) && (
          <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 align-middle text-[11px] font-medium text-muted-foreground">
            <Tag className="size-3" />
            {typeOf(expense.description, types)?.name}
          </span>
        )}
      </p>
      {expense.remarks && <p className="truncate text-xs text-muted-foreground">{expense.remarks}</p>}
      {expense.representativeSettlement && (
        <Badge
          variant="info"
          className="mt-1"
          title="Paid out by a commission settlement; reverse the settlement's payment to correct it"
        >
          <Lock className="size-3" />
          Commission payout {expense.representativeSettlement.settlementNumber}
        </Badge>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Expenses"
        description={
          partners > 0
            ? `Business costs paid from cash on hand, shared by ${partners} ${partners === 1 ? 'investor' : 'investors'} by profit share`
            : 'Business costs paid from cash on hand, shared by the investors'
        }
        actions={
          <Button className={PRIMARY_ACTION} onClick={() => setForm({ open: true })}>
            <Plus />
            Add expense
          </Button>
        }
      />

      <CountTiles
        tiles={[
          {
            key: 'month',
            label: 'This month',
            note: monthNote,
            value: month,
            display: formatCurrency(month),
            icon: CalendarDays,
            tone: 'primary',
          },
          {
            key: 'last',
            label: 'Last month',
            note: 'The whole month',
            value: last,
            display: formatCurrency(last),
            icon: CalendarClock,
            tone: 'purple',
          },
          {
            key: 'total',
            label: activeFilters > 0 ? 'In this view' : 'All time',
            note: summary ? `${summary.total.count} expenses` : 'Every expense',
            value: Number(summary?.total.amount ?? 0),
            display: formatCurrency(summary?.total.amount ?? 0),
            icon: Receipt,
            tone: 'destructive',
          },
          {
            key: 'commission',
            label: 'Commission payouts',
            note: summary ? `${summary.commission.count} from settlements` : 'From settlements',
            value: Number(summary?.commission.amount ?? 0),
            display: formatCurrency(summary?.commission.amount ?? 0),
            icon: HandCoins,
            tone: 'warning',
            onClick: () => setFilters({ kind: kind === 'COMMISSION' ? 'all' : 'COMMISSION' }),
            active: kind === 'COMMISSION',
          },
        ]}
      />

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="All expenses"
          description={
            data ? `${data.meta.total} ${data.meta.total === 1 ? 'expense' : 'expenses'}, newest first` : undefined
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
              placeholder="Expense or note"
              label="Search expenses"
              className="lg:max-w-sm"
            />
            <DateRangeField from={dateFrom} to={dateTo} onChange={(from, to) => setFilters({ from, to })} />
          </div>
          <div className="flex flex-col gap-3 xl:flex-row xl:flex-wrap xl:items-center xl:gap-x-5">
            <DateChips from={dateFrom} to={dateTo} onChange={(from, to) => setFilters({ from, to })} />
            <ChoiceChips
              label="Show"
              value={kind}
              onChange={(value) => setFilters({ kind: value })}
              options={[
                { value: 'all', label: 'All' },
                { value: 'OTHER', label: 'Everyday costs' },
                { value: 'COMMISSION', label: 'Commission payouts', dot: 'bg-warning' },
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {types.length > 0 && (
              <ChoiceChips
                label="Type"
                value={category || 'all'}
                onChange={(value) => setFilters({ cat: value === 'all' ? '' : value })}
                options={[
                  { value: 'all', label: 'All' },
                  ...types.map((t) => ({ value: t.name, label: t.count ? `${t.name} ${t.count}` : t.name })),
                ]}
              />
            )}
            <Button variant="outline" size="sm" className="rounded-full" onClick={() => setTypesOpen(true)}>
              <Tag />
              {types.length > 0 ? 'Manage types' : 'Add expense types'}
            </Button>
          </div>
        </div>

        {isLoading ? (
          <TableSkeleton rows={5} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : !data || data.data.length === 0 ? (
          activeFilters > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching expenses"
              description="Try other filters"
              action={
                <Button variant="outline" size="sm" onClick={clearAll}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Receipt}
              title="No expenses yet"
              description="Add a business cost like rent or electricity"
              action={
                <Button size="sm" onClick={() => setForm({ open: true })}>
                  <Plus />
                  Add expense
                </Button>
              }
            />
          )
        ) : (
          <>
            <div className={cn('hidden md:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-32">Date</TableHead>
                    <TableHead>Expense</TableHead>
                    {showEach && <TableHead className="w-36 text-right">Each investor</TableHead>}
                    <TableHead className="w-40 text-right">Amount</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((expense) => (
                    <TableRow key={expense.id}>
                      <TableCell className="whitespace-nowrap text-muted-foreground">
                        {formatDate(expense.expenseDate)}
                      </TableCell>
                      <TableCell className="whitespace-normal">{what(expense)}</TableCell>
                      {showEach && (
                        <TableCell className="text-right text-sm text-muted-foreground tabular-nums">
                          {formatCurrency(split.each(Number(expense.amount)))}
                        </TableCell>
                      )}
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatCurrency(expense.amount)}
                      </TableCell>
                      <TableCell>{menu(expense)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 md:hidden', isFetching && 'opacity-60')}>
              {data.data.map((expense) => (
                <li key={expense.id} className="rounded-xl border border-border bg-card p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">{what(expense)}</div>
                    {menu(expense, '-mr-2 -mt-1 shrink-0')}
                  </div>
                  <div className="mt-2.5 flex items-end justify-between gap-3 rounded-lg bg-muted/50 p-2.5">
                    <div className="text-xs text-muted-foreground">
                      <p>{formatDate(expense.expenseDate)}</p>
                      {showEach && (
                        <p className="tabular-nums">{formatCurrency(split.each(Number(expense.amount)))} each</p>
                      )}
                    </div>
                    <span className="shrink-0 text-base font-semibold tabular-nums">
                      {formatCurrency(expense.amount)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>

            <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/40 px-4 py-3 text-sm sm:px-5 md:pr-16">
              <span className="text-muted-foreground">
                This page, {data.data.length} {data.data.length === 1 ? 'expense' : 'expenses'}
              </span>
              <span className="font-semibold tabular-nums text-foreground">{formatCurrency(pageTotal)}</span>
            </div>
            <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />
          </>
        )}
      </div>

      <ExpenseTypesDialog open={typesOpen} onOpenChange={setTypesOpen} />
      <ExpenseFormDialog
        open={form.open}
        onOpenChange={(open) => setForm((prev) => ({ ...prev, open }))}
        expense={form.expense}
      />

      <AlertDialog open={!!deletingExpense} onOpenChange={(open) => !open && setDeletingExpense(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this expense?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed for good and the amount goes back into cash on hand
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deletingExpense && (
            <dl className="space-y-1.5 rounded-xl border border-border bg-muted/40 p-3 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">For</dt>
                <dd className="truncate font-medium">{deletingExpense.description}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">Date</dt>
                <dd className="font-medium">{formatDate(deletingExpense.expenseDate)}</dd>
              </div>
              <div className="flex justify-between gap-3 border-t border-border pt-1.5">
                <dt className="text-muted-foreground">Amount</dt>
                <dd className="font-semibold tabular-nums">{formatCurrency(deletingExpense.amount)}</dd>
              </div>
            </dl>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteExpense.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete expense
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
