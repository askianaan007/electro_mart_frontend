'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { PaymentCategoryPicker } from '@/components/admin/payment-category-picker';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { Banknote, Info, Landmark, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { DuplicateConfirmDialog } from '@/components/admin/duplicate-confirm-dialog';
import { useCreateSettlement } from '@/hooks/use-credits';
import { isPossibleDuplicate } from '@/lib/api/duplicate';
import { getErrorMessage } from '@/lib/api/error';
import { businessToday, cn, formatCurrency } from '@/lib/utils';
import { BankSelect } from '@/components/cheque/bank-select';

const MODE_OPTIONS = [
  { value: 'CASH', label: 'Cash', icon: Banknote },
  { value: 'BANK_TRANSFER', label: 'Bank', icon: Landmark },
  { value: 'CHEQUE', label: 'Cheque', icon: ReceiptText },
] as const;

const schema = z
  .object({
    // Mirrors the backend: > 0, at most 2 decimals, ≤ 1,000,000,000.
    amount: z
      .string()
      .refine((v) => Number(v) > 0, 'Enter the amount paid')
      .refine((v) => /^\d+(\.\d{1,2})?$/.test(v.trim()), 'Use at most 2 decimal places')
      .refine((v) => Number(v) <= 1_000_000_000, 'Amount cannot be over 1,000,000,000'),
    mode: z.enum(['CASH', 'CHEQUE', 'BANK_TRANSFER']),
    reference: z.string(),
    // The payment date can't be in the future; the cheque deposit date can.
    paymentDate: z
      .string()
      .min(1, 'Choose the payment date')
      .refine((v) => v <= businessToday(), 'Payment date cannot be in the future'),
    chequeDepositDate: z.string(),
    bankName: z.string().max(80, 'Keep the bank name under 80 characters'),
    remarks: z.string(),
    categoryId: z.string(),
  })
  .superRefine((data, ctx) => {
    // Cheque Flow lists this cheque by its number, bank and date.
    if (data.mode !== 'CHEQUE') return;
    if (!data.reference.trim())
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['reference'], message: 'Enter the cheque number' });
    if (!data.bankName.trim())
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['bankName'], message: 'Choose the bank' });
    if (!data.chequeDepositDate)
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['chequeDepositDate'], message: 'Choose the date to deposit' });
  });

type FormValues = z.infer<typeof schema>;

const blank = (): FormValues => ({
  amount: '',
  mode: 'CASH',
  reference: '',
  paymentDate: businessToday(),
  chequeDepositDate: '',
  bankName: '',
  remarks: '',
  categoryId: '',
});

/** Records a payment to a supplier: cash, bank transfer or a cheque (pending until it clears). */
export function SettlementFormDialog({
  open,
  onOpenChange,
  supplierId,
  supplierName,
  creditBalance,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplierId: string;
  supplierName: string;
  creditBalance: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Pay supplier" className="max-w-lg" mobileFullScreen>
        {open && (
          <SettlementForm
            supplierId={supplierId}
            supplierName={supplierName}
            creditBalance={creditBalance}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SettlementForm({
  supplierId,
  supplierName,
  creditBalance,
  onDone,
}: {
  supplierId: string;
  supplierName: string;
  creditBalance: string;
  onDone: () => void;
}) {
  const createSettlement = useCreateSettlement(supplierId);
  type SettlementBody = Parameters<typeof createSettlement.mutate>[0];
  // Set when the backend flags a POSSIBLE_DUPLICATE: the refused body, resent with confirmDuplicate only on confirm.
  const [duplicate, setDuplicate] = useState<{ message: string; body: SettlementBody } | null>(null);

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: blank() });
  const mode = useWatch({ control: form.control, name: 'mode' });
  const amountText = useWatch({ control: form.control, name: 'amount' });

  const owed = Number(creditBalance);
  const amount = Number(amountText) || 0;
  const after = owed - amount;

  function submit(body: SettlementBody) {
    createSettlement.mutate(body, {
      onSuccess: () => {
        setDuplicate(null);
        toast.success(
          body.mode === 'CHEQUE'
            ? `Cheque of ${formatCurrency(body.amount)} recorded, pending until it clears`
            : `Payment of ${formatCurrency(body.amount)} recorded`,
        );
        onDone();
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

  const onSubmit = form.handleSubmit((values) =>
    submit({
      amount: Number(values.amount),
      mode: values.mode,
      reference: values.reference.trim() || undefined,
      paymentDate: values.paymentDate,
      chequeDepositDate: values.mode === 'CHEQUE' ? values.chequeDepositDate : undefined,
      bankName: values.mode === 'CHEQUE' ? values.bankName.trim() : undefined,
      remarks: values.remarks.trim() || undefined,
      categoryId: values.categoryId || undefined,
    }),
  );

  return (
    <>
      <DialogHeader>
        <DialogTitle>Pay {supplierName}</DialogTitle>
        <DialogDescription>Record money you paid them; it comes off what you owe</DialogDescription>
      </DialogHeader>

      <Form {...form}>
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-xs text-muted-foreground">
                {owed > 0 ? 'You owe them' : owed < 0 ? 'They owe you' : 'Nothing owed'}
              </span>
              <span className={cn('block font-semibold tabular-nums', owed < 0 ? 'text-success' : 'text-foreground')}>
                {formatCurrency(Math.abs(owed))}
              </span>
            </span>
            {owed > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0 rounded-full"
                onClick={() => form.setValue('amount', owed.toFixed(2), { shouldValidate: true })}
              >
                Pay full balance
              </Button>
            )}
          </div>

          <FormField
            control={form.control}
            name="categoryId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>What was it for</FormLabel>
                <PaymentCategoryPicker
                  value={field.value || null}
                  onChange={(categoryId) => field.onChange(categoryId ?? '')}
                />
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="mode"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Paid by</FormLabel>
                <div role="radiogroup" aria-label="Paid by" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
                  {MODE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={field.value === option.value}
                      onClick={() => {
                        field.onChange(option.value);
                        form.clearErrors(['reference', 'bankName', 'chequeDepositDate']);
                      }}
                      className={cn(
                        'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30',
                        field.value === option.value
                          ? 'bg-card text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <option.icon aria-hidden="true" className="size-4" />
                      {option.label}
                    </button>
                  ))}
                </div>
              </FormItem>
            )}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="amount"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Amount</FormLabel>
                  <FormControl>
                    <Input
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      className="text-base font-semibold tabular-nums"
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="paymentDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{mode === 'CHEQUE' ? 'Date given' : 'Payment date'}</FormLabel>
                  <FormControl>
                    <Input type="date" max={businessToday()} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {mode === 'CHEQUE' ? (
            <div className="space-y-4 rounded-xl border border-border p-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="reference"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Cheque number</FormLabel>
                      <FormControl>
                        <Input inputMode="numeric" autoComplete="off" className="font-mono" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="chequeDepositDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Date to deposit</FormLabel>
                      <FormControl>
                        <Input type="date" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="bankName"
                render={({ field, fieldState }) => (
                  <FormItem>
                    <FormLabel>Bank</FormLabel>
                    <FormControl>
                      <BankSelect value={field.value ?? ''} onChange={field.onChange} invalid={!!fieldState.error} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <p className="flex gap-2 text-xs text-muted-foreground">
                <Info aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
                It counts as paid now and shows in Cheque flow as pending. If it bounces, the amount goes back on what
                you owe
              </p>
            </div>
          ) : (
            <FormField
              control={form.control}
              name="reference"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {mode === 'BANK_TRANSFER' ? 'Transfer reference, optional' : 'Receipt number, optional'}
                  </FormLabel>
                  <FormControl>
                    <Input autoComplete="off" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

          <FormField
            control={form.control}
            name="remarks"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Note, optional</FormLabel>
                <FormControl>
                  <Input placeholder="Such as paid for bills of November" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {amount > 0 && (
            <div
              className={cn(
                'flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm',
                after < 0 ? 'border-warning/40 bg-warning/10' : 'border-primary/20 bg-primary/5',
              )}
            >
              <span className="text-muted-foreground">
                {after > 0
                  ? 'Still owed after this'
                  : after < 0
                    ? 'Paid over, they will owe you'
                    : 'Fully paid after this'}
              </span>
              <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(Math.abs(after))}</span>
            </div>
          )}

          {/* Stays in reach above the keyboard on phones. */}
          <DialogFooter className="sticky bottom-0 -mx-5 -mb-5 border-t border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 max-sm:flex-col-reverse sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0">
            <Button type="button" variant="outline" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" loading={createSettlement.isPending}>
              {amount > 0 ? `Record ${formatCurrency(amount)}` : 'Record payment'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
      <DuplicateConfirmDialog
        message={duplicate?.message ?? null}
        pending={createSettlement.isPending}
        onCancel={() => setDuplicate(null)}
        onConfirm={() => duplicate && submit({ ...duplicate.body, confirmDuplicate: true })}
      />
    </>
  );
}
