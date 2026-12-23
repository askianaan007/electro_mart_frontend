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
import { isPossibleDuplicate } from '@/lib/api/duplicate';
import { getErrorMessage } from '@/lib/api/error';
import { businessToday, cn, formatCurrency } from '@/lib/utils';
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

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValuesFor(payment),
  });

  useEffect(() => {
    if (open) {
      setDuplicate(null);
      form.reset(
        payment
          ? defaultValuesFor(payment)
          : { ...defaultValuesFor(null), amount: remaining > 0 ? String(remaining) : '' },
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
  const walletError = isWallet && amount > 0
    ? amount > walletAvailable
      ? `Only ${formatCurrency(walletAvailable)} is available in the wallet`
      : amount > remaining
        ? `Only ${formatCurrency(Math.max(remaining, 0))} is due on this invoice`
        : null
    : null;
  const dealerName = effectiveInvoice?.dealer?.businessName ?? payment?.dealer?.businessName ?? 'the customer';

  function submitCreate(body: Parameters<typeof createPayment.mutate>[0]) {
    createPayment.mutate(body, {
      onSuccess: () => {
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
    if (values.mode === 'WALLET') {
      if (!effectiveInvoice || walletError) return;
      useWalletCredit.mutate(
        { invoiceId: effectiveInvoice.id, amount: Number(values.amount), note: values.remarks || undefined },
        {
          onSuccess: () => {
            toast.success(`${formatCurrency(Number(values.amount))} paid from the wallet`);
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
    };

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
                    <div className={cn('grid grid-cols-2 gap-2', canPayFromWallet || isWallet ? 'sm:grid-cols-4' : 'sm:grid-cols-3')}>
                      {PAYMENT_METHODS.filter(({ value }) => value !== 'WALLET' || canPayFromWallet || isWallet).map((method) => (
                        <label key={method.value} className="relative min-w-0 cursor-pointer">
                          <input
                            type="radio"
                            name={field.name}
                            value={method.value}
                            checked={field.value === method.value}
                            onChange={() => field.onChange(method.value)}
                            onBlur={field.onBlur}
                            className="peer sr-only"
                          />
                          <span className="flex min-h-11 items-center gap-2 rounded-lg border border-border px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted/60 peer-checked:border-primary/50 peer-checked:bg-primary/10 peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-ring">
                            <method.icon aria-hidden="true" className="size-4 shrink-0" />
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
                  {isWallet && (
                    <p className={`text-xs ${walletError ? 'text-destructive' : 'text-muted-foreground'}`}>
                      {walletError ??
                        `${formatCurrency(walletAvailable)} in wallet · up to ${formatCurrency(walletMax)} can be used here.`}
                    </p>
                  )}
                  {isWallet && walletPending > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {formatCurrency(walletPending)} more becomes usable when the cheque that paid it clears.
                    </p>
                  )}
                  {excess > 0 && (
                    <div className="rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5 text-sm">
                      <p className="font-medium text-foreground">
                        LKR {formatCurrency(excess)} goes to {dealerName}&apos;s wallet
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {mode === 'CHEQUE' ? 'The extra becomes available when the cheque clears.' : 'The extra is available for a future purchase or refund.'}
                      </p>
                    </div>
                  )}
                </FormItem>
              )}
            />
            {!isWallet && (
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="paymentDate"
                  render={({ field }) => (
                    <FormItem className="min-w-0">
                      <FormLabel>Payment date</FormLabel>
                      <FormControl>
                        <Input type="date" max={businessToday()} className="max-sm:h-11" {...field} />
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
                      <FormLabel>Reference <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                      <FormControl>
                        <Input placeholder="Receipt or transfer reference" className="max-sm:h-11" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            )}

            {mode === 'CHEQUE' && (
              <div className="space-y-3 rounded-xl border border-primary/15 bg-primary/5 p-3.5 sm:p-4">
                <div className="flex items-center gap-2">
                  <FileCheck aria-hidden="true" className="size-4 text-primary" />
                  <p className="text-sm font-semibold">Cheque details</p>
                </div>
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
                          <Input className="max-sm:h-11" {...field} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="collectedDate"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Collected date</FormLabel>
                        <FormControl>
                          <Input type="date" max={businessToday()} className="max-sm:h-11" {...field} />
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
                          <Input type="date" className="max-sm:h-11" {...field} />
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
                    <FormItem className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-3 py-2.5">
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
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-muted-foreground">Preview</p>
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
                  The invoice balance drops now. Liquid Cash changes when the cheque clears. A returned cheque restores the invoice balance.
                </p>
              </div>
            )}

            <FormField
              control={form.control}
              name="remarks"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Notes <span className="font-normal text-muted-foreground">(optional)</span></FormLabel>
                  <FormControl>
                    <Textarea rows={2} className="min-h-16" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <DialogFooter className="border-t border-border bg-card py-3 max-sm:sticky max-sm:-bottom-px max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)]">
              <Button type="button" variant="outline" className="max-sm:h-11" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                loading={pending}
                disabled={isWallet && (!!walletError || amount <= 0)}
                className="bg-emerald-800 text-white hover:bg-emerald-900 max-sm:h-11 max-sm:whitespace-normal"
              >
                {isEdit ? 'Save changes' : isWallet ? 'Pay from wallet' : excess > 0 ? 'Save & add to wallet' : 'Record payment'}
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
