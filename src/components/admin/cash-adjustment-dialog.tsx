'use client';

import { useEffect, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Info } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { useCreateCashAdjustment } from '@/hooks/use-cash-adjustments';
import { ApiError } from '@/lib/api/client';
import { getErrorMessage } from '@/lib/api/error';
import { businessToday } from '@/lib/utils';

export type CashAdjustmentKind = 'OPENING_BALANCE' | 'ADJUSTMENT';

const schema = z.object({
  amount: z
    .string()
    .trim()
    .refine((v) => v !== '' && Number.isFinite(Number(v)) && Number(v) !== 0, 'Enter a non-zero amount')
    .refine((v) => /^[+-]?\d+(\.\d{1,2})?$/.test(v), 'Use at most 2 decimal places'),
  adjustmentDate: z
    .string()
    .min(1, 'Date is required')
    // Evaluated at validation time so a dialog left open past midnight still uses the right day.
    .refine((v) => v <= businessToday(), 'Date cannot be in the future'),
  reason: z.string().trim().min(5, 'Reason must be at least 5 characters'),
  evidenceReference: z.string().trim().min(3, 'Document reference must be at least 3 characters'),
  password: z.string().min(1, 'Your password is required'),
});

type FormValues = z.infer<typeof schema>;

function defaultValuesFor(kind: CashAdjustmentKind): FormValues {
  return {
    // Amounts are never prefilled; the admin types exactly what the evidence shows.
    amount: '',
    // An opening balance has to sit on/before the first cash entry, so don't guess a date for it.
    adjustmentDate: kind === 'ADJUSTMENT' ? businessToday() : '',
    reason: '',
    evidenceReference: '',
    password: '',
  };
}

const COPY = {
  OPENING_BALANCE: {
    title: 'Set opening balance',
    description: 'Enter your cash and bank balance when you started tracking.',
    info: [
      'You can have one opening balance.',
      'To fix a mistake, reverse the entry and add the correct balance.',
    ],
    amountHint: 'Use a negative amount for an overdraft.',
    dateHint: 'Use the date of your first cash entry or an earlier date.',
    reasonExample: 'Starting cash and bank balance',
    submit: 'Save opening balance',
    success: 'Opening balance recorded',
  },
  ADJUSTMENT: {
    title: 'Record cash adjustment',
    description: 'Record a difference in your cash or bank balance.',
    info: [
      'Use an adjustment for a difference that has no existing record.',
      'A cash count or bank statement can support the adjustment.',
    ],
    amountHint: 'Use + to add cash or − to subtract it.',
    dateHint: 'Use the date you found the difference.',
    reasonExample: 'Cash count difference',
    submit: 'Save adjustment',
    success: 'Cash adjustment recorded',
  },
} as const;

export function CashAdjustmentDialog({
  open,
  onOpenChange,
  kind,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: CashAdjustmentKind;
}) {
  const createAdjustment = useCreateCashAdjustment();
  const copy = COPY[kind];
  const titleRef = useRef<HTMLHeadingElement>(null);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValuesFor(kind),
  });

  useEffect(() => {
    if (open) form.reset(defaultValuesFor(kind));
  }, [open, kind, form]);

  const onSubmit = form.handleSubmit((values) => {
    form.clearErrors('root');
    createAdjustment.mutate(
      {
        type: kind,
        amount: Number(values.amount),
        adjustmentDate: values.adjustmentDate,
        reason: values.reason.trim(),
        evidenceReference: values.evidenceReference.trim(),
        password: values.password,
      },
      {
        onSuccess: () => {
          toast.success(copy.success);
          onOpenChange(false);
        },
        onError: (error) => {
          // A wrong password is a 403; keep the dialog open and flag the field itself.
          if (error instanceof ApiError && error.statusCode === 403) {
            form.setError('password', { message: error.message || 'Incorrect password' });
            form.setValue('password', '');
            return;
          }
          form.setError('root', { message: getErrorMessage(error) });
        },
      },
    );
  });

  const rootError = form.formState.errors.root?.message;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={copy.title}
        className="gap-4 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]"
        mobileFullScreen
        onOpenAutoFocus={(event) => {
          if (titleRef.current) {
            event.preventDefault();
            titleRef.current.focus();
          }
        }}
      >
        <DialogHeader>
          <div className="flex items-center gap-1">
            <DialogTitle ref={titleRef} tabIndex={-1} className="text-lg focus:outline-none">
              {copy.title}
            </DialogTitle>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-9 shrink-0 rounded-full text-muted-foreground sm:size-7"
                  aria-label={kind === 'OPENING_BALANCE' ? 'About opening balances' : 'About cash adjustments'}
                >
                  <Info className="size-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="max-w-[calc(100vw-2rem)]" collisionPadding={16}>
                <ul className="list-disc space-y-1.5 pl-4 text-sm text-muted-foreground">
                  {copy.info.map((point) => <li key={point}>{point}</li>)}
                </ul>
              </PopoverContent>
            </Popover>
          </div>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="amount"
                render={({ field }) => (
                  <FormItem className="min-w-0">
                    <FormLabel>Amount</FormLabel>
                    <FormControl>
                      <Input type="number" step="0.01" inputMode="decimal" className="tabular-nums max-sm:h-11" {...field} />
                    </FormControl>
                    <FormDescription>{copy.amountHint}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="adjustmentDate"
                render={({ field }) => (
                  <FormItem className="min-w-0">
                    <FormLabel>{kind === 'OPENING_BALANCE' ? 'Opening date' : 'Date'}</FormLabel>
                    <FormControl>
                      <Input type="date" max={businessToday()} className="max-sm:h-11" {...field} />
                    </FormControl>
                    <FormDescription>{copy.dateHint}</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Reason</FormLabel>
                  <FormControl>
                    <Input placeholder={copy.reasonExample} className="max-sm:h-11" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="evidenceReference"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Document reference</FormLabel>
                  <FormControl>
                    <Input placeholder="e.g. Bank statement, page 2" className="max-sm:h-11" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Your password</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="current-password" className="max-sm:h-11" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            {rootError && (
              <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {rootError}
              </p>
            )}
            <DialogFooter className="border-t border-border pt-4">
              <Button type="button" variant="outline" className="max-sm:h-11" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" className="max-sm:h-11" loading={createAdjustment.isPending}>
                {copy.submit}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
