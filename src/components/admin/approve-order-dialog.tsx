'use client';

import { useEffect } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { CheckCircle2 } from 'lucide-react';
import { OrderDialogHeading, ORDER_FORM_CONTENT, ORDER_FORM_FOOTER } from '@/components/admin/order-dialog-heading';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useApproveOrder } from '@/hooks/use-orders';
import { getErrorMessage } from '@/lib/api/error';
import { formatCurrency } from '@/lib/utils';

const schema = z
  .object({
    discountType: z.enum(['PERCENTAGE', 'FIXED']),
    discountValue: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.discountValue.trim() === '') return;
    const num = Number(data.discountValue);
    if (Number.isNaN(num) || num < 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['discountValue'], message: 'Enter a valid amount' });
      return;
    }
    if (data.discountType === 'PERCENTAGE' && num > 100) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['discountValue'], message: 'Percentage cannot exceed 100' });
    }
  });

type FormValues = z.infer<typeof schema>;

export function ApproveOrderDialog({
  open,
  onOpenChange,
  orderId,
  subtotal,
  onApproved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string;
  subtotal: string;
  onApproved?: () => void;
}) {
  const approveOrder = useApproveOrder();
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { discountType: 'PERCENTAGE', discountValue: '' },
  });

  useEffect(() => {
    if (open) form.reset({ discountType: 'PERCENTAGE', discountValue: '' });
  }, [open, form]);

  const [discountType, discountInput] = useWatch({ control: form.control, name: ['discountType', 'discountValue'] });
  const discountValue = Number(discountInput) || 0;
  const subtotalNum = Number(subtotal);
  const discountAmount = discountType === 'PERCENTAGE' ? (subtotalNum * discountValue) / 100 : discountValue;
  const finalTotal = Math.max(subtotalNum - discountAmount, 0);

  const onSubmit = form.handleSubmit((values) => {
    const value = values.discountValue.trim() === '' ? 0 : Number(values.discountValue);

    if (values.discountType === 'FIXED' && value > subtotalNum) {
      form.setError('discountValue', { message: 'Cannot exceed the order subtotal' });
      return;
    }

    approveOrder.mutate(
      {
        id: orderId,
        discountPercentage: values.discountType === 'PERCENTAGE' ? value : undefined,
        discountAmount: values.discountType === 'FIXED' ? value : undefined,
      },
      {
        onSuccess: () => {
          toast.success(value > 0 ? 'Order approved with discount' : 'Order approved; invoice generated');
          form.reset();
          onOpenChange(false);
          onApproved?.();
        },
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Approve order"
        mobileFullScreen
        className={ORDER_FORM_CONTENT}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <OrderDialogHeading icon={CheckCircle2} tone="success" title="Approve this order" description="Review the final total before creating the invoice." />
        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="discountType"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Discount type</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="PERCENTAGE">Percentage</SelectItem>
                        <SelectItem value="FIXED">Fixed amount</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="discountValue"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{discountType === 'PERCENTAGE' ? 'Discount %' : 'Discount amount'}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        max={discountType === 'PERCENTAGE' ? 100 : undefined}
                        step="0.01"
                        placeholder="0"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <p className="text-xs text-muted-foreground">Leave the amount blank for no discount.</p>

            <dl className="space-y-1.5 rounded-lg border border-border bg-success/5 p-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums">{formatCurrency(subtotalNum)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Discount</dt>
                <dd className="tabular-nums">−{formatCurrency(discountAmount)}</dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2 font-semibold text-success">
                <dt>Final total</dt>
                <dd className="tabular-nums">{formatCurrency(finalTotal)}</dd>
              </div>
            </dl>

            <DialogFooter className={ORDER_FORM_FOOTER}>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="success" loading={approveOrder.isPending}>
                Approve order
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
