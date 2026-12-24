'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { ArrowDownLeft, ArrowUpRight, Banknote, Info, Landmark, ReceiptText } from 'lucide-react';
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { BankSelect } from '@/components/cheque/bank-select';
import { useAllInvestors } from '@/hooks/use-investors';
import { useCreateInvestment, useUpdateInvestment } from '@/hooks/use-investments';
import { useLiquidCashSummary } from '@/hooks/use-liquid-cash';
import { getErrorMessage } from '@/lib/api/error';
import { businessToday, cn, formatCurrency } from '@/lib/utils';
import type { Investment } from '@/lib/api/types';

const MAX_AMOUNT = 1_000_000_000;

const MODE_OPTIONS = [
  { value: 'CASH', label: 'Cash', icon: Banknote },
  { value: 'BANK_TRANSFER', label: 'Bank', icon: Landmark },
  { value: 'CHEQUE', label: 'Cheque', icon: ReceiptText },
] as const;

const REASONS = {
  IN: ['Capital', 'Extra capital', 'Loan to business'],
  OUT: ['Withdrawal', 'Profit share', 'Loan repaid'],
} as const;

const schema = z
  .object({
    direction: z.enum(['IN', 'OUT']),
    investorId: z.string().min(1, 'Choose the investor'),
    amount: z
      .string()
      .refine((v) => Number(v) > 0, 'Enter the amount')
      .refine((v) => /^\d+(\.\d{1,2})?$/.test(v.trim()), 'Use at most 2 decimal places')
      .refine((v) => Number(v) <= MAX_AMOUNT, 'Amount cannot be over 1,000,000,000'),
    mode: z.enum(['CASH', 'CHEQUE', 'BANK_TRANSFER']),
    investmentDate: z
      .string()
      .min(1, 'Choose the date')
      .refine((v) => v <= businessToday(), 'Date cannot be in the future'),
    reason: z.string().trim().min(1, 'Give a reason'),
    remarks: z.string(),
    chequeNumber: z.string(),
    bankName: z.string(),
    chequeDate: z.string(),
  })
  .superRefine((values, ctx) => {
    // The backend rejects a cheque entry without its cheque details.
    if (values.mode !== 'CHEQUE') return;
    if (!values.chequeNumber.trim())
      ctx.addIssue({ code: 'custom', path: ['chequeNumber'], message: 'Enter the cheque number' });
    if (!values.bankName.trim()) ctx.addIssue({ code: 'custom', path: ['bankName'], message: 'Choose the bank' });
    if (!values.chequeDate) ctx.addIssue({ code: 'custom', path: ['chequeDate'], message: 'Choose the cheque date' });
  });

type FormValues = z.infer<typeof schema>;

function defaultValuesFor(investment?: Investment, investorId?: string, direction?: 'IN' | 'OUT'): FormValues {
  const amount = investment ? Number(investment.amount) : 0;
  return {
    direction: investment ? (amount < 0 ? 'OUT' : 'IN') : (direction ?? 'IN'),
    investorId: investment?.investorId ?? investorId ?? '',
    amount: investment ? String(Math.abs(amount)) : '',
    mode: investment?.mode ?? 'CASH',
    investmentDate: investment?.investmentDate.slice(0, 10) ?? businessToday(),
    reason: investment?.reason ?? '',
    remarks: investment?.remarks ?? '',
    chequeNumber: investment?.chequeNumber ?? '',
    bankName: investment?.bankName ?? '',
    chequeDate: investment?.chequeDate?.slice(0, 10) ?? '',
  };
}

/**
 * Money an investor puts into the business, or takes out. The amount is
 * typed as a plain number; the In or Out switch decides its sign.
 */
export function InvestmentFormDialog({
  open,
  onOpenChange,
  investment,
  investorId,
  direction,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  investment?: Investment;
  /** Starts a new entry for this investor. */
  investorId?: string;
  direction?: 'IN' | 'OUT';
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={investment ? 'Edit entry' : 'Record money in or out'} className="max-w-lg" mobileFullScreen>
        {open && (
          <InvestmentForm
            key={investment?.id ?? `new:${investorId ?? ''}:${direction ?? ''}`}
            investment={investment}
            investorId={investorId}
            direction={direction}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function InvestmentForm({
  investment,
  investorId,
  direction: startDirection,
  onDone,
}: {
  investment?: Investment;
  investorId?: string;
  direction?: 'IN' | 'OUT';
  onDone: () => void;
}) {
  const isEdit = !!investment;
  const { data: investors } = useAllInvestors();
  const createInvestment = useCreateInvestment();
  const updateInvestment = useUpdateInvestment(investment?.id ?? '');
  const pending = createInvestment.isPending || updateInvestment.isPending;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValuesFor(investment, investorId, startDirection),
  });

  const direction = useWatch({ control: form.control, name: 'direction' });
  const mode = useWatch({ control: form.control, name: 'mode' });
  const reason = useWatch({ control: form.control, name: 'reason' });
  const amountText = useWatch({ control: form.control, name: 'amount' });
  const chosenId = useWatch({ control: form.control, name: 'investorId' });
  const chosen = investors?.data.find((i) => i.id === chosenId);
  const amount = Number(amountText) || 0;
  const isOut = direction === 'OUT';
  const isCheque = mode === 'CHEQUE';
  // Switching an existing non-cheque entry to cheque (or a new cheque) starts it as pending.
  const startsPending = isCheque && investment?.mode !== 'CHEQUE';

  // Money out is paid from the business's cash on hand; the backend enforces it.
  const { data: liquidCash } = useLiquidCashSummary();
  const cashOnHand = liquidCash ? Number(liquidCash.balance) : null;
  const overCash = isOut && cashOnHand !== null && amount > cashOnHand && !isCheque;

  const onSubmit = form.handleSubmit((values) => {
    const payload = {
      investorId: values.investorId,
      amount: Number(values.amount) * (values.direction === 'OUT' ? -1 : 1),
      mode: values.mode,
      investmentDate: values.investmentDate,
      reason: values.reason.trim(),
      remarks: values.remarks.trim() || undefined,
      chequeNumber: values.mode === 'CHEQUE' ? values.chequeNumber.trim() : undefined,
      bankName: values.mode === 'CHEQUE' ? values.bankName.trim() : undefined,
      chequeDate: values.mode === 'CHEQUE' ? values.chequeDate : undefined,
    };
    const mutation = isEdit ? updateInvestment : createInvestment;
    mutation.mutate(payload, {
      onSuccess: () => {
        toast.success(
          isEdit
            ? 'Entry updated'
            : `${formatCurrency(values.amount)} ${values.direction === 'OUT' ? 'out to' : 'in from'} ${chosen?.name ?? 'investor'} recorded`,
        );
        onDone();
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isEdit ? 'Edit entry' : 'Record money in or out'}</DialogTitle>
        <DialogDescription>
          Money in adds to the investor&apos;s capital; money out is paid from the business cash
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={onSubmit} className="space-y-4">
          <FormField
            control={form.control}
            name="direction"
            render={({ field }) => (
              <div role="radiogroup" aria-label="Direction" className="grid grid-cols-2 gap-2">
                {(
                  [
                    { value: 'IN', label: 'Money in', note: 'Investor puts money in', icon: ArrowDownLeft },
                    { value: 'OUT', label: 'Money out', note: 'Investor takes money out', icon: ArrowUpRight },
                  ] as const
                ).map((option) => {
                  const on = field.value === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => {
                        field.onChange(option.value);
                        // A preset reason of the other side no longer fits.
                        if ((REASONS[option.value === 'IN' ? 'OUT' : 'IN'] as readonly string[]).includes(reason))
                          form.setValue('reason', '');
                      }}
                      className={cn(
                        'flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors',
                        on
                          ? option.value === 'IN'
                            ? 'border-success bg-success/10'
                            : 'border-destructive bg-destructive/5'
                          : 'border-border hover:bg-muted/50',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-8 shrink-0 place-items-center rounded-lg',
                          option.value === 'IN' ? 'bg-success/15 text-success' : 'bg-destructive/10 text-destructive',
                        )}
                      >
                        <option.icon className="size-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{option.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">{option.note}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          />

          <FormField
            control={form.control}
            name="investorId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Investor</FormLabel>
                <Select value={field.value} onValueChange={field.onChange}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose investor" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent searchable searchPlaceholder="Search investors…">
                    {investors?.data.map((investor) => (
                      <SelectItem key={investor.id} value={investor.id}>
                        {investor.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {chosen?.netCapital !== undefined && (
                  <p className="text-xs text-muted-foreground">
                    Capital in the business now {formatCurrency(chosen.netCapital)}
                  </p>
                )}
                <FormMessage />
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
                  {isOut && cashOnHand !== null && (
                    <p className={cn('text-xs', overCash ? 'text-destructive' : 'text-muted-foreground')}>
                      Cash on hand {formatCurrency(cashOnHand)}
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="investmentDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Date</FormLabel>
                  <FormControl>
                    <Input type="date" max={businessToday()} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name="mode"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{isOut ? 'Paid by' : 'Received by'}</FormLabel>
                <div
                  role="radiogroup"
                  aria-label="Payment way"
                  className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1"
                >
                  {MODE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={field.value === option.value}
                      onClick={() => {
                        field.onChange(option.value);
                        form.clearErrors(['chequeNumber', 'bankName', 'chequeDate']);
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

          {isCheque && (
            <div className="space-y-4 rounded-xl border border-border p-3">
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="chequeNumber"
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
                  name="chequeDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Cheque date</FormLabel>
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
                {startsPending ? 'It starts as pending. ' : ''}It counts in cash on hand and capital only once marked
                cleared
              </p>
            </div>
          )}

          <FormField
            control={form.control}
            name="reason"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Reason</FormLabel>
                <div className="flex flex-wrap gap-1.5">
                  {REASONS[direction].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => form.setValue('reason', r, { shouldValidate: true })}
                      className={cn(
                        'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                        field.value === r
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <FormControl>
                  <Input placeholder="Or write the reason" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="remarks"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Note, optional</FormLabel>
                <FormControl>
                  <Input {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {amount > 0 && (
            <div
              className={cn(
                'flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-sm',
                isOut ? 'border-destructive/25 bg-destructive/5' : 'border-success/25 bg-success/5',
              )}
            >
              <span className="min-w-0 truncate text-muted-foreground">
                {isOut ? 'Out to' : 'In from'} {chosen?.name ?? 'investor'}
                {isCheque ? ', counted once cleared' : ''}
              </span>
              <span className={cn('shrink-0 font-semibold tabular-nums', isOut ? 'text-destructive' : 'text-success')}>
                {formatCurrency(amount)}
              </span>
            </div>
          )}

          {/* Stays in reach above the keyboard on phones. */}
          <DialogFooter className="sticky bottom-0 -mx-5 -mb-5 border-t border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 max-sm:flex-col-reverse sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0">
            <Button type="button" variant="outline" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {isEdit ? 'Save changes' : isOut ? 'Record money out' : 'Record money in'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
