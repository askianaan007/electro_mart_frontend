'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Clock,
  Mail,
  Pencil,
  PiggyBank,
  Store,
  Trash2,
  Undo2,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton } from '@/components/loading-state';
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
import { PaymentStatusBadge } from '@/components/status-badge';
import { RecordPaymentDialog } from '@/components/admin/record-payment-dialog';
import { SalesReturnFormDialog } from '@/components/admin/sales-return-form-dialog';
import { InvoicePrintLayout } from '@/components/invoice-print-layout';
import { FitToWidth } from '@/components/fit-to-width';
import { useInvoice } from '@/hooks/use-invoices';
import { useDealerWallet, useRemoveWalletCredit } from '@/hooks/use-dealer-wallet';
import { UseWalletCreditDialog } from '@/components/admin/use-wallet-credit-dialog';
import { displayPaymentStatus, invoiceMoney, pendingChequeAmount, pendingCheques } from '@/lib/invoice-money';
import { ChequeDetail, depositOverdue, PAYMENT_MODE_LABELS } from '@/components/admin/cheque-deposit-note';
import { useDeleteSalesReturn, useSalesReturnsForOrder } from '@/hooks/use-sales-returns';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import { PRIMARY_ACTION, SECONDARY_ACTION } from '@/lib/action-classes';
import { getErrorMessage } from '@/lib/api/error';
import type { DealerCreditUse, SalesReturn } from '@/lib/api/types';
import { PrintButton } from '@/components/print-button';
import { EnvelopeDialog } from '@/components/admin/envelope-dialog';

const RETURN_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

// Header actions: rounded pills that match the customer and date chips.

function canEditReturn(salesReturn: SalesReturn) {
  return Date.now() - new Date(salesReturn.createdAt).getTime() <= RETURN_EDIT_WINDOW_MS;
}

/** Under a cheque payment: its status and deposit date (red once passed while still pending). */
function SummaryRow({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className={cn('flex justify-between gap-3 text-sm', className)}>
      <span className={className ? undefined : 'text-muted-foreground'}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

export default function InvoiceDetailPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={0} />}>
      <InvoiceDetailPageContent />
    </Suspense>
  );
}

function InvoiceDetailPageContent() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const viewOnly = searchParams.get('view') === 'invoice';
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [returnFormOpen, setReturnFormOpen] = useState(false);
  const [envelopeOpen, setEnvelopeOpen] = useState(false);
  const [editingReturn, setEditingReturn] = useState<SalesReturn | null>(null);
  const [deletingReturn, setDeletingReturn] = useState<SalesReturn | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [removingCredit, setRemovingCredit] = useState<DealerCreditUse | null>(null);

  const { data: invoice, isLoading, isError, error, refetch } = useInvoice(id);
  const { data: salesReturns, isLoading: returnsLoading } = useSalesReturnsForOrder(invoice?.orderId);
  const deleteSalesReturn = useDeleteSalesReturn();
  const { data: wallet } = useDealerWallet(invoice?.dealerId);
  const removeCredit = useRemoveWalletCredit();

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Invoice" backHref="/admin/invoices" backLabel="Invoices" />
        <div className="rounded-xl border border-border bg-card shadow-xs">
          <QueryErrorState error={error} onRetry={() => refetch()} />
        </div>
      </div>
    );
  }

  if (isLoading || !invoice) {
    return <PageSkeleton cards={0} />;
  }

  function confirmDeleteReturn() {
    if (!deletingReturn) return;
    deleteSalesReturn.mutate(
      { id: deletingReturn.id, orderId: deletingReturn.orderId },
      {
        onSuccess: () => toast.success('Return deleted'),
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
    setDeletingReturn(null);
  }

  function confirmRemoveCredit() {
    if (!removingCredit) return;
    removeCredit.mutate(removingCredit.id, {
      onSuccess: () => toast.success('Wallet credit removed'),
      onError: (error) => toast.error(getErrorMessage(error)),
    });
    setRemovingCredit(null);
  }

  const money = invoiceMoney(invoice);
  const isFullyPaid = invoice.paymentStatus === 'PAID' || money.due <= 0;
  const returnedAmount = Number(invoice.returnedAmount ?? 0);
  const hasReturns = returnedAmount > 0;
  const creditUses = invoice.creditUses ?? [];
  const hasHistory = (invoice.payments?.length ?? 0) > 0 || creditUses.length > 0;
  const canUseWallet = !isFullyPaid && (wallet?.available ?? 0) > 0;
  const chequePending = pendingChequeAmount(invoice);
  const waitingCheques = pendingCheques(invoice);
  const nextDeposit = waitingCheques[0]?.depositDate ?? null;

  return (
    <div className="space-y-6">
      <div className="space-y-1 print:hidden">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => (viewOnly ? window.close() : router.back())}
          className="-ml-2 h-7 px-2 text-[13px] text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft />
          {viewOnly ? 'Close' : 'Back'}
        </Button>
        <PageHeader
          title={invoice.invoiceNumber}
          description={
            <span className="mt-1.5 flex flex-wrap items-center gap-2">
              {invoice.dealerId && invoice.dealer?.businessName ? (
                <Link
                  href={`/admin/dealers/${invoice.dealerId}`}
                  className="group inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3 text-foreground shadow-xs transition-colors hover:border-primary/40 hover:bg-primary/5"
                >
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Store className="size-3.5" />
                  </span>
                  <span className="truncate font-medium group-hover:text-primary">{invoice.dealer.businessName}</span>
                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                </Link>
              ) : (
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-3">
                  <span className="flex size-6 items-center justify-center rounded-full bg-muted">
                    <Store className="size-3.5" />
                  </span>
                  Unknown customer
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs">
                <CalendarDays className="size-3.5" />
                Issued {formatDate(invoice.createdAt)}
              </span>
              {chequePending > 0 && (
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium',
                    depositOverdue(nextDeposit) ? 'bg-destructive/10 text-destructive' : 'bg-info/10 text-info',
                  )}
                >
                  <Clock className="size-3.5" />
                  {formatCurrency(chequePending)}{' '}
                  {waitingCheques.length > 1 ? `in ${waitingCheques.length} cheques` : 'cheque'} waiting for the bank
                  {nextDeposit && (
                    <>
                      {' '}
                      &middot;{' '}
                      {depositOverdue(nextDeposit)
                        ? 'deposit was due'
                        : waitingCheques.length > 1
                          ? 'next deposit'
                          : 'deposit'}{' '}
                      {formatDate(nextDeposit)}
                    </>
                  )}
                </span>
              )}
              {!isFullyPaid && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/10 px-3 py-1.5 text-xs font-medium text-warning">
                  <Wallet className="size-3.5" />
                  {formatCurrency(money.due)} left to pay
                </span>
              )}
            </span>
          }
          meta={<PaymentStatusBadge status={displayPaymentStatus(invoice)} />}
          actions={
            <>
              {!viewOnly && invoice.order?.status === 'COMPLETED' && (
                <Button variant="outline" className={SECONDARY_ACTION} onClick={() => setReturnFormOpen(true)}>
                  <Undo2 />
                  Record Return
                </Button>
              )}
              {invoice.orderId && (
                <Link
                  href={`/admin/orders/${invoice.orderId}`}
                  className={cn(buttonVariants({ variant: 'outline' }), SECONDARY_ACTION)}
                >
                  <ClipboardList />
                  View Order
                </Link>
              )}
              <PrintButton className={SECONDARY_ACTION} />
              {invoice.dealer && (
                <Button variant="outline" className={SECONDARY_ACTION} onClick={() => setEnvelopeOpen(true)}>
                  <Mail />
                  Envelope
                </Button>
              )}
              {!viewOnly && canUseWallet && (
                <Button variant="outline" className={SECONDARY_ACTION} onClick={() => setWalletOpen(true)}>
                  <PiggyBank />
                  Pay from wallet
                </Button>
              )}
              {!viewOnly && !isFullyPaid && (
                <Button className={PRIMARY_ACTION} onClick={() => setPaymentOpen(true)}>
                  <Wallet />
                  Record Payment
                </Button>
              )}
            </>
          }
        />
      </div>

      <div className="rounded-xl border border-border bg-muted/40 p-2.5 print:border-0 print:bg-transparent print:p-0 sm:p-8">
        <FitToWidth>
          <InvoicePrintLayout invoice={invoice} />
        </FitToWidth>
      </div>

      {!viewOnly && (hasReturns || hasHistory) && (
        <Card className="print:hidden">
          <CardHeader>
            <CardTitle>Payment Summary</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:ml-auto sm:max-w-sm">
            <SummaryRow label="Invoice total" value={formatCurrency(invoice.grandTotal)} />
            {hasReturns && (
              <SummaryRow label="Returned" value={formatCurrency(returnedAmount)} className="text-destructive" />
            )}
            {hasReturns && <SummaryRow label="Total after returns" value={formatCurrency(money.net)} />}
            <SummaryRow label="Paid" value={formatCurrency(money.paid)} className="text-success" />
            {money.credit > 0 && (
              <SummaryRow label="Paid from wallet" value={formatCurrency(money.credit)} className="text-success" />
            )}
            <div className="border-t border-border pt-2">
              {money.excess > 0 ? (
                <SummaryRow
                  label="Extra added to wallet"
                  value={formatCurrency(money.excess)}
                  className="font-semibold text-primary"
                />
              ) : (
                <SummaryRow label="Left to pay" value={formatCurrency(money.due)} className="font-semibold" />
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {!viewOnly && hasHistory && (
        <Card className="overflow-hidden print:hidden">
          <CardHeader>
            <CardTitle>Payment History</CardTitle>
            <CardDescription>Money received for this invoice</CardDescription>
          </CardHeader>
          <CardContent className="p-0 sm:p-0">
            <div className="hidden lg:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Mode</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(invoice.payments ?? []).map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell>{formatDate(payment.paymentDate)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-success">
                        {formatCurrency(payment.amount)}
                      </TableCell>
                      <TableCell>
                        {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode}
                        <ChequeDetail payment={payment} drawer={invoice.dealer?.businessName} />
                      </TableCell>
                      <TableCell className="text-muted-foreground">{payment.reference || 'No reference'}</TableCell>
                      <TableCell />
                    </TableRow>
                  ))}
                  {creditUses.map((use) => (
                    <TableRow key={use.id}>
                      <TableCell>{formatDate(use.createdAt)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-success">
                        {formatCurrency(use.amount)}
                      </TableCell>
                      <TableCell>Wallet credit</TableCell>
                      <TableCell className="text-muted-foreground">{use.note || 'No note'}</TableCell>
                      <TableCell>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Remove wallet credit"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setRemovingCredit(use)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <ul className="divide-y divide-border border-t border-border lg:hidden">
              {(invoice.payments ?? []).map((payment) => (
                <li key={payment.id} data-cheque-row className="flex items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{formatDate(payment.paymentDate)}</div>
                    <div className="mt-0.5 break-words text-xs text-muted-foreground">
                      {PAYMENT_MODE_LABELS[payment.mode] ?? payment.mode} &middot; {payment.reference || 'No reference'}
                    </div>
                    <ChequeDetail payment={payment} drawer={invoice.dealer?.businessName} />
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-success">
                    {formatCurrency(payment.amount)}
                  </span>
                </li>
              ))}
              {creditUses.map((use) => (
                <li key={use.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="text-sm font-medium">{formatDate(use.createdAt)}</div>
                    <div className="mt-0.5 break-words text-xs text-muted-foreground">
                      Wallet credit{use.note ? ` · ${use.note}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="font-semibold tabular-nums text-success">{formatCurrency(use.amount)}</span>
                    <Button
                      size="icon"
                      variant="ghost"
                      aria-label="Remove wallet credit"
                      className="size-9 text-destructive hover:text-destructive"
                      onClick={() => setRemovingCredit(use)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {!viewOnly && (
        <Card className="overflow-hidden print:hidden">
          <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
            <div className="space-y-1">
              <CardTitle>Returns</CardTitle>
              <CardDescription>Goods sent back by the customer</CardDescription>
            </div>
            {salesReturns && salesReturns.length > 0 && (
              <Badge variant="warning">
                {salesReturns.length} return{salesReturns.length === 1 ? '' : 's'}
              </Badge>
            )}
          </CardHeader>
          <CardContent className="p-0 sm:p-0">
            {returnsLoading ? (
              <div className="space-y-2 p-4 pt-0 sm:p-5 sm:pt-0">
                {Array.from({ length: 2 }).map((_, i) => (
                  <Skeleton key={i} className="h-10 w-full" />
                ))}
              </div>
            ) : !salesReturns || salesReturns.length === 0 ? (
              <EmptyState icon={Undo2} title="No returns yet" description="Returned goods show here" />
            ) : (
              <>
                <div className="hidden lg:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Return No</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Reason</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {salesReturns.map((salesReturn) => (
                        <TableRow key={salesReturn.id}>
                          <TableCell className="font-medium">{salesReturn.returnNumber}</TableCell>
                          <TableCell className="whitespace-normal break-words">
                            {formatDate(salesReturn.returnDate)}
                          </TableCell>
                          <TableCell className="whitespace-normal break-words">{salesReturn.reason}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums text-destructive">
                            {formatCurrency(salesReturn.totalAmount)}
                          </TableCell>
                          <TableCell>
                            {canEditReturn(salesReturn) && (
                              <div className="flex justify-end gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label="Edit return"
                                  onClick={() => setEditingReturn(salesReturn)}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label="Delete return"
                                  className="text-destructive hover:text-destructive"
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
                <div className="space-y-3 p-4 pt-0 lg:hidden">
                  {salesReturns.map((salesReturn) => (
                    <div key={salesReturn.id} className="rounded-lg border border-border bg-card p-4">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words font-medium">{salesReturn.returnNumber}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-destructive">
                          {formatCurrency(salesReturn.totalAmount)}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-muted-foreground">{formatDate(salesReturn.returnDate)}</div>
                      <p className="mt-2 break-words text-sm">{salesReturn.reason}</p>
                      {canEditReturn(salesReturn) && (
                        <div className="mt-3 flex justify-end gap-1 border-t border-border pt-3">
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Edit return"
                            onClick={() => setEditingReturn(salesReturn)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            aria-label="Delete return"
                            className="text-destructive hover:text-destructive"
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
          </CardContent>
        </Card>
      )}

      <RecordPaymentDialog open={paymentOpen} onOpenChange={setPaymentOpen} invoice={invoice} />
      {invoice.dealer && (
        <EnvelopeDialog
          open={envelopeOpen}
          onOpenChange={setEnvelopeOpen}
          fileName={`envelope-${invoice.invoiceNumber}`}
          receiver={envelopeReceiver(invoice.dealer)}
        />
      )}
      <UseWalletCreditDialog
        open={walletOpen}
        onOpenChange={setWalletOpen}
        invoiceId={invoice.id}
        invoiceNumber={invoice.invoiceNumber}
        dealerName={invoice.dealer?.businessName ?? 'Customer'}
        due={money.due}
        available={wallet?.available ?? 0}
        pending={wallet?.pending ?? 0}
      />

      <AlertDialog open={!!removingCredit} onOpenChange={(open) => !open && setRemovingCredit(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this wallet credit?</AlertDialogTitle>
            <AlertDialogDescription>
              {removingCredit ? formatCurrency(removingCredit.amount) : ''} goes back to the wallet.
              <span className="mt-1 block">This invoice will owe it again.</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmRemoveCredit}
              disabled={removeCredit.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Remove credit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <SalesReturnFormDialog open={returnFormOpen} onOpenChange={setReturnFormOpen} orderId={invoice.orderId} />
      <SalesReturnFormDialog
        open={!!editingReturn}
        onOpenChange={(open) => !open && setEditingReturn(null)}
        orderId={editingReturn?.orderId ?? null}
        editingReturn={editingReturn}
      />

      <AlertDialog open={!!deletingReturn} onOpenChange={(open) => !open && setDeletingReturn(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this return?</AlertDialogTitle>
            <AlertDialogDescription>
              Return {deletingReturn?.returnNumber} and its stock and credit will be undone.
              <span className="mt-1 block">You cannot undo this.</span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteReturn}
              disabled={deleteSalesReturn.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete return
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** The customer as the envelope shows them: shop name, address lines, district if the address leaves it out, phone. */
function envelopeReceiver(dealer: {
  businessName: string;
  address: string | null;
  district: string | null;
  phone: string;
}) {
  const lines = (dealer.address ?? '')
    .split(/\n/)
    .map((l) => l.trim().replace(/,$/, ''))
    .filter(Boolean);
  const district = dealer.district?.trim();
  if (district && !lines.some((l) => l.toLowerCase().includes(district.toLowerCase()))) lines.push(district);
  return { name: dealer.businessName, address: lines, phone: dealer.phone };
}
