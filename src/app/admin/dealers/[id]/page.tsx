'use client';

import { Fragment, Suspense, useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  AtSign,
  Building2,
  Copy,
  CreditCard,
  FileText,
  KeyRound,
  Pencil,
  Phone,
  PiggyBank,
  Receipt,
  ShoppingCart,
  Trash2,
  User,
  UserRound,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { AccountStatusBadge, OrderStatusBadge, PaymentStatusBadge } from '@/components/status-badge';
import { HeroKpiCard } from '@/components/admin/dashboard/hero-kpi-card';
import { PageHeader } from '@/components/page-header';
import { SectionHeader } from '@/components/section-header';
import { PageSkeleton, TableSkeleton } from '@/components/loading-state';
import { PaginationBar } from '@/components/pagination-bar';
import {
  ChoiceChips,
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  InvalidRangeNote,
  SearchField,
} from '@/components/filters/list-filters';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import type { ChequeStatus, DealerWallet, InvoiceStatusFilter, OrderStatus, PaymentMode } from '@/lib/api/types';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { DealerFormDialog } from '@/components/admin/dealer-form-dialog';
import { ChequeDepositNote, ChequeDetail, PAYMENT_MODE_LABELS } from '@/components/admin/cheque-deposit-note';
import { useDealer, useDeleteDealer, useResetDealerPassword } from '@/hooks/use-dealers';
import { useOrders } from '@/hooks/use-orders';
import { ExpandToggle, OrderLinesPanel } from '@/components/admin/order-lines-panel';
import { SerialsMissingPill } from '@/components/serials-missing';
import { useInvoices } from '@/hooks/use-invoices';
import { usePayments } from '@/hooks/use-payments';
import { useDealerWallet } from '@/hooks/use-dealer-wallet';
import { useRowLink } from '@/hooks/use-row-link';
import { getErrorMessage } from '@/lib/api/error';
import { displayPaymentStatus, invoiceMoney, leftToPayTone } from '@/lib/invoice-money';
import { DANGER_ACTION, PRIMARY_ACTION, SECONDARY_ACTION } from '@/lib/action-classes';
import { cn, formatCurrency, formatDate } from '@/lib/utils';

const TABS = ['orders', 'invoices', 'payments', 'wallet'] as const;
type Tab = (typeof TABS)[number];

/** Filters each tab keeps in the URL. Switching tab clears them. */
const FILTER_KEYS = ['q', 'status', 'mode', 'cheque', 'kind', 'dateFrom', 'dateTo', 'page'] as const;
const PAGE_SIZE = 10;

const ORDER_CHIPS: {
  value: OrderStatus | 'all';
  label: string;
  dot?: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval', dot: 'bg-warning' },
  { value: 'APPROVED', label: 'Approved', dot: 'bg-success' },
  { value: 'PACKED', label: 'Packed', dot: 'bg-info' },
  { value: 'DELIVERED', label: 'Delivered', dot: 'bg-purple' },
  { value: 'COMPLETED', label: 'Completed', dot: 'bg-success' },
  { value: 'REJECTED', label: 'Rejected', dot: 'bg-destructive' },
];

const INVOICE_CHIPS: {
  value: InvoiceStatusFilter | 'all';
  label: string;
  dot?: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'PENDING', label: 'Pending', dot: 'bg-muted-foreground' },
  { value: 'PARTIAL', label: 'Partial', dot: 'bg-warning' },
  { value: 'CHEQUE_PENDING', label: 'Cheque Pending', dot: 'bg-info' },
  { value: 'PAID', label: 'Paid', dot: 'bg-success' },
  { value: 'OVERDUE', label: 'Overdue', dot: 'bg-destructive' },
];

const MODE_CHIPS: { value: PaymentMode | 'all'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'CASH', label: 'Cash' },
  { value: 'CHEQUE', label: 'Cheque' },
  { value: 'BANK_TRANSFER', label: 'Bank transfer' },
];

const CHEQUE_CHIPS: {
  value: ChequeStatus | 'all';
  label: string;
  dot?: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'PENDING', label: 'Pending', dot: 'bg-warning' },
  { value: 'CLEARED', label: 'Cleared', dot: 'bg-success' },
  { value: 'RETURNED', label: 'Returned', dot: 'bg-destructive' },
];

type WalletKind = 'ADDED' | 'USED' | 'REFUNDED';
const WALLET_CHIPS: {
  value: WalletKind | 'all';
  label: string;
  dot?: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'ADDED', label: 'Added', dot: 'bg-success' },
  { value: 'USED', label: 'Used', dot: 'bg-warning' },
  { value: 'REFUNDED', label: 'Refunded', dot: 'bg-info' },
];

/** The value when it is one of the chips, else 'all'. */
function pick<T extends string>(value: string | null, chips: { value: T | 'all' }[]): T | 'all' {
  return chips.some((chip) => chip.value === value) ? (value as T) : 'all';
}

/** Grey pill under the title, as on the invoice page. */
const INFO_PILL = 'inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs text-foreground';

export default function DealerDetailPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} />}>
      <DealerDetailPageContent />
    </Suspense>
  );
}

function DealerDetailPageContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const openRow = useRowLink();

  // The open tab lives in the URL, so Back from an invoice or order returns to it.
  const tabParam = searchParams.get('tab') as Tab | null;
  const [tab, setTab] = useState<Tab>(tabParam && TABS.includes(tabParam) ? tabParam : 'orders');
  function changeTab(next: string) {
    setTab(next as Tab);
    const params = new URLSearchParams(window.location.search);
    for (const key of FILTER_KEYS) params.delete(key);
    if (next === 'orders') params.delete('tab');
    else params.set('tab', next);
    const query = params.toString();
    window.history.replaceState(null, '', query ? `?${query}` : window.location.pathname);
  }

  // Filters of the open tab, from the URL so Back from an invoice keeps them.
  const q = searchParams.get('q') ?? '';
  const search = useDebouncedValue(q.trim());
  const dateFrom = searchParams.get('dateFrom') ?? '';
  const dateTo = searchParams.get('dateTo') ?? '';
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const requestedPage = Number(searchParams.get('page') ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const orderStatus = pick(searchParams.get('status'), ORDER_CHIPS);
  const invoiceStatus = pick(searchParams.get('status'), INVOICE_CHIPS);
  const mode = pick(searchParams.get('mode'), MODE_CHIPS);
  const chequeStatus = pick(searchParams.get('cheque'), CHEQUE_CHIPS);
  const walletKind = pick(searchParams.get('kind'), WALLET_CHIPS);
  const searching = q.trim() !== search;
  const dateCount = dateFrom || dateTo ? 1 : 0;
  const filterCount = {
    orders: [q.trim(), orderStatus !== 'all', dateCount].filter(Boolean).length,
    invoices: [q.trim(), invoiceStatus !== 'all', dateCount].filter(Boolean).length,
    payments: [q.trim(), mode !== 'all', chequeStatus !== 'all', dateCount].filter(Boolean).length,
    wallet: walletKind !== 'all' ? 1 : 0,
  };

  /** Sets filters in the URL; any filter change goes back to page 1. */
  function setFilters(updates: Partial<Record<(typeof FILTER_KEYS)[number], string>>) {
    const url = new URL(window.location.href);
    if (!('page' in updates)) url.searchParams.delete('page');
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all') url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
  }
  function clearFilters() {
    setFilters(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])));
  }
  const tabPage = (name: Tab) => (tab === name ? page : 1);
  const tabSearch = (name: Tab) => (tab === name && search ? search : undefined);
  const tabDates = (name: Tab) =>
    tab === name ? { dateFrom: dateFrom || undefined, dateTo: dateTo || undefined } : {};

  const [editOpen, setEditOpen] = useState(false);
  // Rows opened with the arrow to show their products and serials.
  const [openRows, setOpenRows] = useState<string[]>([]);
  const toggleRow = (id: string) =>
    setOpenRows((rows) => (rows.includes(id) ? rows.filter((r) => r !== id) : [...rows, id]));
  const [credentials, setCredentials] = useState<{
    username: string;
    temporaryPassword: string;
  } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const resetPassword = useResetDealerPassword();
  const deleteDealer = useDeleteDealer();

  const { data: dealer, isLoading, isError, error, refetch } = useDealer(id);
  const { data: wallet } = useDealerWallet(id);
  const {
    data: orders,
    isLoading: ordersLoading,
    isFetching: ordersFetching,
    isError: ordersIsError,
    error: ordersError,
    refetch: refetchOrders,
  } = useOrders(
    {
      dealerId: id,
      limit: PAGE_SIZE,
      page: tabPage('orders'),
      search: tabSearch('orders'),
      status: tab === 'orders' && orderStatus !== 'all' ? orderStatus : undefined,
      ...tabDates('orders'),
    },
    { enabled: !invalidRange },
  );
  const {
    data: invoices,
    isLoading: invoicesLoading,
    isFetching: invoicesFetching,
    isError: invoicesIsError,
    error: invoicesError,
    refetch: refetchInvoices,
  } = useInvoices(
    {
      dealerId: id,
      limit: PAGE_SIZE,
      page: tabPage('invoices'),
      search: tabSearch('invoices'),
      paymentStatus: tab === 'invoices' && invoiceStatus !== 'all' ? invoiceStatus : undefined,
      ...tabDates('invoices'),
    },
    { enabled: !invalidRange },
  );
  const {
    data: payments,
    isLoading: paymentsLoading,
    isFetching: paymentsFetching,
    isError: paymentsIsError,
    error: paymentsError,
    refetch: refetchPayments,
  } = usePayments(
    {
      dealerId: id,
      limit: PAGE_SIZE,
      page: tabPage('payments'),
      search: tabSearch('payments'),
      mode: tab === 'payments' && mode !== 'all' ? mode : undefined,
      chequeStatus: tab === 'payments' && chequeStatus !== 'all' ? chequeStatus : undefined,
      ...tabDates('payments'),
    },
    { enabled: !invalidRange },
  );

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Customer" onBack={() => router.back()} />
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <QueryErrorState error={error} onRetry={() => refetch()} />
        </div>
      </div>
    );
  }

  if (isLoading || !dealer) {
    return <PageSkeleton cards={4} />;
  }

  // Owed (positive) or credit (negative), counting invoices of orders not completed yet.
  const balance = Number(dealer.balance ?? dealer.outstandingBalance);
  const pendingInvoices = Number(dealer.pendingInvoices ?? 0);
  // Extra money the customer paid sits in the wallet, so it isn't counted here
  // again: this is only what's still owed on invoices (0 when they've paid ahead).
  const owed = wallet ? Math.round((balance + wallet.balance) * 100) / 100 : null;
  const walletBalance = wallet?.balance ?? 0;
  const creditLimit = Number(dealer.creditLimit ?? 0);
  const invoicesHref = `/admin/invoices?dealerId=${dealer.id}`;

  function handleResetPassword() {
    resetPassword.mutate(dealer!.id, {
      onSuccess: (result) =>
        setCredentials({
          username: dealer!.username,
          temporaryPassword: result.temporaryPassword,
        }),
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  function confirmDelete() {
    deleteDealer.mutate(dealer!.id, {
      onSuccess: () => {
        toast.success('Customer deleted');
        router.push('/admin/dealers');
      },
      onError: (error) => {
        toast.error(getErrorMessage(error));
        setDeleteOpen(false);
      },
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={dealer.businessName}
        onBack={() => router.back()}
        meta={<AccountStatusBadge status={dealer.status} />}
        description={
          <span className="mt-1.5 flex flex-wrap items-center gap-2">
            {dealer.ownerName && (
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3 text-sm font-medium text-foreground shadow-xs">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <User className="size-3.5" />
                </span>
                {dealer.ownerName}
              </span>
            )}
            <span className={INFO_PILL}>
              <AtSign className="size-3.5 text-muted-foreground" />
              {dealer.username}
            </span>
            {dealer.representatives?.length ? (
              <span className={INFO_PILL} title="Representatives">
                <UserRound className="size-3.5 text-muted-foreground" />
                {dealer.representatives.map((rep) => rep.name).join(', ')}
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setEditOpen(true)}
                className={cn(INFO_PILL, 'hover:bg-primary/10 hover:text-primary')}
                title="No representative. Click to choose one"
              >
                <Building2 className="size-3.5" />
                Electro Mart
              </button>
            )}
            {dealer.phone && (
              <a
                href={`tel:${dealer.phone.replace(/\s+/g, '')}`}
                className={cn(INFO_PILL, 'transition-colors hover:bg-primary/10 hover:text-primary')}
              >
                <Phone className="size-3.5 text-muted-foreground" />
                {dealer.phone}
              </a>
            )}
            {owed !== null && owed > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/10 px-3 py-1.5 text-xs font-medium text-warning">
                <Wallet className="size-3.5" />
                {formatCurrency(owed)} left to pay
              </span>
            )}
            {owed !== null && owed <= 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-3 py-1.5 text-xs font-medium text-success">
                <Wallet className="size-3.5" />
                Nothing left to pay
              </span>
            )}
            {walletBalance > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success/10 px-3 py-1.5 text-xs font-medium text-success">
                <PiggyBank className="size-3.5" />
                {formatCurrency(walletBalance)} in wallet
              </span>
            )}
          </span>
        }
        actions={
          <>
            <Link href={invoicesHref} className={cn(buttonVariants({ variant: 'outline' }), SECONDARY_ACTION)}>
              <FileText />
              All Invoices
            </Link>
            <Button
              variant="outline"
              className={SECONDARY_ACTION}
              onClick={handleResetPassword}
              loading={resetPassword.isPending}
            >
              {!resetPassword.isPending && <KeyRound />}
              Reset Password
            </Button>
            <Button variant="outline" className={DANGER_ACTION} onClick={() => setDeleteOpen(true)}>
              <Trash2 />
              Delete
            </Button>
            <Button className={PRIMARY_ACTION} onClick={() => setEditOpen(true)}>
              <Pencil />
              Edit Profile
            </Button>
          </>
        }
      />

      <div className={cn('grid gap-4 sm:grid-cols-2', dealer.unlimitedCredit ? 'xl:grid-cols-4' : 'xl:grid-cols-5')}>
        <HeroKpiCard
          label={owed !== null && owed < 0 ? 'Credit' : 'Left to pay'}
          value={owed === null ? 0 : Math.abs(owed)}
          formatValue={(n) => (owed === null ? 'N/A' : formatCurrency(n))}
          icon={Wallet}
          gradient={owed !== null && owed > 0 ? 'orange' : 'green'}
          solid
          subtitle={
            owed === null
              ? 'Loading'
              : owed > 0 && pendingInvoices > 0
                ? 'Includes orders not completed yet'
                : owed > 0
                  ? 'Still owed on invoices'
                  : walletBalance > 0
                    ? 'All paid. Extra is in the wallet'
                    : 'All invoices paid'
          }
          progress={
            !dealer.unlimitedCredit && creditLimit > 0 && owed !== null && owed > 0
              ? {
                  pct: (owed / creditLimit) * 100,
                  label: `${Math.round((owed / creditLimit) * 100)}% of credit limit used`,
                }
              : undefined
          }
          onClick={() => changeTab('invoices')}
          actionLabel="View invoices"
        />
        {!dealer.unlimitedCredit && (
          <HeroKpiCard
            label="Credit limit"
            value={creditLimit}
            formatValue={formatCurrency}
            icon={CreditCard}
            gradient="blue"
            subtitle={
              owed !== null && owed > creditLimit
                ? `Over the limit by ${formatCurrency(owed - creditLimit)}`
                : `${formatCurrency(Math.max(creditLimit - Math.max(owed ?? 0, 0), 0))} still free`
            }
          />
        )}
        <HeroKpiCard
          label={walletBalance < 0 ? 'Wallet overdrawn' : 'Wallet'}
          value={Math.abs(walletBalance)}
          formatValue={formatCurrency}
          icon={PiggyBank}
          gradient={walletBalance < 0 ? 'red' : walletBalance > 0 ? 'green' : 'teal'}
          subtitle={
            walletBalance < 0
              ? 'A bounced cheque left this owed'
              : (wallet?.pending ?? 0) > 0
                ? `${formatCurrency(wallet?.available ?? 0)} usable · ${formatCurrency(wallet?.pending ?? 0)} waiting for a cheque`
                : walletBalance > 0
                  ? 'Usable on the next invoice'
                  : 'No extra money kept'
          }
          onClick={() => changeTab('wallet')}
          actionLabel="View wallet"
        />
        <HeroKpiCard
          label="Total orders"
          value={dealer.summary.totalOrders}
          icon={ShoppingCart}
          gradient="blue"
          subtitle={`${dealer.summary.totalInvoices} ${dealer.summary.totalInvoices === 1 ? 'invoice' : 'invoices'}`}
          onClick={() => changeTab('orders')}
          actionLabel="View orders"
        />
        <HeroKpiCard
          label="Total sales"
          value={Number(dealer.summary.lifetimeCompletedValue)}
          formatValue={formatCurrency}
          icon={Receipt}
          gradient="purple"
          subtitle="Completed orders"
        />
      </div>

      <Tabs value={tab} onValueChange={changeTab} className="w-full">
        <TabsList>
          <TabsTrigger value="orders">Orders</TabsTrigger>
          <TabsTrigger value="invoices">Invoices</TabsTrigger>
          <TabsTrigger value="payments">Payments</TabsTrigger>
          <TabsTrigger value="wallet">Wallet</TabsTrigger>
        </TabsList>

        <TabsContent value="orders">
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <SectionHeader
              title="Orders"
              description={listCount(orders?.meta.total, 'order', filterCount.orders > 0)}
              isFetching={(ordersFetching || searching) && !ordersLoading}
              className="pb-3"
              actions={
                <Link
                  href={`/admin/orders?dealerId=${dealer.id}`}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  Open in Orders
                </Link>
              }
            />
            <TabFilters
              search={q}
              onSearch={(value) => setFilters({ q: value })}
              searchPlaceholder="Order number"
              dateFrom={dateFrom}
              dateTo={dateTo}
              onDates={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
              count={filterCount.orders}
              onClear={clearFilters}
            >
              <ChoiceChips
                label="Status"
                value={orderStatus}
                options={ORDER_CHIPS}
                onChange={(value) => setFilters({ status: value })}
              />
            </TabFilters>
            {invalidRange ? null : ordersLoading ? (
              <TableSkeleton rows={3} />
            ) : ordersIsError ? (
              <QueryErrorState error={ordersError} onRetry={() => refetchOrders()} />
            ) : !orders || orders.data.length === 0 ? (
              filterCount.orders > 0 ? (
                <EmptyState icon={ShoppingCart} title="No matching orders" description="Try other filters" />
              ) : (
                <EmptyState icon={ShoppingCart} title="No orders yet" description="Orders show here once placed" />
              )
            ) : (
              <div className={cn('border-t border-border', ordersFetching && 'opacity-60 transition-opacity')}>
                <div className="hidden lg:block">
                  <Table className="min-w-[600px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <span className="sr-only">Products</span>
                        </TableHead>
                        <TableHead>Order No</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orders.data.map((order) => (
                        <Fragment key={order.id}>
                          <TableRow
                            className={cn('cursor-pointer', openRows.includes(order.id) && 'border-b-0 bg-muted/30')}
                            onClick={(e) => openRow(e, `/admin/orders/${order.id}`)}
                          >
                            <TableCell className="w-10 pr-0">
                              <ExpandToggle
                                open={openRows.includes(order.id)}
                                onToggle={() => toggleRow(order.id)}
                                label={order.orderNumber}
                              />
                            </TableCell>
                            <TableCell>
                              <Link
                                href={`/admin/orders/${order.id}`}
                                className="font-medium text-primary hover:underline"
                              >
                                {order.orderNumber}
                              </Link>
                              <SerialsMissingPill count={order.serialsMissing} className="flex w-fit" />
                            </TableCell>
                            <TableCell className="text-muted-foreground">{formatDate(order.createdAt)}</TableCell>
                            <TableCell className="text-right font-medium tabular-nums">
                              {formatCurrency(order.totalAmount)}
                            </TableCell>
                            <TableCell>
                              <OrderStatusBadge status={order.status} />
                            </TableCell>
                          </TableRow>
                          {openRows.includes(order.id) && (
                            <TableRow className="bg-muted/30 hover:bg-muted/30">
                              <TableCell colSpan={5} className="pb-4 pl-12 pr-5 pt-0">
                                <OrderLinesPanel orderId={order.id} status={order.status} />
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="space-y-3 p-4 lg:hidden">
                  {orders.data.map((order) => (
                    <div
                      key={order.id}
                      onClick={(e) => openRow(e, `/admin/orders/${order.id}`)}
                      className={MOBILE_CARD}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/admin/orders/${order.id}`}
                            className="break-words text-sm font-medium text-primary hover:underline"
                          >
                            {order.orderNumber}
                          </Link>
                          <SerialsMissingPill count={order.serialsMissing} className="flex w-fit" />
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="text-xs text-muted-foreground">{formatDate(order.createdAt)}</span>
                          <ExpandToggle
                            open={openRows.includes(order.id)}
                            onToggle={() => toggleRow(order.id)}
                            label={order.orderNumber}
                          />
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                        <OrderStatusBadge status={order.status} />
                        <span className="font-semibold tabular-nums">{formatCurrency(order.totalAmount)}</span>
                      </div>
                      {openRows.includes(order.id) && (
                        <div className="border-t border-border pt-2.5">
                          <OrderLinesPanel orderId={order.id} status={order.status} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
            {!invalidRange && orders && (
              <PaginationBar
                meta={orders.meta}
                onPageChange={(next) => setFilters({ page: next > 1 ? String(next) : '' })}
              />
            )}
          </div>
        </TabsContent>

        <TabsContent value="invoices">
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <SectionHeader
              title="Invoices"
              description={listCount(invoices?.meta.total, 'invoice', filterCount.invoices > 0)}
              isFetching={(invoicesFetching || searching) && !invoicesLoading}
              className="pb-3"
              actions={
                <Link href={invoicesHref} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
                  Open in Invoices
                </Link>
              }
            />
            <TabFilters
              search={q}
              onSearch={(value) => setFilters({ q: value })}
              searchPlaceholder="Invoice number or TV serial"
              dateFrom={dateFrom}
              dateTo={dateTo}
              onDates={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
              count={filterCount.invoices}
              onClear={clearFilters}
            >
              <ChoiceChips
                label="Status"
                value={invoiceStatus}
                options={INVOICE_CHIPS}
                onChange={(value) => setFilters({ status: value })}
              />
            </TabFilters>
            {invalidRange ? null : invoicesLoading ? (
              <TableSkeleton rows={3} />
            ) : invoicesIsError ? (
              <QueryErrorState error={invoicesError} onRetry={() => refetchInvoices()} />
            ) : !invoices || invoices.data.length === 0 ? (
              filterCount.invoices > 0 ? (
                <EmptyState icon={Receipt} title="No matching invoices" description="Try other filters" />
              ) : (
                <EmptyState
                  icon={Receipt}
                  title="No invoices yet"
                  description="Invoices show here once orders are approved"
                />
              )
            ) : (
              <div className={cn('border-t border-border', invoicesFetching && 'opacity-60 transition-opacity')}>
                <div className="hidden lg:block">
                  <Table className="min-w-[720px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <span className="sr-only">Products</span>
                        </TableHead>
                        <TableHead>Invoice No</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="text-right">Paid</TableHead>
                        <TableHead className="text-right">Left to pay</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invoices.data.map((invoice) => {
                        const money = invoiceMoney(invoice);
                        const rowKey = `inv-${invoice.id}`;
                        const expanded = openRows.includes(rowKey);
                        return (
                          <Fragment key={invoice.id}>
                            <TableRow
                              className={cn('cursor-pointer', expanded && 'border-b-0 bg-muted/30')}
                              onClick={(e) => openRow(e, `/admin/invoices/${invoice.id}`)}
                            >
                              <TableCell className="w-10 pr-0">
                                <ExpandToggle
                                  open={expanded}
                                  onToggle={() => toggleRow(rowKey)}
                                  label={invoice.invoiceNumber}
                                />
                              </TableCell>
                              <TableCell>
                                <Link
                                  href={`/admin/invoices/${invoice.id}`}
                                  className="font-medium text-primary hover:underline"
                                >
                                  {invoice.invoiceNumber}
                                </Link>
                                <SerialsMissingPill count={invoice.serialsMissing} className="flex w-fit" />
                              </TableCell>
                              <TableCell className="text-muted-foreground">{formatDate(invoice.createdAt)}</TableCell>
                              <TableCell className="text-right font-medium tabular-nums">
                                {formatCurrency(money.net)}
                              </TableCell>
                              <TableCell className="text-right tabular-nums text-muted-foreground">
                                {formatCurrency(money.paid + money.credit)}
                              </TableCell>
                              <TableCell className={cn('text-right font-semibold tabular-nums', leftToPayTone(money))}>
                                {formatCurrency(money.due)}
                              </TableCell>
                              <TableCell>
                                <div className="flex flex-col items-start gap-1">
                                  <PaymentStatusBadge status={displayPaymentStatus(invoice)} />
                                  <ChequeDepositNote invoice={invoice} />
                                </div>
                              </TableCell>
                            </TableRow>
                            {expanded && (
                              <TableRow className="bg-muted/30 hover:bg-muted/30">
                                <TableCell colSpan={7} className="pb-4 pl-12 pr-5 pt-0">
                                  <OrderLinesPanel orderId={invoice.orderId} />
                                </TableCell>
                              </TableRow>
                            )}
                          </Fragment>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                <div className="space-y-3 p-4 lg:hidden">
                  {invoices.data.map((invoice) => {
                    const money = invoiceMoney(invoice);
                    return (
                      <div
                        key={invoice.id}
                        onClick={(e) => openRow(e, `/admin/invoices/${invoice.id}`)}
                        className={MOBILE_CARD}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <Link
                              href={`/admin/invoices/${invoice.id}`}
                              className="break-words text-sm font-medium text-primary hover:underline"
                            >
                              {invoice.invoiceNumber}
                            </Link>
                            <SerialsMissingPill count={invoice.serialsMissing} className="flex w-fit" />
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="text-xs text-muted-foreground">{formatDate(invoice.createdAt)}</span>
                            <ExpandToggle
                              open={openRows.includes(`inv-${invoice.id}`)}
                              onToggle={() => toggleRow(`inv-${invoice.id}`)}
                              label={invoice.invoiceNumber}
                            />
                          </div>
                        </div>
                        <div className="flex flex-col items-start gap-1">
                          <PaymentStatusBadge status={displayPaymentStatus(invoice)} />
                          <ChequeDepositNote invoice={invoice} />
                        </div>
                        <div className="grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-sm">
                          <div>
                            <p className="text-xs text-muted-foreground">Total</p>
                            <p className="font-medium tabular-nums">{formatCurrency(money.net)}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-xs text-muted-foreground">Paid</p>
                            <p className="tabular-nums text-muted-foreground">
                              {formatCurrency(money.paid + money.credit)}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between border-t border-border pt-2.5">
                          <span className="text-xs text-muted-foreground">Left to pay</span>
                          <span className={cn('font-semibold tabular-nums', leftToPayTone(money))}>
                            {formatCurrency(money.due)}
                          </span>
                        </div>
                        {openRows.includes(`inv-${invoice.id}`) && (
                          <div className="border-t border-border pt-2.5">
                            <OrderLinesPanel orderId={invoice.orderId} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {!invalidRange && invoices && (
              <PaginationBar
                meta={invoices.meta}
                onPageChange={(next) => setFilters({ page: next > 1 ? String(next) : '' })}
              />
            )}
          </div>
        </TabsContent>

        <TabsContent value="payments">
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <SectionHeader
              title="Payments"
              description={listCount(payments?.meta.total, 'payment', filterCount.payments > 0)}
              isFetching={(paymentsFetching || searching) && !paymentsLoading}
              className="pb-3"
            />
            <TabFilters
              search={q}
              onSearch={(value) => setFilters({ q: value })}
              searchPlaceholder="Invoice number, cheque number, bank or reference"
              dateFrom={dateFrom}
              dateTo={dateTo}
              onDates={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
              count={filterCount.payments}
              onClear={clearFilters}
            >
              <ChoiceChips
                label="Mode"
                value={mode}
                options={MODE_CHIPS}
                onChange={(value) => setFilters({ mode: value })}
              />
              {(mode === 'all' || mode === 'CHEQUE') && (
                <ChoiceChips
                  label="Cheque"
                  value={chequeStatus}
                  options={CHEQUE_CHIPS}
                  onChange={(value) => setFilters({ cheque: value })}
                />
              )}
            </TabFilters>
            {invalidRange ? null : paymentsLoading ? (
              <TableSkeleton rows={3} />
            ) : paymentsIsError ? (
              <QueryErrorState error={paymentsError} onRetry={() => refetchPayments()} />
            ) : !payments || payments.data.length === 0 ? (
              filterCount.payments > 0 ? (
                <EmptyState icon={Wallet} title="No matching payments" description="Try other filters" />
              ) : (
                <EmptyState icon={Wallet} title="No payments yet" description="Payments show here once recorded" />
              )
            ) : (
              <div className={cn('border-t border-border', paymentsFetching && 'opacity-60 transition-opacity')}>
                <div className="hidden lg:block">
                  <Table className="min-w-[720px]">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Date</TableHead>
                        <TableHead>Invoice No</TableHead>
                        <TableHead>Payment mode</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {payments.data.map((payment) => (
                        <TableRow
                          key={payment.id}
                          className="cursor-pointer"
                          onClick={(e) => openRow(e, `/admin/invoices/${payment.invoiceId}`)}
                        >
                          <TableCell className="text-muted-foreground">{formatDate(payment.paymentDate)}</TableCell>
                          <TableCell>
                            <Link
                              href={`/admin/invoices/${payment.invoiceId}`}
                              className="font-medium text-primary hover:underline"
                            >
                              {payment.invoice?.invoiceNumber ?? 'View invoice'}
                            </Link>
                          </TableCell>
                          <TableCell>
                            {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode}
                            <ChequeDetail payment={payment} drawer={dealer.businessName} />
                          </TableCell>
                          <TableCell className="text-muted-foreground">{paymentReference(payment)}</TableCell>
                          <TableCell className="text-right font-semibold tabular-nums text-success">
                            {formatCurrency(payment.amount)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="space-y-3 p-4 lg:hidden">
                  {payments.data.map((payment) => (
                    <div
                      key={payment.id}
                      data-cheque-row
                      onClick={(e) => openRow(e, `/admin/invoices/${payment.invoiceId}`)}
                      className={MOBILE_CARD}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Link
                          href={`/admin/invoices/${payment.invoiceId}`}
                          className="min-w-0 break-words text-sm font-medium text-primary hover:underline"
                        >
                          {payment.invoice?.invoiceNumber ?? 'View invoice'}
                        </Link>
                        <span className="text-xs text-muted-foreground">{formatDate(payment.paymentDate)}</span>
                      </div>
                      <div className="flex items-start justify-between gap-3 border-t border-border pt-2.5">
                        <div className="min-w-0 text-sm">
                          {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode}
                          <p className="break-words text-xs text-muted-foreground">{paymentReference(payment)}</p>
                          <ChequeDetail payment={payment} drawer={dealer.businessName} />
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums text-success">
                          {formatCurrency(payment.amount)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {!invalidRange && payments && (
              <PaginationBar
                meta={payments.meta}
                onPageChange={(next) => setFilters({ page: next > 1 ? String(next) : '' })}
              />
            )}
          </div>
        </TabsContent>

        <TabsContent value="wallet">
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <SectionHeader title="Wallet" description="Extra money and where it went" className="pb-3" />
            <TabFilters count={filterCount.wallet} onClear={clearFilters}>
              <ChoiceChips
                label="Show"
                value={walletKind}
                options={WALLET_CHIPS}
                onChange={(value) => setFilters({ kind: value })}
              />
            </TabFilters>
            {!wallet ? (
              <TableSkeleton rows={3} />
            ) : wallet.sources.length === 0 &&
              wallet.uses.length === 0 &&
              wallet.refunded === 0 &&
              !wallet.standalone ? (
              <EmptyState icon={PiggyBank} title="Wallet is empty" description="Extra paid on invoices is kept here" />
            ) : walletKind !== 'all' && !walletHasKind(wallet, walletKind) ? (
              <EmptyState icon={PiggyBank} title="Nothing here" description="Try another choice" />
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {(walletKind === 'all' || walletKind === 'ADDED') &&
                  wallet.sources.map((source) => (
                    <WalletLine
                      key={`in-${source.invoiceId}`}
                      href={`/admin/invoices/${source.invoiceId}`}
                      title={source.invoiceNumber}
                      note={
                        source.pending > 0
                          ? `Paid above the invoice · ${formatCurrency(source.pending)} waiting for a cheque`
                          : 'Paid above the invoice'
                      }
                      kind="Added"
                      amount={source.excess}
                    />
                  ))}
                {(walletKind === 'all' || walletKind === 'ADDED') && wallet.standalone > 0 && (
                  <WalletLine
                    title="Advance payments"
                    note="Paid before an invoice"
                    kind="Added"
                    amount={wallet.standalone}
                  />
                )}
                {(walletKind === 'all' || walletKind === 'USED') &&
                  wallet.uses.map((use) => (
                    <WalletLine
                      key={use.id}
                      href={`/admin/invoices/${use.invoiceId}`}
                      title={use.invoiceNumber}
                      note={
                        use.note
                          ? `Used on ${formatDate(use.createdAt)} · ${use.note}`
                          : `Used on ${formatDate(use.createdAt)}`
                      }
                      kind="Used"
                      amount={use.amount}
                    />
                  ))}
                {(walletKind === 'all' || walletKind === 'REFUNDED') && wallet.refunded > 0 && (
                  <WalletLine
                    title="Refunded"
                    note="Paid back to the customer"
                    kind="Refunded"
                    amount={wallet.refunded}
                  />
                )}
                <li className="flex items-center justify-between gap-3 bg-muted/40 px-4 py-3 sm:px-5">
                  <p className="text-sm font-semibold">{wallet.balance < 0 ? 'Overdrawn' : 'Balance'}</p>
                  <span
                    className={cn(
                      'shrink-0 font-semibold tabular-nums',
                      wallet.balance < 0 ? 'text-destructive' : wallet.balance > 0 ? 'text-success' : 'text-foreground',
                    )}
                  >
                    {formatCurrency(Math.abs(wallet.balance))}
                  </span>
                </li>
              </ul>
            )}
          </div>
        </TabsContent>
      </Tabs>

      <DealerFormDialog open={editOpen} onOpenChange={setEditOpen} dealer={dealer} />

      {/* New login details after a password reset */}
      <Dialog open={!!credentials} onOpenChange={(open) => !open && setCredentials(null)}>
        <DialogContent title="Customer login" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Customer login</DialogTitle>
            <DialogDescription>
              Give these to the customer.
              <br />
              The password shows only once.
            </DialogDescription>
          </DialogHeader>

          {credentials && (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">Username</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-foreground">{credentials.username}</p>
              </div>

              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">Temporary password</p>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="font-mono text-sm font-semibold text-primary">{credentials.temporaryPassword}</p>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Copy password"
                    onClick={() => {
                      navigator.clipboard.writeText(credentials.temporaryPassword);
                      toast.success('Password copied');
                    }}
                    className="size-8"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button onClick={() => setCredentials(null)} className="w-full">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this customer?</AlertDialogTitle>
            <AlertDialogDescription>
              {dealer.businessName} will be deleted.
              <br />
              Works only when they have no orders, invoices or payments.
              <br />
              You cannot undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteDealer.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const MOBILE_CARD =
  'min-w-0 cursor-pointer space-y-3 rounded-lg border border-border bg-card p-3.5 transition-colors [overflow-wrap:anywhere] hover:border-primary/40 hover:bg-primary/5';

/** Reference shown for a payment: cheque number and bank, the reference, or "No reference". */
function paymentReference(payment: {
  mode: string;
  chequeNumber: string | null;
  bankName: string | null;
  reference: string | null;
}) {
  if (payment.mode === 'CHEQUE' && payment.chequeNumber) {
    return payment.bankName
      ? `Cheque No ${payment.chequeNumber}, ${payment.bankName}`
      : `Cheque No ${payment.chequeNumber}`;
  }
  return payment.reference || 'No reference';
}

/** One wallet movement. The small label says which way the money went, so amounts carry no plus or minus sign. */
function WalletLine({
  href,
  title,
  note,
  kind,
  amount,
}: {
  href?: string;
  title: string;
  note: string;
  kind: 'Added' | 'Used' | 'Refunded';
  amount: number;
}) {
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        {href ? (
          <Link href={href} className="font-medium text-primary hover:underline">
            {title}
          </Link>
        ) : (
          <p className="text-sm font-medium text-foreground">{title}</p>
        )}
        <p className="break-words text-xs text-muted-foreground">{note}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className={cn('text-[11px] font-medium', kind === 'Added' ? 'text-success' : 'text-muted-foreground')}>
          {kind}
        </p>
        <p className={cn('font-semibold tabular-nums', kind === 'Added' ? 'text-success' : 'text-foreground')}>
          {formatCurrency(amount)}
        </p>
      </div>
    </li>
  );
}

/** "12 orders", or "3 matching" while filtered. */
function listCount(total: number | undefined, noun: string, filtered: boolean) {
  if (total === undefined) return filtered ? 'Matching' : 'Newest first';
  if (filtered) return `${total} matching`;
  return `${total} ${total === 1 ? noun : `${noun}s`}, newest first`;
}

function walletHasKind(wallet: DealerWallet, kind: WalletKind) {
  if (kind === 'ADDED') return wallet.sources.length > 0 || wallet.standalone > 0;
  if (kind === 'USED') return wallet.uses.length > 0;
  return wallet.refunded > 0;
}

/**
 * Filter row inside a tab card, in the shared list filter style: search and
 * date range on top, chips below, Clear all when a filter is on.
 */
function TabFilters({
  search,
  onSearch,
  searchPlaceholder,
  dateFrom,
  dateTo,
  onDates,
  count,
  onClear,
  children,
}: {
  search?: string;
  onSearch?: (value: string) => void;
  searchPlaceholder?: string;
  dateFrom?: string;
  dateTo?: string;
  onDates?: (from: string, to: string) => void;
  count: number;
  onClear: () => void;
  children: React.ReactNode;
}) {
  const withDates = onDates !== undefined;
  return (
    <div className="space-y-3 border-t border-border bg-muted/25 px-4 py-4 sm:px-5">
      {(onSearch || withDates) && (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
          {onSearch && (
            <SearchField
              value={search ?? ''}
              onChange={onSearch}
              placeholder={searchPlaceholder ?? 'Search'}
              label={searchPlaceholder ?? 'Search'}
            />
          )}
          {withDates && <DateRangeField from={dateFrom ?? ''} to={dateTo ?? ''} onChange={onDates} />}
        </div>
      )}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5">
          {children}
          {withDates && <DateChips from={dateFrom ?? ''} to={dateTo ?? ''} onChange={onDates} />}
        </div>
        <ClearFiltersButton count={count} onClear={onClear} />
      </div>
      {withDates && <InvalidRangeNote from={dateFrom ?? ''} to={dateTo ?? ''} />}
    </div>
  );
}
