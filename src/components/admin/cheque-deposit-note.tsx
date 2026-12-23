import { CalendarClock } from 'lucide-react';
import { pendingCheques } from '@/lib/invoice-money';
import { depositOverdue } from '@/lib/cheque-dates';
import { cn, formatDate } from '@/lib/utils';
import { ChequeStatusBadge } from '@/components/status-badge';
import { ChequeViewButton, paymentCheque, paymentChequeDetails } from '@/components/cheque/cheque-view';
import type { Invoice, Payment, PaymentMode } from '@/lib/api/types';

/** How each payment mode reads on screen. */
export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  CASH: 'Cash',
  CHEQUE: 'Cheque',
  BANK_TRANSFER: 'Bank transfer',
};

export { depositOverdue } from '@/lib/cheque-dates';

/**
 * Next deposit date of the cheques on an invoice still waiting for the bank,
 * shown under its status badge. Red once the date has passed.
 */
export function ChequeDepositNote({ invoice, className }: { invoice: Pick<Invoice, 'payments'>; className?: string }) {
  const cheques = pendingCheques(invoice);
  if (cheques.length === 0) return null;
  const next = cheques[0];
  const overdue = depositOverdue(next.depositDate);
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[11px] font-medium',
        overdue ? 'text-destructive' : 'text-info',
        className,
      )}
    >
      <CalendarClock aria-hidden="true" className="size-3 shrink-0" />
      {next.depositDate ? `${overdue ? 'Deposit was due' : 'Deposit'} ${formatDate(next.depositDate)}` : 'No deposit date'}
      {cheques.length > 1 && <span className="text-muted-foreground">and {cheques.length - 1} more</span>}
    </span>
  );
}

/** Cheque status and deposit date under a cheque payment. Red once a pending cheque's date has passed. */
export function ChequeDetail({
  payment,
  drawer,
}: {
  payment: Payment;
  /** Customer who wrote the cheque, when the payment does not carry it. */
  drawer?: string | null;
}) {
  if (payment.mode !== 'CHEQUE') return null;
  const overdue = payment.chequeStatus === 'PENDING' && depositOverdue(payment.chequeDate);
  return (
    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
      {payment.chequeStatus && <ChequeStatusBadge status={payment.chequeStatus} />}
      <span className={cn('text-muted-foreground', overdue && 'font-medium text-destructive')}>
        {payment.chequeDate
          ? `${overdue ? 'Deposit was due' : 'Deposit'} ${formatDate(payment.chequeDate)}`
          : 'No deposit date'}
      </span>
      <ChequeViewButton
        cheque={paymentCheque(payment, drawer)}
        details={paymentChequeDetails(payment)}
        title={payment.chequeNumber ? `Cheque No ${payment.chequeNumber}` : 'Cheque'}
      />
    </div>
  );
}
