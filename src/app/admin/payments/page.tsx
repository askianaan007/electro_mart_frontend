'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArchiveRestore,
  BanknoteArrowDown,
  Clock,
  Download,
  HandCoins,
  Info,
  History,
  Pencil,
  Receipt,
  ReceiptText,
  RotateCcw,
  Search,
  Trash2,
  Undo2,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { FilterBar } from '@/components/filter-bar';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { HeroKpiCard } from '@/components/admin/dashboard/hero-kpi-card';
import { useAdminDashboard } from '@/hooks/use-dashboard';
import { TableSkeleton } from '@/components/loading-state';
import { ChequeViewButton, paymentCheque, paymentChequeDetails } from '@/components/cheque/cheque-view';
import { PaymentStatusBadge, ChequeStatusBadge } from '@/components/status-badge';
import { RecordPaymentDialog } from '@/components/admin/record-payment-dialog';
import { RowActionsMenu, StatusMenuBadge } from '@/components/row-actions';
import { SalesReturnFormDialog } from '@/components/admin/sales-return-form-dialog';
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
import { useInvoices } from '@/hooks/use-invoices';
import {
  undoErrorMessage,
  useDeletedPayments,
  usePayments,
  useReturnPayment,
  useUndoPayment,
  useUpdatePaymentChequeStatus,
} from '@/hooks/use-payments';
import { useResetSalesReturnCounter } from '@/hooks/use-sales-returns';
import { useAllCustomer } from '@/hooks/use-dealers';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { ApiError } from '@/lib/api/client';
import { api } from '@/lib/api/endpoints';
import { fetchAllPages, PaginationConsistencyError } from '@/lib/api/fetch-all-pages';
import { getErrorMessage } from '@/lib/api/error';
import { downloadCsv } from '@/lib/csv';
import { businessToday, cn, formatCurrency, formatDate } from '@/lib/utils';
import type { ChequeStatus, Invoice, Payment, PaymentChangeAction, PaymentMode, PaymentStatus } from '@/lib/api/types';

const CHEQUE_STATUS_ACTIONS: { status: ChequeStatus; label: string; destructive?: boolean }[] = [
  { status: 'PENDING', label: 'Mark Pending' },
  { status: 'CLEARED', label: 'Mark Cleared' },
  { status: 'RETURNED', label: 'Mark Returned', destructive: true },
];

const UNDO_LABELS: Record<PaymentChangeAction, string> = {
  UPDATED: 'Undo edit',
  CHEQUE_STATUS: 'Undo status',
  DELETED: 'Restore',
};

const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  CASH: 'Cash',
  CHEQUE: 'Cheque',
  BANK_TRANSFER: 'Bank transfer',
};

const PAYMENT_TABLE_CLASS =
  'table-fixed [&_th]:whitespace-normal [&_th]:px-3 [&_th]:normal-case [&_th]:tracking-normal [&_td]:whitespace-normal [&_td]:px-3 [&_td]:align-top [&_td]:[overflow-wrap:anywhere]';
const ROW_ACTION_SIZE = 'size-10 shrink-0 lg:size-8';
const SHOW_RESET_RETURN_COUNTER = false;

type InvoiceFilter = { id: string; invoiceNumber: string };

function csvText(value: string | null | undefined) {
  const text = value ?? '';
  return /^\s*[=+@-]|^[\t\r\n]/.test(text) ? `'${text}` : text;
}

function replacePaymentParams(updates: Record<string, string>) {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(updates)) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  window.history.replaceState(null, '', url);
}

function usePaymentFilters(prefix: string) {
  const params = useSearchParams();
  const query = (key: string) => params.get(`${prefix}${key}`) ?? '';
  const requestedPage = Number(query('Page'));
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  function setFilters(updates: Record<string, string>) {
    replacePaymentParams(Object.fromEntries(
      Object.entries({ Page: '', ...updates }).map(([key, value]) => [`${prefix}${key}`, value]),
    ));
  }

  return { query, page, setFilters, setPage: (value: number) => setFilters({ Page: value > 1 ? String(value) : '' }) };
}

function PaymentSearch({ name, value, onChange }: { name: string; value: string; onChange: (value: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const current = new URLSearchParams(window.location.search).get(name) ?? '';
    if (input.current && input.current.value !== current) input.current.value = current;
  }, [name, value]);

  return (
    <label className="block min-w-0 flex-1 text-xs font-medium sm:min-w-44">
      Search
      <span className="relative mt-1 block">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          ref={input}
          type="search"
          defaultValue={value}
          placeholder={name === 'invSearch' ? 'Invoice number' : 'Reference or cheque number'}
          onChange={(event) => onChange(event.target.value)}
          className="pl-9 max-sm:h-11"
        />
      </span>
    </label>
  );
}

function PaymentDates({ dateFrom, dateTo, onChange }: {
  dateFrom: string;
  dateTo: string;
  onChange: (dates: Record<string, string>) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:w-72">
      <label className="block min-w-0 text-xs font-medium">
        From date
        <Input type="date" value={dateFrom} onChange={(event) => onChange({ From: event.target.value })} className="mt-1 max-sm:h-11" />
      </label>
      <label className="block min-w-0 text-xs font-medium">
        To date
        <Input type="date" value={dateTo} onChange={(event) => onChange({ To: event.target.value })} className="mt-1 max-sm:h-11" />
      </label>
    </div>
  );
}

function PaymentCustomerLink({ id, name }: { id: string; name?: string }) {
  return name ? <Link href={`/admin/dealers/${id}`} className="text-primary hover:underline">{name}</Link> : '-';
}

function OutstandingInvoicesTab({ onViewPayments }: { onViewPayments: (invoice: InvoiceFilter) => void }) {
  const { query, page, setPage, setFilters } = usePaymentFilters('inv');
  const search = query('Search');
  const status = query('Status') || 'all';
  const dealerFilter = query('Customer') || 'all';
  const dateFrom = query('From');
  const dateTo = query('To');
  const invalidDates = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const debouncedSearch = useDebouncedValue(search.trim());
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);

  const { data: dealers } = useAllCustomer();
  const filtersActive = !!search || status !== 'all' || dealerFilter !== 'all' || !!dateFrom || !!dateTo;

  const { data, isLoading, isFetching, isError, error, refetch } = useInvoices({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    paymentStatus: status === 'all' ? undefined : (status as PaymentStatus),
    dealerId: dealerFilter === 'all' ? undefined : dealerFilter,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  }, { enabled: !invalidDates });

  function clearFilters() {
    setFilters({ Search: '', Status: '', Customer: '', From: '', To: '' });
  }

  function invoiceActions(invoice: Invoice) {
    return (
      <>
        {invoice.paymentStatus !== 'PAID' && Number(invoice.netGrandTotal ?? invoice.grandTotal) > 0 ? (
          <Button
            size="icon"
            className={cn(ROW_ACTION_SIZE, 'bg-emerald-800 text-white shadow-sm hover:bg-emerald-900 focus-visible:ring-emerald-600')}
            aria-label="Record payment"
            title="Record payment"
            onClick={() => setPayingInvoice(invoice)}
          >
            <BanknoteArrowDown aria-hidden="true" className="size-4" />
          </Button>
        ) : (
          <span aria-hidden="true" className={ROW_ACTION_SIZE} />
        )}
        <Button
          size="icon"
          className={cn(ROW_ACTION_SIZE, 'bg-brand-navy text-white shadow-sm hover:bg-brand-navy/85 focus-visible:ring-primary/70')}
          aria-label="View invoice payments"
          title="View invoice payments"
          onClick={() => onViewPayments({ id: invoice.id, invoiceNumber: invoice.invoiceNumber })}
        >
          <ReceiptText aria-hidden="true" className="size-4" />
        </Button>
        <Button
          size="icon"
          className={cn(ROW_ACTION_SIZE, 'bg-red-800 text-white shadow-sm hover:bg-red-900 focus-visible:ring-red-600')}
          aria-label="Return goods"
          title="Return goods"
          onClick={() => setReturnOrderId(invoice.orderId)}
        >
          <Undo2 aria-hidden="true" className="size-4" />
        </Button>
      </>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <SectionHeader title="Invoices" description="Find an invoice and record a payment or view its history." isFetching={isFetching && !isLoading} className="pb-3" />
      <FilterBar className="bg-muted/20 sm:items-end">
        <PaymentSearch name="invSearch" value={search} onChange={(value) => setFilters({ Search: value })} />
        <div>
          <label htmlFor="inv-status" className="mb-1 block text-xs font-medium">Invoice status</label>
          <Select
            value={status}
            onValueChange={(value) => setFilters({ Status: value === 'all' ? '' : value })}
          >
            <SelectTrigger id="inv-status" className="w-full max-sm:min-h-11 sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="PENDING">Pending</SelectItem>
              <SelectItem value="PARTIAL">Partial</SelectItem>
              <SelectItem value="OVERDUE">Overdue</SelectItem>
              <SelectItem value="PAID">Paid</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="inv-customer" className="mb-1 block text-xs font-medium">Customer</label>
          <Select
            value={dealerFilter}
            onValueChange={(value) => setFilters({ Customer: value === 'all' ? '' : value })}
          >
            <SelectTrigger id="inv-customer" className="w-full max-sm:min-h-11 sm:w-48">
              <SelectValue placeholder="All customers" />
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
        </div>
        <PaymentDates dateFrom={dateFrom} dateTo={dateTo} onChange={setFilters} />
        {filtersActive && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </FilterBar>

      {invalidDates ? (
        <p role="alert" className="p-4 text-sm text-destructive">Choose an end date on or after the start date.</p>
      ) : isLoading ? (
        <TableSkeleton rows={6} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : !data || data.data.length === 0 ? (
        filtersActive ? (
          <EmptyState
            icon={Search}
            title="No matching invoices"
            description="Try adjusting or clearing your filters"
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState icon={Receipt} title="No invoices found" />
        )
      ) : (
        <>
          <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
            <Table className={PAYMENT_TABLE_CLASS}>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="w-[23%] text-left">Invoice</TableHead>
                  <TableHead scope="col" className="text-left">Customer</TableHead>
                  <TableHead scope="col" className="w-28 text-center">Status</TableHead>
                  <TableHead scope="col" className="w-[18%] text-right" style={{ paddingRight: '1.5rem' }}>Invoice total</TableHead>
                  <TableHead scope="col" className="w-32 text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.data.map((invoice) => (
                  <TableRow key={invoice.id}>
                    <TableCell>
                      <Link href={`/admin/invoices/${invoice.id}`} className="font-semibold text-primary hover:underline">
                        {invoice.invoiceNumber}
                      </Link>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {invoice.dueDate ? `Due ${formatDate(invoice.dueDate)}` : 'No due date'}
                      </p>
                    </TableCell>
                    <TableCell className="font-medium">
                      <PaymentCustomerLink id={invoice.dealerId} name={invoice.dealer?.businessName} />
                    </TableCell>
                    <TableCell className="text-center">
                      <PaymentStatusBadge status={invoice.paymentStatus} />
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums" style={{ paddingRight: '1.5rem' }}>{formatCurrency(invoice.grandTotal)}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap justify-center gap-1">{invoiceActions(invoice)}</div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className={cn('space-y-3 p-4 lg:hidden', isFetching && 'opacity-60 transition-opacity')}>
            {data.data.map((invoice) => (
              <div key={invoice.id} className="min-w-0 rounded-lg border border-border bg-card p-3.5 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <div className="min-w-0">
                    <Link
                      href={`/admin/invoices/${invoice.id}`}
                      className="break-words font-medium text-primary hover:underline"
                    >
                      {invoice.invoiceNumber}
                    </Link>
                    <div className="mt-0.5 break-words text-sm"><PaymentCustomerLink id={invoice.dealerId} name={invoice.dealer?.businessName} /></div>
                  </div>
                  <span className="min-w-0 font-semibold tabular-nums">{formatCurrency(invoice.grandTotal)}</span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>Due {invoice.dueDate ? formatDate(invoice.dueDate) : '-'}</span>
                  <PaymentStatusBadge status={invoice.paymentStatus} />
                </div>
                <div className="mt-3 flex flex-wrap items-center justify-end gap-1.5 border-t border-border pt-3">
                  {invoiceActions(invoice)}
                </div>
              </div>
            ))}
          </div>
          <PaginationBar meta={data.meta} onPageChange={setPage} />
        </>
      )}

      <RecordPaymentDialog
        open={!!payingInvoice}
        onOpenChange={(open) => !open && setPayingInvoice(null)}
        invoice={payingInvoice}
      />
      <SalesReturnFormDialog
        open={!!returnOrderId}
        onOpenChange={(open) => !open && setReturnOrderId(null)}
        orderId={returnOrderId}
      />
    </div>
  );
}

function PaymentHistoryTab({
  invoiceFilter,
  onClearInvoiceFilter,
}: {
  invoiceFilter: InvoiceFilter | null;
  onClearInvoiceFilter: () => void;
}) {
  const { query, page, setPage, setFilters } = usePaymentFilters('pay');
  const search = query('Search');
  const mode = query('Mode') || 'all';
  const chequeStatusFilter = query('Cheque') || 'all';
  const dealerFilter = query('Customer') || 'all';
  const dateFrom = query('From');
  const dateTo = query('To');
  const invalidDates = Boolean(dateFrom && dateTo && dateFrom > dateTo);
  const debouncedSearch = useDebouncedValue(search.trim());

  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deletePayment, setDeletePayment] = useState<Payment | null>(null);
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);
  // A re-presented cheque that would overpay its invoice waits here for the
  // admin to confirm the extra goes to the dealer's wallet.
  const [excessCheque, setExcessCheque] = useState<{ id: string; status: ChequeStatus } | null>(null);
  const updateChequeStatus = useUpdatePaymentChequeStatus();
  const deletePaymentMutation = useReturnPayment();
  const undoPayment = useUndoPayment();

  const { data: dealers } = useAllCustomer();
  const filtersActive =
    !!search ||
    mode !== 'all' ||
    chequeStatusFilter !== 'all' ||
    dealerFilter !== 'all' ||
    !!dateFrom ||
    !!dateTo ||
    !!invoiceFilter;

  const paymentFilters = {
    search: debouncedSearch || undefined,
    mode: mode === 'all' ? undefined : (mode as PaymentMode),
    chequeStatus: chequeStatusFilter === 'all' ? undefined : (chequeStatusFilter as ChequeStatus),
    dealerId: dealerFilter === 'all' ? undefined : dealerFilter,
    invoiceId: invoiceFilter?.id,
    dateFrom: dateFrom || undefined,
    dateTo: dateTo || undefined,
  };
  const { data, isLoading, isFetching, isError, error, refetch } = usePayments({ ...paymentFilters, page, limit: 20 }, { enabled: !invalidDates });
  const canExport = Boolean(data?.data.length && !isFetching && !isError && !invalidDates && !exporting && search.trim() === debouncedSearch);

  async function exportHistory() {
    if (!canExport) return;
    setExporting(true);
    setExportError(null);
    try {
      const payments = await fetchAllPages(
        (page, limit) => api.payments.list({ ...paymentFilters, page, limit }),
        { maxRows: 10_000, rowKey: (payment) => payment.id },
      );
      downloadCsv(
        `payment-history-${businessToday()}.csv`,
        ['Payment date', 'Customer', 'Invoice', 'Recorded amount (LKR)', 'Method', 'Cheque status', 'Reference', 'Cheque number'],
        payments.map((payment) => [
          formatDate(payment.paymentDate),
          csvText(payment.dealer?.businessName),
          csvText(payment.invoice?.invoiceNumber),
          payment.amount,
          PAYMENT_MODE_LABELS[payment.mode],
          payment.chequeStatus ?? '',
          csvText(payment.reference),
          csvText(payment.chequeNumber),
        ]),
      );
    } catch (error) {
      setExportError(error instanceof PaginationConsistencyError ? error.message : 'Could not download payment history. Try again.');
    } finally {
      setExporting(false);
    }
  }

  function clearFilters() {
    onClearInvoiceFilter();
    setFilters({ Search: '', Mode: '', Cheque: '', Customer: '', From: '', To: '' });
  }

  // `revisionId` is the lastChange the user is undoing, so a stale/doubled
  // undo gets a 409 instead of silently undoing an older change.
  function undo(paymentId: string, revisionId: string | undefined, doneMessage = 'Change undone') {
    undoPayment.mutate(
      { id: paymentId, revisionId },
      {
        onSuccess: () => toast.success(doneMessage),
        onError: (error) => toast.error(undoErrorMessage(error)),
      },
    );
  }

  // Every change can be taken back: the toast carries an Undo, and the row
  // keeps an "Undo" button until the change is undone. The toast's undo uses
  // the revision the mutation response names (edits, cheque-status changes
  // and deletes all return it).
  const undoAction = (paymentId: string, revisionId: string | undefined, doneMessage?: string) => ({
    action: { label: 'Undo', onClick: () => undo(paymentId, revisionId, doneMessage) },
  });

  function markCheque(paymentId: string, status: ChequeStatus, excessToWallet?: boolean) {
    updateChequeStatus.mutate(
      { id: paymentId, status, excessToWallet },
      {
        onSuccess: (updated) => {
          const message =
            status === 'CLEARED'
              ? 'Cheque marked cleared; now counted in Liquid Cash'
              : status === 'RETURNED'
                ? 'Cheque marked returned; customer balance restored'
                : 'Cheque set back to pending';
          toast.success(message, undoAction(paymentId, updated?.lastChange?.id, 'Cheque status change undone'));
        },
        onError: (error) => {
          if (!excessToWallet && error instanceof ApiError && error.errorName === 'EXCEEDS_INVOICE_BALANCE') {
            setExcessCheque({ id: paymentId, status });
            return;
          }
          toast.error(getErrorMessage(error));
        },
      },
    );
  }

  function confirmDelete() {
    if (!deletePayment) return;
    const id = deletePayment.id;
    deletePaymentMutation.mutate(id, {
      onSuccess: (result) =>
        toast.success('Payment deleted; customer balance restored', undoAction(id, result?.revisionId, 'Payment restored')),
      onError: (error) => toast.error(getErrorMessage(error)),
    });
    setDeletePayment(null);
  }

  function chequeDetails(payment: Payment) {
    if (payment.mode !== 'CHEQUE') return null;
    return (
      <div className="space-y-1 text-xs text-muted-foreground">
        <p className="font-medium text-foreground">
          {payment.bankName || 'Unknown bank'} {payment.chequeNumber ? `· Cheque No ${payment.chequeNumber}` : ''}
        </p>
        <p>
          Cheque {payment.chequeDate ? formatDate(payment.chequeDate) : 'not dated'} &middot; Collected{' '}
          {payment.collectedDate ? formatDate(payment.collectedDate) : 'not recorded'}
        </p>
        <ChequeViewButton
          cheque={paymentCheque(payment)}
          details={paymentChequeDetails(payment)}
          title={payment.chequeNumber ? `Cheque No ${payment.chequeNumber}` : 'Cheque'}
        />
      </div>
    );
  }

  // Only disable the row actually being mutated; other rows stay
  // interactive while one payment's change is in flight.
  function rowBusy(payment: Payment) {
    return (
      (updateChequeStatus.isPending && updateChequeStatus.variables?.id === payment.id) ||
      (undoPayment.isPending && undoPayment.variables?.id === payment.id)
    );
  }

  /** The cheque badge doubles as the control for changing its status. */
  function chequeStatusControl(payment: Payment) {
    if (!payment.chequeStatus) return <span className="text-muted-foreground">-</span>;
    return (
      <StatusMenuBadge
        label="Change cheque status"
        busy={rowBusy(payment)}
        badge={<ChequeStatusBadge status={payment.chequeStatus} />}
        options={CHEQUE_STATUS_ACTIONS.map((a) => ({
          label: a.label,
          destructive: a.destructive,
          current: a.status === payment.chequeStatus,
          onSelect: () => markCheque(payment.id, a.status),
        }))}
      />
    );
  }

  function rowActions(payment: Payment) {
    const busy = rowBusy(payment);
    return (
      <div className="flex flex-wrap items-center justify-center gap-1">
        {payment.lastChange ? (
          <Button
            size="icon"
            className={cn(ROW_ACTION_SIZE, 'bg-amber-800 text-white shadow-sm hover:bg-amber-900 focus-visible:ring-amber-600')}
            disabled={busy}
            aria-label={UNDO_LABELS[payment.lastChange.action]}
            title={`${UNDO_LABELS[payment.lastChange.action]} (${formatDate(payment.lastChange.createdAt)})`}
            onClick={() => undo(payment.id, payment.lastChange?.id)}
          >
            <History aria-hidden="true" className="size-4" />
          </Button>
        ) : (
          <span aria-hidden="true" className={ROW_ACTION_SIZE} />
        )}
        <Button
          size="icon"
          className={cn(ROW_ACTION_SIZE, 'bg-brand-navy text-white shadow-sm hover:bg-brand-navy/85 focus-visible:ring-primary/70')}
          aria-label="Edit payment"
          title="Edit payment"
          disabled={busy}
          onClick={() => setEditingPayment(payment)}
        >
          <Pencil aria-hidden="true" className="size-4" />
        </Button>
        <RowActionsMenu
          label="More payment actions"
          className={ROW_ACTION_SIZE}
          disabled={busy}
          groups={[
            [
              {
                label: 'View invoice',
                icon: Receipt,
                href: payment.invoice ? `/admin/invoices/${payment.invoice.id}` : undefined,
                hidden: !payment.invoice,
              },
              {
                label: 'Return goods',
                icon: Undo2,
                onSelect: () => payment.invoice && setReturnOrderId(payment.invoice.orderId),
                hidden: !payment.invoice,
              },
            ],
            [{ label: 'Delete payment', icon: Trash2, destructive: true, onSelect: () => setDeletePayment(payment) }],
          ]}
        />
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <SectionHeader
        title="Payment history"
        description="Review recorded payments and manage cheque status."
        isFetching={isFetching && !isLoading}
        className="pb-3"
        actions={
          <Button variant="outline" size="sm" onClick={exportHistory} disabled={!canExport} loading={exporting}>
            {!exporting && <Download />}
            CSV
          </Button>
        }
      />
      {exportError && <p role="alert" className="mx-4 mb-3 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{exportError}</p>}
      <FilterBar className="bg-muted/20 sm:items-end">
        {invoiceFilter && (
          <Button variant="secondary" size="sm" onClick={onClearInvoiceFilter} title="Show all invoices">
            Invoice {invoiceFilter.invoiceNumber}
            <X className="size-3.5" />
          </Button>
        )}
        <PaymentSearch name="paySearch" value={search} onChange={(value) => setFilters({ Search: value })} />
        <div>
          <label htmlFor="pay-mode" className="mb-1 block text-xs font-medium">Payment method</label>
          <Select
            value={mode}
            onValueChange={(value) => setFilters({ Mode: value === 'all' ? '' : value })}
          >
            <SelectTrigger id="pay-mode" className="w-full max-sm:min-h-11 sm:w-40">
              <SelectValue placeholder="All modes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All modes</SelectItem>
              <SelectItem value="CASH">Cash</SelectItem>
              <SelectItem value="CHEQUE">Cheque</SelectItem>
              <SelectItem value="BANK_TRANSFER">Bank transfer</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="pay-cheque" className="mb-1 block text-xs font-medium">Cheque status</label>
          <Select
            value={chequeStatusFilter}
            onValueChange={(value) => setFilters({ Cheque: value === 'all' ? '' : value })}
          >
            <SelectTrigger id="pay-cheque" className="w-full max-sm:min-h-11 sm:w-40">
              <SelectValue placeholder="Cheque status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="PENDING">Pending</SelectItem>
              <SelectItem value="CLEARED">Cleared</SelectItem>
              <SelectItem value="RETURNED">Returned</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <label htmlFor="pay-customer" className="mb-1 block text-xs font-medium">Customer</label>
          <Select
            value={dealerFilter}
            onValueChange={(value) => setFilters({ Customer: value === 'all' ? '' : value })}
          >
            <SelectTrigger id="pay-customer" className="w-full max-sm:min-h-11 sm:w-48">
              <SelectValue placeholder="All customers" />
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
        </div>
        <PaymentDates dateFrom={dateFrom} dateTo={dateTo} onChange={setFilters} />
        {filtersActive && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        )}
      </FilterBar>

      {invalidDates ? (
        <p role="alert" className="p-4 text-sm text-destructive">Choose an end date on or after the start date.</p>
      ) : isLoading ? (
        <TableSkeleton rows={6} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : !data || data.data.length === 0 ? (
        filtersActive ? (
          <EmptyState
            icon={Search}
            title="No matching payments"
            description="Try adjusting or clearing your filters"
            action={
              <Button variant="outline" size="sm" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <EmptyState icon={Wallet} title="No payments recorded yet" />
        )
      ) : (
        <>
          <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
            <Table className={PAYMENT_TABLE_CLASS}>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="w-[22%]">Customer</TableHead>
                  <TableHead scope="col">Payment details</TableHead>
                  <TableHead scope="col" className="w-28 text-center">Status</TableHead>
                  <TableHead scope="col" className="w-[18%] text-right" style={{ paddingRight: '1.5rem' }}>Amount</TableHead>
                  <TableHead scope="col" className="w-32 text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.data.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="font-medium">
                      <PaymentCustomerLink id={payment.dealerId} name={payment.dealer?.businessName} />
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{PAYMENT_MODE_LABELS[payment.mode]}</p>
                      <p className="text-xs text-muted-foreground">{formatDate(payment.paymentDate)}</p>
                      {payment.invoice && (
                        <Link
                          href={`/admin/invoices/${payment.invoice.id}`}
                          className="mt-1 block text-xs font-normal text-primary hover:underline"
                        >
                          {payment.invoice.invoiceNumber}
                        </Link>
                      )}
                      {payment.mode === 'CHEQUE' && (
                        <div className="mt-1.5">{chequeDetails(payment)}</div>
                      )}
                      {payment.mode !== 'CHEQUE' && payment.reference && (
                        <p className="mt-1 text-xs text-muted-foreground">{payment.reference}</p>
                      )}
                    </TableCell>
                    <TableCell className="text-center">{chequeStatusControl(payment)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums" style={{ paddingRight: '1.5rem' }}>
                      {formatCurrency(payment.amount)}
                    </TableCell>
                    <TableCell>{rowActions(payment)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className={cn('space-y-3 p-4 lg:hidden', isFetching && 'opacity-60 transition-opacity')}>
            {data.data.map((payment) => (
              <div key={payment.id} data-cheque-row className="min-w-0 rounded-lg border border-border bg-card p-3.5 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <span className="break-words font-medium"><PaymentCustomerLink id={payment.dealerId} name={payment.dealer?.businessName} /></span>
                  <span className="min-w-0 font-semibold tabular-nums">
                    {formatCurrency(payment.amount)}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {formatDate(payment.paymentDate)} &middot; {PAYMENT_MODE_LABELS[payment.mode]}
                  </span>
                  {payment.invoice && (
                    <Link href={`/admin/invoices/${payment.invoice.id}`} className="text-primary hover:underline">
                      {payment.invoice.invoiceNumber}
                    </Link>
                  )}
                </div>
                {chequeDetails(payment) && <div className="mt-2">{chequeDetails(payment)}</div>}
                {payment.mode !== 'CHEQUE' && payment.reference && (
                  <p className="mt-2 text-xs text-muted-foreground">{payment.reference}</p>
                )}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  {chequeStatusControl(payment)}
                  {rowActions(payment)}
                </div>
              </div>
            ))}
          </div>
          <PaginationBar meta={data.meta} onPageChange={setPage} />
        </>
      )}

      <RecordPaymentDialog
        open={!!editingPayment}
        onOpenChange={(open) => !open && setEditingPayment(null)}
        payment={editingPayment}
      />

      <AlertDialog open={!!excessCheque} onOpenChange={(open) => !open && setExcessCheque(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cheque pays more than is due</AlertDialogTitle>
            <AlertDialogDescription>
              The invoice was paid another way after this cheque was returned, so it&apos;s now more than the balance.
              If the bank really cleared it, the extra goes to the customer&apos;s wallet for their next purchase.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (excessCheque) markCheque(excessCheque.id, excessCheque.status, true);
                setExcessCheque(null);
              }}
            >
              Record & add to wallet
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deletePayment} onOpenChange={(open) => !open && setDeletePayment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this payment?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the {deletePayment?.mode.replace('_', ' ').toLowerCase()} payment of{' '}
              {deletePayment ? formatCurrency(deletePayment.amount) : ''} and restores the customer&apos;s outstanding
              balance and the invoice status. Nothing is lost; you can restore it any time from the Deleted tab.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deletePaymentMutation.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete payment
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SalesReturnFormDialog
        open={!!returnOrderId}
        onOpenChange={(open) => !open && setReturnOrderId(null)}
        orderId={returnOrderId}
      />
    </div>
  );
}

function DeletedPaymentsTab() {
  const { page, setPage } = usePaymentFilters('deleted');
  const undoPayment = useUndoPayment();
  const { data, isLoading, isFetching, isError, error, refetch } = useDeletedPayments({ page, limit: 20 });

  // DeletedPayment carries no lastChange, so restore goes without a revisionId.
  function restore(paymentId: string) {
    undoPayment.mutate(
      { id: paymentId },
      {
        onSuccess: () => toast.success('Payment restored; customer balance and invoice status updated'),
        onError: (error) => toast.error(undoErrorMessage(error)),
      },
    );
  }

  function restoreAction(paymentId: string) {
    return (
      <Button
        size="icon"
        className={cn(ROW_ACTION_SIZE, 'bg-emerald-800 text-white shadow-sm hover:bg-emerald-900 focus-visible:ring-emerald-600')}
        aria-label="Restore payment"
        title="Restore payment"
        disabled={undoPayment.isPending && undoPayment.variables?.id === paymentId}
        onClick={() => restore(paymentId)}
      >
        <ArchiveRestore aria-hidden="true" className="size-4" />
      </Button>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <SectionHeader
        title="Deleted payments"
        description="Review removed payments and restore them when needed."
        isFetching={isFetching && !isLoading}
        className="pb-4"
      />

      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={() => refetch()} />
      ) : !data || data.data.length === 0 ? (
        <EmptyState icon={Trash2} title="No deleted payments" />
      ) : (
        <>
          <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
            <Table className={PAYMENT_TABLE_CLASS}>
              <TableHeader>
                <TableRow>
                  <TableHead scope="col" className="w-[24%]">Customer</TableHead>
                  <TableHead scope="col">Payment details</TableHead>
                  <TableHead scope="col" className="w-28 text-center">Status</TableHead>
                  <TableHead scope="col" className="w-[20%] text-right" style={{ paddingRight: '1.5rem' }}>Amount</TableHead>
                  <TableHead scope="col" className="w-20 text-center">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.data.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="font-medium">
                      <PaymentCustomerLink id={payment.dealerId} name={payment.dealer?.businessName} />
                    </TableCell>
                    <TableCell>
                      <p className="font-medium">{PAYMENT_MODE_LABELS[payment.mode]}</p>
                      <p className="text-xs text-muted-foreground">Paid {formatDate(payment.paymentDate)}</p>
                      <p className="text-xs text-muted-foreground">Deleted {formatDate(payment.deletedAt)}</p>
                      {payment.invoice && (
                        <Link
                          href={`/admin/invoices/${payment.invoice.id}`}
                          className="mt-1 block text-xs font-normal text-primary hover:underline"
                        >
                          {payment.invoice.invoiceNumber}
                        </Link>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      {payment.chequeStatus ? <ChequeStatusBadge status={payment.chequeStatus} /> : '-'}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums" style={{ paddingRight: '1.5rem' }}>
                      {formatCurrency(payment.amount)}
                    </TableCell>
                    <TableCell className="text-center">{restoreAction(payment.id)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <div className={cn('space-y-3 p-4 lg:hidden', isFetching && 'opacity-60 transition-opacity')}>
            {data.data.map((payment) => (
              <div key={payment.id} data-cheque-row className="min-w-0 rounded-lg border border-border bg-card p-3.5 [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                  <span className="break-words font-medium"><PaymentCustomerLink id={payment.dealerId} name={payment.dealer?.businessName} /></span>
                  <span className="min-w-0 font-semibold tabular-nums">{formatCurrency(payment.amount)}</span>
                </div>
                <div className="mt-2 text-xs text-muted-foreground">
                  {formatDate(payment.paymentDate)} &middot; {PAYMENT_MODE_LABELS[payment.mode]}
                  {payment.invoice ? <> &middot; {payment.invoice.invoiceNumber}</> : null} &middot; deleted{' '}
                  {formatDate(payment.deletedAt)}
                </div>
                {payment.chequeStatus && (
                  <div className="mt-2">
                    <ChequeStatusBadge status={payment.chequeStatus} />
                  </div>
                )}
                <div className="mt-3 flex justify-end">{restoreAction(payment.id)}</div>
              </div>
            ))}
          </div>
          <PaginationBar meta={data.meta} onPageChange={setPage} />
        </>
      )}
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-36 rounded-xl" />}>
      <PaymentsPageContent />
    </Suspense>
  );
}

/** Reads `?tab=` so links from elsewhere (e.g. Liquid Cash) can open straight to the right tab. */
function PaymentsPageContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab');
  const tab = initialTab === 'history' || initialTab === 'deleted' ? initialTab : 'outstanding';
  const invoiceId = searchParams.get('invoiceId');
  const invoiceFilter = invoiceId ? { id: invoiceId, invoiceNumber: searchParams.get('invoiceNumber') ?? '' } : null;
  const [resetOpen, setResetOpen] = useState(false);
  const resetCounter = useResetSalesReturnCounter();

  function confirmResetCounter() {
    resetCounter.mutate(undefined, {
      onSuccess: (result) => {
        toast.success(
          `Sales return counter reset; next return will be #${String(result.nextSerial).padStart(5, '0')}`,
        );
        setResetOpen(false);
      },
      onError: (error) => {
        toast.error(getErrorMessage(error));
        setResetOpen(false);
      },
    });
  }

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader
        title="Payments"
        description="Record customer payments, track cheques, and review invoice balances."
        backHref="/admin/dashboard"
        backLabel="Back to Dashboard"
        meta={<PaymentsInfo />}
        actions={SHOW_RESET_RETURN_COUNTER && (
          <Button variant="outline" size="sm" onClick={() => setResetOpen(true)}>
            <RotateCcw />
            Reset return counter
          </Button>
        )}
      />

      <PaymentsSummary />

      <Tabs value={tab} onValueChange={(value) => replacePaymentParams({ tab: value === 'outstanding' ? '' : value })}>
        <TabsList aria-label="Payments views" className="grid h-auto min-h-11 w-full grid-cols-3 gap-1 bg-muted/50 p-1 sm:inline-flex sm:w-fit">
          <TabsTrigger
            value="outstanding"
            className="min-h-10 gap-1.5 px-2 text-xs data-[state=active]:text-primary sm:px-4 sm:text-sm [&_svg]:text-muted-foreground data-[state=active]:[&_svg]:text-primary"
          >
            <Receipt aria-hidden="true" />
            Invoices
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="min-h-10 gap-1.5 px-2 text-xs data-[state=active]:text-primary sm:px-4 sm:text-sm [&_svg]:text-muted-foreground data-[state=active]:[&_svg]:text-primary"
          >
            <History aria-hidden="true" />
            Payment history
          </TabsTrigger>
          <TabsTrigger
            value="deleted"
            className="min-h-10 gap-1.5 px-2 text-xs data-[state=active]:text-destructive sm:px-4 sm:text-sm [&_svg]:text-muted-foreground data-[state=active]:[&_svg]:text-destructive"
          >
            <Trash2 aria-hidden="true" />
            Deleted
          </TabsTrigger>
        </TabsList>
        <TabsContent value="outstanding">
          <OutstandingInvoicesTab
            onViewPayments={(invoice) => {
              replacePaymentParams({
                tab: 'history',
                invoiceId: invoice.id,
                invoiceNumber: invoice.invoiceNumber,
                payPage: '',
                paySearch: '',
                payMode: '',
                payCheque: '',
                payCustomer: '',
                payFrom: '',
                payTo: '',
              });
            }}
          />
        </TabsContent>
        <TabsContent value="history">
          <PaymentHistoryTab invoiceFilter={invoiceFilter} onClearInvoiceFilter={() => replacePaymentParams({ invoiceId: '', invoiceNumber: '', payPage: '' })} />
        </TabsContent>
        <TabsContent value="deleted">
          <DeletedPaymentsTab />
        </TabsContent>
      </Tabs>

      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset the sales-return-number counter?</AlertDialogTitle>
            <AlertDialogDescription>
              Realigns the next return number with what&apos;s actually in the table: one past the highest return
              number still on record, or #00001 if there are no returns left (e.g. after clearing a customer&apos;s data).
              Existing return numbers are never changed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmResetCounter} disabled={resetCounter.isPending}>
              Reset counter
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PaymentsInfo() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-7 rounded-full text-muted-foreground" aria-label="How payments are counted">
          <Info aria-hidden="true" className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent collisionPadding={16} className="max-w-[calc(100vw-2rem)]">
        <p className="font-semibold">How payments are counted</p>
        <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-muted-foreground">
          <li>The overview shows totals for all customers.</li>
          <li>Cash and bank transfers count when recorded. Cheques count in collections when the bank clears them.</li>
          <li>A returned cheque can reopen an invoice balance.</li>
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function PaymentsSummary() {
  const { data, isLoading, isError, error, refetch } = useAdminDashboard();
  const layout = '-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3';
  const card = 'min-w-0 w-[calc(100vw-2rem)] shrink-0 snap-center sm:w-auto';
  if (isError) {
    return <QueryErrorState error={error} onRetry={() => refetch()} title="Couldn’t load payment totals" />;
  }
  if (isLoading || !data) {
    return (
      <div className={layout} aria-label="Loading payment totals" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className={cn(card, 'h-[136px] rounded-xl sm:max-lg:first:col-span-2')} />
        ))}
      </div>
    );
  }

  return (
    <section aria-label="Payments overview" className={layout}>
      <div className={cn(card, 'sm:max-lg:col-span-2')}>
        <HeroKpiCard label="Total collected" value={data.totalCollected} formatValue={formatCurrency} icon={HandCoins} gradient="green" featured subtitle="Cash, transfers, and cleared cheques" />
      </div>
      <div className={card}>
        <HeroKpiCard label="Invoice balance due" value={Number(data.invoiceDue)} formatValue={formatCurrency} icon={Receipt} gradient="blue" subtitle="Total still owed by customers" />
      </div>
      <div className={card}>
        <HeroKpiCard label="Pending cheques" value={data.pendingDealerCheques} formatValue={formatCurrency} icon={Clock} gradient="orange" subtitle="Waiting for bank clearance" />
      </div>
    </section>
  );
}
