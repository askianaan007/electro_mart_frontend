'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Repeat2,
  CalendarDays,
  CheckCircle2,
  FastForward,
  FileDown,
  ShieldCheck,
  PackageCheck,
  Pencil,
  Receipt,
  RotateCcw,
  ShoppingCart,
  Trash2,
  Truck,
  Undo2,
  User,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { QueryErrorState } from '@/components/query-error-state';
import { PageHeader } from '@/components/page-header';
import { SectionHeader } from '@/components/section-header';
import { Rise } from '@/components/admin/dashboard/rise';
import { Skeleton } from '@/components/ui/skeleton';
import { OrderDialogHeading, ORDER_ALERT_FOOTER } from '@/components/admin/order-dialog-heading';
import { RowActionsMenu } from '@/components/row-actions';
import { PageSkeleton, TableSkeleton } from '@/components/loading-state';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
} from '@/components/ui/alert-dialog';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/status-badge';
import { displayPaymentStatus } from '@/lib/invoice-money';
import { OrderTimeline } from '@/components/order-timeline';
import { RejectOrderDialog } from '@/components/admin/reject-order-dialog';
import { ApproveOrderDialog } from '@/components/admin/approve-order-dialog';
import { EditOrderItemsDialog } from '@/components/admin/edit-order-items-dialog';
import { SalesReturnFormDialog } from '@/components/admin/sales-return-form-dialog';
import { OrderSerialsCard } from '@/components/scan/order-serials-card';
import {
  useCompleteOrderDirectly,
  useDeleteOrder,
  useOrder,
  useRevertOrderCompletion,
  useUpdateOrderStatus,
} from '@/hooks/use-orders';
import { useDeleteSalesReturn, useSalesReturnsForOrder } from '@/hooks/use-sales-returns';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api/error';
import type { Order, SalesReturn, WarrantyReplacement } from '@/lib/api/types';

const NEXT_STATUS: Record<string, 'PACKED' | 'DELIVERED' | 'COMPLETED' | undefined> = {
  APPROVED: 'PACKED',
  PACKED: 'DELIVERED',
  DELIVERED: 'COMPLETED',
};

const NEXT_STATUS_LABEL: Record<string, string> = {
  PACKED: 'Mark as packed',
  DELIVERED: 'Mark as delivered',
  COMPLETED: 'Mark as completed',
};

/** A header action group: two-column grid on phones (a lone last button spans both), inline row from sm. */
const ACTION_GRID =
  'grid grid-cols-2 gap-2.5 empty:hidden *:min-w-0 *:px-2.5 max-sm:*:min-h-11 max-sm:*:whitespace-normal max-sm:*:text-center [&>*:last-child:nth-child(odd)]:col-span-2 sm:flex sm:flex-wrap sm:items-center sm:*:px-4';

const ORDER_SECONDARY_ACTION =
  'border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/50';
const ORDER_PRIMARY_ACTION = 'bg-white text-brand-navy shadow-sm hover:bg-slate-100 focus-visible:ring-white/50';

const ORDER_TABLE_CLASS =
  'table-fixed [&_th]:whitespace-normal [&_th]:px-3 [&_th]:normal-case [&_th]:tracking-normal [&_td]:whitespace-normal [&_td]:px-3 [&_td]:align-top [&_td]:[overflow-wrap:anywhere]';

const RETURN_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

function canEditReturn(salesReturn: SalesReturn) {
  return Date.now() - new Date(salesReturn.createdAt).getTime() <= RETURN_EDIT_WINDOW_MS;
}

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const [editItemsOpen, setEditItemsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [revertOpen, setRevertOpen] = useState(false);
  const [returnFormOpen, setReturnFormOpen] = useState(false);
  const [editingReturn, setEditingReturn] = useState<SalesReturn | null>(null);
  const [deletingReturn, setDeletingReturn] = useState<SalesReturn | null>(null);
  // Delivering with serials still unscanned is allowed, but asked about first.
  const [missingSerialsFor, setMissingSerialsFor] = useState<'ADVANCE' | 'COMPLETE' | null>(null);

  const { data: order, isLoading, isError, error, refetch } = useOrder(id);
  const {
    data: salesReturns,
    isLoading: returnsLoading,
    isError: returnsIsError,
    error: returnsError,
    refetch: refetchReturns,
  } = useSalesReturnsForOrder(id);
  const updateStatus = useUpdateOrderStatus();
  const deleteOrder = useDeleteOrder();
  const completeDirectly = useCompleteOrderDirectly();
  const revertCompletion = useRevertOrderCompletion();
  const deleteSalesReturn = useDeleteSalesReturn();

  if (isError) {
    return (
      <div className="min-w-0 space-y-5 sm:space-y-6">
        <PageHeader title="Order" onBack={() => router.back()} />
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <QueryErrorState error={error} onRetry={() => refetch()} />
        </div>
      </div>
    );
  }

  if (isLoading || !order) {
    return <PageSkeleton cards={4} />;
  }

  const returnedAmount = (salesReturns ?? []).reduce((sum, r) => sum + Number(r.totalAmount), 0);
  const hasReturns = returnedAmount > 0;
  const netAfterReturns = Number(order.totalAmount) - returnedAmount;

  const creditExceeded =
    !order.dealer.unlimitedCredit &&
    Number(order.dealer.outstandingBalance) + Number(order.totalAmount) > Number(order.dealer.creditLimit);
  const nextStatus = NEXT_STATUS[order.status];
  // Stock left matters only before the goods leave.
  const shipped = order.status === 'DELIVERED' || order.status === 'COMPLETED';
  const missingSerials = (order.serialProgress ?? []).reduce(
    (sum, line) => sum + Math.max(0, line.required - line.assigned),
    0,
  );

  function requestAdvance() {
    if (nextStatus && nextStatus !== 'PACKED' && order!.status !== 'DELIVERED' && missingSerials > 0) {
      setMissingSerialsFor('ADVANCE');
      return;
    }
    handleAdvance();
  }

  function requestComplete() {
    if (missingSerials > 0) {
      setMissingSerialsFor('COMPLETE');
      return;
    }
    setCompleteOpen(true);
  }

  function handleAdvance() {
    if (!nextStatus) return;
    updateStatus.mutate(
      { id, status: nextStatus },
      {
        onSuccess: () => toast.success(`Order marked as ${nextStatus.toLowerCase()}`),
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  }

  function confirmComplete() {
    completeDirectly.mutate(id, {
      onSuccess: () => {
        toast.success('Order marked as completed');
        setCompleteOpen(false);
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  function confirmRevert() {
    revertCompletion.mutate(id, {
      onSuccess: () => {
        toast.success('Completion reverted; order is back to Delivered');
        setRevertOpen(false);
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  function confirmDelete() {
    const hadInvoice = !!order!.invoice;
    deleteOrder.mutate(id, {
      onSuccess: () => {
        toast.success(hadInvoice ? 'Order deleted; stock and invoice reversed' : 'Order deleted');
        router.push('/admin/orders');
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  function confirmDeleteReturn() {
    if (!deletingReturn) return;
    deleteSalesReturn.mutate(
      { id: deletingReturn.id, orderId: deletingReturn.orderId },
      {
        onSuccess: () => {
          toast.success('Return deleted; stock and customer credit reversed');
          setDeletingReturn(null);
        },
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  }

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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <div
              aria-hidden="true"
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20 sm:size-12"
            >
              <ShoppingCart className="size-5" />
            </div>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Order {order.orderNumber}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/75">
                <Link href={`/admin/dealers/${order.dealer.id}`} className="font-medium text-white hover:underline">
                  {order.dealer.businessName}
                </Link>
                <span className="inline-flex items-center gap-1.5 text-xs">
                  <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
                  Created {formatDate(order.createdAt)}
                </span>
              </div>
              {order.dealer.ownerName && <p className="mt-1 text-xs text-white/70">{order.dealer.ownerName}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {/* White backing so the badge reads on navy. */}
            <span className="rounded-full bg-white p-0.5 shadow-sm">
              <OrderStatusBadge status={order.status} />
            </span>
            {hasReturns && (
              <span className="rounded-full bg-white p-0.5 shadow-sm">
                <Badge variant={netAfterReturns <= 0 ? 'destructive' : 'warning'}>
                  {netAfterReturns <= 0 ? 'Fully returned' : 'Part returned'}
                </Badge>
              </span>
            )}
            <RowActionsMenu
              label="More order actions"
              className="size-9 border border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white data-[state=open]:bg-white/20 data-[state=open]:text-white"
              groups={[
                [
                  {
                    label: 'Reject order',
                    icon: XCircle,
                    onSelect: () => setRejectOpen(true),
                    destructive: true,
                    hidden: order.status !== 'PENDING_APPROVAL',
                  },
                  {
                    label: 'Revert to Delivered',
                    icon: RotateCcw,
                    onSelect: () => setRevertOpen(true),
                    hidden: order.status !== 'COMPLETED' || hasReturns,
                  },
                  {
                    label: 'Delete order',
                    icon: Trash2,
                    onSelect: () => setDeleteOpen(true),
                    destructive: true,
                  },
                ],
              ]}
            />
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3 border-t border-white/15 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-2">
          <div className={ACTION_GRID}>
            {order.status === 'PENDING_APPROVAL' && (
              <Button
                className={cn(ORDER_PRIMARY_ACTION, 'transition-transform hover:scale-[1.02]')}
                onClick={() => setApproveOpen(true)}
              >
                <CheckCircle2 />
                Approve order
              </Button>
            )}
            {nextStatus && (
              <Button
                className={cn(ORDER_PRIMARY_ACTION, 'transition-transform hover:scale-[1.02]')}
                onClick={requestAdvance}
                loading={updateStatus.isPending}
              >
                {nextStatus === 'PACKED' && <PackageCheck />}
                {nextStatus === 'DELIVERED' && <Truck />}
                {nextStatus === 'COMPLETED' && <CheckCircle2 />}
                {NEXT_STATUS_LABEL[nextStatus]}
              </Button>
            )}
            {nextStatus && nextStatus !== 'COMPLETED' && (
              <Button variant="outline" className={ORDER_SECONDARY_ACTION} onClick={requestComplete}>
                <FastForward />
                Complete order
              </Button>
            )}
          </div>
          {(order.status === 'PENDING_APPROVAL' || nextStatus) && (
            <div aria-hidden="true" className="hidden h-6 w-px bg-white/15 sm:block" />
          )}
          <div className={ACTION_GRID}>
            {order.status === 'PENDING_APPROVAL' && (
              <Button variant="outline" className={ORDER_SECONDARY_ACTION} onClick={() => setEditItemsOpen(true)}>
                <Pencil />
                Edit items
              </Button>
            )}
            {(order.status === 'COMPLETED' || order.status === 'DELIVERED') && (
              <Button
                variant="outline"
                className="border-rose-300/30 bg-rose-800 text-white hover:bg-rose-700 hover:text-white focus-visible:ring-rose-400"
                onClick={() => setReturnFormOpen(true)}
              >
                <Undo2 />
                Customer return
              </Button>
            )}
            {order.invoice && (
              <Button variant="outline" className={!nextStatus ? ORDER_PRIMARY_ACTION : ORDER_SECONDARY_ACTION} asChild>
                <Link href={`/admin/invoices/${order.invoice.id}`}>
                  <Receipt />
                  View invoice
                </Link>
              </Button>
            )}
            {order.invoice && (
              <Button variant="outline" className={ORDER_SECONDARY_ACTION} asChild>
                <Link href={`/admin/orders/${id}/edit`}>
                  <Pencil />
                  Edit order
                </Link>
              </Button>
            )}
          </div>
        </div>
      </Rise>

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-3 lg:items-start">
        {/* Sidebar: order total at a glance, then the customer behind it */}
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="motion-safe:animate-ui-rise-in overflow-hidden" style={{ animationDelay: '55ms' }}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <ShoppingCart aria-hidden="true" className="size-4 text-primary" />
                Order summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-xs text-muted-foreground">Order total</p>
                <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums text-foreground">
                  {formatCurrency(order.totalAmount)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {order.items.reduce((sum, item) => sum + item.quantity, 0)} units · {order.items.length}{' '}
                  {order.items.length === 1 ? 'product' : 'products'}
                </p>
              </div>
              {returnsLoading ? (
                <Skeleton className="h-10 w-full" />
              ) : returnsIsError ? (
                <p className="border-t border-border pt-3 text-xs text-muted-foreground">Returns could not load</p>
              ) : (
                hasReturns && (
                  <dl className="space-y-2 border-t border-border pt-3 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Returned for credit</dt>
                      <dd className="font-medium tabular-nums text-foreground">{formatCurrency(returnedAmount)}</dd>
                    </div>
                    <div className="flex justify-between gap-3 border-t border-border pt-2 font-semibold">
                      <dt>After returns</dt>
                      <dd className="tabular-nums text-foreground">{formatCurrency(netAfterReturns)}</dd>
                    </div>
                  </dl>
                )
              )}
              {order.invoice ? (
                <Link
                  href={`/admin/invoices/${order.invoice.id}`}
                  className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-primary shadow-xs">
                    <Receipt className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-muted-foreground">Invoice</span>
                    <span className="block whitespace-nowrap font-medium tabular-nums text-primary">
                      {order.invoice.invoiceNumber}
                    </span>
                    <span className="mt-1 block">
                      <PaymentStatusBadge status={displayPaymentStatus(order.invoice)} />
                    </span>
                  </span>
                </Link>
              ) : (
                <p className="rounded-xl border border-dashed border-border p-3 text-xs text-muted-foreground">
                  The invoice is made when the order is approved
                </p>
              )}
            </CardContent>
          </Card>

          <Card className="motion-safe:animate-ui-rise-in" style={{ animationDelay: '110ms' }}>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <User aria-hidden="true" className="size-4 text-primary" />
                Customer
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <Link
                  href={`/admin/dealers/${order.dealer.id}`}
                  className="font-semibold text-foreground hover:underline"
                >
                  {order.dealer.businessName}
                </Link>
                {order.dealer.ownerName && (
                  <p className="mt-0.5 text-xs text-muted-foreground">{order.dealer.ownerName}</p>
                )}
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Credit limit</p>
                  <p className="mt-0.5 font-medium tabular-nums text-foreground">
                    {order.dealer.unlimitedCredit ? 'Unlimited' : formatCurrency(order.dealer.creditLimit)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Outstanding</p>
                  <p className="mt-0.5 font-medium tabular-nums text-foreground">
                    {formatCurrency(order.dealer.outstandingBalance)}
                  </p>
                </div>
                {order.status === 'PENDING_APPROVAL' && (
                  <div className="col-span-2 border-t border-border pt-3">
                    <p className="text-xs text-muted-foreground">Projected total after this order</p>
                    <p className="mt-0.5 font-medium tabular-nums text-foreground">
                      {formatCurrency(Number(order.dealer.outstandingBalance) + Number(order.totalAmount))}
                    </p>
                  </div>
                )}
              </div>
              {order.status === 'PENDING_APPROVAL' && creditExceeded && (
                <div className="flex items-center gap-2.5 rounded-lg border border-destructive/25 bg-destructive/10 p-3 text-sm font-medium text-destructive">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>Exceeds this customer&apos;s allocated credit limit.</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Main: progress, items, serials, returns */}
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:order-1 lg:col-span-2">
          {/* Status timeline */}
          <Card className="motion-safe:animate-ui-rise-in" style={{ animationDelay: '165ms' }}>
            <CardHeader className="pb-4">
              <CardTitle className="flex items-center gap-2">
                <Truck aria-hidden="true" className="size-4 text-primary" />
                Order progress
              </CardTitle>
            </CardHeader>
            <CardContent>
              <OrderTimeline order={order} mobileVertical />
            </CardContent>
          </Card>

          {/* Line items */}
          <div
            className="motion-safe:animate-ui-rise-in overflow-hidden rounded-xl border border-border bg-card shadow-xs"
            style={{ animationDelay: '220ms' }}
          >
            <SectionHeader
              title={
                <span className="flex items-center gap-2">
                  <PackageCheck aria-hidden="true" className="size-4 text-primary" /> Items · {order.items.length}
                </span>
              }
              description="What the customer ordered, at the price charged"
              className="pb-4"
            />
            <div className="border-t border-border">
              <div className="hidden lg:block">
                <Table className={ORDER_TABLE_CLASS}>
                  <TableHeader>
                    <TableRow>
                      <TableHead scope="col">Product</TableHead>
                      <TableHead scope="col" className="w-[13%] text-center">
                        Quantity
                      </TableHead>
                      <TableHead scope="col" className="w-[28%] text-right">
                        Unit price
                      </TableHead>
                      <TableHead scope="col" className="w-[20%] text-right">
                        Line total
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {order.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <p className="font-semibold">{item.product.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {item.product.productCode}
                            {!shipped && ` · ${item.product.currentStock} in stock`}
                          </p>
                        </TableCell>
                        <TableCell className="text-center tabular-nums">{item.quantity}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          <p>{formatCurrency(item.netUnitPrice)}</p>
                          {Number(item.allocatedDiscount) > 0 && (
                            <>
                              <p className="text-xs text-muted-foreground">
                                Before discount {formatCurrency(item.unitPrice)}
                              </p>
                              <p className="text-xs text-destructive">
                                Line discount −{formatCurrency(item.allocatedDiscount)}
                              </p>
                            </>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {formatCurrency(item.netLineTotal)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="space-y-2 p-4 lg:hidden">
                {order.items.map((item) => (
                  <li key={item.id} className="rounded-lg border border-border p-3 [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="break-words font-medium text-foreground">{item.product.name}</div>
                        <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {item.quantity} units &times; {formatCurrency(item.netUnitPrice)}
                        </div>
                      </div>
                      <span className="min-w-0 font-semibold tabular-nums text-foreground">
                        {formatCurrency(item.netLineTotal)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-xs tabular-nums text-muted-foreground">
                      <span>Unit {formatCurrency(item.unitPrice)}</span>
                      <span>&middot;</span>
                      <span>{item.product.productCode}</span>
                      {Number(item.allocatedDiscount) > 0 && (
                        <span className="text-success">Discount {formatCurrency(item.allocatedDiscount)}</span>
                      )}
                      {!shipped && <span>{item.product.currentStock} in stock</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Totals */}
            <div className="flex justify-end border-t border-border bg-muted/25 p-4 sm:p-5">
              <dl className="w-full space-y-2 text-sm sm:w-80">
                {Number(order.discount) > 0 && (
                  <>
                    <div className="flex justify-between gap-3 [overflow-wrap:anywhere]">
                      <dt className="text-muted-foreground">Subtotal</dt>
                      <dd className="font-medium tabular-nums text-foreground">{formatCurrency(order.subtotal)}</dd>
                    </div>
                    <div className="flex justify-between gap-3 [overflow-wrap:anywhere]">
                      <dt className="text-muted-foreground">Discount</dt>
                      <dd className="font-medium tabular-nums text-success">{formatCurrency(order.discount)} off</dd>
                    </div>
                  </>
                )}
                <div className="flex justify-between gap-3 [overflow-wrap:anywhere] border-t border-border pt-2 font-semibold text-foreground">
                  <dt>Order total</dt>
                  <dd className="tabular-nums">{formatCurrency(order.totalAmount)}</dd>
                </div>
                {hasReturns && (
                  <>
                    <div className="flex justify-between gap-3 [overflow-wrap:anywhere] pt-1 font-medium text-destructive">
                      <dt>Returned goods</dt>
                      <dd className="tabular-nums">−{formatCurrency(returnedAmount)}</dd>
                    </div>
                    <div className="flex justify-between gap-3 [overflow-wrap:anywhere] border-t border-border pt-2 font-semibold text-success">
                      <dt>Net after returns</dt>
                      <dd className="text-right tabular-nums">{formatCurrency(netAfterReturns)}</dd>
                    </div>
                  </>
                )}
              </dl>
            </div>
          </div>

          <Rise step={5}>
            <OrderSerialsCard orderId={order.id} status={order.status} />
          </Rise>

          {/* Sales returns */}
          <div
            className="motion-safe:animate-ui-rise-in overflow-hidden rounded-xl border border-border bg-card shadow-xs"
            style={{ animationDelay: '330ms' }}
          >
            <SectionHeader
              title={`Returns for credit (${salesReturns?.length ?? 0})`}
              description="Items taken back to stock, with the customer credited."
              className="pb-4"
            />
            <div className="border-t border-border">
              {returnsLoading ? (
                <TableSkeleton rows={2} />
              ) : returnsIsError ? (
                <QueryErrorState error={returnsError} onRetry={() => refetchReturns()} />
              ) : !salesReturns || salesReturns.length === 0 ? (
                <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">
                  No returns yet. Use Customer return when items come back
                </p>
              ) : (
                <>
                  <div className="hidden lg:block">
                    <Table className={ORDER_TABLE_CLASS}>
                      <TableHeader>
                        <TableRow>
                          <TableHead scope="col" className="w-[19%]">
                            Return
                          </TableHead>
                          <TableHead scope="col" className="w-[18%]">
                            Date
                          </TableHead>
                          <TableHead scope="col">Reason</TableHead>
                          <TableHead scope="col" className="w-[19%] text-right">
                            Returned value
                          </TableHead>
                          <TableHead scope="col" className="w-24 text-center">
                            Actions
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {salesReturns.map((salesReturn) => (
                          <TableRow key={salesReturn.id}>
                            <TableCell className="font-medium text-foreground">{salesReturn.returnNumber}</TableCell>
                            <TableCell className="text-muted-foreground">
                              {formatDate(salesReturn.returnDate)}
                            </TableCell>
                            <TableCell className="max-w-xs whitespace-normal break-words">
                              {salesReturn.reason}
                              <ReturnSerials salesReturn={salesReturn} />
                            </TableCell>
                            <TableCell className="text-right font-medium tabular-nums text-destructive">
                              −{formatCurrency(salesReturn.totalAmount)}
                            </TableCell>
                            <TableCell>
                              {canEditReturn(salesReturn) && (
                                <div className="flex justify-center gap-1">
                                  <Button
                                    size="icon"
                                    aria-label="Edit return"
                                    title="Edit return"
                                    onClick={() => setEditingReturn(salesReturn)}
                                    className="size-8 bg-brand-navy text-white hover:bg-brand-navy/85"
                                  >
                                    <Pencil className="size-3.5" />
                                  </Button>
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    aria-label="Delete return"
                                    title="Delete return"
                                    className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                    onClick={() => setDeletingReturn(salesReturn)}
                                  >
                                    <Trash2 className="size-3.5" />
                                  </Button>
                                </div>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  <div className="space-y-3 p-4 lg:hidden">
                    {salesReturns.map((salesReturn) => (
                      <div
                        key={salesReturn.id}
                        className="rounded-lg border border-border bg-card p-3.5 [overflow-wrap:anywhere]"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <span className="min-w-0 break-words font-medium text-foreground">
                            {salesReturn.returnNumber}
                          </span>
                          <span className="min-w-0 font-semibold tabular-nums text-destructive">
                            −{formatCurrency(salesReturn.totalAmount)}
                          </span>
                        </div>
                        <div className="mt-1 text-xs text-muted-foreground">{formatDate(salesReturn.returnDate)}</div>
                        <p className="mt-2 break-words text-sm">{salesReturn.reason}</p>
                        <ReturnSerials salesReturn={salesReturn} />
                        {canEditReturn(salesReturn) && (
                          <div className="mt-3 flex justify-end gap-1 border-t border-border pt-3">
                            <Button
                              size="icon"
                              aria-label="Edit return"
                              title="Edit return"
                              onClick={() => setEditingReturn(salesReturn)}
                              className="size-9 bg-brand-navy text-white hover:bg-brand-navy/85"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Delete return"
                              title="Delete return"
                              className="size-9 text-destructive hover:bg-destructive/10 hover:text-destructive"
                              onClick={() => setDeletingReturn(salesReturn)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
          <WarrantyReplacementsCard order={order} replacements={order.warrantyReplacements ?? []} />
        </div>
      </div>

      <SalesReturnFormDialog open={returnFormOpen} onOpenChange={setReturnFormOpen} orderId={order.id} />
      <SalesReturnFormDialog
        open={!!editingReturn}
        onOpenChange={(open) => !open && setEditingReturn(null)}
        orderId={editingReturn?.orderId ?? null}
        editingReturn={editingReturn}
      />

      <RejectOrderDialog open={rejectOpen} onOpenChange={setRejectOpen} orderId={id} />
      <ApproveOrderDialog open={approveOpen} onOpenChange={setApproveOpen} orderId={id} subtotal={order.subtotal} />
      <EditOrderItemsDialog open={editItemsOpen} onOpenChange={setEditItemsOpen} order={order} />

      <AlertDialog open={completeOpen} onOpenChange={(open) => !completeDirectly.isPending && setCompleteOpen(open)}>
        <AlertDialogContent className="gap-5">
          <OrderDialogHeading
            alert
            icon={CheckCircle2}
            tone="success"
            title="Complete this order?"
            description="This skips any remaining packing or delivery steps and updates stock, the invoice, and the customer balance."
          />
          <AlertDialogFooter className={ORDER_ALERT_FOOTER}>
            <AlertDialogCancel disabled={completeDirectly.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                confirmComplete();
              }}
              disabled={completeDirectly.isPending}
              className={buttonVariants({ variant: 'success' })}
            >
              {completeDirectly.isPending ? 'Completing…' : 'Complete order'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={revertOpen} onOpenChange={(open) => !revertCompletion.isPending && setRevertOpen(open)}>
        <AlertDialogContent className="gap-5">
          <OrderDialogHeading
            alert
            icon={RotateCcw}
            tone="warning"
            title="Revert this order to Delivered?"
            description="Undoes the completion: the customer's outstanding balance is reduced by this invoice's total, and the order moves back to Delivered. Only possible because no payment, wallet credit, or return has touched it yet."
          />
          <AlertDialogFooter className={ORDER_ALERT_FOOTER}>
            <AlertDialogCancel disabled={revertCompletion.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                confirmRevert();
              }}
              disabled={revertCompletion.isPending}
            >
              {revertCompletion.isPending ? 'Reverting…' : 'Revert to Delivered'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!missingSerialsFor} onOpenChange={(open) => !open && setMissingSerialsFor(null)}>
        <AlertDialogContent className="gap-5">
          <OrderDialogHeading
            alert
            icon={AlertTriangle}
            tone="warning"
            title={`${missingSerials} serial number${missingSerials === 1 ? '' : 's'} missing`}
            description="Unscanned units stay off the invoice’s serial page and have no warranty date. You can scan them later."
          />
          <AlertDialogFooter className={ORDER_ALERT_FOOTER}>
            <AlertDialogCancel>Go back and scan</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = missingSerialsFor;
                setMissingSerialsFor(null);
                if (target === 'ADVANCE') handleAdvance();
                else setCompleteOpen(true);
              }}
            >
              Continue without them
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleteOpen} onOpenChange={(open) => !deleteOrder.isPending && setDeleteOpen(open)}>
        <AlertDialogContent className="gap-5">
          <OrderDialogHeading
            alert
            icon={Trash2}
            tone="danger"
            title="Delete this order?"
            description={
              order.invoice
                ? `This removes invoice ${order.invoice.invoiceNumber} and reverses the stock reservation and customer balance. Orders with payments cannot be deleted.`
                : 'This permanently removes the order.'
            }
          />
          <AlertDialogFooter className={ORDER_ALERT_FOOTER}>
            <AlertDialogCancel disabled={deleteOrder.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                confirmDelete();
              }}
              disabled={deleteOrder.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              {deleteOrder.isPending ? 'Deleting…' : 'Delete order'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={!!deletingReturn}
        onOpenChange={(open) => !open && !deleteSalesReturn.isPending && setDeletingReturn(null)}
      >
        <AlertDialogContent className="gap-5">
          <OrderDialogHeading
            alert
            icon={Trash2}
            tone="danger"
            title="Delete this return?"
            description={
              deletingReturn
                ? `This permanently reverses return ${deletingReturn.returnNumber} (LKR ${formatCurrency(deletingReturn.totalAmount)}), including restocked goods and customer credit.`
                : 'This reverses restocked goods and customer credit.'
            }
          />
          <AlertDialogFooter className={ORDER_ALERT_FOOTER}>
            <AlertDialogCancel disabled={deleteSalesReturn.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(event) => {
                event.preventDefault();
                confirmDeleteReturn();
              }}
              disabled={deleteSalesReturn.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              {deleteSalesReturn.isPending ? 'Deleting…' : 'Delete return'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ReturnSerials({ salesReturn }: { salesReturn: SalesReturn }) {
  if (!salesReturn.serials || salesReturn.serials.length === 0) return null;
  return (
    <div className="mt-1.5 flex flex-wrap gap-1">
      {salesReturn.serials.map((unit) => (
        <Link
          key={unit.unitId}
          href={`/admin/units/${unit.unitId}`}
          className={cn(
            'rounded border px-1.5 py-0.5 font-mono text-[11px] hover:border-primary/40',
            unit.condition === 'DEFECTIVE'
              ? 'border-warning/40 bg-warning/10 text-foreground'
              : 'border-border bg-muted/40 text-foreground',
          )}
          title={unit.faultNote ?? (unit.condition === 'DEFECTIVE' ? 'Defective' : 'Good')}
        >
          {unit.serialNumber}
          {unit.condition === 'DEFECTIVE' && ' · defective'}
        </Link>
      ))}
    </div>
  );
}

/** Defective units taken back under warranty, each with the unit given in its place. */
function WarrantyReplacementsCard({ order, replacements }: { order: Order; replacements: WarrantyReplacement[] }) {
  const [making, setMaking] = useState<string | null>(null);
  if (replacements.length === 0) return null;
  // Numbered oldest first, so a note keeps its number when more are added.
  const numberOf = (id: string) => [...replacements].reverse().findIndex((r) => r.id === id) + 1;
  const download = async (r: WarrantyReplacement) => {
    setMaking(r.id);
    try {
      const { downloadReturnNotePdf, returnNoteFor } = await import('@/lib/return-note-pdf');
      await downloadReturnNotePdf(returnNoteFor(order, r, numberOf(r.id)));
    } catch {
      toast.error('Could not make the return note');
    } finally {
      setMaking(null);
    }
  };
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <SectionHeader
        title={
          <span className="flex items-center gap-2">
            <Repeat2 aria-hidden="true" className="size-4 text-primary" /> Warranty replacements ({replacements.length})
          </span>
        }
        description="Defective units taken back and the new units given. Shown on the invoice too. Give the customer a return note for each."
        className="pb-4"
      />
      <ul className="divide-y divide-border border-t border-border">
        {replacements.map((r) => (
          <li
            key={r.id}
            className="grid gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center sm:px-5"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-warning-foreground dark:text-warning">
                Defective, taken back
              </p>
              <Link
                href={`/admin/units/${r.defective.id}`}
                className="block truncate font-mono text-sm font-medium text-foreground hover:text-primary"
              >
                {r.defective.serialNumber}
              </Link>
              {r.faultNote && <p className="mt-0.5 text-xs text-muted-foreground">{r.faultNote}</p>}
            </div>
            <ArrowRight aria-hidden="true" className="hidden size-4 text-muted-foreground sm:block" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-success">Given as replacement</p>
              {r.replacement?.id ? (
                <Link
                  href={`/admin/units/${r.replacement.id}`}
                  className="block truncate font-mono text-sm font-medium text-foreground hover:text-primary"
                >
                  {r.replacement.serialNumber}
                </Link>
              ) : (
                <p className="truncate font-mono text-sm font-medium text-foreground">
                  {r.replacement?.serialNumber ?? 'Not recorded'}
                </p>
              )}
              <p className="mt-0.5 text-xs text-muted-foreground">
                {r.replacement?.product && r.replacement.product.id !== r.product.id
                  ? `${r.replacement.product.name} (was ${r.product.name})`
                  : r.product.name}{' '}
                · {formatDate(r.date)}
                {r.reason && ` · ${r.reason}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 sm:col-span-3">
              <Button type="button" variant="outline" size="sm" loading={making === r.id} onClick={() => download(r)}>
                <FileDown aria-hidden="true" className="size-4" /> Return note PDF
              </Button>
              {r.replacement?.id && (
                <Link
                  href={`/admin/units/${r.replacement.id}?action=warranty`}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  <ShieldCheck aria-hidden="true" className="size-4" /> Start warranty
                </Link>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
