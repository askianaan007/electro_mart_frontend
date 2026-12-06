'use client';

import { useEffect } from 'react';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { toast } from 'sonner';
import { Plus, Trash2, Pencil } from 'lucide-react';
import { OrderDialogHeading, ORDER_FORM_CONTENT, ORDER_FORM_FOOTER } from '@/components/admin/order-dialog-heading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useProducts } from '@/hooks/use-products';
import { useUpdateOrderItems } from '@/hooks/use-orders';
import { getErrorMessage } from '@/lib/api/error';
import { formatCurrency } from '@/lib/utils';
import type { Order, Product } from '@/lib/api/types';

const lineItemSchema = z.object({
  productId: z.string().min(1, 'Select a product'),
  quantity: z.string().refine((v) => Number(v) >= 1, 'Min 1'),
});

const schema = z.object({
  items: z.array(lineItemSchema).min(1, 'Add at least one line item'),
});

type FormValues = z.infer<typeof schema>;

function unitPrice(products: Product[] | undefined, productId: string | undefined) {
  return Number(products?.find((p) => p.id === productId)?.wholesalePrice ?? 0);
}

export function EditOrderItemsDialog({
  open,
  onOpenChange,
  order,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Order;
}) {
  const { data: products } = useProducts({ limit: 100, status: 'ACTIVE' });
  const updateOrderItems = useUpdateOrderItems();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      items: order.items.map((item) => ({ productId: item.productId, quantity: String(item.quantity) })),
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({
        items: order.items.map((item) => ({ productId: item.productId, quantity: String(item.quantity) })),
      });
    }
  }, [open, order, form]);

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });
  const watchedItems = useWatch({ control: form.control, name: 'items' });

  const grandTotal = watchedItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * unitPrice(products?.data, item.productId),
    0,
  );

  const onSubmit = form.handleSubmit((values) => {
    updateOrderItems.mutate(
      {
        id: order.id,
        items: values.items.map((item) => ({ productId: item.productId, quantity: Number(item.quantity) })),
      },
      {
        onSuccess: () => {
          toast.success('Order items updated');
          onOpenChange(false);
        },
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Edit order items"
        mobileFullScreen
        className={`${ORDER_FORM_CONTENT} sm:max-w-2xl`}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <OrderDialogHeading icon={Pencil} tone="primary" title="Edit order items" description="Update quantities and products before approval. Totals use current prices." />
        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-semibold">Line items ({fields.length})</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => append({ productId: '', quantity: '1' })}
              >
                <Plus />
                Add Item
              </Button>
            </div>

            <div className="overflow-hidden rounded-lg border border-border">
              <Table className="table-fixed max-sm:block [&_td]:px-2">
                <TableHeader className="max-sm:hidden">
                  <TableRow>
                    <TableHead className="w-2/5">Product</TableHead>
                    <TableHead>Quantity</TableHead>
                    <TableHead className="text-right">Line Total</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody className="max-sm:block">
                  {fields.map((rowField, index) => (
                    <TableRow key={rowField.id} className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] max-sm:items-end max-sm:py-1">
                      <TableCell className="max-sm:col-span-3 max-sm:min-w-0 max-sm:pb-1">
                        <FormField
                          control={form.control}
                          name={`items.${index}.productId`}
                          render={({ field }) => (
                            <FormItem>
                              <Select value={field.value} onValueChange={field.onChange}>
                                <FormControl>
                                  <SelectTrigger aria-label={`Product for item ${index + 1}`} className="w-full">
                                    <SelectValue placeholder="Select product" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent searchable searchPlaceholder="Search products…">
                                  {products?.data.map((product) => (
                                    <SelectItem key={product.id} value={product.id}>
                                      {product.name} ({product.currentStock} in stock)
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </TableCell>
                      <TableCell>
                        <FormField
                          control={form.control}
                          name={`items.${index}.quantity`}
                          render={({ field }) => (
                            <FormItem>
                              <label className="block text-xs text-muted-foreground">
                                <span className="sm:sr-only">Quantity</span>
                                <FormControl>
                                  <Input type="number" min={1} className="mt-1 w-full sm:mt-0 sm:max-w-20" {...field} />
                                </FormControl>
                              </label>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </TableCell>
                      <TableCell className="min-w-0 whitespace-normal text-right font-medium tabular-nums [overflow-wrap:anywhere]">
                        <span className="block text-xs font-normal text-muted-foreground sm:hidden">Line total</span>
                        {formatCurrency(
                          (Number(watchedItems[index]?.quantity) || 0) *
                            unitPrice(products?.data, watchedItems[index]?.productId),
                        )}
                      </TableCell>
                      <TableCell>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="Remove line item"
                          className="size-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                          disabled={fields.length === 1}
                          onClick={() => remove(index)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div className="flex justify-end rounded-lg border border-primary/20 bg-primary/5 p-3">
              <div className="text-right">
                <p className="text-xs text-muted-foreground">Order total</p>
                <p className="text-lg font-semibold tabular-nums">{formatCurrency(grandTotal)}</p>
              </div>
            </div>

            <DialogFooter className={ORDER_FORM_FOOTER}>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={updateOrderItems.isPending}>
                Save changes
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
