import { CalendarClock } from 'lucide-react';
import { pendingCheques } from '@/lib/invoice-money';
import { businessToday, cn, formatDate } from '@/lib/utils';
import type { Invoice } from '@/lib/api/types';

/** True when a deposit date is before today (Sri Lanka time). */
export function depositOverdue(depositDate: string | null) {
  return !!depositDate && depositDate.slice(0, 10) < businessToday();
}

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
