'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Ban,
  CalendarDays,
  Factory,
  FileText,
  Mail,
  Package,
  Pencil,
  Phone,
  RotateCcw,
  Trash2,
  Truck,
  Undo2,
  Unlink,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton, TableSkeleton } from '@/components/loading-state';
import { QueryErrorState } from '@/components/query-error-state';
import { Rise } from '@/components/admin/dashboard/rise';
import { RowActionsMenu } from '@/components/row-actions';
import { Skeleton } from '@/components/ui/skeleton';
import { useSupplierCreditDetail } from '@/hooks/use-credits';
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
import { PurchaseReturnFormDialog } from '@/components/admin/purchase-return-form-dialog';
import { CancelPurchaseDialog } from '@/components/admin/cancel-purchase-dialog';
import { PurchaseRefundCard } from '@/components/admin/purchase-refund-card';
import { UnlinkedReturnsNotice } from '@/components/admin/unlinked-returns-notice';
import { PurchaseSerialsCard } from '@/components/scan/purchase-serials-card';
import { useDeletePurchase, usePurchase, useReinstatePurchase } from '@/hooks/use-purchases';
import {
  useDeletePurchaseReturn,
  usePurchaseReturnsForPurchase,
  useUnlinkPurchaseReturn,
} from '@/hooks/use-purchase-returns';
import { getErrorMessage } from '@/lib/api/error';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { PurchaseReturn } from '@/lib/api/types';

const RETURN_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

const ACTION_GRID =
  'grid grid-cols-2 gap-2.5 empty:hidden *:min-w-0 *:px-2.5 max-sm:*:min-h-11 max-sm:*:whitespace-normal max-sm:*:text-center [&>*:last-child:nth-child(odd)]:col-span-2 sm:flex sm:flex-wrap sm:items-center sm:*:px-4';
const HERO_SECONDARY =
  'border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/50';
const HERO_PRIMARY = 'bg-white text-brand-navy shadow-sm hover:bg-slate-100 focus-visible:ring-white/50';

export default function PurchaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: purchase, isLoading, isError, error, refetch } = usePurchase(id);
  const {
    data: purchaseReturns,
    isLoading: returnsLoading,
    isError: returnsIsError,
    error: returnsError,
    refetch: refetchReturns,
    dataUpdatedAt: returnsUpdatedAt,
  } = usePurchaseReturnsForPurchase(id);
  const supplierCredit = useSupplierCreditDetail(purchase?.supplierId);
  const [returnFormOpen, setReturnFormOpen] = useState(false);
  const [editingReturn, setEditingReturn] = useState<PurchaseReturn | null>(null);
  const [deletingReturn, setDeletingReturn] = useState<PurchaseReturn | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reinstateOpen, setReinstateOpen] = useState(false);
  const [unlinkingReturn, setUnlinkingReturn] = useState<PurchaseReturn | null>(null);
  const deletePurchase = useDeletePurchase();
  const deletePurchaseReturn = useDeletePurchaseReturn();
  const reinstatePurchase = useReinstatePurchase();
  const unlinkPurchaseReturn = useUnlinkPurchaseReturn();

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Purchase" onBack={() => router.back()} />
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <QueryErrorState error={error} onRetry={() => refetch()} title="Couldn't load this purchase" />
        </div>
      </div>
    );
  }

  if (isLoading || !purchase) {
    return <PageSkeleton cards={3} />;
  }

  const grossValue = Number(purchase.totalValue);
  const returnedValue = (purchaseReturns ?? []).reduce((sum, r) => sum + Number(r.totalAmount), 0);
  const transportCharges = Number(purchase.transportCharges);
  const netValue = grossValue - returnedValue - transportCharges;
  const hasReturns = returnedValue > 0;
  // "Fully Returned" must reflect actual returned value vs. gross; netValue
  // can go negative from transportCharges alone even with only a small
  // partial return, which would otherwise mislabel it as fully returned.
  const isFullyReturned = returnedValue >= grossValue && grossValue > 0;
  const hasTransportCharges = transportCharges > 0;
  const isCancelled = !!purchase.cancelledAt;
  const canUnlinkReturn = (purchaseReturn: PurchaseReturn) => !isCancelled && !purchaseReturn.isCancellation;
  // Editable for a day; "now" is the fetch time so render stays pure.
  const canEditPurchaseReturn = (purchaseReturn: PurchaseReturn) =>
    !purchaseReturn.isCancellation &&
    returnsUpdatedAt - new Date(purchaseReturn.createdAt).getTime() <= RETURN_EDIT_WINDOW_MS;

  function confirmDelete() {
    deletePurchase.mutate(id, {
      onSuccess: () => {
        toast.success('Purchase deleted, stock taken back out');
        router.push('/admin/purchases');
      },
      onError: (error) => {
        toast.error(getErrorMessage(error));
        setDeleteOpen(false);
      },
    });
  }

  function confirmReinstate() {
    reinstatePurchase.mutate(id, {
      onSuccess: () => toast.success('Order reinstated, goods back in stock'),
      onError: (error) => toast.error(getErrorMessage(error)),
    });
    setReinstateOpen(false);
  }

  function confirmUnlinkReturn() {
    if (!unlinkingReturn) return;
    const { returnNumber } = unlinkingReturn;
    unlinkPurchaseReturn.mutate(unlinkingReturn.id, {
      onSuccess: () => toast.success(`${returnNumber} unlinked from this order`),
      onError: (error) => toast.error(getErrorMessage(error)),
    });
    setUnlinkingReturn(null);
  }

  function confirmDeleteReturn() {
    if (!deletingReturn) return;
    deletePurchaseReturn.mutate(deletingReturn.id, {
      onSuccess: () => {
        toast.success('Return deleted, goods back in stock');
        setDeletingReturn(null);
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  const units = purchase.items.reduce((sum, item) => sum + Number(item.quantity), 0);
  const supplierBalance = supplierCredit.data ? Number(supplierCredit.data.creditBalance) : null;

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
              <Truck className="size-5" />
            </div>
            <div className="min-w-0 [overflow-wrap:anywhere]">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Purchase {purchase.invoiceNumber}</h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/75">
                <Link
                  href={`/admin/suppliers/${purchase.supplierId}/statement`}
                  className="font-medium text-white hover:underline"
                >
                  {purchase.supplier.name}
                </Link>
                <span className="inline-flex items-center gap-1.5 text-xs">
                  <CalendarDays aria-hidden="true" className="size-3.5 shrink-0" />
                  Bought {formatDate(purchase.purchaseDate)}
                </span>
              </div>
              {isCancelled && (
                <p className="mt-1 text-xs text-white/75">
                  Cancelled {formatDate(purchase.cancelledAt as string)}
                  {purchase.cancelReason ? `, ${purchase.cancelReason}` : ''}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {/* White backing so the badge reads on navy. */}
            <span className="rounded-full bg-white p-0.5 shadow-sm">
              {isCancelled ? (
                <Badge variant="destructive">Cancelled</Badge>
              ) : isFullyReturned ? (
                <Badge variant="destructive">All returned</Badge>
              ) : hasReturns ? (
                <Badge variant="warning">Part returned</Badge>
              ) : (
                <Badge variant="success">Received</Badge>
              )}
            </span>
            <RowActionsMenu
              label="More purchase actions"
              className="size-9 border border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white data-[state=open]:bg-white/20 data-[state=open]:text-white"
              groups={[
                [
                  {
                    label: 'Cancel order',
                    icon: Ban,
                    onSelect: () => setCancelOpen(true),
                    destructive: true,
                    hidden: isCancelled || returnsLoading,
                  },
                  { label: 'Delete purchase', icon: Trash2, onSelect: () => setDeleteOpen(true), destructive: true },
                ],
              ]}
            />
          </div>
        </div>
        <div className="mt-5 border-t border-white/15 pt-4">
          <div className={ACTION_GRID}>
            {isCancelled ? (
              <Button
                className={HERO_PRIMARY}
                onClick={() => setReinstateOpen(true)}
                loading={reinstatePurchase.isPending}
              >
                <RotateCcw />
                Reinstate order
              </Button>
            ) : (
              <>
                {!isFullyReturned && (
                  <Button className={HERO_PRIMARY} onClick={() => setReturnFormOpen(true)}>
                    <Undo2 />
                    Return goods
                  </Button>
                )}
                <Button variant="outline" className={HERO_SECONDARY} asChild>
                  <Link href={`/admin/purchases/${id}/edit`}>
                    <Pencil />
                    Edit purchase
                  </Link>
                </Button>
              </>
            )}
            <Button variant="outline" className={HERO_SECONDARY} asChild>
              <Link href={`/admin/suppliers/${purchase.supplierId}/statement`}>
                <FileText />
                Supplier statement
              </Link>
            </Button>
          </div>
        </div>
      </Rise>

      <UnlinkedReturnsNotice purchase={purchase} returns={purchaseReturns ?? []} />

      <div className="grid gap-5 sm:gap-6 lg:grid-cols-3 lg:items-start">
        {/* Sidebar: the cost at a glance, then the supplier */}
        <div className="min-w-0 space-y-5 sm:space-y-6 lg:order-2 lg:sticky lg:top-6">
          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Wallet aria-hidden="true" className="size-4 text-primary" />
                Cost summary
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-xs text-muted-foreground">
                  {hasReturns || hasTransportCharges ? 'Net cost' : 'Bill total'}
                </p>
                <p
                  className={cn(
                    'mt-1 text-3xl font-bold tracking-tight tabular-nums',
                    isCancelled ? 'text-muted-foreground line-through' : 'text-foreground',
                  )}
                >
                  {formatCurrency(hasReturns || hasTransportCharges ? netValue : grossValue)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {units} {units === 1 ? 'unit' : 'units'} · {purchase.items.length}{' '}
                  {purchase.items.length === 1 ? 'product' : 'products'}
                </p>
              </div>
              {(hasReturns || hasTransportCharges) && (
                <dl className="space-y-2 border-t border-border pt-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted-foreground">Bill total</dt>
                    <dd className="font-medium tabular-nums">{formatCurrency(grossValue)}</dd>
                  </div>
                  {hasReturns && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Sent back</dt>
                      <dd className="font-medium tabular-nums text-destructive">{formatCurrency(returnedValue)}</dd>
                    </div>
                  )}
                  {hasTransportCharges && (
                    <div className="flex justify-between gap-3">
                      <dt className="text-muted-foreground">Transport, off the supplier credit</dt>
                      <dd className="font-medium tabular-nums text-warning-foreground dark:text-warning">
                        {formatCurrency(transportCharges)}
                      </dd>
                    </div>
                  )}
                </dl>
              )}
            </CardContent>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Factory aria-hidden="true" className="size-4 text-primary" />
                Supplier
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="min-w-0">
                <Link
                  href={`/admin/suppliers/${purchase.supplierId}/statement`}
                  className="break-words text-base font-semibold text-foreground hover:text-primary hover:underline"
                >
                  {purchase.supplier.name}
                </Link>
                {purchase.supplier.contact && (
                  <p className="text-xs text-muted-foreground">{purchase.supplier.contact}</p>
                )}
              </div>
              {(purchase.supplier.phone || purchase.supplier.email) && (
                <div className="flex flex-col gap-1 text-sm">
                  {purchase.supplier.phone && (
                    <a
                      href={`tel:${purchase.supplier.phone.replace(/\s+/g, '')}`}
                      className="inline-flex items-center gap-1.5 tabular-nums hover:text-primary"
                    >
                      <Phone className="size-3.5 text-muted-foreground" />
                      {purchase.supplier.phone}
                    </a>
                  )}
                  {purchase.supplier.email && (
                    <a
                      href={`mailto:${purchase.supplier.email}`}
                      className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground hover:text-primary"
                    >
                      <Mail className="size-3.5 shrink-0" />
                      <span className="truncate">{purchase.supplier.email}</span>
                    </a>
                  )}
                </div>
              )}
              <div className="border-t border-border pt-3">
                <p className="text-xs text-muted-foreground">Balance with them, all purchases</p>
                {supplierBalance === null ? (
                  <Skeleton className="mt-1 h-5 w-28" />
                ) : Math.abs(supplierBalance) < 0.005 ? (
                  <p className="mt-0.5 font-semibold">Settled</p>
                ) : (
                  <p
                    className={cn(
                      'mt-0.5 font-semibold tabular-nums',
                      supplierBalance > 0 ? 'text-destructive' : 'text-success',
                    )}
                  >
                    {formatCurrency(Math.abs(supplierBalance))}{' '}
                    <span className="text-xs font-normal text-muted-foreground">
                      {supplierBalance > 0 ? 'you owe' : 'owed to you'}
                    </span>
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-5 sm:space-y-6 lg:order-1 lg:col-span-2">
          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Package aria-hidden="true" className="size-4 text-primary" /> Items · {purchase.items.length}
              </CardTitle>
              <p className="text-sm text-muted-foreground">What came in on this bill, at cost</p>
            </CardHeader>
            <CardContent className="p-0 sm:p-0">
              <div className="hidden md:block">
                <Table className="table-fixed">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Product</TableHead>
                      <TableHead className="w-24 text-right">Quantity</TableHead>
                      <TableHead className="w-36 text-right">Unit cost</TableHead>
                      <TableHead className="w-36 text-right">Line total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {purchase.items.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell className="whitespace-normal">
                          <p className="break-words font-medium">{item.product?.name ?? item.productId}</p>
                          {item.product?.productCode && (
                            <p className="text-xs text-muted-foreground">{item.product.productCode}</p>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{item.quantity}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatCurrency(item.unitCost)}</TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatCurrency(item.lineTotal)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <ul className="divide-y divide-border border-t border-border md:hidden">
                {purchase.items.map((item) => (
                  <li key={item.id} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{item.product?.name ?? item.productId}</p>
                      <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        {item.quantity} × {formatCurrency(item.unitCost)}
                        {item.product?.productCode && ` · ${item.product.productCode}`}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums">{formatCurrency(item.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-between gap-3 border-t border-border bg-muted/25 px-4 py-3 text-sm font-semibold sm:px-5">
                <span>Bill total</span>
                <span className="tabular-nums">{formatCurrency(grossValue)}</span>
              </div>
            </CardContent>
          </Card>

          <PurchaseSerialsCard purchase={purchase} returns={purchaseReturns ?? []} />

          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2">
                <Undo2 aria-hidden="true" className="size-4 text-primary" /> Sent back
                {purchaseReturns && purchaseReturns.length > 0 && ` · ${purchaseReturns.length}`}
              </CardTitle>
              <p className="text-sm text-muted-foreground">Goods returned to the supplier from this bill</p>
            </CardHeader>
            <CardContent className="p-0 sm:p-0">
              {returnsLoading ? (
                <TableSkeleton rows={2} />
              ) : returnsIsError ? (
                <QueryErrorState error={returnsError} onRetry={() => refetchReturns()} />
              ) : !purchaseReturns || purchaseReturns.length === 0 ? (
                <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">
                  Nothing sent back yet. Use Return goods when stock goes back
                </p>
              ) : (
                <ul className="divide-y divide-border border-t border-border">
                  {purchaseReturns.map((purchaseReturn) => (
                    <li key={purchaseReturn.id} className="px-4 py-3 sm:px-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium tabular-nums">{purchaseReturn.returnNumber}</span>
                            {purchaseReturn.isCancellation && <Badge variant="muted">Order cancelled</Badge>}
                            <span className="text-xs text-muted-foreground">
                              {formatDate(purchaseReturn.returnDate)}
                            </span>
                          </div>
                          <p className="mt-0.5 break-words text-sm text-muted-foreground">{purchaseReturn.reason}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {purchaseReturn.items
                              .map((item) => `${item.quantity} × ${item.product?.name ?? 'Product'}`)
                              .join(', ')}
                          </p>
                        </div>
                        <span className="shrink-0 font-semibold tabular-nums text-destructive">
                          {formatCurrency(purchaseReturn.totalAmount)}
                        </span>
                      </div>
                      {(canUnlinkReturn(purchaseReturn) || canEditPurchaseReturn(purchaseReturn)) && (
                        <div className="mt-2 flex flex-wrap justify-end gap-1">
                          {canUnlinkReturn(purchaseReturn) && (
                            <Button size="sm" variant="ghost" onClick={() => setUnlinkingReturn(purchaseReturn)}>
                              <Unlink className="size-3.5" />
                              Unlink
                            </Button>
                          )}
                          {canEditPurchaseReturn(purchaseReturn) && (
                            <>
                              <Button size="sm" variant="ghost" onClick={() => setEditingReturn(purchaseReturn)}>
                                <Pencil className="size-3.5" />
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-destructive hover:text-destructive"
                                onClick={() => setDeletingReturn(purchaseReturn)}
                              >
                                <Trash2 className="size-3.5" />
                                Delete
                              </Button>
                            </>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                  <li className="flex justify-between gap-3 bg-muted/25 px-4 py-3 text-sm font-semibold sm:px-5">
                    <span>Total sent back</span>
                    <span className="tabular-nums text-destructive">{formatCurrency(returnedValue)}</span>
                  </li>
                </ul>
              )}
            </CardContent>
          </Card>

          <PurchaseRefundCard purchase={purchase} />
        </div>
      </div>

      <PurchaseReturnFormDialog open={returnFormOpen} onOpenChange={setReturnFormOpen} purchase={purchase} />
      <CancelPurchaseDialog
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        purchase={purchase}
        returns={purchaseReturns ?? []}
      />
      <PurchaseReturnFormDialog
        open={!!editingReturn}
        onOpenChange={(open) => !open && setEditingReturn(null)}
        purchase={purchase}
        editingReturn={editingReturn}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete purchase {purchase.invoiceNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Only for a purchase entered by mistake. To call off a real order use Cancel order, so its history stays.
              The {units} {units === 1 ? 'unit' : 'units'} it added come back out of stock; if some were already sold it
              stops instead of going below zero
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deletePurchase.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete purchase
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deletingReturn} onOpenChange={(open) => !open && setDeletingReturn(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete return {deletingReturn?.returnNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              The goods go back into stock and the {deletingReturn ? formatCurrency(deletingReturn.totalAmount) : ''}{' '}
              credit from {purchase.supplier.name} is removed. This cannot be undone
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteReturn}
              disabled={deletePurchaseReturn.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={reinstateOpen} onOpenChange={setReinstateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reinstate order {purchase.invoiceNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Its goods come back into stock and {purchase.supplier.name} is owed for them again. Refunds already
              recorded stay as they are
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep cancelled</AlertDialogCancel>
            <AlertDialogAction onClick={confirmReinstate}>Reinstate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!unlinkingReturn} onOpenChange={(open) => !open && setUnlinkingReturn(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unlink {unlinkingReturn?.returnNumber} from this order?</AlertDialogTitle>
            <AlertDialogDescription>
              It stays as a return not tied to a bill. Stock, the supplier balance and Liquid Cash stay the same; only
              this bill stops counting those units as sent back
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmUnlinkReturn}>Unlink</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
