'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleCheck,
  FileText,
  HandCoins,
  Mail,
  Phone,
  ReceiptText,
  Search,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  Undo2,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { PageSkeleton, TableSkeleton } from '@/components/loading-state';
import { ChequeStatusBadge } from '@/components/status-badge';
import { RowActionsMenu, StatusMenuBadge } from '@/components/row-actions';
import { Rise } from '@/components/admin/dashboard/rise';
import { ChoiceChips, ClearFiltersButton, DateRangeField, SearchField } from '@/components/filters/list-filters';
import { SettlementFormDialog } from '@/components/admin/settlement-form-dialog';
import { PaymentCategoryPicker } from '@/components/admin/payment-category-picker';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { RefundFormDialog } from '@/components/admin/refund-form-dialog';
import { useRefundRowActions } from '@/components/admin/refund-row-actions';
import {
  useDeleteSettlement,
  useSupplierCreditDetail,
  useSupplierSettlements,
  useUpdateChequeStatus,
  usePaymentCategories,
  useUpdateSettlementCategory,
} from '@/hooks/use-credits';
import { usePurchases } from '@/hooks/use-purchases';
import { usePurchaseReturns } from '@/hooks/use-purchase-returns';
import { useRefunds } from '@/hooks/use-refunds';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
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
import { getErrorMessage } from '@/lib/api/error';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import { ChequeViewButton, refundCheque, refundDetails, supplierPaymentCheque } from '@/components/cheque/cheque-view';
import type { ChequeStatus, PaymentMode, PurchaseReturn, SupplierPayment } from '@/lib/api/types';

const DAY_MS = 24 * 60 * 60 * 1000;

const ACTION_GRID =
  'grid grid-cols-2 gap-2.5 empty:hidden *:min-w-0 *:px-2.5 max-sm:*:min-h-11 max-sm:*:whitespace-normal max-sm:*:text-center [&>*:last-child:nth-child(odd)]:col-span-2 sm:flex sm:flex-wrap sm:items-center sm:*:px-4';
const HERO_SECONDARY =
  'border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/50';
const HERO_PRIMARY = 'bg-white text-brand-navy shadow-sm hover:bg-slate-100 focus-visible:ring-white/50';

type Tab = 'payments' | 'bills' | 'returns' | 'refunds';
const TABS: Tab[] = ['payments', 'bills', 'returns', 'refunds'];

const MODE_LABEL: Record<PaymentMode, string> = { CASH: 'Cash', CHEQUE: 'Cheque', BANK_TRANSFER: 'Bank transfer' };

/** Cleared or bounced cheques go back to pending only within a day of the change. */
function canRevertToPending(payment: SupplierPayment, now: number) {
  if (payment.mode !== 'CHEQUE') return false;
  if (payment.chequeStatus !== 'CLEARED' && payment.chequeStatus !== 'RETURNED') return false;
  if (!payment.chequeStatusUpdatedAt) return false;
  return now - new Date(payment.chequeStatusUpdatedAt).getTime() <= DAY_MS;
}

function canDeleteSettlement(payment: SupplierPayment, now: number) {
  return now - new Date(payment.createdAt).getTime() <= DAY_MS;
}

// A [supplierId] route renders per request, so useSearchParams needs no Suspense here
// (a wrapper made the server and client trees differ).
export default function SupplierCreditPage() {
  const { supplierId } = useParams<{ supplierId: string }>();
  const router = useRouter();
  const params = useSearchParams();
  const rawTab = params.get('tab') as Tab | null;
  const { data, isLoading, isError, error, refetch, dataUpdatedAt } = useSupplierCreditDetail(supplierId);

  const [settlementOpen, setSettlementOpen] = useState(false);
  const [refundFormOpen, setRefundFormOpen] = useState(false);

  // Counts for the tab labels (one row each, cheap).
  const purchasesCount = usePurchases({ supplierId, page: 1, limit: 1 });
  const returnsCount = usePurchaseReturns({ supplierId, page: 1, limit: 1 });
  const refundsCount = useRefunds({ supplierId, page: 1, limit: 1 });
  const paymentsCount = useSupplierSettlements(supplierId, { page: 1, limit: 1 });
  const pendingCheques = useSupplierSettlements(supplierId, {
    page: 1,
    limit: 1,
    mode: 'CHEQUE',
    chequeStatus: 'PENDING',
  });

  if (isError) {
    return (
      <div className="space-y-6">
        <Button variant="ghost" size="sm" onClick={() => router.back()} className="-ml-2">
          <ArrowLeft /> Back
        </Button>
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <QueryErrorState error={error} onRetry={() => refetch()} />
        </div>
      </div>
    );
  }
  if (isLoading || !data) return <PageSkeleton />;

  const balance = Number(data.creditBalance);
  const owedToUs = balance < 0 ? -balance : 0;
  const refundTotal = refundsCount.data?.meta.total ?? 0;
  const showRefunds = owedToUs > 0 || refundTotal > 0;
  const tabs = TABS.filter((t) => t !== 'refunds' || showRefunds);
  const tab: Tab = rawTab && tabs.includes(rawTab) ? rawTab : 'payments';
  const pendingCount = pendingCheques.data?.meta.total ?? 0;

  function setTab(next: Tab) {
    const url = new URL(window.location.href);
    if (next === 'payments') url.searchParams.delete('tab');
    else url.searchParams.set('tab', next);
    window.history.replaceState(null, '', url);
  }

  const tabCount: Record<Tab, number | undefined> = {
    payments: paymentsCount.data?.meta.total,
    bills: purchasesCount.data?.meta.total,
    returns: returnsCount.data?.meta.total,
    refunds: refundsCount.data?.meta.total,
  };
  const tabLabel: Record<Tab, string> = {
    payments: 'Payments',
    bills: 'Bills',
    returns: 'Returns',
    refunds: 'Paid back',
  };

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <Rise
        step={0}
        className="relative isolate rounded-2xl border border-white/10 bg-brand-navy p-4 text-white shadow-lg shadow-brand-navy/20 sm:p-6"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 rounded-2xl bg-[radial-gradient(ellipse_at_top_right,#2357e6_0%,transparent_70%)] opacity-35"
        />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          className="-ml-2 mb-4 text-white/80 hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft aria-hidden="true" /> Back
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20 sm:size-12"
            >
              <Wallet className="size-5" />
            </div>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{data.supplier.name}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/75">
                {data.supplier.contact && <span>{data.supplier.contact}</span>}
                {data.supplier.phone && (
                  <a href={`tel:${data.supplier.phone}`} className="inline-flex items-center gap-1.5 hover:text-white">
                    <Phone aria-hidden="true" className="size-3.5" />
                    {data.supplier.phone}
                  </a>
                )}
                {data.supplier.email && (
                  <a
                    href={`mailto:${data.supplier.email}`}
                    className="inline-flex min-w-0 items-center gap-1.5 hover:text-white"
                  >
                    <Mail aria-hidden="true" className="size-3.5 shrink-0" />
                    <span className="truncate">{data.supplier.email}</span>
                  </a>
                )}
              </div>
            </div>
          </div>
          <div className="text-left sm:text-right">
            <p className="text-xs font-medium uppercase tracking-wide text-white/60">
              {balance > 0 ? 'You owe them' : balance < 0 ? 'They owe you' : 'Balance'}
            </p>
            <p className="mt-0.5 text-3xl font-bold tracking-tight tabular-nums">
              {balance === 0 ? 'Settled up' : formatCurrency(Math.abs(balance))}
            </p>
            {pendingCount > 0 && (
              <p className="mt-1 text-xs text-white/70">
                {pendingCount} {pendingCount === 1 ? 'cheque' : 'cheques'} still to clear
              </p>
            )}
          </div>
        </div>
        <div className="mt-5 border-t border-white/15 pt-4">
          <div className={ACTION_GRID}>
            <Button className={HERO_PRIMARY} onClick={() => setSettlementOpen(true)}>
              <HandCoins />
              Pay supplier
            </Button>
            {owedToUs > 0 && (
              <Button variant="outline" className={HERO_SECONDARY} onClick={() => setRefundFormOpen(true)}>
                <Undo2 />
                Record money back
              </Button>
            )}
            <Button variant="outline" className={HERO_SECONDARY} asChild>
              <Link href={`/admin/suppliers/${supplierId}/statement`}>
                <FileText />
                Statement
              </Link>
            </Button>
            <Button variant="outline" className={HERO_SECONDARY} asChild>
              <Link href={`/admin/purchases?supplierId=${supplierId}`}>
                <ShoppingBag />
                Purchases
              </Link>
            </Button>
          </div>
        </div>
      </Rise>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-3 lg:items-start">
        <div className="min-w-0 lg:order-2 lg:sticky lg:top-6">
          <BalanceCard data={data} />
        </div>

        <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-card shadow-xs lg:col-span-2">
          <div className="border-b border-border p-3 sm:p-4">
            <div
              role="tablist"
              aria-label="Account sections"
              className={cn('grid gap-1 rounded-xl bg-muted p-1', tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3')}
            >
              {tabs.map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={cn(
                    'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors',
                    tab === t ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span className="truncate">{tabLabel[t]}</span>
                  {tabCount[t] !== undefined && (
                    <span className="hidden rounded-full bg-muted-foreground/10 px-1.5 text-[11px] tabular-nums sm:inline">
                      {tabCount[t]}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          {tab === 'payments' && (
            <PaymentsTab supplierId={supplierId} supplierName={data.supplier.name} now={dataUpdatedAt} />
          )}
          {tab === 'bills' && <BillsTab supplierId={supplierId} />}
          {tab === 'returns' && <ReturnsTab supplierId={supplierId} />}
          {tab === 'refunds' && (
            <RefundsTab supplierId={supplierId} supplierName={data.supplier.name} owedToUs={owedToUs} />
          )}
        </div>
      </div>

      <RefundFormDialog
        open={refundFormOpen}
        onOpenChange={setRefundFormOpen}
        supplier={{ id: data.supplier.id, name: data.supplier.name }}
      />
      <SettlementFormDialog
        open={settlementOpen}
        onOpenChange={setSettlementOpen}
        supplierId={data.supplier.id}
        supplierName={data.supplier.name}
        creditBalance={data.creditBalance}
      />
    </div>
  );
}

/** How the balance adds up: bought, plus replacements, less returns, transport and payments. */
function BalanceCard({ data }: { data: NonNullable<ReturnType<typeof useSupplierCreditDetail>['data']> }) {
  const balance = Number(data.creditBalance);
  const lines: { label: string; value: number; sign: '+' | '−' }[] = [
    { label: 'Bought', value: Number(data.totalPurchases), sign: '+' },
    { label: 'Replacement goods', value: Number(data.totalReplacements ?? 0), sign: '+' },
    { label: 'Returned to them', value: Number(data.totalReturns), sign: '−' },
    { label: 'Transport', value: Number(data.totalTransportCharges), sign: '−' },
    { label: 'Paid to them', value: Number(data.totalSettled), sign: '−' },
    { label: 'Paid back to you', value: Number(data.totalRefundsReceived ?? 0), sign: '+' },
  ];
  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2">
          <ReceiptText aria-hidden="true" className="size-4 text-primary" />
          How the balance adds up
        </CardTitle>
      </CardHeader>
      <CardContent>
        <dl className="space-y-2 text-sm">
          {lines
            .filter((l, i) => i === 0 || l.value > 0)
            .map((l) => (
              <div key={l.label} className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{l.label}</dt>
                <dd className="font-medium tabular-nums">
                  {l.sign === '−' && l.value > 0 ? 'less ' : ''}
                  {formatCurrency(l.value)}
                </dd>
              </div>
            ))}
          <div className="flex justify-between gap-3 border-t border-border pt-2.5 text-base">
            <dt className="font-semibold">{balance > 0 ? 'You owe' : balance < 0 ? 'They owe you' : 'Balance'}</dt>
            <dd
              className={cn(
                'font-bold tabular-nums',
                balance > 0 ? 'text-destructive' : balance < 0 ? 'text-success' : 'text-muted-foreground',
              )}
            >
              {balance === 0 ? 'Settled up' : formatCurrency(Math.abs(balance))}
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-xs text-muted-foreground">
          Cheques count as paid when given; a bounced cheque goes back on the balance
        </p>
      </CardContent>
    </Card>
  );
}

function TabFilters({ children, onClear, count }: { children: React.ReactNode; onClear: () => void; count: number }) {
  return (
    <div className="flex flex-col gap-3 border-b border-border p-3 sm:p-4 xl:flex-row xl:flex-wrap xl:items-center">
      {children}
      <ClearFiltersButton count={count} onClear={onClear} />
    </div>
  );
}

function PaymentsTab({ supplierId, supplierName, now }: { supplierId: string; supplierName: string; now: number }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim());
  const [mode, setMode] = useState<PaymentMode | 'all'>('all');
  const [status, setStatus] = useState<ChequeStatus | 'all'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sortBy, setSortBy] = useState<'paymentDate' | 'chequeDepositDate'>('paymentDate');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [revertPayment, setRevertPayment] = useState<SupplierPayment | null>(null);
  const [deletePayment, setDeletePayment] = useState<SupplierPayment | null>(null);
  const [category, setCategory] = useState<string>('all');
  const [categoryPayment, setCategoryPayment] = useState<SupplierPayment | null>(null);
  const updateChequeStatus = useUpdateChequeStatus();
  const deleteSettlement = useDeleteSettlement();
  const { data: categories = [] } = usePaymentCategories();

  const active =
    Number(!!search) +
    Number(mode !== 'all') +
    Number(status !== 'all') +
    Number(category !== 'all') +
    Number(!!(from || to));
  const { data, isLoading, isFetching, isError, error, refetch } = useSupplierSettlements(supplierId, {
    page,
    limit: 10,
    search: debounced || undefined,
    mode: mode === 'all' ? undefined : mode,
    chequeStatus: status === 'all' ? undefined : status,
    categoryId: category === 'all' ? undefined : category,
    dateFrom: from || undefined,
    dateTo: to || undefined,
    sortBy,
    sortOrder,
  });
  // Chips for the categories this supplier's payments use, with counts.
  const counts = new Map((data?.categoryCounts ?? []).map((row) => [row.categoryId ?? 'NONE', row.count]));
  const usedCategories = categories.filter((c) => (counts.get(c.id) ?? 0) > 0);
  const uncategorized = counts.get('NONE') ?? 0;

  function clear() {
    setSearch('');
    setMode('all');
    setStatus('all');
    setCategory('all');
    setFrom('');
    setTo('');
    setPage(1);
  }

  function markCheque(paymentId: string, next: ChequeStatus) {
    updateChequeStatus.mutate(
      { paymentId, status: next },
      {
        onSuccess: () =>
          toast.success(
            next === 'CLEARED'
              ? 'Cheque marked cleared'
              : next === 'RETURNED'
                ? 'Cheque marked bounced, the amount is back on the balance'
                : 'Cheque back to pending',
          ),
        onError: (e) => toast.error(getErrorMessage(e)),
      },
    );
  }

  function statusControl(payment: SupplierPayment) {
    if (payment.mode !== 'CHEQUE' || !payment.chequeStatus) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-success">
          <CircleCheck aria-hidden="true" className="size-3.5" /> Paid
        </span>
      );
    }
    if (payment.chequeStatus !== 'PENDING' && !canRevertToPending(payment, now)) {
      return (
        <span title="Final; it could go back to pending only within a day of the change">
          <ChequeStatusBadge status={payment.chequeStatus} />
        </span>
      );
    }
    const options =
      payment.chequeStatus === 'PENDING'
        ? [
            { label: 'Pending', current: true, onSelect: () => undefined },
            { label: 'Mark cleared', onSelect: () => markCheque(payment.id, 'CLEARED') },
            { label: 'Mark bounced', destructive: true, onSelect: () => markCheque(payment.id, 'RETURNED') },
          ]
        : [{ label: 'Back to pending', onSelect: () => setRevertPayment(payment) }];
    return (
      <StatusMenuBadge
        label="Change cheque status"
        busy={updateChequeStatus.isPending && updateChequeStatus.variables?.paymentId === payment.id}
        badge={<ChequeStatusBadge status={payment.chequeStatus} />}
        options={options}
      />
    );
  }

  function actions(payment: SupplierPayment, className?: string) {
    return (
      <RowActionsMenu
        label="Payment actions"
        className={className}
        groups={[
          [
            {
              label: payment.category ? 'Change what it was for' : 'Set what it was for',
              icon: Tag,
              onSelect: () => setCategoryPayment(payment),
            },
          ],
          [
            {
              label: 'Delete payment',
              icon: Trash2,
              destructive: true,
              hidden: !canDeleteSettlement(payment, now),
              onSelect: () => setDeletePayment(payment),
            },
          ],
        ]}
      />
    );
  }

  const paymentLine = (payment: SupplierPayment) => (
    <div className="min-w-0">
      {payment.category && (
        <span className="mb-0.5 inline-flex max-w-full items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
          <Tag className="size-3 shrink-0" />
          <span className="truncate">{payment.category.name}</span>
        </span>
      )}
      <p className="font-medium text-foreground">
        {MODE_LABEL[payment.mode]}
        {payment.reference && (
          <span className="ml-1.5 font-mono text-xs font-normal text-muted-foreground">
            {payment.mode === 'CHEQUE' ? `No ${payment.reference}` : payment.reference}
          </span>
        )}
      </p>
      <p className="truncate text-xs text-muted-foreground">
        {[
          payment.bankName,
          payment.chequeDepositDate && `deposit ${formatDate(payment.chequeDepositDate)}`,
          payment.remarks,
        ]
          .filter(Boolean)
          .join(' · ') || 'No note'}
      </p>
      {payment.mode === 'CHEQUE' && (
        <ChequeViewButton
          className="mt-1"
          cheque={supplierPaymentCheque(payment, supplierName)}
          details={payment.remarks ? [{ label: 'Note', value: payment.remarks }] : []}
          title={payment.reference ? `Cheque No ${payment.reference}` : 'Cheque'}
        />
      )}
    </div>
  );

  return (
    <>
      <TabFilters count={active} onClear={clear}>
        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Cheque number or reference"
          label="Search payments"
          className="xl:max-w-64"
        />
        {(usedCategories.length > 0 || category !== 'all') && (
          <ChoiceChips
            label="For"
            value={category}
            onChange={(v) => {
              setCategory(v);
              setPage(1);
            }}
            options={[
              { value: 'all', label: 'All' },
              ...usedCategories.map((c) => ({ value: c.id, label: `${c.name} ${counts.get(c.id) ?? 0}` })),
              ...(uncategorized > 0 ? [{ value: 'NONE', label: `No category ${uncategorized}` }] : []),
            ]}
          />
        )}
        <ChoiceChips
          label="Paid by"
          value={mode}
          onChange={(v) => {
            setMode(v);
            if (v !== 'CHEQUE') setStatus('all');
            setPage(1);
          }}
          options={[
            { value: 'all', label: 'All' },
            { value: 'CASH', label: 'Cash' },
            { value: 'BANK_TRANSFER', label: 'Bank' },
            { value: 'CHEQUE', label: 'Cheque' },
          ]}
        />
        <ChoiceChips
          label="Cheque"
          value={status}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: 'Any' },
            { value: 'PENDING', label: 'To clear', dot: 'bg-warning' },
            { value: 'CLEARED', label: 'Cleared', dot: 'bg-success' },
            { value: 'RETURNED', label: 'Bounced', dot: 'bg-destructive' },
          ]}
        />
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeField
            from={from}
            to={to}
            onChange={(f, t) => {
              setFrom(f);
              setTo(t);
              setPage(1);
            }}
          />
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setSortBy((v) => (v === 'paymentDate' ? 'chequeDepositDate' : 'paymentDate'));
              setPage(1);
            }}
          >
            {sortBy === 'paymentDate' ? 'By payment date' : 'By deposit date'}
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            aria-label={sortOrder === 'desc' ? 'Newest first' : 'Oldest first'}
            title={sortOrder === 'desc' ? 'Newest first' : 'Oldest first'}
            onClick={() => {
              setSortOrder((v) => (v === 'desc' ? 'asc' : 'desc'));
              setPage(1);
            }}
          >
            {sortOrder === 'desc' ? <ArrowDown /> : <ArrowUp />}
          </Button>
        </div>
      </TabFilters>

      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : !data || data.data.length === 0 ? (
        active > 0 ? (
          <EmptyState icon={Search} title="No matching payments" description="Try other filters" />
        ) : (
          <EmptyState
            icon={HandCoins}
            title="No payments yet"
            description="Pay supplier records cash, bank or cheque"
          />
        )
      ) : (
        <>
          {data.filteredTotals && (
            <FilteredTotal
              totals={data.filteredTotals}
              label={
                category === 'all'
                  ? 'All payments'
                  : category === 'NONE'
                    ? 'No category'
                    : (categories.find((c) => c.id === category)?.name ?? 'This category')
              }
              filtered={active - Number(category !== 'all') > 0}
              busy={isFetching}
            />
          )}
          <div className={cn('hidden md:block', isFetching && 'opacity-60 transition-opacity')}>
            <Table className="table-fixed">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Date</TableHead>
                  <TableHead>Payment</TableHead>
                  <TableHead className="w-36">Status</TableHead>
                  <TableHead className="w-36 text-right">Amount</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.data.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="whitespace-nowrap">{formatDate(payment.paymentDate)}</TableCell>
                    <TableCell className="whitespace-normal">{paymentLine(payment)}</TableCell>
                    <TableCell>{statusControl(payment)}</TableCell>
                    <TableCell
                      className={cn(
                        'text-right font-semibold tabular-nums',
                        payment.chequeStatus === 'RETURNED' && 'text-muted-foreground line-through',
                      )}
                    >
                      {formatCurrency(payment.amount)}
                    </TableCell>
                    <TableCell>{actions(payment)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className={cn('space-y-2 p-3 md:hidden', isFetching && 'opacity-60')}>
            {data.data.map((payment) => (
              <li key={payment.id} data-cheque-row className="rounded-xl border border-border p-3.5">
                <div className="flex items-start justify-between gap-3">
                  {paymentLine(payment)}
                  <span
                    className={cn(
                      'shrink-0 font-semibold tabular-nums',
                      payment.chequeStatus === 'RETURNED' && 'text-muted-foreground line-through',
                    )}
                  >
                    {formatCurrency(payment.amount)}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2.5">
                  <span className="text-xs text-muted-foreground">{formatDate(payment.paymentDate)}</span>
                  <div className="flex items-center gap-1">
                    {statusControl(payment)}
                    {actions(payment, '-mr-2')}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <PaginationBar meta={data.meta} onPageChange={setPage} />
        </>
      )}

      <AlertDialog open={!!revertPayment} onOpenChange={(open) => !open && setRevertPayment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Put this cheque back to pending?</AlertDialogTitle>
            <AlertDialogDescription>
              It shows as {revertPayment?.chequeStatus === 'RETURNED' ? 'bounced' : 'cleared'} now. Back to pending lets
              you mark it again; this is allowed only within a day of the last change
            </AlertDialogDescription>
          </AlertDialogHeader>
          {revertPayment && <PaymentBox payment={revertPayment} />}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep as is</AlertDialogCancel>
            <AlertDialogAction
              disabled={updateChequeStatus.isPending}
              onClick={() => {
                if (revertPayment) markCheque(revertPayment.id, 'PENDING');
                setRevertPayment(null);
              }}
            >
              Back to pending
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <PaymentCategoryDialog payment={categoryPayment} onClose={() => setCategoryPayment(null)} />
      <AlertDialog open={!!deletePayment} onOpenChange={(open) => !open && setDeletePayment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this payment?</AlertDialogTitle>
            <AlertDialogDescription>
              It is removed for good and the amount goes back on what you owe. Allowed only within a day of recording it
            </AlertDialogDescription>
          </AlertDialogHeader>
          {deletePayment && <PaymentBox payment={deletePayment} />}
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleteSettlement.isPending}
              className={buttonVariants({ variant: 'destructive' })}
              onClick={() => {
                if (!deletePayment) return;
                deleteSettlement.mutate(deletePayment.id, {
                  onSuccess: () => toast.success('Payment deleted'),
                  onError: (e) => toast.error(getErrorMessage(e)),
                });
                setDeletePayment(null);
              }}
            >
              Delete payment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function PaymentBox({ payment }: { payment: SupplierPayment }) {
  return (
    <dl className="space-y-1.5 rounded-xl border border-border bg-muted/40 p-3 text-sm">
      <div className="flex justify-between gap-3">
        <dt className="text-muted-foreground">Paid by</dt>
        <dd className="font-medium">
          {MODE_LABEL[payment.mode]}
          {payment.reference ? ` ${payment.reference}` : ''}
        </dd>
      </div>
      {payment.bankName && (
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Bank</dt>
          <dd className="truncate font-medium">{payment.bankName}</dd>
        </div>
      )}
      <div className="flex justify-between gap-3">
        <dt className="text-muted-foreground">Date</dt>
        <dd className="font-medium">{formatDate(payment.paymentDate)}</dd>
      </div>
      <div className="flex justify-between gap-3 border-t border-border pt-1.5">
        <dt className="text-muted-foreground">Amount</dt>
        <dd className="font-semibold tabular-nums">{formatCurrency(payment.amount)}</dd>
      </div>
    </dl>
  );
}

function BillsTab({ supplierId }: { supplierId: string }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim());
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const active = Number(!!search) + Number(!!(from || to));
  const { data, isLoading, isFetching, isError, error, refetch } = usePurchases({
    supplierId,
    page,
    limit: 10,
    search: debounced || undefined,
    dateFrom: from || undefined,
    dateTo: to || undefined,
  });

  return (
    <>
      <TabFilters
        count={active}
        onClear={() => {
          setSearch('');
          setFrom('');
          setTo('');
          setPage(1);
        }}
      >
        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Bill number"
          label="Search bills"
          className="xl:max-w-64"
        />
        <DateRangeField
          from={from}
          to={to}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
            setPage(1);
          }}
        />
      </TabFilters>
      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : !data || data.data.length === 0 ? (
        active > 0 ? (
          <EmptyState icon={Search} title="No matching bills" description="Try other filters" />
        ) : (
          <EmptyState icon={Truck} title="No bills yet" />
        )
      ) : (
        <>
          <ul className={cn('divide-y divide-border', isFetching && 'opacity-60')}>
            {data.data.map((purchase) => {
              const units = purchase.items.reduce((s, i) => s + i.quantity, 0);
              const transport = Number(purchase.transportCharges);
              return (
                <li key={purchase.id}>
                  <Link
                    href={`/admin/purchases/${purchase.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-primary">
                        {purchase.invoiceNumber}
                        {purchase.cancelledAt && <Badge variant="destructive">Cancelled</Badge>}
                      </p>
                      <p className="truncate text-xs text-muted-foreground">
                        {formatDate(purchase.purchaseDate)} · {units} {units === 1 ? 'unit' : 'units'}
                        {transport > 0 && ` · transport ${formatCurrency(transport)}`}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'shrink-0 font-semibold tabular-nums',
                        purchase.cancelledAt && 'text-muted-foreground line-through',
                      )}
                    >
                      {formatCurrency(purchase.totalValue)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <PaginationBar meta={data.meta} onPageChange={setPage} />
        </>
      )}
    </>
  );
}

function ReturnsTab({ supplierId }: { supplierId: string }) {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debounced = useDebouncedValue(search.trim());
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const active = Number(!!search) + Number(!!(from || to));
  const { data, isLoading, isFetching, isError, error, refetch } = usePurchaseReturns({
    supplierId,
    page,
    limit: 10,
    search: debounced || undefined,
    dateFrom: from || undefined,
    dateTo: to || undefined,
  });

  const fromBill = (r: PurchaseReturn) =>
    r.purchase ? (
      <Link href={`/admin/purchases/${r.purchase.id}`} className="text-primary hover:underline">
        bill {r.purchase.invoiceNumber}
      </Link>
    ) : (
      <span>from stock</span>
    );

  return (
    <>
      <TabFilters
        count={active}
        onClear={() => {
          setSearch('');
          setFrom('');
          setTo('');
          setPage(1);
        }}
      >
        <SearchField
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Return number or reason"
          label="Search returns"
          className="xl:max-w-64"
        />
        <DateRangeField
          from={from}
          to={to}
          onChange={(f, t) => {
            setFrom(f);
            setTo(t);
            setPage(1);
          }}
        />
      </TabFilters>
      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : !data || data.data.length === 0 ? (
        active > 0 ? (
          <EmptyState icon={Search} title="No matching returns" description="Try other filters" />
        ) : (
          <EmptyState
            icon={Undo2}
            title="No returns yet"
            description="Send goods back from the bill they came on, so it knows what is left"
          />
        )
      ) : (
        <>
          <ul className={cn('divide-y divide-border', isFetching && 'opacity-60')}>
            {data.data.map((r) => {
              const units = r.items.reduce((s, i) => s + i.quantity, 0);
              return (
                <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 font-medium">
                      {r.returnNumber}
                      {r.isCancellation && <Badge variant="muted">Cancelled bill</Badge>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{r.reason}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(r.returnDate)} · {units} {units === 1 ? 'unit' : 'units'} · {fromBill(r)}
                    </p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-destructive">
                    less {formatCurrency(r.totalAmount)}
                  </span>
                </li>
              );
            })}
          </ul>
          <PaginationBar meta={data.meta} onPageChange={setPage} />
        </>
      )}
    </>
  );
}

function RefundsTab({
  supplierId,
  supplierName,
  owedToUs,
}: {
  supplierId: string;
  supplierName: string;
  owedToUs: number;
}) {
  const [page, setPage] = useState(1);
  const refundActions = useRefundRowActions();
  const { data, isLoading, isFetching, isError, error, refetch } = useRefunds({ supplierId, page, limit: 10 });

  return (
    <>
      <p className="border-b border-border px-4 py-3 text-xs text-muted-foreground sm:px-5">
        Money {supplierName} paid back to you. A cheque counts in cash on hand once it is cleared
      </p>
      {isLoading ? (
        <TableSkeleton rows={3} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : !data || data.data.length === 0 ? (
        <EmptyState
          icon={HandCoins}
          title="Nothing paid back yet"
          description={`${supplierName} owes you ${formatCurrency(owedToUs)}. Record it when it comes in`}
        />
      ) : (
        <>
          <ul className={cn('divide-y divide-border', isFetching && 'opacity-60')}>
            {data.data.map((refund) => (
              <li
                key={refund.id}
                className={cn(
                  'flex items-start justify-between gap-3 px-4 py-3 sm:px-5',
                  refund.cancelledAt && 'opacity-60',
                )}
              >
                <div className="min-w-0">
                  <p className="font-medium">{refund.refundNumber}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(refund.refundDate)} ·{' '}
                    {refund.mode === 'BANK_TRANSFER' ? 'Bank transfer' : refund.mode === 'CHEQUE' ? 'Cheque' : 'Cash'}
                    {refund.mode === 'CHEQUE' && refund.chequeNumber ? ` No ${refund.chequeNumber}` : ''}
                    {refund.purchase && (
                      <>
                        {' · '}
                        <Link href={`/admin/purchases/${refund.purchase.id}`} className="text-primary hover:underline">
                          bill {refund.purchase.invoiceNumber}
                        </Link>
                      </>
                    )}
                  </p>
                  {refund.mode === 'CHEQUE' && (
                    <ChequeViewButton
                      className="mt-1"
                      cheque={refundCheque(refund)}
                      details={refundDetails(refund)}
                      title={refund.chequeNumber ? `Cheque No ${refund.chequeNumber}` : 'Cheque'}
                    />
                  )}
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {refundActions.statusControl(refund) ??
                      (!refund.cancelledAt && <span className="text-xs text-success">Received</span>)}
                    {refundActions.cancelledBadge(refund)}
                  </div>
                </div>
                <div className="flex shrink-0 items-start gap-1">
                  <span className={cn('font-semibold tabular-nums text-success', refund.cancelledAt && 'line-through')}>
                    {formatCurrency(refund.amount)}
                  </span>
                  {refundActions.menu(refund)}
                </div>
              </li>
            ))}
          </ul>
          <PaginationBar meta={data.meta} onPageChange={setPage} />
        </>
      )}
      {refundActions.dialogs}
    </>
  );
}

/** Sets or changes what a payment was for. Only the label changes; the balance stays the same. */
function PaymentCategoryDialog({ payment, onClose }: { payment: SupplierPayment | null; onClose: () => void }) {
  return (
    <Dialog open={!!payment} onOpenChange={(open) => !open && onClose()}>
      <DialogContent title="What was it for" className="max-w-sm">
        {payment && <PaymentCategoryBody key={payment.id} payment={payment} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

function PaymentCategoryBody({ payment, onClose }: { payment: SupplierPayment; onClose: () => void }) {
  const [categoryId, setCategoryId] = useState<string | null>(payment.categoryId ?? payment.category?.id ?? null);
  const update = useUpdateSettlementCategory();
  const unchanged = categoryId === (payment.categoryId ?? payment.category?.id ?? null);
  return (
    <>
      <DialogHeader>
        <DialogTitle>What was it for</DialogTitle>
        <DialogDescription>
          {formatCurrency(payment.amount)} paid {formatDate(payment.paymentDate)}. Only the label changes; the balance
          stays the same
        </DialogDescription>
      </DialogHeader>
      <PaymentCategoryPicker value={categoryId} onChange={(id) => setCategoryId(id)} />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={unchanged}
          loading={update.isPending}
          onClick={() =>
            update.mutate(
              { paymentId: payment.id, categoryId },
              {
                onSuccess: (saved) => {
                  toast.success(saved.category ? `Marked as ${saved.category.name}` : 'Category cleared');
                  onClose();
                },
                onError: (e) => toast.error(getErrorMessage(e)),
              },
            )
          }
        >
          Save
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Total of the payments the filters show, over every page: the "For"
 * category picked (or all), with the other filters applied. Bounced cheques
 * paid nothing, so they are left out and named apart.
 */
function FilteredTotal({
  totals,
  label,
  filtered,
  busy,
}: {
  totals: { count: number; amount: string; bouncedCount: number; bouncedAmount: string };
  label: string;
  filtered: boolean;
  busy: boolean;
}) {
  return (
    <div
      className={cn(
        'mx-3 my-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 md:mx-5',
        busy && 'opacity-60 transition-opacity',
      )}
      aria-live="polite"
    >
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          <Tag aria-hidden="true" className="size-3.5 shrink-0 text-primary" />
          <span className="truncate">{label}</span>
          {filtered && <span className="text-xs font-normal text-muted-foreground">· with the filters</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {totals.count} {totals.count === 1 ? 'payment' : 'payments'}, all pages
          {totals.bouncedCount > 0 &&
            ` · not counted: ${totals.bouncedCount} bounced ${totals.bouncedCount === 1 ? 'cheque' : 'cheques'} of ${formatCurrency(totals.bouncedAmount)}`}
        </p>
      </div>
      <p className="text-right">
        <span className="block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Total paid</span>
        <span className="text-lg font-semibold tabular-nums text-foreground">{formatCurrency(totals.amount)}</span>
      </p>
    </div>
  );
}
