'use client';

import { useEffect, useRef, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Banknote, BanknoteArrowDown, FileCheck, Landmark, Wallet } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { BankSelect } from '@/components/cheque/bank-select';
import { ChequeMockup } from '@/components/cheque/cheque-mockup';
import { BUSINESS_NAME } from '@/components/cheque/cheque-view';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { DuplicateConfirmDialog } from '@/components/admin/duplicate-confirm-dialog';
import { undoErrorMessage, useCreatePayment, useUndoPayment, useUpdatePayment } from '@/hooks/use-payments';
import { useDealerWallet, useUseWalletCredit } from '@/hooks/use-dealer-wallet';
import { useInvoices } from '@/hooks/use-invoices';
import { isPossibleDuplicate } from '@/lib/api/duplicate';
import { getErrorMessage } from '@/lib/api/error';
import { businessToday, cn, formatCurrency, formatDate } from '@/lib/utils';
import { invoiceMoney, paymentCounts } from '@/lib/invoice-money';
import type { Invoice, Payment } from '@/lib/api/types';

const schema = z
  .object({
    // Mirrors the backend: > 0, at most 2 decimals, ≤ 1,000,000,000.
    amount: z
      .string()
      .refine((v) => /^\d+(\.\d{1,2})?$/.test(v.trim()) && Number(v) > 0, 'Enter a valid amount (up to 2 decimals)')
      .refine((v) => Number(v) <= 1_000_000_000, 'Amount cannot exceed 1,000,000,000'),
    // WALLET is UI-only: it pays from the dealer's wallet via the wallet-credit endpoint, never stored as a payment mode.
    mode: z.enum(['CASH', 'CHEQUE', 'BANK_TRANSFER', 'WALLET']),
    reference: z.string(),
    paymentDate: z.string().min(1, 'Payment date is required'),
    bankName: z.string(),
    chequeNumber: z.string(),
    chequeDate: z.string(),
    chequeCrossed: z.boolean(),
    collectedDate: z.string(),
    remarks: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.paymentDate && data.paymentDate > businessToday()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['paymentDate'], message: 'Payment date cannot be in the future' });
    }
    if (data.mode !== 'CHEQUE') return;
    if (!data.bankName.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['bankName'], message: 'Choose the bank, or type its name' });
    }
    if (!data.chequeNumber.trim()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['chequeNumber'], message: 'Cheque number is required' });
    }
    if (!data.chequeDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['chequeDate'], message: 'Cheque date is required' });
    }
    if (!data.collectedDate) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['collectedDate'], message: 'Collected date is required' });
    } else if (data.collectedDate > businessToday()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['collectedDate'], message: 'Collected date cannot be in the future' });
    }
  });

type FormValues = z.infer<typeof schema>;

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Cash', icon: Banknote },
  { value: 'CHEQUE', label: 'Cheque', icon: FileCheck },
  { value: 'BANK_TRANSFER', label: 'Bank transfer', icon: Landmark },
  { value: 'WALLET', label: 'Wallet', icon: Wallet },
] as const;

function defaultValuesFor(payment?: Payment | null): FormValues {
  return {
    amount: payment ? String(payment.amount) : '',
    mode: payment?.mode ?? 'CASH',
    reference: payment?.reference ?? '',
    paymentDate: payment ? payment.paymentDate.slice(0, 10) : businessToday(),
    bankName: payment?.bankName ?? '',
    chequeNumber: payment?.chequeNumber ?? '',
    chequeDate: payment?.chequeDate ? payment.chequeDate.slice(0, 10) : '',
    chequeCrossed: payment?.chequeCrossed ?? false,
    collectedDate: payment?.collectedDate ? payment.collectedDate.slice(0, 10) : businessToday(),
    remarks: payment?.remarks ?? '',
  };
}

/**
 * The last cheque recorded for a customer, so the next one opens with the
 * same bank and dates and the next cheque number (customers often hand over
 * several cheques from one book). Kept in this browser for 12 hours.
 */
type LastCheque = {
  bankName: string;
  chequeNumber: string;
  chequeDate: string;
  collectedDate: string;
  chequeCrossed: boolean;
  savedAt: number;
};
const LAST_CHEQUE_HOURS = 12;
const lastChequeKey = (dealerId: string) => `em:lastCheque:${dealerId}`;

function readLastCheque(dealerId: string | undefined): LastCheque | null {
  if (!dealerId || typeof window === 'undefined') return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(lastChequeKey(dealerId)) ?? 'null') as LastCheque | null;
    if (!value || Date.now() - value.savedAt > LAST_CHEQUE_HOURS * 3_600_000) return null;
    return value;
  } catch {
    return null;
  }
}

function saveLastCheque(dealerId: string, cheque: Omit<LastCheque, 'savedAt'>) {
  try {
    window.localStorage.setItem(lastChequeKey(dealerId), JSON.stringify({ ...cheque, savedAt: Date.now() }));
  } catch {
    // Private mode or storage full: nothing to remember, nothing breaks.
  }
}

/** The next cheque in the book: 000245 → 000246, AB-0099 → AB-0100. Same text when it has no number at the end. */
export function nextChequeNumber(value: string) {
  const match = /^(.*?)(\d+)$/.exec(value.trim());
  if (!match) return value.trim();
  const [, prefix, digits] = match;
  return prefix + String(Number(digits) + 1).padStart(digits.length, '0');
}

/** "Cheque 200002 (HNB)" or "Cash payment", for a payment whose extra pays other invoices. */
function sourceLabel(src: { mode: string; chequeNumber: string | null; bankName: string | null }) {
  if (src.mode === 'CHEQUE') {
    return `Cheque ${src.chequeNumber ?? 'No number'}${src.bankName ? ` (${src.bankName})` : ''}`;
  }
  return src.mode === 'CASH' ? 'Cash payment' : 'Bank transfer';
}

export function RecordPaymentDialog({
  open,
  onOpenChange,
  invoice,
  payment,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice?: Invoice | null;
  payment?: Payment | null;
}) {
  const isEdit = !!payment;
  const titleRef = useRef<HTMLHeadingElement>(null);
  const effectiveInvoice = payment?.invoice ?? invoice ?? null;
  const createPayment = useCreatePayment();
  const useWalletCredit = useUseWalletCredit();
  const updatePayment = useUpdatePayment();
  const undoPayment = useUndoPayment();
  const pending = createPayment.isPending || updatePayment.isPending || useWalletCredit.isPending;
  // Set when the backend flags the new payment as a POSSIBLE_DUPLICATE: the
  // exact body that was refused, resent with confirmDuplicate only on confirm.
  const [duplicate, setDuplicate] = useState<{
    message: string;
    body: Parameters<typeof createPayment.mutate>[0];
  } | null>(null);

  // Net of returns, less what's paid (bounced cheques excluded) and any
  // wallet credit used; editing a payment frees up its own amount.
  const money = effectiveInvoice ? invoiceMoney(effectiveInvoice) : null;
  const ownAmount = payment && paymentCounts(payment) ? Number(payment.amount) : 0;
  const remaining = money ? money.net - money.paid - money.credit + ownAmount : 0;

  const { data: wallet } = useDealerWallet(isEdit ? undefined : effectiveInvoice?.dealerId);
  const walletAvailable = wallet?.available ?? 0;
  const walletPending = wallet?.pending ?? 0;
  // Wallet is offered only when recording a new payment and there is credit to spend.
  const canPayFromWallet = !isEdit && walletAvailable > 0 && remaining > 0;
  const walletMax = Math.max(Math.min(remaining, walletAvailable), 0);
  // Extra on another payment (often a pending cheque) that can pay this invoice:
  // one cheque covering several invoices.
  const paymentSources = (wallet?.paymentSources ?? []).filter((src) => src.invoiceId !== effectiveInvoice?.id);
  const canPayFromSource = !isEdit && paymentSources.length > 0 && remaining > 0;
  const [sourcePaymentId, setSourcePaymentId] = useState('');
  const chosenSource = paymentSources.find((src) => src.paymentId === sourcePaymentId) ?? null;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValuesFor(payment),
  });
  // Filled from the last cheque of this customer when the dialog opened.
  const [filledFrom, setFilledFrom] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showNotes, setShowNotes] = useState(false);

  useEffect(() => {
    if (open) {
      setDuplicate(null);
      setSpread({});
      setSourcePaymentId('');
      setShowPreview(false);
      setShowNotes(!!payment?.remarks);
      const last = payment ? null : readLastCheque(effectiveInvoice?.dealerId);
      setFilledFrom(last ? last.chequeNumber : null);
      form.reset(
        payment
          ? defaultValuesFor(payment)
          : {
              ...defaultValuesFor(null),
              amount: remaining > 0 ? String(remaining) : '',
              ...(last && {
                mode: 'CHEQUE' as const,
                bankName: last.bankName,
                chequeNumber: nextChequeNumber(last.chequeNumber),
                chequeDate: last.chequeDate,
                collectedDate: last.collectedDate,
                chequeCrossed: last.chequeCrossed,
              }),
            },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, payment?.id, effectiveInvoice?.id]);

  const mode = form.watch('mode');
  const amount = Number(form.watch('amount')) || 0;
  const [bankName, chequeNumber, chequeDate, chequeCrossed, amountText] = form.watch([
    'bankName',
    'chequeNumber',
    'chequeDate',
    'chequeCrossed',
    'amount',
  ]);
  const chequeValues = { bankName, chequeNumber, chequeDate, chequeCrossed, amount: amountText };
  // Money above the balance is kept in the dealer's wallet, never refused.
  const isWallet = mode === 'WALLET';
  const excess = effectiveInvoice && !isWallet ? Math.round((amount - Math.max(remaining, 0)) * 100) / 100 : 0;
  const fromLimit = chosenSource ? chosenSource.left : walletAvailable;
  const walletError = isWallet && amount > 0
    ? amount > fromLimit
      ? chosenSource
        ? `Only ${formatCurrency(chosenSource.left)} of that payment is left over`
        : `Only ${formatCurrency(walletAvailable)} is available in the wallet`
      : amount > remaining
        ? `Only ${formatCurrency(Math.max(remaining, 0))} is due on this invoice`
        : null
    : null;

  // The customer's other unpaid invoices, oldest first, to take this payment's extra.
  const { data: dealerInvoices } = useInvoices(
    { dealerId: effectiveInvoice?.dealerId, limit: 100 },
    { enabled: open && !isEdit && !!effectiveInvoice?.dealerId && excess > 0 },
  );
  const otherUnpaid = (dealerInvoices?.data ?? [])
    .filter((inv) => inv.id !== effectiveInvoice?.id)
    .map((inv) => ({ invoice: inv, due: Math.round(invoiceMoney(inv).due * 100) / 100 }))
    .filter((row) => row.due > 0)
    .sort((a, b) => a.invoice.createdAt.localeCompare(b.invoice.createdAt));
  // invoiceId -> amount text; an invoice not in here is not ticked.
  const [spread, setSpread] = useState<Record<string, string>>({});
  const spreadRows = Object.entries(spread).map(([invoiceId, text]) => ({ invoiceId, amount: Number(text) || 0 }));
  const spreadTotal = Math.round(spreadRows.reduce((sum, row) => sum + row.amount, 0) * 100) / 100;
  const spreadError =
    excess > 0 && spreadTotal > excess
      ? `Only ${formatCurrency(excess)} is over this invoice`
      : spreadRows.some((row) => {
            const due = otherUnpaid.find((o) => o.invoice.id === row.invoiceId)?.due ?? 0;
            return row.amount <= 0 || row.amount > due;
          })
        ? 'Each amount must be above 0 and no more than that invoice owes'
        : null;
  const toWallet = Math.max(0, Math.round((excess - spreadTotal) * 100) / 100);

  function toggleSpread(invoiceId: string, due: number) {
    setSpread((current) => {
      if (invoiceId in current) {
        const next = { ...current };
        delete next[invoiceId];
        return next;
      }
      const used = Object.values(current).reduce((sum, text) => sum + (Number(text) || 0), 0);
      const fill = Math.max(0, Math.min(due, Math.round((excess - used) * 100) / 100));
      return { ...current, [invoiceId]: fill > 0 ? String(fill) : '' };
    });
  }
  const dealerName = effectiveInvoice?.dealer?.businessName ?? payment?.dealer?.businessName ?? 'the customer';

  // The cheque being saved, remembered once the save succeeds.
  const pendingCheque = useRef<{ dealerId: string; values: FormValues } | null>(null);

  function submitCreate(body: Parameters<typeof createPayment.mutate>[0]) {
    createPayment.mutate(body, {
      onSuccess: () => {
        const cheque = pendingCheque.current;
        if (cheque && body.mode === 'CHEQUE') {
          saveLastCheque(cheque.dealerId, {
            bankName: cheque.values.bankName,
            chequeNumber: cheque.values.chequeNumber,
            chequeDate: cheque.values.chequeDate,
            collectedDate: cheque.values.collectedDate,
            chequeCrossed: cheque.values.chequeCrossed,
          });
        }
        setDuplicate(null);
        toast.success('Payment recorded');
        onOpenChange(false);
      },
      onError: (error) => {
        if (isPossibleDuplicate(error) && !body.confirmDuplicate) {
          setDuplicate({ message: error.message, body });
          return;
        }
        setDuplicate(null);
        toast.error(getErrorMessage(error));
      },
    });
  }

  const onSubmit = form.handleSubmit((values) => {
    pendingCheque.current = null;
    if (values.mode === 'WALLET') {
      if (!effectiveInvoice || walletError) return;
      useWalletCredit.mutate(
        {
          invoiceId: effectiveInvoice.id,
          amount: Number(values.amount),
          note: values.remarks || undefined,
          sourcePaymentId: chosenSource?.paymentId,
        },
        {
          onSuccess: () => {
            toast.success(
              chosenSource
                ? `${formatCurrency(Number(values.amount))} paid from ${sourceLabel(chosenSource)}`
                : `${formatCurrency(Number(values.amount))} paid from the wallet`,
            );
            onOpenChange(false);
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        },
      );
      return;
    }
    const payload = {
      amount: Number(values.amount),
      mode: values.mode as Exclude<FormValues['mode'], 'WALLET'>,
      reference: values.reference || undefined,
      paymentDate: values.paymentDate,
      bankName: values.mode === 'CHEQUE' ? values.bankName : undefined,
      chequeNumber: values.mode === 'CHEQUE' ? values.chequeNumber : undefined,
      chequeDate: values.mode === 'CHEQUE' ? values.chequeDate : undefined,
      chequeCrossed: values.mode === 'CHEQUE' ? values.chequeCrossed : undefined,
      collectedDate: values.mode === 'CHEQUE' ? values.collectedDate : undefined,
      remarks: values.remarks || undefined,
      ...(excess > 0 && { excessToWallet: true }),
      ...(!isEdit && excess > 0 && spreadRows.length > 0 && { applyExcessTo: spreadRows }),
    };
    if (!isEdit && spreadError) return;

    if (isEdit && payment) {
      updatePayment.mutate(
        { id: payment.id, ...payload },
        {
          onSuccess: (updated) => {
            // Pin the undo to this edit's revision when the response carries it.
            const revisionId = updated?.lastChange?.id;
            toast.success('Payment updated', {
              action: {
                label: 'Undo',
                onClick: () =>
                  undoPayment.mutate(
                    { id: payment.id, revisionId },
                    {
                      onSuccess: () => toast.success('Edit undone'),
                      onError: (error) => toast.error(undoErrorMessage(error)),
                    },
                  ),
              },
            });
            onOpenChange(false);
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        },
      );
    } else {
      if (!effectiveInvoice) return;
      submitCreate({ invoiceId: effectiveInvoice.id, ...payload });
      if (values.mode === 'CHEQUE') pendingCheque.current = { dealerId: effectiveInvoice.dealerId, values };
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={isEdit ? 'Edit payment' : 'Record payment'}
        mobileFullScreen
        className="gap-4 scroll-pb-24 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]"
        onInteractOutside={(event) => event.preventDefault()}
        onOpenAutoFocus={(event) => {
          if (titleRef.current) {
            event.preventDefault();
            titleRef.current.focus();
          }
        }}
      >
        <DialogHeader>
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-800 text-white">
              <BanknoteArrowDown aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <DialogTitle ref={titleRef} tabIndex={-1} className="text-lg focus:outline-none">
                {isEdit ? 'Edit payment' : 'Record a payment'}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {isEdit ? 'Update the payment details.' : 'Choose how the customer paid.'}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        {effectiveInvoice && (
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 rounded-xl border border-border bg-muted/40 px-4 py-3 [overflow-wrap:anywhere]">
            <div className="min-w-0 flex-1 basis-28">
              <p className="text-xs text-muted-foreground">Invoice</p>
              <p className="font-semibold">{effectiveInvoice.invoiceNumber}</p>
              {(effectiveInvoice.dealer?.businessName || payment?.dealer?.businessName) && (
                <p className="text-xs text-muted-foreground">{dealerName}</p>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Remaining balance</p>
              <p className="text-lg font-semibold leading-tight tabular-nums">LKR {formatCurrency(Math.max(remaining, 0))}</p>
            </div>
          </div>
        )}
        <Form {...form}>
          <form onSubmit={onSubmit} className="min-w-0 space-y-4">
            <FormField
              control={form.control}
              name="mode"
              render={({ field }) => (
                <FormItem>
                  <fieldset className="min-w-0">
                    <legend className="mb-2 text-sm font-medium">Payment method</legend>
                    <div className={cn('grid gap-2', canPayFromWallet || canPayFromSource || isWallet ? 'grid-cols-4' : 'grid-cols-3')}>
                      {PAYMENT_METHODS.filter(({ value }) => value !== 'WALLET' || canPayFromWallet || canPayFromSource || isWallet).map((method) => (
                        <label key={method.value} className="relative min-w-0 cursor-pointer">
                          <input
                            type="radio"
                            name={field.name}
                            value={method.value}
                            checked={field.value === method.value}
                            onChange={() => {
                              field.onChange(method.value);
                              // Nothing cleared in the wallet: start on the first payment whose extra can be used.
                              if (method.value === 'WALLET' && walletAvailable <= 0 && paymentSources[0]) {
                                setSourcePaymentId(paymentSources[0].paymentId);
                                form.setValue(
                                  'amount',
                                  String(Math.max(0, Math.min(paymentSources[0].left, remaining))),
                                );
                              } else if (method.value !== 'WALLET') {
                                setSourcePaymentId('');
                              }
                            }}
                            onBlur={field.onBlur}
                            className="peer sr-only"
                          />
                          <span className="flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg border border-border px-1.5 py-2 text-center text-xs font-medium leading-tight text-muted-foreground transition-colors hover:bg-muted/60 peer-checked:border-primary/50 peer-checked:bg-primary/10 peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring sm:min-h-11 sm:flex-row sm:gap-2 sm:px-2.5 sm:text-sm">
                            <method.icon aria-hidden="true" className="size-5 shrink-0 sm:size-4" />
                            {method.label}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{isWallet ? 'Amount from wallet' : 'Amount received'}</FormLabel>
                  <div className="relative">
                    <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-muted-foreground">LKR</span>
                    <FormControl>
                      <Input type="number" min={0.01} step="0.01" inputMode="decimal" className="h-12 pl-12 text-lg font-semibold tabular-nums sm:text-lg" {...field} />
                    </FormControl>
                  </div>
                  <FormMessage />
                  {isWallet && paymentSources.length > 0 && (
                    <div className="space-y-1.5 rounded-lg border border-border p-2">
                      <p className="px-1 text-xs font-medium text-muted-foreground">Pay from</p>
                      {[null, ...paymentSources].map((src) => {
                        const id = src?.paymentId ?? '';
                        const picked = sourcePaymentId === id;
                        const disabled = !src && walletAvailable <= 0;
                        return (
                          <button
                            key={id || 'wallet'}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setSourcePaymentId(id);
                              const limit = src ? src.left : walletAvailable;
                              form.setValue('amount', String(Math.max(0, Math.min(limit, remaining))));
                            }}
                            className={cn(
                              'flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                              picked ? 'border-primary bg-primary/5' : 'border-transparent hover:bg-muted',
                            )}
                          >
                            <span className="min-w-0">
                              <span className="block font-medium">{src ? sourceLabel(src) : 'Wallet'}</span>
                              <span className="block text-xs text-muted-foreground">
                                {src
                                  ? `Extra over invoice ${src.invoiceNumber}${src.chequeStatus === 'PENDING' ? ', cheque not cleared yet' : ''}`
                                  : walletAvailable > 0
                                    ? 'Cleared credit'
                                    : 'Nothing cleared to use'}
                              </span>
                            </span>
                            <span className="shrink-0 font-semibold tabular-nums">
                              {formatCurrency(src ? src.left : walletAvailable)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {isWallet && (
                    <p className={`text-xs ${walletError ? 'text-destructive' : 'text-muted-foreground'}`}>
                      {walletError ??
                        (chosenSource
                          ? `Up to ${formatCurrency(Math.min(chosenSource.left, Math.max(remaining, 0)))} can be used here. If the cheque is returned, this comes off again.`
                          : `${formatCurrency(walletAvailable)} in wallet · up to ${formatCurrency(walletMax)} can be used here.`)}
                    </p>
                  )}
                  {isWallet && walletPending > 0 && !paymentSources.length && (
                    <p className="text-xs text-muted-foreground">
                      {formatCurrency(walletPending)} more becomes usable when the cheque that paid it clears.
                    </p>
                  )}
                  {excess > 0 && (
                    <div className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5 text-sm">
                      <div>
                        <p className="font-medium text-foreground">LKR {formatCurrency(excess)} is over this invoice</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {!isEdit && otherUnpaid.length > 0
                            ? 'Use it on other unpaid invoices now. Whatever is left goes to the wallet.'
                            : mode === 'CHEQUE'
                              ? `It goes to ${dealerName}'s wallet and becomes usable when the cheque clears.`
                              : `It goes to ${dealerName}'s wallet for a future purchase or refund.`}
                        </p>
                      </div>
                      {!isEdit && otherUnpaid.length > 0 && (
                        <ul className="space-y-1.5">
                          {otherUnpaid.map(({ invoice: other, due }) => {
                            const ticked = other.id in spread;
                            return (
                              <li
                                key={other.id}
                                className={cn(
                                  'flex items-center gap-2.5 rounded-md border bg-card px-2.5 py-2',
                                  ticked ? 'border-primary/40' : 'border-border',
                                )}
                              >
                                <input
                                  type="checkbox"
                                  checked={ticked}
                                  onChange={() => toggleSpread(other.id, due)}
                                  aria-label={`Use on invoice ${other.invoiceNumber}`}
                                  className="size-4 accent-[var(--primary)]"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block font-medium">{other.invoiceNumber}</span>
                                  <span className="block text-xs text-muted-foreground">
                                    {formatDate(other.createdAt)} · owes {formatCurrency(due)}
                                  </span>
                                </span>
                                {ticked && (
                                  <Input
                                    type="number"
                                    min={0.01}
                                    step="0.01"
                                    inputMode="decimal"
                                    aria-label={`Amount for ${other.invoiceNumber}`}
                                    value={spread[other.id]}
                                    onChange={(e) => setSpread((cur) => ({ ...cur, [other.id]: e.target.value }))}
                                    className="h-9 w-28 text-right tabular-nums"
                                  />
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      {!isEdit && spreadRows.length > 0 && (
                        <p className={cn('text-xs', spreadError ? 'text-destructive' : 'text-muted-foreground')}>
                          {spreadError ??
                            `${formatCurrency(spreadTotal)} on other invoices · ${toWallet > 0 ? `${formatCurrency(toWallet)} to the wallet` : 'nothing to the wallet'}.${mode === 'CHEQUE' ? ' If the cheque is returned, these come off again.' : ''}`}
                        </p>
                      )}
                    </div>
                  )}
                </FormItem>
              )}
            />
            {mode === 'CHEQUE' && (
              <div className="space-y-3 rounded-xl border border-primary/15 bg-primary/5 p-3.5 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileCheck aria-hidden="true" className="size-4 text-primary" />
                    <p className="text-sm font-semibold">Cheque details</p>
                  </div>
                  {filledFrom && (
                    <button
                      type="button"
                      onClick={() => {
                        setFilledFrom(null);
                        form.setValue('bankName', '');
                        form.setValue('chequeNumber', '');
                        form.setValue('chequeDate', '');
                        form.setValue('chequeCrossed', false);
                        form.setValue('collectedDate', businessToday());
                      }}
                      className="rounded-full px-2 py-1 text-xs font-medium text-primary hover:bg-primary/10"
                    >
                      Clear
                    </button>
                  )}
                </div>
                {filledFrom && (
                  <p className="-mt-1 text-xs text-muted-foreground">
                    Filled from the last cheque ({filledFrom}). Check the number and amount.
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="bankName"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Bank</FormLabel>
                        <BankSelect
                          value={field.value}
                          onChange={field.onChange}
                          invalid={!!form.formState.errors.bankName}
                        />
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="chequeNumber"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Cheque number</FormLabel>
                        <FormControl>
                          <Input inputMode="numeric" autoComplete="off" className="max-sm:h-11" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <FormField
                    control={form.control}
                    name="collectedDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Collected date</FormLabel>
                        <FormControl>
                          <Input type="date" max={businessToday()} className="max-sm:h-11 max-sm:px-2.5" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <FormField
                    control={form.control}
                    name="chequeDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Cheque date</FormLabel>
                        <FormControl>
                          <Input type="date" className="max-sm:h-11 max-sm:px-2.5" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <FormField
                  control={form.control}
                  name="chequeCrossed"
                  render={({ field }) => (
                    <FormItem className="flex-row items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
                      <div className="min-w-0">
                        <FormLabel className="text-sm">Crossed cheque</FormLabel>
                        <p className="text-xs text-muted-foreground">Two lines with A/C Payee Only</p>
                      </div>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowPreview((v) => !v)}
                  aria-expanded={showPreview}
                  className="text-xs font-medium text-primary hover:underline sm:hidden"
                >
                  {showPreview ? 'Hide the cheque' : 'See the cheque'}
                </button>
                <div className={cn('space-y-1.5', !showPreview && 'max-sm:hidden')}>
                  <p className="text-xs font-medium text-muted-foreground max-sm:hidden">Preview</p>
                  <ChequeMockup
                    cheque={{
                      bankName: chequeValues.bankName,
                      chequeNumber: chequeValues.chequeNumber,
                      amount: chequeValues.amount || 0,
                      date: chequeValues.chequeDate || null,
                      payee: BUSINESS_NAME,
                      drawer: effectiveInvoice?.dealer?.businessName,
                      crossed: chequeValues.chequeCrossed,
                    }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  The invoice is paid now; cash counts when the cheque clears.
                </p>
              </div>
            )}

            {!isWallet && (
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="paymentDate"
                  render={({ field }) => (
                    <FormItem className="min-w-0">
                      <FormLabel>Payment date</FormLabel>
                      <FormControl>
                        <Input type="date" max={businessToday()} className="max-sm:h-11 max-sm:px-2.5" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="reference"
                  render={({ field }) => (
                    <FormItem className="min-w-0">
                      <FormLabel>Reference</FormLabel>
                      <FormControl>
                        <Input placeholder="Optional" className="max-sm:h-11" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            {!showNotes ? (
              <button
                type="button"
                onClick={() => setShowNotes(true)}
                className="text-sm font-medium text-primary hover:underline"
              >
                + Add a note
              </button>
            ) : (
            <FormField
              control={form.control}
              name="remarks"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                  <FormControl>
                    <Textarea rows={2} className="min-h-16" autoFocus={!field.value} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            )}

            <DialogFooter className="border-t border-border bg-card py-3 max-sm:sticky max-sm:-bottom-px max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)]">
              <Button type="button" variant="outline" className="max-sm:h-11" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={pending}
                disabled={(isWallet && (!!walletError || amount <= 0)) || (!isEdit && !!spreadError)}
                className="bg-emerald-800 text-white hover:bg-emerald-900 max-sm:h-11 max-sm:whitespace-normal"
              >
                {isEdit
                  ? 'Save changes'
                  : isWallet
                    ? chosenSource
                      ? 'Pay from that payment'
                      : 'Pay from wallet'
                    : excess > 0 && toWallet <= 0 && spreadRows.length
                      ? 'Record payment'
                      : excess > 0
                        ? 'Save & add to wallet'
                        : 'Record payment'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
        <DuplicateConfirmDialog
          message={duplicate?.message ?? null}
          pending={createPayment.isPending}
          onCancel={() => setDuplicate(null)}
          onConfirm={() => duplicate && submitCreate({ ...duplicate.body, confirmDuplicate: true })}
        />
      </DialogContent>
    </Dialog>
  );
}
