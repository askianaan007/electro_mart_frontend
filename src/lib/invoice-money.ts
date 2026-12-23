import type { Invoice, Payment, PaymentStatus } from '@/lib/api/types';

/** A RETURNED (bounced) cheque never paid anything; mirrors isEffectivePayment on the backend. */
export function paymentCounts(p: Pick<Payment, 'mode' | 'chequeStatus'>) {
  return !(p.mode === 'CHEQUE' && p.chequeStatus === 'RETURNED');
}

/**
 * What an invoice is owed and paid, the same way the backend works it out:
 * net = grand total − returns; paid = effective payments; credit = wallet
 * credit used on it. `excess` is what was paid above net: it sits in the
 * dealer's wallet.
 */
export function invoiceMoney(invoice: Pick<Invoice, 'grandTotal' | 'netGrandTotal' | 'payments' | 'creditUses'>) {
  const net = Number(invoice.netGrandTotal ?? invoice.grandTotal);
  const paid = (invoice.payments ?? []).reduce((sum, p) => (paymentCounts(p) ? sum + Number(p.amount) : sum), 0);
  const credit = (invoice.creditUses ?? []).reduce((sum, u) => sum + Number(u.amount), 0);
  const balance = net - paid - credit;
  return {
    net,
    paid,
    credit,
    due: Math.max(0, balance),
    excess: Math.max(0, -balance),
  };
}

/**
 * Colour for a Left to pay amount: red when nothing is paid yet, orange when
 * partly paid, green when nothing is left.
 */
export function leftToPayTone(money: { due: number; paid: number; credit: number }) {
  if (money.due <= 0) return 'text-success';
  return money.paid + money.credit > 0 ? 'text-warning' : 'text-destructive';
}

/** Cheque money handed over but not yet cleared by the bank. */
export function pendingChequeAmount(invoice: Pick<Invoice, 'payments'>) {
  return (invoice.payments ?? []).reduce(
    (sum, p) => (p.mode === 'CHEQUE' && p.chequeStatus === 'PENDING' ? sum + Number(p.amount) : sum),
    0,
  );
}

/**
 * The status to show on a badge. The backend counts a pending cheque as paid,
 * so a PAID invoice still waiting on the bank shows CHEQUE_PENDING until the
 * cleared money alone covers it. A bounced cheque already drops the stored
 * status back to PARTIAL or PENDING.
 */
export function displayPaymentStatus(
  invoice: Pick<Invoice, 'paymentStatus' | 'grandTotal' | 'netGrandTotal' | 'payments' | 'creditUses'>,
): PaymentStatus | 'CHEQUE_PENDING' {
  if (invoice.paymentStatus !== 'PAID' || !invoice.payments) return invoice.paymentStatus;
  const money = invoiceMoney(invoice);
  const cleared = money.paid + money.credit - pendingChequeAmount(invoice);
  return cleared < money.net ? 'CHEQUE_PENDING' : 'PAID';
}

/** Cheques on this invoice still waiting for the bank, earliest deposit date first; undated ones last. */
export function pendingCheques(invoice: Pick<Invoice, 'payments'>) {
  return (invoice.payments ?? [])
    .filter((p) => p.mode === 'CHEQUE' && p.chequeStatus === 'PENDING')
    .map((p) => ({ id: p.id, amount: Number(p.amount), depositDate: p.chequeDate, chequeNumber: p.chequeNumber }))
    .sort(
      (a, b) =>
        (a.depositDate ? Date.parse(a.depositDate) : Number.MAX_SAFE_INTEGER) -
        (b.depositDate ? Date.parse(b.depositDate) : Number.MAX_SAFE_INTEGER),
    );
}
