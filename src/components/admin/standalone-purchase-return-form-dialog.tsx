'use client';

import { useEffect, useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { Info, Minus, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAllSuppliers } from '@/hooks/use-suppliers';
import { useProducts } from '@/hooks/use-products';
import { useCreatePurchaseReturn, useUpdatePurchaseReturn } from '@/hooks/use-purchase-returns';
import { StockOutSerialsForProduct } from '@/components/scan/stock-out-serials-field';
import type { SerialScanState } from '@/components/scan/serial-scan-input';
import { getErrorMessage } from '@/lib/api/error';
import type { PurchaseReturn } from '@/lib/api/types';
import { cn, formatCurrency } from '@/lib/utils';

const REASONS = ['Damaged', 'Faulty on arrival', 'Wrong model', 'Not working'];

const schema = z.object({
  supplierId: z.string().min(1, 'Select a supplier'),
  productId: z.string().min(1, 'Select a product'),
  quantity: z.string().refine((v) => Number(v) >= 1, 'Min 1'),
  unitCost: z.string().refine((v) => !Number.isNaN(Number(v)) && Number(v) >= 0, 'Invalid cost'),
  reason: z.string().min(1, 'Reason is required'),
  returnDate: z.string().min(1, 'Date is required'),
});

type FormValues = z.infer<typeof schema>;

function defaultValues(supplierId?: string, editingReturn?: PurchaseReturn | null): FormValues {
  const firstItem = editingReturn?.items[0];
  return {
    supplierId: editingReturn?.supplierId ?? supplierId ?? '',
    productId: firstItem?.productId ?? '',
    quantity: firstItem ? String(firstItem.quantity) : '1',
    unitCost: firstItem ? String(firstItem.unitCost) : '0',
    reason: editingReturn?.reason ?? '',
    returnDate: editingReturn ? editingReturn.returnDate.slice(0, 10) : new Date().toISOString().slice(0, 10),
  };
}

/**
 * Records a purchase return that isn't tied to a specific purchase invoice,
 * e.g. a damaged unit found in stock. Reduces stock and the supplier's
 * outstanding credit balance directly, without needing to pick a bill.
 */
export function StandalonePurchaseReturnFormDialog({
  open,
  onOpenChange,
  supplierId,
  editingReturn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  supplierId?: string;
  editingReturn?: PurchaseReturn | null;
}) {
  const isEdit = !!editingReturn;
  const { data: suppliers } = useAllSuppliers();
  const { data: products } = useProducts({ limit: 100, status: 'ACTIVE' });
  const createPurchaseReturn = useCreatePurchaseReturn();
  const updatePurchaseReturn = useUpdatePurchaseReturn();
  const pending = createPurchaseReturn.isPending || updatePurchaseReturn.isPending;

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaultValues(supplierId, editingReturn),
  });

  const [serials, setSerials] = useState<string[]>([]);
  const [scanState, setScanState] = useState<SerialScanState>({ ok: true, pending: false, problems: [] });
  const editingSerials = useMemo(() => (editingReturn?.units ?? []).map((u) => u.serialNumber), [editingReturn]);
  const productId = useWatch({ control: form.control, name: 'productId' });
  const quantity = Number(useWatch({ control: form.control, name: 'quantity' })) || 0;
  const selectedProduct = products?.data.find((p) => p.id === productId);
  const unitCost = Number(useWatch({ control: form.control, name: 'unitCost' })) || 0;
  const pickedSupplier = useWatch({ control: form.control, name: 'supplierId' });
  const supplierName = suppliers?.data.find((s) => s.id === pickedSupplier)?.name;
  const credit = Math.round(quantity * unitCost * 100) / 100;
  const showSerials = !!productId && (!!selectedProduct?.trackSerials || editingSerials.length > 0);
  // Fresh serials each time the dialog opens (adjusted during render, not in an effect).
  const session = open ? (editingReturn?.id ?? 'new') : null;
  const [serialSession, setSerialSession] = useState<string | null>(null);
  if (session !== serialSession) {
    setSerialSession(session);
    if (session) setSerials(editingSerials);
  }

  useEffect(() => {
    if (open) {
      form.reset(defaultValues(supplierId, editingReturn));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, supplierId, editingReturn?.id]);

  function handleProductSelect(productId: string) {
    form.setValue('productId', productId);
    setSerials([]);
    const product = products?.data.find((p) => p.id === productId);
    if (product) {
      form.setValue('unitCost', String(product.costPrice ?? 0));
    }
  }

  const onSubmit = form.handleSubmit((values) => {
    if (showSerials && (!scanState.ok || scanState.pending)) {
      form.setError('quantity', { message: 'Fix the serials marked in red first' });
      return;
    }
    const items = [
      {
        productId: values.productId,
        quantity: Number(values.quantity),
        unitCost: Number(values.unitCost),
        ...(showSerials && serials.length > 0 && { serials }),
      },
    ];

    if (isEdit && editingReturn) {
      updatePurchaseReturn.mutate(
        { id: editingReturn.id, reason: values.reason, returnDate: values.returnDate, items },
        {
          onSuccess: () => {
            toast.success('Return updated');
            onOpenChange(false);
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        },
      );
    } else {
      createPurchaseReturn.mutate(
        { supplierId: values.supplierId, reason: values.reason, returnDate: values.returnDate, items },
        {
          onSuccess: () => {
            toast.success('Return recorded, stock and supplier balance updated');
            onOpenChange(false);
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        },
      );
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={isEdit ? 'Edit return' : 'Return to supplier'} className="max-w-xl" mobileFullScreen>
        <DialogHeader>
          <DialogTitle>{isEdit ? `Edit return ${editingReturn.returnNumber}` : 'Return to supplier'}</DialogTitle>
          <DialogDescription>
            Send back damaged or faulty stock. It leaves stock and the supplier owes you
          </DialogDescription>
        </DialogHeader>
        {!isEdit && (
          <p className="flex gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Goods from one bill, or calling an order off? Open that purchase and return from there, so the bill keeps
              track
            </span>
          </p>
        )}
        <Form {...form}>
          <form onSubmit={onSubmit} className="space-y-4">
            <FormField
              control={form.control}
              name="supplierId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Supplier</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange} disabled={!!supplierId || isEdit}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select supplier" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent searchable searchPlaceholder="Search suppliers…">
                      {suppliers?.data.map((supplier) => (
                        <SelectItem key={supplier.id} value={supplier.id}>
                          {supplier.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="productId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Product</FormLabel>
                  <Select value={field.value} onValueChange={handleProductSelect}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select product" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent searchable searchPlaceholder="Search products…">
                      {products?.data.map((product) => (
                        <SelectItem key={product.id} value={product.id}>
                          {product.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {selectedProduct && (
                    <p className="text-xs text-muted-foreground">
                      {selectedProduct.currentStock} in stock · cost {formatCurrency(selectedProduct.costPrice ?? 0)}
                      {selectedProduct.trackSerials && ' · scan each serial below'}
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quantity</FormLabel>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9 shrink-0"
                        aria-label="One less"
                        disabled={Number(field.value) <= 1}
                        onClick={() => field.onChange(String(Math.max(1, Number(field.value) - 1)))}
                      >
                        <Minus />
                      </Button>
                      <FormControl>
                        <Input
                          type="number"
                          min={1}
                          inputMode="numeric"
                          className="text-center tabular-nums"
                          {...field}
                        />
                      </FormControl>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9 shrink-0"
                        aria-label="One more"
                        onClick={() => field.onChange(String(Number(field.value || 0) + 1))}
                      >
                        <Plus />
                      </Button>
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="unitCost"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Unit cost</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        className="tabular-nums"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="returnDate"
                render={({ field }) => (
                  <FormItem className="col-span-2 sm:col-span-1">
                    <FormLabel>Return date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {showSerials && (
              <StockOutSerialsForProduct
                productId={productId}
                context="PURCHASE_RETURN"
                quantity={quantity}
                value={serials}
                onChange={setSerials}
                onStateChange={setScanState}
                editingSerials={editingSerials.length ? editingSerials : undefined}
                label="Serials going back to the supplier"
              />
            )}

            <FormField
              control={form.control}
              name="reason"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Reason</FormLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {REASONS.map((reason) => (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => field.onChange(reason)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                          field.value === reason
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-card text-muted-foreground hover:text-foreground',
                        )}
                      >
                        {reason}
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

            {credit > 0 && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5">
                <span className="min-w-0 text-sm text-muted-foreground">
                  {quantity} {quantity === 1 ? 'unit' : 'units'} back
                  {supplierName ? `, ${supplierName} owes you` : ', the supplier owes you'}
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-foreground">{formatCurrency(credit)}</span>
              </div>
            )}

            {/* Stays in reach above the keyboard on phones. */}
            <DialogFooter className="sticky bottom-0 -mx-5 -mb-5 border-t border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 max-sm:flex-col-reverse sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={pending}>
                {isEdit ? 'Save changes' : 'Record return'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
