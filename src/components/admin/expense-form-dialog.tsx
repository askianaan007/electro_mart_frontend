'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { Users } from 'lucide-react';
import { investorSplit } from '@/lib/investor-split';
import { ExpenseTypePicker } from '@/components/admin/expense-type-chips';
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
import { useCreateExpense, useUpdateExpense } from '@/hooks/use-expenses';
import { useAllInvestors } from '@/hooks/use-investors';
import { useLiquidCashSummary } from '@/hooks/use-liquid-cash';
import { getErrorMessage } from '@/lib/api/error';
import { businessToday, cn, formatCurrency } from '@/lib/utils';
import type { Expense } from '@/lib/api/types';

const schema = z.object({
  description: z.string().trim().min(1, 'Say what it was for'),
  amount: z
    .string()
    .refine((v) => Number(v) > 0, 'Enter the amount')
    .refine((v) => /^\d+(\.\d{1,2})?$/.test(v.trim()), 'Use at most 2 decimal places')
    .refine((v) => Number(v) <= 1_000_000_000, 'Amount cannot be over 1,000,000,000'),
  expenseDate: z
    .string()
    .min(1, 'Choose the date')
    .refine((v) => v <= businessToday(), 'Date cannot be in the future'),
  remarks: z.string(),
});

type FormValues = z.infer<typeof schema>;

function defaultValuesFor(expense?: Expense): FormValues {
  return {
    description: expense?.description ?? '',
    amount: expense ? String(Number(expense.amount)) : '',
    expenseDate: expense?.expenseDate.slice(0, 10) ?? businessToday(),
    remarks: expense?.remarks ?? '',
  };
}

/** A shared business cost, paid from cash on hand and split equally across investors. */
export function ExpenseFormDialog({
  open,
  onOpenChange,
  expense,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expense?: Expense;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={expense ? 'Edit expense' : 'Add expense'} className="max-w-lg" mobileFullScreen>
        {open && <ExpenseForm key={expense?.id ?? 'new'} expense={expense} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ExpenseForm({ expense, onDone }: { expense?: Expense; onDone: () => void }) {
  const isEdit = !!expense;
  const createExpense = useCreateExpense();
  const updateExpense = useUpdateExpense(expense?.id ?? '');
  const pending = createExpense.isPending || updateExpense.isPending;
  const { data: investors } = useAllInvestors();
  const { data: liquidCash } = useLiquidCashSummary();

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: defaultValuesFor(expense) });
  const amount = Number(useWatch({ control: form.control, name: 'amount' })) || 0;
  const split = investorSplit(investors?.data ?? []);
  const cashOnHand = liquidCash ? Number(liquidCash.balance) : null;
  // Editing gives the old amount back first.
  const room = cashOnHand === null ? null : cashOnHand + (expense ? Number(expense.amount) : 0);

  const onSubmit = form.handleSubmit((values) => {
    const payload = {
      description: values.description.trim(),
      amount: Number(values.amount),
      expenseDate: values.expenseDate,
      remarks: values.remarks.trim() || undefined,
    };
    const mutation = isEdit ? updateExpense : createExpense;
    mutation.mutate(payload, {
      onSuccess: () => {
        toast.success(
          isEdit ? 'Expense updated' : `${payload.description}, ${formatCurrency(payload.amount)} recorded`,
        );
        onDone();
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isEdit ? 'Edit expense' : 'Add an expense'}</DialogTitle>
        <DialogDescription>A business cost paid from cash on hand and shared by the investors</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={onSubmit} className="space-y-4">
          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel>What was it for</FormLabel>
                <ExpenseTypePicker
                  value={field.value}
                  onChange={(next) => form.setValue('description', next, { shouldValidate: true })}
                />
                <FormControl>
                  <Input
                    placeholder="Pick a type and add details, such as Fuel Murugesh December"
                    autoComplete="off"
                    {...field}
                  />
                </FormControl>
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
                  {room !== null && (
                    <p className={cn('text-xs', amount > room ? 'text-destructive' : 'text-muted-foreground')}>
                      Cash on hand {formatCurrency(room)}
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="expenseDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Date paid</FormLabel>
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
            name="remarks"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Note, optional</FormLabel>
                <FormControl>
                  <Input placeholder="Such as bill number or who was paid" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {amount > 0 && split.shares.length > 0 && (
            <div className="rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="inline-flex min-w-0 items-center gap-2 text-muted-foreground">
                  <Users aria-hidden="true" className="size-4 shrink-0" />
                  <span className="truncate">Shared by profit share</span>
                </span>
                {split.even && (
                  <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(split.each(amount))} each</span>
                )}
              </div>
              {!split.even && (
                <ul className="mt-2 space-y-1 text-xs">
                  {split.shares.map((share) => (
                    <li key={share.id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-muted-foreground">
                        {share.name}, {share.percent}%
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">
                        {formatCurrency(split.partOf(amount, share.percent))}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {split.total < 100 && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  {formatCurrency(split.partOf(amount, 100 - split.total))} is not given to anyone, as{' '}
                  {100 - split.total}% of the profit share is free
                </p>
              )}
            </div>
          )}

          {/* Stays in reach above the keyboard on phones. */}
          <DialogFooter className="sticky bottom-0 -mx-5 -mb-5 border-t border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 max-sm:flex-col-reverse sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0">
            <Button type="button" variant="outline" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              {isEdit ? 'Save changes' : amount > 0 ? `Add ${formatCurrency(amount)}` : 'Add expense'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
