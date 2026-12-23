'use client';

import { useEffect, useRef, useState } from 'react';
import { Landmark } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ChequeStatusBadge } from '@/components/status-badge';
import { ChequeMockup, type ChequeInfo } from '@/components/cheque/cheque-mockup';
import { depositOverdue } from '@/lib/cheque-dates';
import { bankTheme } from '@/lib/banks';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { ChequeFlowEntry, Payment, Refund, SupplierPayment } from '@/lib/api/types';

export type { ChequeInfo } from '@/components/cheque/cheque-mockup';

/** Our name, as written on cheques customers give us. */
export const BUSINESS_NAME = 'Electro Mart Trading';

export interface ChequeDetailRow {
  label: string;
  value: React.ReactNode;
}

/** A cheque drawn as it looks on paper, with its details listed under it. */
export function ChequeViewDialog({
  cheque,
  open,
  onOpenChange,
  title,
  details = [],
}: {
  cheque: ChequeInfo;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  /** Extra lines for this screen, like the invoice or customer. */
  details?: ChequeDetailRow[];
}) {
  const bank = bankTheme(cheque.bankName);
  const overdue = cheque.status === 'PENDING' && depositOverdue(cheque.date);
  const rows: ChequeDetailRow[] = [
    { label: 'Bank', value: cheque.bankName?.trim() || 'Unknown bank' },
    { label: 'Cheque No', value: cheque.chequeNumber || 'N/A' },
    { label: 'Amount', value: <span className="font-semibold tabular-nums">{formatCurrency(cheque.amount)}</span> },
    {
      label: 'Cheque date',
      value: cheque.date ? (
        <span className={cn(overdue && 'font-medium text-destructive')}>
          {formatDate(cheque.date)}
          {overdue && ' · deposit was due'}
        </span>
      ) : (
        'No date'
      ),
    },
    { label: 'Pay to', value: cheque.payee },
    ...(cheque.drawer ? [{ label: 'From', value: cheque.drawer }] : []),
    { label: 'Crossed', value: cheque.crossed ? 'Yes, A/C Payee Only' : 'No' },
    ...details,
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title ?? 'Cheque'} className="min-w-0 sm:max-w-3xl [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {title ?? 'Cheque'}
            {cheque.status && <ChequeStatusBadge status={cheque.status} />}
          </DialogTitle>
          <DialogDescription>{bank.name}</DialogDescription>
        </DialogHeader>

        <ChequeMockup cheque={cheque} />

        <dl className="grid gap-x-6 gap-y-2.5 rounded-lg border border-border bg-muted/30 p-4 text-sm sm:grid-cols-2">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-3 sm:block">
              <dt className="text-xs text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 break-words text-right font-medium text-foreground sm:text-left">{row.value}</dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Small pill that opens the cheque view. Put it wherever a cheque is listed.
 * It stops the click from reaching a clickable row around it.
 */
export function ChequeViewButton({
  cheque,
  title,
  details,
  label = 'View cheque',
  className,
}: {
  cheque: ChequeInfo;
  title?: string;
  details?: ChequeDetailRow[];
  label?: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // A click anywhere on the table row or phone card holding this button opens the
  // cheque too. Links, buttons and inputs in the row keep their own click. The
  // listener runs before React's, so on a row that links to a page, a cheque row
  // opens the cheque instead.
  useEffect(() => {
    const row = buttonRef.current?.closest<HTMLElement>('tr, [data-cheque-row]');
    if (!row) return;
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest('a, button, input, select, textarea, [role="button"], [role="combobox"], [role="checkbox"]')) return;
      if (window.getSelection()?.toString()) return;
      event.stopPropagation();
      setOpen(true);
    };
    const cursor = row.style.cursor;
    row.style.cursor = 'pointer';
    row.addEventListener('click', onClick);
    return () => {
      row.removeEventListener('click', onClick);
      row.style.cursor = cursor;
    };
  }, []);

  return (
    // Stops clicks on the button or inside the dialog from opening a clickable row around it.
    <span className="contents" onClick={(event) => event.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          'inline-flex items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-primary shadow-xs transition-colors hover:border-primary/40 hover:bg-primary/5',
          className,
        )}
      >
        <Landmark aria-hidden="true" className="size-3" />
        {label}
      </button>
      {open && (
        <ChequeViewDialog cheque={cheque} open={open} onOpenChange={setOpen} title={title} details={details} />
      )}
    </span>
  );
}

/** A customer's cheque payment, made out to us. */
export function paymentCheque(
  payment: Pick<Payment, 'bankName' | 'chequeNumber' | 'amount' | 'chequeDate' | 'chequeCrossed' | 'chequeStatus'> & {
    dealer?: { businessName?: string | null } | null;
  },
  drawer?: string | null,
): ChequeInfo {
  return {
    bankName: payment.bankName,
    chequeNumber: payment.chequeNumber,
    amount: payment.amount,
    date: payment.chequeDate,
    payee: BUSINESS_NAME,
    drawer: drawer ?? payment.dealer?.businessName ?? null,
    crossed: payment.chequeCrossed ?? false,
    status: payment.chequeStatus,
  };
}

/** Lines under a customer cheque: when it was collected and any note. */
export function paymentChequeDetails(
  payment: Pick<Payment, 'collectedDate' | 'remarks' | 'paymentDate'> & { invoice?: { invoiceNumber?: string } | null },
): ChequeDetailRow[] {
  return [
    ...(payment.invoice?.invoiceNumber ? [{ label: 'Invoice No', value: payment.invoice.invoiceNumber }] : []),
    { label: 'Collected', value: payment.collectedDate ? formatDate(payment.collectedDate) : 'Not recorded' },
    ...(payment.remarks ? [{ label: 'Note', value: payment.remarks }] : []),
  ];
}

/** A cheque flow entry: received cheques are made out to us, paid ones to the party. */
export function chequeFlowCheque(entry: ChequeFlowEntry): ChequeInfo {
  const received = entry.direction === 'RECEIVABLE';
  return {
    bankName: entry.bankName,
    chequeNumber: entry.chequeNumber,
    amount: entry.amount,
    date: entry.chequeDate,
    payee: received ? BUSINESS_NAME : entry.partyName,
    drawer: received ? entry.partyName : BUSINESS_NAME,
    status: entry.status === 'BOUNCED' ? 'RETURNED' : entry.status,
  };
}

export function chequeFlowDetails(entry: ChequeFlowEntry): ChequeDetailRow[] {
  return [
    { label: 'Type', value: entry.direction === 'RECEIVABLE' ? 'Cheque received' : 'Cheque we paid' },
    ...(entry.invoiceRef ? [{ label: 'Reference', value: entry.invoiceRef }] : []),
    ...(entry.clearedDate ? [{ label: 'Cleared', value: formatDate(entry.clearedDate) }] : []),
    ...(entry.remarks ? [{ label: 'Note', value: entry.remarks }] : []),
  ];
}

/** A refund cheque: we pay a customer back, or a supplier pays us. */
export function refundCheque(refund: Refund): ChequeInfo {
  const toCustomer = refund.party === 'DEALER';
  const party = (toCustomer ? refund.dealer?.businessName : refund.supplier?.name) ?? 'Unknown';
  return {
    bankName: refund.bankName,
    chequeNumber: refund.chequeNumber,
    amount: refund.amount,
    date: refund.chequeDate,
    payee: toCustomer ? party : BUSINESS_NAME,
    drawer: toCustomer ? BUSINESS_NAME : party,
    status: refund.cancelledAt ? 'CANCELLED' : refund.chequeStatus,
  };
}

export function refundDetails(refund: Refund): ChequeDetailRow[] {
  return [
    { label: 'Refund No', value: refund.refundNumber },
    { label: 'Reason', value: refund.reason || 'No reason' },
  ];
}

/** A cheque we gave a supplier. Its number is kept as the payment reference. */
export function supplierPaymentCheque(payment: SupplierPayment, supplierName: string): ChequeInfo {
  return {
    bankName: payment.bankName ?? null,
    chequeNumber: payment.reference,
    amount: payment.amount,
    date: payment.chequeDepositDate,
    payee: supplierName,
    drawer: BUSINESS_NAME,
    status: payment.chequeStatus,
  };
}
