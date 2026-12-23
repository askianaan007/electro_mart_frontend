'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Clock,
  MoreHorizontal,
  Package,
  PackageCheck,
  Plus,
  RotateCcw,
  ShoppingCart,
  Truck,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SerialsMissingPill, SerialsMissingStrip } from '@/components/serials-missing';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import {
  ChoiceChips,
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  InvalidRangeNote,
  SearchField,
} from '@/components/filters/list-filters';
import { PageHeader } from '@/components/page-header';
import { PaginationBar } from '@/components/pagination-bar';
import { QueryErrorState } from '@/components/query-error-state';
import { SectionHeader } from '@/components/section-header';
import { TableSkeleton } from '@/components/loading-state';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/status-badge';
import { useOrders, useResetOrderCounter } from '@/hooks/use-orders';
import { useAllCustomer } from '@/hooks/use-dealers';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { PRIMARY_ACTION } from '@/lib/action-classes';
import { getErrorMessage } from '@/lib/api/error';
import { displayPaymentStatus } from '@/lib/invoice-money';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Order, OrderStatus } from '@/lib/api/types';

type FilterKey = 'q' | 'status' | 'dealerId' | 'dateFrom' | 'dateTo' | 'serials' | 'page';

const STATUS_CHIPS: { value: OrderStatus | 'all'; label: string; dot?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'PENDING_APPROVAL', label: 'Pending approval', dot: 'bg-warning' },
  { value: 'APPROVED', label: 'Approved', dot: 'bg-success' },
  { value: 'PACKED', label: 'Packed', dot: 'bg-info' },
  { value: 'DELIVERED', label: 'Delivered', dot: 'bg-purple-500' },
  { value: 'COMPLETED', label: 'Completed', dot: 'bg-success' },
  { value: 'REJECTED', label: 'Rejected', dot: 'bg-destructive' },
];
const STATUSES = new Set(STATUS_CHIPS.map((chip) => chip.value));

/** The next thing staff do with an order, shown on its button. */
const NEXT_STEP: Partial<Record<OrderStatus, string>> = {
  PENDING_APPROVAL: 'Review',
  APPROVED: 'Pack',
  PACKED: 'Deliver',
};

function orderTotals(order: Order) {
  const gross = Number(order.totalAmount);
  const returned = (order.salesReturns ?? []).reduce((sum, r) => sum + Number(r.totalAmount), 0);
  return { gross, returned, net: gross - returned, hasReturns: returned > 0 };
}

function itemsLine(order: Order) {
  const items = order.items ?? [];
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const first = items[0]?.product?.name;
  if (!items.length) return 'No items';
  const more = items.length > 1 ? ` and ${items.length - 1} more` : '';
  return `${units} ${units === 1 ? 'unit' : 'units'} · ${first ?? 'Product'}${more}`;
}

function Amount({ order, alignEnd }: { order: Order; alignEnd?: boolean }) {
  const { gross, returned, net, hasReturns } = orderTotals(order);
  if (!hasReturns) return <span className="font-semibold tabular-nums text-foreground">{formatCurrency(gross)}</span>;
  return (
    <div className={cn('flex flex-col tabular-nums', alignEnd && 'items-end')}>
      <span className="font-semibold text-foreground">{formatCurrency(net)}</span>
      <span className="text-xs text-destructive">Returned {formatCurrency(returned)}</span>
      <span className="text-[11px] text-muted-foreground line-through">{formatCurrency(gross)}</span>
    </div>
  );
}

function ReturnedPill({ order }: { order: Order }) {
  const { net, hasReturns } = orderTotals(order);
  if (!hasReturns) return null;
  return (
    <span
      className={cn(
        'shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium',
        net <= 0 ? 'bg-destructive/10 text-destructive' : 'bg-warning/15 text-warning-foreground dark:text-warning',
      )}
    >
      {net <= 0 ? 'Fully returned' : 'Part returned'}
    </span>
  );
}

/** The customer's name in full, wrapping when long, linked to the customer page. */
function CustomerLink({ order, className }: { order: Order; className?: string }) {
  return (
    <Link
      href={`/admin/dealers/${order.dealerId}`}
      onClick={(e) => e.stopPropagation()}
      className={cn('block break-words font-medium text-primary hover:underline', className)}
    >
      {order.dealer.businessName}
    </Link>
  );
}

function InvoiceLink({ order }: { order: Order }) {
  if (!order.invoice) return null;
  return (
    <Link
      href={`/admin/invoices/${order.invoice.id}`}
      onClick={(e) => e.stopPropagation()}
      className="whitespace-nowrap font-mono text-xs text-primary hover:underline"
    >
      {order.invoice.invoiceNumber}
    </Link>
  );
}

function InvoiceCell({ order }: { order: Order }) {
  if (!order.invoice) return <span className="text-xs text-muted-foreground">No invoice yet</span>;
  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <InvoiceLink order={order} />
      <PaymentStatusBadge status={displayPaymentStatus(order.invoice)} />
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Orders />
    </Suspense>
  );
}

function Orders() {
  const router = useRouter();
  const params = useSearchParams();
  // Filters live in the URL, so Back from an order keeps them and the customer page can link here.
  const search = params.get('q') ?? '';
  const statusParam = params.get('status') ?? 'all';
  const status = (STATUSES.has(statusParam as OrderStatus) ? statusParam : 'all') as OrderStatus | 'all';
  const dealerId = params.get('dealerId') ?? '';
  const dateFrom = params.get('dateFrom') ?? '';
  const dateTo = params.get('dateTo') ?? '';
  const missingOnly = params.get('serials') === 'missing';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  function setFilters(updates: Partial<Record<FilterKey, string | number>>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all' && !(key === 'page' && value === 1)) url.searchParams.set(key, String(value));
      else url.searchParams.delete(key);
    }
    if (!('page' in updates)) url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  const filterCount = [search, status !== 'all', dealerId, dateFrom || dateTo, missingOnly].filter(Boolean).length;
  function clearFilters() {
    setFilters({ q: '', status: '', dealerId: '', dateFrom: '', dateTo: '', serials: '' });
  }

  const [resetOpen, setResetOpen] = useState(false);
  const resetCounter = useResetOrderCounter();
  const { data: dealers } = useAllCustomer();
  const customer = dealers?.data.find((dealer) => dealer.id === dealerId);

  // Counts cover every order of the chosen customer, not only this page.
  const scope = { page: 1, limit: 1, dealerId: dealerId || undefined };
  const pending = useOrders({ ...scope, status: 'PENDING_APPROVAL' });
  const toPack = useOrders({ ...scope, status: 'APPROVED' });
  const toDeliver = useOrders({ ...scope, status: 'PACKED' });
  const delivered = useOrders({ ...scope, status: 'DELIVERED' });
  const missing = useOrders({ ...scope, missingSerials: true });
  const missingCount = missing.data?.meta.total ?? 0;

  const { data, isLoading, isFetching, isError, error, refetch } = useOrders(
    {
      page,
      limit: 20,
      search: debouncedSearch || undefined,
      status: status === 'all' ? undefined : status,
      dealerId: dealerId || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      missingSerials: missingOnly || undefined,
    },
    { enabled: !invalidRange },
  );
  const total = data?.meta.total ?? 0;

  function confirmResetCounter() {
    resetCounter.mutate(undefined, {
      onSuccess: (result) => {
        toast.success(`Next order will be No ${String(result.nextSerial).padStart(5, '0')}`);
        setResetOpen(false);
      },
      onError: (err) => {
        toast.error(getErrorMessage(err));
        setResetOpen(false);
      },
    });
  }

  const onlyStatus = (s: OrderStatus) => () => setFilters({ status: status === s ? '' : s });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Orders"
        description="Approve, pack and deliver customer orders"
        actions={
          <>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="size-10 rounded-full" aria-label="More actions">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => setResetOpen(true)}>
                  <RotateCcw className="size-4" />
                  Reset order numbers
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Link href="/admin/orders/new" className={cn(buttonVariants(), PRIMARY_ACTION)}>
              <Plus />
              New order
            </Link>
          </>
        }
      />

      <CountTiles
        tiles={[
          {
            key: 'pending',
            label: 'Pending approval',
            note: 'Waiting for you',
            value: pending.data?.meta.total ?? 0,
            icon: Clock,
            tone: 'warning',
            alert: true,
            active: status === 'PENDING_APPROVAL',
            onClick: onlyStatus('PENDING_APPROVAL'),
          },
          {
            key: 'pack',
            label: 'To pack',
            note: 'Approved',
            value: toPack.data?.meta.total ?? 0,
            icon: Package,
            tone: 'primary',
            active: status === 'APPROVED',
            onClick: onlyStatus('APPROVED'),
          },
          {
            key: 'deliver',
            label: 'To deliver',
            note: 'Packed',
            value: toDeliver.data?.meta.total ?? 0,
            icon: Truck,
            tone: 'purple',
            active: status === 'PACKED',
            onClick: onlyStatus('PACKED'),
          },
          {
            key: 'delivered',
            label: 'Delivered',
            note: 'Not completed yet',
            value: delivered.data?.meta.total ?? 0,
            icon: PackageCheck,
            tone: 'success',
            active: status === 'DELIVERED',
            onClick: onlyStatus('DELIVERED'),
          },
        ]}
      />

      {/* Orders whose tracked units have no serial yet: a strip that filters the list. */}
      <SerialsMissingStrip
        count={missingCount}
        active={missingOnly}
        onToggle={() => setFilters({ serials: missingOnly ? '' : 'missing' })}
        noun={{ one: 'order', many: 'orders' }}
        customerName={customer?.businessName}
      />

      {/* One filter card: search, customer and dates, then chips. */}
      <section
        aria-label="Order filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
      >
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_16rem_auto]">
          <SearchField
            value={search}
            onChange={(value) => setFilters({ q: value })}
            placeholder="Order number or customer"
            label="Search orders"
            className="md:col-span-2 xl:col-span-1"
          />
          <Select value={dealerId || 'all'} onValueChange={(v) => setFilters({ dealerId: v === 'all' ? '' : v })}>
            <SelectTrigger
              aria-label="Customer"
              className={cn('h-11 w-full rounded-lg', dealerId && 'border-primary/50 bg-primary/5')}
            >
              <div className="flex min-w-0 items-center gap-2 [&>span]:truncate">
                <Users aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <SelectValue />
              </div>
            </SelectTrigger>
            <SelectContent searchable searchPlaceholder="Search customers">
              <SelectItem value="all">All customers</SelectItem>
              {dealers?.data.map((dealer) => (
                <SelectItem key={dealer.id} value={dealer.id}>
                  {dealer.businessName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DateRangeField
            from={dateFrom}
            to={dateTo}
            onChange={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
          />
        </div>
        <InvalidRangeNote from={dateFrom} to={dateTo} />
        <div className="flex flex-col gap-3 border-t border-border pt-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <ChoiceChips
              label="Status"
              value={status}
              options={STATUS_CHIPS}
              onChange={(value) => setFilters({ status: value })}
            />
            <DateChips
              from={dateFrom}
              to={dateTo}
              onChange={(from, to) => setFilters({ dateFrom: from, dateTo: to })}
            />
          </div>
          <ClearFiltersButton count={filterCount} onClear={clearFilters} />
        </div>
      </section>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title={customer ? `Orders of ${customer.businessName}` : 'Orders'}
          description={data ? `${total} ${total === 1 ? 'order' : 'orders'}, newest first` : undefined}
          isFetching={isFetching && !isLoading}
          className="pb-3"
        />

        {invalidRange ? null : isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : !data || data.data.length === 0 ? (
          filterCount ? (
            <EmptyState icon={ShoppingCart} title="No matching orders" description="Try other filters" />
          ) : (
            <EmptyState
              icon={ShoppingCart}
              title="No orders yet"
              description="Orders show here once placed"
              action={
                <Link href="/admin/orders/new" className={cn(buttonVariants({ size: 'sm' }), PRIMARY_ACTION)}>
                  <Plus />
                  New order
                </Link>
              }
            />
          )
        ) : (
          <>
            <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    {/* Fixed widths where the content has a known size; Customer and Items share the rest. */}
                    <TableHead className="w-44">Order</TableHead>
                    <TableHead>Customer and items</TableHead>
                    <TableHead className="w-40 text-right">Total</TableHead>
                    <TableHead className="w-36">Invoice</TableHead>
                    <TableHead className="w-60">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((order) => {
                    const step = NEXT_STEP[order.status];
                    return (
                      <TableRow
                        key={order.id}
                        className={cn('cursor-pointer', order.status === 'REJECTED' && 'opacity-70')}
                        onClick={() => router.push(`/admin/orders/${order.id}`)}
                      >
                        <TableCell className="whitespace-normal">
                          <Link
                            href={`/admin/orders/${order.id}`}
                            onClick={(e) => e.stopPropagation()}
                            className="block whitespace-nowrap font-medium tabular-nums text-foreground hover:text-primary"
                          >
                            {order.orderNumber}
                          </Link>
                          <p className="text-xs text-muted-foreground">{formatDate(order.createdAt)}</p>
                          <SerialsMissingPill count={order.serialsMissing} />
                        </TableCell>
                        <TableCell className="whitespace-normal">
                          <CustomerLink order={order} />
                          <div className="mt-0.5 flex min-w-0 items-center gap-2">
                            <p className="truncate text-xs text-muted-foreground" title={itemsLine(order)}>
                              {itemsLine(order)}
                            </p>
                            <ReturnedPill order={order} />
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Amount order={order} alignEnd />
                        </TableCell>
                        <TableCell>
                          <InvoiceCell order={order} />
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <OrderStatusBadge status={order.status} />
                            {step && (
                              <Link
                                href={`/admin/orders/${order.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className={cn(buttonVariants({ size: 'sm' }), 'h-7 rounded-full px-3 text-xs')}
                              >
                                {step}
                              </Link>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 lg:hidden', isFetching && 'opacity-60')}>
              {data.data.map((order) => {
                const step = NEXT_STEP[order.status];
                return (
                  <li key={order.id}>
                    <div
                      role="link"
                      tabIndex={0}
                      onClick={() => router.push(`/admin/orders/${order.id}`)}
                      onKeyDown={(e) => e.key === 'Enter' && router.push(`/admin/orders/${order.id}`)}
                      className={cn(
                        'block cursor-pointer rounded-xl border border-border bg-card p-3 active:bg-muted/50',
                        order.status === 'REJECTED' && 'opacity-70',
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words font-semibold text-foreground">{order.orderNumber}</p>
                          <CustomerLink order={order} className="text-sm" />
                        </div>
                        <OrderStatusBadge status={order.status} />
                      </div>
                      <p className="mt-1 truncate text-xs text-muted-foreground">{itemsLine(order)}</p>
                      <div className="mt-2.5 flex items-end justify-between gap-3 rounded-lg bg-muted/50 p-2.5">
                        <div className="min-w-0">
                          <p className="text-[11px] text-muted-foreground">{formatDate(order.createdAt)}</p>
                          <Amount order={order} />
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1.5">
                          <SerialsMissingPill count={order.serialsMissing} />
                          <ReturnedPill order={order} />
                          {order.invoice && (
                            <span className="flex items-center gap-1.5">
                              <InvoiceLink order={order} />
                              <PaymentStatusBadge status={displayPaymentStatus(order.invoice)} />
                            </span>
                          )}
                          {step && (
                            <span className={cn(buttonVariants({ size: 'sm' }), 'h-8 rounded-full px-3')}>{step}</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>

            <PaginationBar meta={data.meta} onPageChange={(p) => setFilters({ page: p })} />
          </>
        )}
      </div>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset order numbers?</AlertDialogTitle>
            <AlertDialogDescription>
              The next order gets one more than the highest order number on record, or No 00001 if there are none. Order
              numbers already given never change.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmResetCounter} disabled={resetCounter.isPending}>
              Reset
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
