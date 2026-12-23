'use client';

import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Minus, Package, Plus } from 'lucide-react';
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
import { useAdjustStock } from '@/hooks/use-inventory';
import { useProducts } from '@/hooks/use-products';
import { SerialScanInput, type SerialScanState } from '@/components/scan/serial-scan-input';
import { StockOutSerialsForProduct } from '@/components/scan/stock-out-serials-field';
import { getErrorMessage } from '@/lib/api/error';
import { cn } from '@/lib/utils';

const schema = z.object({
  productId: z.string().min(1, 'Select a product'),
  direction: z.enum(['IN', 'OUT']),
  quantity: z
    .string()
    .refine((v) => Number.isInteger(Number(v)) && Number(v) >= 1, 'Enter a whole number of at least 1'),
  reason: z.string().trim().min(1, 'Add a reason'),
});

type FormValues = z.infer<typeof schema>;

/** One tap reasons, so a phone user rarely has to type. */
const QUICK_REASONS: Record<'IN' | 'OUT', string[]> = {
  IN: ['New stock arrived', 'Stock count correction', 'Found in store'],
  OUT: ['Damaged', 'Stock count correction', 'Lost or missing'],
};

export function StockAdjustmentDialog({
  open,
  onOpenChange,
  defaultProductId,
  defaultDirection = 'IN',
  defaultSerials,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultProductId?: string;
  defaultDirection?: 'IN' | 'OUT';
  /** Pre-filled serials, e.g. writing off the unit open on the unit page. */
  defaultSerials?: string[];
}) {
  const { data: products } = useProducts({ limit: 100, status: 'ACTIVE' });
  const adjustStock = useAdjustStock();

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { productId: defaultProductId ?? '', direction: 'IN', quantity: '1', reason: '' },
  });

  const selectedProductId = form.watch('productId');
  const direction = form.watch('direction');
  const quantityStr = form.watch('quantity');
  const trackedProduct = products?.data.find((p) => p.id === selectedProductId);

  const [serials, setSerials] = useState<string[]>([]);
  const [scanState, setScanState] = useState<SerialScanState>({ ok: true, pending: false, problems: [] });

  useEffect(() => {
    if (open) {
      form.reset({
        productId: defaultProductId ?? '',
        direction: defaultDirection,
        quantity: String(defaultSerials?.length || 1),
        reason: '',
      });
    }
  }, [open, defaultProductId, defaultDirection, defaultSerials, form]);

  // Serials belong to one product and one direction; start over when either changes
  // (the pre-filled ones apply to the defaults they came with).
  useEffect(() => {
    setSerials(
      defaultSerials && selectedProductId === defaultProductId && direction === defaultDirection ? defaultSerials : [],
    );
  }, [selectedProductId, direction, defaultSerials, defaultProductId, defaultDirection]);

  const onSubmit = form.handleSubmit((values) => {
    const stockNow = trackedProduct?.currentStock ?? 0;
    if (values.direction === 'OUT' && Number(values.quantity) > stockNow) {
      form.setError('quantity', { message: `Only ${stockNow} ${stockNow === 1 ? 'unit' : 'units'} in stock` });
      return;
    }
    if (trackedProduct?.trackSerials && serials.length > 0 && (!scanState.ok || scanState.pending)) {
      form.setError('quantity', { message: 'Fix the serials marked in red first' });
      return;
    }
    adjustStock.mutate(
      {
        productId: values.productId,
        direction: values.direction,
        quantity: Number(values.quantity),
        reason: values.reason,
        ...(trackedProduct?.trackSerials && serials.length > 0 && { serials }),
      },
      {
        onSuccess: () => {
          toast.success('Stock updated');
          onOpenChange(false);
        },
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  });

  const selectedProduct = products?.data.find((p) => p.id === selectedProductId);
  const qtyNumber = Number.isInteger(Number(quantityStr)) && Number(quantityStr) >= 1 ? Number(quantityStr) : 0;
  const showSerials = !!selectedProduct?.trackSerials;
  const currentStock = selectedProduct?.currentStock ?? 0;
  const projectedStock = direction === 'IN' ? currentStock + qtyNumber : Math.max(0, currentStock - qtyNumber);

  const isIn = direction === 'IN';
  const unitWord = (n: number) => (n === 1 ? 'unit' : 'units');
  const tooMany = !isIn && !!selectedProduct && qtyNumber > currentStock;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Adjust stock"
        mobileFullScreen
        className="gap-0 p-0 max-sm:flex max-sm:flex-col sm:max-w-md sm:p-0"
      >
        <DialogHeader className="border-b border-border px-5 pb-4 pt-5 max-sm:pt-[max(1.25rem,env(safe-area-inset-top))]">
          <DialogTitle>Adjust stock</DialogTitle>
          <DialogDescription>Add or remove units by hand</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={onSubmit} className="flex min-h-0 flex-col max-sm:flex-1">
            <div className="flex-1 space-y-5 px-5 py-5">
              <FormField
                control={form.control}
                name="productId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Product</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange} disabled={!!defaultProductId}>
                      <FormControl>
                        <SelectTrigger className="h-11 w-full">
                          <SelectValue placeholder="Choose a product" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent className="max-h-72" searchable searchPlaceholder="Search products">
                        {products?.data.map((product) => (
                          <SelectItem
                            key={product.id}
                            value={product.id}
                            textValue={`${product.name} ${product.productCode}`}
                          >
                            <span className="flex min-w-0 flex-col">
                              <span className="truncate font-medium text-foreground">{product.name}</span>
                              <span className="text-xs tabular-nums text-muted-foreground">
                                Code {product.productCode} · {product.currentStock} {unitWord(product.currentStock)}
                              </span>
                            </span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {selectedProduct && (
                <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-3">
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Package className="size-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{selectedProduct.name}</p>
                    <div className="mt-0.5 flex items-center gap-1.5 text-sm tabular-nums">
                      <span className="text-muted-foreground">
                        Now {currentStock} {unitWord(currentStock)}
                      </span>
                      <ArrowRight className="size-3.5 text-muted-foreground" aria-label="becomes" />
                      <span
                        className={cn(
                          'font-semibold',
                          tooMany
                            ? 'text-destructive'
                            : isIn
                              ? 'text-success'
                              : 'text-warning-foreground dark:text-warning',
                        )}
                      >
                        {tooMany ? 'Not enough' : `${projectedStock} ${unitWord(projectedStock)}`}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              <FormField
                control={form.control}
                name="direction"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>What happened</FormLabel>
                    <div className="grid grid-cols-2 gap-2">
                      {(['IN', 'OUT'] as const).map((value) => {
                        const active = field.value === value;
                        const Icon = value === 'IN' ? ArrowDownLeft : ArrowUpRight;
                        return (
                          <button
                            key={value}
                            type="button"
                            onClick={() => field.onChange(value)}
                            aria-pressed={active}
                            className={cn(
                              'flex h-12 items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-colors',
                              active
                                ? value === 'IN'
                                  ? 'border-success bg-success/10 text-success'
                                  : 'border-destructive bg-destructive/10 text-destructive'
                                : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
                            )}
                          >
                            <Icon className="size-4" />
                            {value === 'IN' ? 'Add stock' : 'Remove stock'}
                          </button>
                        );
                      })}
                    </div>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>How many units</FormLabel>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-11 shrink-0 rounded-full"
                        aria-label="One less"
                        disabled={qtyNumber <= 1}
                        onClick={() => field.onChange(String(Math.max(1, qtyNumber - 1)))}
                      >
                        <Minus />
                      </Button>
                      <FormControl>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min={1}
                          {...field}
                          className="h-11 text-center text-lg font-semibold tabular-nums"
                        />
                      </FormControl>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-11 shrink-0 rounded-full"
                        aria-label="One more"
                        onClick={() => field.onChange(String(qtyNumber + 1))}
                      >
                        <Plus />
                      </Button>
                    </div>
                    {tooMany && (
                      <p className="text-xs font-medium text-destructive">
                        Only {currentStock} {unitWord(currentStock)} in stock
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              {showSerials &&
                qtyNumber > 0 &&
                (direction === 'OUT' ? (
                  <StockOutSerialsForProduct
                    productId={selectedProductId}
                    context="WRITE_OFF"
                    quantity={qtyNumber}
                    value={serials}
                    onChange={setSerials}
                    onStateChange={setScanState}
                    label="Serials taken out"
                  />
                ) : (
                  <div className="space-y-2 rounded-xl border border-border bg-card p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-1">
                      <p className="text-xs font-semibold text-foreground">Serials of the new units</p>
                      <p className="text-[11px] text-muted-foreground">Optional, add later if you like</p>
                    </div>
                    <SerialScanInput
                      productId={selectedProductId}
                      context="RECEIVE"
                      value={serials}
                      onChange={setSerials}
                      max={qtyNumber}
                      onStateChange={setScanState}
                    />
                  </div>
                ))}

              <FormField
                control={form.control}
                name="reason"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Reason</FormLabel>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_REASONS[direction].map((reason) => (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => form.setValue('reason', reason, { shouldValidate: true })}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                            field.value === reason
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
                          )}
                        >
                          {reason}
                        </button>
                      ))}
                    </div>
                    <FormControl>
                      <Input placeholder="Or type why the stock changed" {...field} className="h-11" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter className="mt-0 border-t border-border bg-card px-5 py-3 max-sm:sticky max-sm:bottom-0 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)] max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Button type="button" variant="outline" className="max-sm:h-11" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" className="max-sm:h-11" loading={adjustStock.isPending} disabled={tooMany}>
                {qtyNumber > 0 ? `${isIn ? 'Add' : 'Remove'} ${qtyNumber} ${unitWord(qtyNumber)}` : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
