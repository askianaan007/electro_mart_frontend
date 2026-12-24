'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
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
import { useAllInvestors, useCreateInvestor, useUpdateInvestor } from '@/hooks/use-investors';
import { getErrorMessage } from '@/lib/api/error';
import { cn } from '@/lib/utils';
import type { Investor } from '@/lib/api/types';

const schema = z.object({
  name: z.string().trim().min(1, 'Enter the investor name'),
  phone: z.string(),
  email: z.union([z.literal(''), z.string().email('Enter a valid email')]),
  profitSharePercentage: z
    .string()
    .refine((v) => v !== '' && Number(v) >= 0 && Number(v) <= 100, 'Enter a share from 0 to 100'),
});

type FormValues = z.infer<typeof schema>;

function defaultValuesFor(investor?: Investor): FormValues {
  return {
    name: investor?.name ?? '',
    phone: investor?.phone ?? '',
    email: investor?.email ?? '',
    profitSharePercentage: investor ? String(Number(investor.profitSharePercentage)) : '',
  };
}

/** Adds or edits a partner: contact details and their share of profit and expenses. */
export function InvestorFormDialog({
  open,
  onOpenChange,
  investor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  investor?: Investor;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={investor ? 'Edit investor' : 'Add investor'} className="max-w-lg" mobileFullScreen>
        {open && <InvestorForm key={investor?.id ?? 'new'} investor={investor} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function InvestorForm({ investor, onDone }: { investor?: Investor; onDone: () => void }) {
  const isEdit = !!investor;
  const createInvestor = useCreateInvestor();
  const updateInvestor = useUpdateInvestor(investor?.id ?? '');
  const pending = createInvestor.isPending || updateInvestor.isPending;
  const { data: investors } = useAllInvestors();

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: defaultValuesFor(investor) });
  const shareText = useWatch({ control: form.control, name: 'profitSharePercentage' });

  // Shares of everyone else; the server refuses a total over 100.
  const others = (investors?.data ?? [])
    .filter((i) => i.id !== investor?.id)
    .reduce((sum, i) => sum + Number(i.profitSharePercentage), 0);
  const free = Math.max(0, 100 - others);
  const share = Number(shareText) || 0;
  const total = others + share;
  const over = total > 100;

  const onSubmit = form.handleSubmit((values) => {
    if (others + Number(values.profitSharePercentage) > 100) {
      form.setError('profitSharePercentage', { message: `Only ${free}% is free` });
      return;
    }
    const payload = {
      name: values.name.trim(),
      phone: values.phone.trim() || undefined,
      email: values.email.trim() || undefined,
      profitSharePercentage: Number(values.profitSharePercentage),
    };
    const mutation = isEdit ? updateInvestor : createInvestor;
    mutation.mutate(payload, {
      onSuccess: () => {
        toast.success(isEdit ? 'Investor updated' : `${payload.name} added`);
        onDone();
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>{isEdit ? `Edit ${investor.name}` : 'Add an investor'}</DialogTitle>
        <DialogDescription>A partner in the business and their share of profit and expenses</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={onSubmit} className="space-y-4">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Name</FormLabel>
                <FormControl>
                  <Input autoComplete="off" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Phone, optional</FormLabel>
                  <FormControl>
                    <Input type="tel" inputMode="tel" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email, optional</FormLabel>
                  <FormControl>
                    <Input type="email" inputMode="email" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name="profitSharePercentage"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Profit share, percent</FormLabel>
                <div className="flex items-center gap-2">
                  <FormControl>
                    <Input inputMode="decimal" placeholder="0" className="w-28 font-semibold tabular-nums" {...field} />
                  </FormControl>
                  {free > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="rounded-full"
                      onClick={() => form.setValue('profitSharePercentage', String(free), { shouldValidate: true })}
                    >
                      Use the free {free}%
                    </Button>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <div className="bg-muted-foreground/40" style={{ width: `${Math.min(others, 100)}%` }} />
                    <div
                      className={over ? 'bg-destructive' : 'bg-primary'}
                      style={{ width: `${Math.max(0, Math.min(share, 100 - Math.min(others, 100)))}%` }}
                    />
                  </div>
                  <p className={cn('text-xs', over ? 'text-destructive' : 'text-muted-foreground')}>
                    {over
                      ? `That makes ${total}%, over 100. Only ${free}% is free`
                      : `Others hold ${others}%, this makes ${total}% of 100`}
                  </p>
                </div>
                <FormMessage />
              </FormItem>
            )}
          />

          <DialogFooter className="sticky bottom-0 -mx-5 -mb-5 border-t border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 max-sm:flex-col-reverse sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0">
            <Button type="button" variant="outline" onClick={onDone}>
              Cancel
            </Button>
            <Button type="submit" loading={pending} disabled={over}>
              {isEdit ? 'Save changes' : 'Add investor'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
