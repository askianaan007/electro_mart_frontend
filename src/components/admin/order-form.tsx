'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useFieldArray, useForm, useWatch, type Control } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  AlertCircle,
  Barcode,
  Calendar,
  ChevronDown,
  Minus,
  PackagePlus,
  Plus,
  Store,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent } from '@/components/ui/card';
import { PageHeader } from '@/components/page-header';
import { SearchPicker } from '@/components/search-picker';
import { ProductPickerRow, productForCode, productSearchText } from '@/components/admin/product-line-parts';
import { ProductQuickAdd, Thumb } from '@/components/admin/product-quick-add';
import { CameraScanDialog } from '@/components/scan/camera-scan-dialog';
import { useAllCustomer } from '@/hooks/use-dealers';
import { useAllProducts } from '@/hooks/use-products';
import { useCreateOrder, useUpdateOrder } from '@/hooks/use-orders';
import { useAssignOrderUnits, useOrderUnits, useScanCode } from '@/hooks/use-product-units';
import { useDealerWallet } from '@/hooks/use-dealer-wallet';
import { useBarcodeScanner } from '@/hooks/use-barcode-scanner';
import { getErrorMessage } from '@/lib/api/error';
import { cleanSerial, newIdempotencyKey, scanBeep, serialKey, UNIT_STATUS_LABEL } from '@/lib/serial';
import { cn, formatCurrency } from '@/lib/utils';
import type { Dealer, Order, Product } from '@/lib/api/types';

const lineItemSchema = z.object({
  productId: z.string().min(1, 'Select a product'),
  quantity: z.string().refine((v) => Number.isInteger(Number(v)) && Number(v) >= 1, 'Min 1'),
  discountType: z.enum(['PERCENTAGE', 'FIXED']),
  discountValue: z.string(),
  /** Serials scanned for this line (new orders only). */
  serials: z.array(z.string()),
});

const schema = z
  .object({
    dealerId: z.string().min(1, 'Select a customer'),
    recordAsCompleted: z.boolean(),
    saleDate: z.string(),
    items: z.array(lineItemSchema).min(1, 'Add at least one product'),
    discountMode: z.enum(['ORDER', 'PRODUCT']),
    discountType: z.enum(['PERCENTAGE', 'FIXED']),
    discountValue: z.string(),
  })
  .superRefine((data, ctx) => {
    if (data.recordAsCompleted && data.saleDate > new Date().toISOString().slice(0, 10)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['saleDate'], message: 'Sale date cannot be in the future' });
    }

    if (data.discountMode === 'ORDER') {
      if (data.discountValue.trim() === '') return;
      const num = Number(data.discountValue);
      if (Number.isNaN(num) || num < 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['discountValue'], message: 'Enter a valid amount' });
        return;
      }
      if (data.discountType === 'PERCENTAGE' && num > 100) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['discountValue'], message: 'Percentage cannot exceed 100' });
      }
      return;
    }

    data.items.forEach((item, index) => {
      if (item.discountValue.trim() === '') return;
      const num = Number(item.discountValue);
      if (Number.isNaN(num) || num < 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'discountValue'],
          message: 'Enter a valid amount',
        });
        return;
      }
      if (item.discountType === 'PERCENTAGE' && num > 100) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['items', index, 'discountValue'],
          message: 'Max 100%',
        });
      }
    });
  });

type FormValues = z.infer<typeof schema>;
type DiscountChoice = 'NONE' | 'ORDER' | 'PRODUCT';

const emptyLine = (productId: string): FormValues['items'][number] => ({
  productId,
  quantity: '1',
  discountType: 'PERCENTAGE',
  discountValue: '',
  serials: [],
});

function unitPrice(products: Product[] | undefined, productId: string | undefined) {
  return Number(products?.find((p) => p.id === productId)?.wholesalePrice ?? 0);
}

function lineDiscountAmount(lineTotal: number, discountType: 'PERCENTAGE' | 'FIXED', discountValue: string) {
  const value = Number(discountValue) || 0;
  if (value <= 0) return 0;
  return discountType === 'PERCENTAGE' ? (lineTotal * value) / 100 : Math.min(value, lineTotal);
}

function detectDiscountMode(order: Order): 'ORDER' | 'PRODUCT' {
  const totalDiscount = Number(order.discount);
  if (totalDiscount <= 0) return 'ORDER';

  const subtotal = order.items.reduce((sum, item) => sum + Number(item.lineTotal), 0);
  if (subtotal <= 0) return 'ORDER';

  const ratio = totalDiscount / subtotal;
  const isProportional = order.items.every((item) => {
    const lineTotal = Number(item.lineTotal);
    const expected = Math.round(lineTotal * ratio * 100) / 100;
    return Math.abs(Number(item.allocatedDiscount) - expected) <= 0.02;
  });
  return isProportional ? 'ORDER' : 'PRODUCT';
}

function defaultValuesFor(order?: Order): FormValues {
  if (!order) {
    return {
      dealerId: '',
      recordAsCompleted: false,
      saleDate: new Date().toISOString().slice(0, 10),
      items: [],
      discountMode: 'ORDER',
      discountType: 'PERCENTAGE',
      discountValue: '',
    };
  }

  const discountMode = detectDiscountMode(order);
  return {
    dealerId: order.dealerId,
    recordAsCompleted: order.status === 'COMPLETED',
    saleDate: (order.completedAt ?? order.approvedAt ?? order.createdAt).slice(0, 10),
    items: order.items.map((item) => ({
      productId: item.productId,
      quantity: String(item.quantity),
      discountType: 'FIXED',
      discountValue:
        discountMode === 'PRODUCT' && Number(item.allocatedDiscount) > 0 ? String(item.allocatedDiscount) : '',
      serials: [],
    })),
    discountMode,
    discountType: 'FIXED',
    discountValue: discountMode === 'ORDER' && Number(order.discount) > 0 ? String(order.discount) : '',
  };
}

function dealerSearchText(dealer: Dealer) {
  return [dealer.businessName, dealer.ownerName, dealer.phone, dealer.district].filter(Boolean).join(' ');
}

function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string }[];
}) {
  return (
    <div className="inline-flex w-full rounded-md border border-border bg-muted/40 p-0.5 sm:w-auto">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'flex-1 rounded px-3 py-1.5 text-[13px] font-medium transition-colors sm:flex-none',
            value === option.value
              ? 'bg-card text-foreground shadow-xs'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function SummaryRow({ label, tone, children }: { label: string; tone?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('min-w-0 truncate text-right font-medium tabular-nums text-foreground', tone)}>{children}</dd>
    </div>
  );
}

function LineTotal({
  control,
  index,
  products,
  perItemDiscount,
}: {
  control: Control<FormValues>;
  index: number;
  products: Product[] | undefined;
  perItemDiscount: boolean;
}) {
  const productId = useWatch({ control, name: `items.${index}.productId` });
  const quantity = useWatch({ control, name: `items.${index}.quantity` });
  const discountType = useWatch({ control, name: `items.${index}.discountType` });
  const discountValue = useWatch({ control, name: `items.${index}.discountValue` });
  const gross = (Number(quantity) || 0) * unitPrice(products, productId);
  const discount = perItemDiscount ? lineDiscountAmount(gross, discountType, discountValue) : 0;

  if (discount <= 0) {
    return <span className="font-semibold tabular-nums text-foreground">{formatCurrency(gross)}</span>;
  }
  return (
    <span className="flex flex-col items-end tabular-nums leading-tight">
      <span className="text-xs text-muted-foreground line-through">{formatCurrency(gross)}</span>
      <span className="font-semibold text-success">{formatCurrency(Math.max(gross - discount, 0))}</span>
    </span>
  );
}

export function OrderForm({ order }: { order?: Order }) {
  const isEdit = !!order;
  const router = useRouter();
  const { data: dealers, isLoading: dealersLoading } = useAllCustomer();
  const { data: products, isLoading: productsLoading } = useAllProducts({ status: 'ACTIVE' });
  const productList = products?.data ?? [];
  const createOrder = useCreateOrder();
  const updateOrder = useUpdateOrder(order?.id ?? '');
  const scanCode = useScanCode();
  // Edits: serials already on the order, and the call that adds new ones after saving.
  const orderUnits = useOrderUnits(order?.id);
  const assignUnits = useAssignOrderUnits(order?.id ?? '');
  // Serials already on the order that this edit takes off; saved with the order.
  const [dropped, setDropped] = useState<string[]>([]);
  const savedFor = (productId: string) =>
    orderUnits.data?.find((l) => l.productId === productId)?.assigned.map((u) => u.serialNumber) ?? [];
  /** Serials already on the line that stay after this edit. */
  const assignedFor = (productId: string) => savedFor(productId).filter((s) => !dropped.includes(s));
  const pending = createOrder.isPending || updateOrder.isPending || assignUnits.isPending;

  const defaults = defaultValuesFor(order);
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });

  const [discountChoice, setDiscountChoice] = useState<DiscountChoice>(
    defaults.discountMode === 'PRODUCT' ? 'PRODUCT' : defaults.discountValue ? 'ORDER' : 'NONE',
  );
  // Open when it holds something already set (a discount, or the sale date of a completed order).
  const [moreOpen, setMoreOpen] = useState(discountChoice !== 'NONE' || (isEdit && defaults.recordAsCompleted));
  const [cameraOpen, setCameraOpen] = useState(false);
  const [flashId, setFlashId] = useState<string | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { fields, append, remove } = useFieldArray({ control: form.control, name: 'items' });
  const watchedItems = useWatch({ control: form.control, name: 'items' });
  const discountType = useWatch({ control: form.control, name: 'discountType' });
  const discountValue = Number(useWatch({ control: form.control, name: 'discountValue' })) || 0;
  const recordAsCompleted = useWatch({ control: form.control, name: 'recordAsCompleted' });
  const saleDate = useWatch({ control: form.control, name: 'saleDate' });
  const dealerId = useWatch({ control: form.control, name: 'dealerId' });
  // New orders only: credit left over from earlier overpayments or returns.
  const { data: wallet } = useDealerWallet(isEdit ? undefined : dealerId || undefined);
  const [useWallet, setUseWallet] = useState(false);
  const perItemDiscount = discountChoice === 'PRODUCT';
  const customer = dealers?.data.find((dealer) => dealer.id === dealerId);

  const subtotal = watchedItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * unitPrice(productList, item.productId),
    0,
  );
  const productDiscountTotal = watchedItems.reduce((sum, item) => {
    const gross = (Number(item.quantity) || 0) * unitPrice(productList, item.productId);
    return sum + lineDiscountAmount(gross, item.discountType, item.discountValue);
  }, 0);
  const discountAmountTotal =
    discountChoice === 'PRODUCT'
      ? productDiscountTotal
      : discountChoice === 'ORDER'
        ? discountType === 'PERCENTAGE'
          ? (subtotal * discountValue) / 100
          : Math.min(discountValue, subtotal)
        : 0;
  const grandTotal = Math.max(subtotal - discountAmountTotal, 0);
  const unitCount = watchedItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const walletAvailable = wallet?.available ?? 0;
  const walletCredit = useWallet ? Math.min(walletAvailable, grandTotal) : 0;
  const toPay = grandTotal - walletCredit;
  const assignedSerials = (orderUnits.data ?? [])
    .flatMap((l) => l.assigned.map((u) => u.serialNumber))
    .filter((s) => !dropped.includes(s));
  // Everything this order holds: serials picked here plus, on edits, the ones already assigned.
  const allSerials = [...watchedItems.flatMap((item) => item.serials ?? []), ...assignedSerials];

  function chooseDiscount(choice: DiscountChoice) {
    setDiscountChoice(choice);
    form.setValue('discountMode', choice === 'PRODUCT' ? 'PRODUCT' : 'ORDER');
    if (choice !== 'PRODUCT') {
      form.getValues('items').forEach((_, index) => form.setValue(`items.${index}.discountValue`, ''));
    }
    if (choice !== 'ORDER') form.setValue('discountValue', '');
  }

  function flash(productId: string) {
    setFlashId(productId);
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashId(null), 1400);
    requestAnimationFrame(() =>
      document.getElementById(`line-${productId}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    );
  }

  /** Adds one unit of a product (merging into its line), optionally with the scanned serial. */
  function addProduct(product: Product, serial?: string) {
    const items = form.getValues('items');
    const index = items.findIndex((item) => item.productId === product.id);
    let quantity = 1;
    if (index >= 0) {
      const line = items[index];
      const serials = serial ? [...line.serials, serial] : line.serials;
      // A serial for a unit already counted fills that unit; otherwise it's one more.
      quantity = serial
        ? Math.max(Number(line.quantity) || 0, serials.length + assignedFor(product.id).length)
        : (Number(line.quantity) || 0) + 1;
      form.setValue(`items.${index}.quantity`, String(quantity), { shouldValidate: true });
      form.setValue(`items.${index}.serials`, serials);
    } else {
      append({ ...emptyLine(product.id), serials: serial ? [serial] : [] }, { shouldFocus: false });
    }
    form.clearErrors('items');
    if (quantity > product.currentStock) {
      toast.warning(`Only ${product.currentStock} of ${product.name} in stock`);
    }
    flash(product.id);
  }

  /** Swaps the product on a line; merges into the line that already has it. */
  function changeProduct(index: number, productId: string) {
    const items = form.getValues('items');
    if (items[index].productId === productId) return;
    const existing = items.findIndex((item, i) => i !== index && item.productId === productId);
    if (existing >= 0) {
      const merged = (Number(items[existing].quantity) || 0) + (Number(items[index].quantity) || 0);
      form.setValue(`items.${existing}.quantity`, String(merged), { shouldValidate: true });
      remove(index);
      toast.info('Added to the line that already has this product');
    } else {
      form.setValue(`items.${index}.productId`, productId, { shouldValidate: true });
      // Scanned serials belong to the old product.
      form.setValue(`items.${index}.serials`, []);
    }
    flash(productId);
  }

  function setQuantity(index: number, next: number) {
    const line = form.getValues(`items.${index}`);
    const min = Math.max(1, line.serials.length);
    if (next < min) {
      if (line.serials.length >= 1 && next >= 1) toast.info('Remove a serial first to lower the quantity');
      return;
    }
    form.setValue(`items.${index}.quantity`, String(next), { shouldValidate: true });
  }

  function removeSerial(index: number, serial: string) {
    const line = form.getValues(`items.${index}`);
    form.setValue(
      `items.${index}.serials`,
      line.serials.filter((s) => s !== serial),
    );
  }

  async function handleCode(raw: string) {
    const code = cleanSerial(raw);
    if (!code) return;

    const byCode = productForCode(productList, code);
    if (byCode) {
      scanBeep(true);
      addProduct(byCode);
      return;
    }
    const taken = [...form.getValues('items').flatMap((item) => item.serials), ...assignedSerials];
    if (taken.some((s) => serialKey(s) === serialKey(code))) {
      scanBeep(false);
      toast.error(`Serial ${code} is already in this order`);
      return;
    }

    try {
      const result = await scanCode.mutateAsync(code);
      if (result.kind === 'PRODUCT') {
        const product = result.product && productList.find((p) => p.id === result.product!.id);
        if (!product) throw new Error(`${result.product?.name ?? code} is not an active product`);
        scanBeep(true);
        addProduct(product);
        return;
      }
      if (result.kind === 'NONE') throw new Error(`No product or serial matches ${code}`);

      const available = result.units.filter((u) => u.status === 'IN_STOCK' && u.condition === 'GOOD');
      if (available.length !== 1) {
        const unit = result.units[0];
        if (result.units.length > 1 && available.length > 1) {
          throw new Error(`${code} is a serial on several products. Pick the right one from the list`);
        }
        throw new Error(
          unit.condition === 'DEFECTIVE'
            ? `Serial ${code} is marked defective`
            : `Serial ${code} is ${(UNIT_STATUS_LABEL[unit.status] ?? unit.status).toLowerCase()}, so it cannot be sold`,
        );
      }
      const product = productList.find((p) => p.id === available[0].product.id);
      if (!product) throw new Error(`${available[0].product.name} is not an active product`);
      scanBeep(true);
      addProduct(product, available[0].serialNumber);
    } catch (error) {
      scanBeep(false);
      toast.error(error instanceof Error && !('isAxiosError' in error) ? error.message : getErrorMessage(error));
    }
  }

  /** A serial picked from the suggestions: same checks as a scan, without the lookup. */
  function addUnit(unit: { serialNumber: string; status: string; condition: string }, product: Product) {
    const taken = [...form.getValues('items').flatMap((item) => item.serials), ...assignedSerials];
    if (taken.some((s) => serialKey(s) === serialKey(unit.serialNumber))) {
      toast.error(`Serial ${unit.serialNumber} is already in this order`);
      return;
    }
    scanBeep(true);
    addProduct(product, unit.serialNumber);
  }

  // A USB/Bluetooth scanner works anywhere on the page, even with nothing focused.
  useBarcodeScanner((code) => void handleCode(code), { enabled: !cameraOpen });

  const onSubmit = form.handleSubmit(
    (values) => {
      let orderDiscountPercentage: number | undefined;
      let orderDiscountAmount: number | undefined;

      if (values.discountMode === 'ORDER') {
        const value = values.discountValue.trim() === '' ? 0 : Number(values.discountValue);
        if (values.discountType === 'FIXED' && value > subtotal) {
          form.setError('discountValue', { message: 'Cannot exceed the order subtotal' });
          return;
        }
        orderDiscountPercentage = values.discountType === 'PERCENTAGE' ? value : undefined;
        orderDiscountAmount = values.discountType === 'FIXED' ? value : undefined;
      } else {
        for (let i = 0; i < values.items.length; i++) {
          const item = values.items[i];
          if (item.discountType !== 'FIXED') continue;
          const value = item.discountValue.trim() === '' ? 0 : Number(item.discountValue);
          const gross = Number(item.quantity) * unitPrice(productList, item.productId);
          if (value > gross) {
            form.setError(`items.${i}.discountValue`, { message: 'More than line total' });
            return;
          }
        }
      }

      const items = values.items.map((item) => {
        const base = {
          productId: item.productId,
          quantity: Number(item.quantity),
          ...(!isEdit && item.serials.length > 0 ? { serials: item.serials } : {}),
        };
        if (values.discountMode !== 'PRODUCT') return base;
        const value = item.discountValue.trim() === '' ? 0 : Number(item.discountValue);
        if (value <= 0) return base;
        return {
          ...base,
          discountPercentage: item.discountType === 'PERCENTAGE' ? value : undefined,
          discountAmount: item.discountType === 'FIXED' ? value : undefined,
        };
      });

      const payload = {
        dealerId: values.dealerId,
        saleDate: values.recordAsCompleted ? values.saleDate : undefined,
        items,
        discountPercentage: orderDiscountPercentage,
        discountAmount: orderDiscountAmount,
      };

      if (isEdit) {
        // The order update ignores serials; the saved order then gets exactly the
        // serials kept plus the new ones, so taken-off serials go back in stock.
        const serialLines = values.items
          .filter((item) => item.serials.length > 0 || savedFor(item.productId).some((s) => dropped.includes(s)))
          .map((item) => ({ productId: item.productId, serials: [...assignedFor(item.productId), ...item.serials] }));
        const added = values.items.reduce((n, item) => n + item.serials.length, 0);
        const removed = values.items.reduce(
          (n, item) => n + savedFor(item.productId).filter((s) => dropped.includes(s)).length,
          0,
        );
        const serialSummary = [
          added > 0 && `${added} ${added === 1 ? 'serial' : 'serials'} added`,
          removed > 0 && `${removed} taken off and back in stock`,
        ]
          .filter(Boolean)
          .join(', ');
        updateOrder.mutate(payload, {
          onSuccess: async (updated) => {
            if (serialLines.length > 0) {
              try {
                await assignUnits.mutateAsync({ lines: serialLines, idempotencyKey: newIdempotencyKey() });
                toast.success(`Order updated, ${serialSummary}`);
              } catch (error) {
                toast.error(`Order updated, but the serials weren't saved: ${getErrorMessage(error)}`);
              }
            } else {
              toast.success('Order updated');
            }
            router.push(`/admin/orders/${updated.id}`);
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        });
      } else {
        createOrder.mutate(
          { ...payload, ...(walletCredit > 0 && { walletCredit }) },
          {
            onSuccess: (created) => {
              if (walletCredit > 0) toast.success(`${formatCurrency(walletCredit)} paid from the customer's wallet`);
              toast.success(
                values.recordAsCompleted ? 'Sale completed and invoice made' : 'Order created and approved',
              );
              router.push(`/admin/orders/${created.id}`);
            },
            onError: (error) => toast.error(getErrorMessage(error)),
          },
        );
      }
    },
    (errors) => {
      // Discount and sale date live in the folded section; unfold it so the error is visible.
      if (errors.discountValue || errors.saleDate) setMoreOpen(true);
      toast.error('Fix the fields marked in red');
    },
  );

  const itemsError = form.formState.errors.items?.message ?? form.formState.errors.items?.root?.message;

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHeader
        title={isEdit ? `Edit order ${order.orderNumber}` : 'New order'}
        description={isEdit ? 'Change products, quantities or discount' : 'Pick the customer, then add products'}
        onBack={() => router.back()}
      />

      <Form {...form}>
        <form onSubmit={onSubmit} className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
          <div className="min-w-0 space-y-4">
            {/* 1 · Dealer */}
            <Card>
              <CardContent className="p-4 sm:p-5">
                <FormField
                  control={form.control}
                  name="dealerId"
                  render={({ field, fieldState }) => (
                    <FormItem>
                      <FormLabel className="flex items-center gap-2 text-sm font-semibold">
                        <Store className="size-4 text-muted-foreground" />
                        Customer
                      </FormLabel>
                      <FormControl>
                        <SearchPicker
                          items={dealers?.data ?? []}
                          value={field.value}
                          onChange={(id) => {
                            field.onChange(id);
                            // Using credit is asked for each dealer, never carried over.
                            setUseWallet(false);
                          }}
                          getId={(dealer) => dealer.id}
                          getSearchText={dealerSearchText}
                          title="Select customer"
                          placeholder="Choose customer"
                          searchPlaceholder="Business, owner, phone or area"
                          emptyText="No matching customers"
                          loading={dealersLoading}
                          invalid={!!fieldState.error}
                          className="min-h-11"
                          renderValue={(dealer) => (
                            <span className="block min-w-0">
                              <span className="block truncate font-medium text-foreground">{dealer.businessName}</span>
                              {dealer.ownerName && (
                                <span className="block truncate text-xs text-muted-foreground">{dealer.ownerName}</span>
                              )}
                            </span>
                          )}
                          renderItem={(dealer) => (
                            <>
                              <span className="block truncate font-medium">{dealer.businessName}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {[dealer.ownerName, dealer.phone, dealer.district].filter(Boolean).join(' · ')}
                              </span>
                            </>
                          )}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                {walletAvailable > 0 && (
                  <label className="mt-3 flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-primary/30 bg-primary/5 px-3 py-2.5">
                    <Wallet className="size-4 shrink-0 text-primary" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">
                        Wallet credit {formatCurrency(walletAvailable)}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {useWallet && walletCredit > 0
                          ? `${formatCurrency(walletCredit)} comes off this bill`
                          : 'Use it to pay this order?'}
                        {(wallet?.pending ?? 0) > 0 &&
                          ` · ${formatCurrency(wallet?.pending ?? 0)} waiting for a cheque`}
                      </span>
                    </span>
                    <Switch checked={useWallet} onCheckedChange={setUseWallet} aria-label="Use wallet credit" />
                  </label>
                )}
              </CardContent>
            </Card>

            {/* 2 · Products */}
            <Card>
              <CardContent className="space-y-3 p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                    <PackagePlus className="size-4 text-muted-foreground" />
                    Products
                  </p>
                  {fields.length > 0 && (
                    <span className="text-xs text-muted-foreground">
                      {fields.length} {fields.length === 1 ? 'product' : 'products'} · {unitCount}{' '}
                      {unitCount === 1 ? 'unit' : 'units'}
                    </span>
                  )}
                </div>

                <ProductQuickAdd
                  products={productList}
                  loading={productsLoading}
                  takenSerials={allSerials}
                  busy={scanCode.isPending}
                  onProduct={(product) => addProduct(product)}
                  onUnit={(unit, product) => addUnit(unit, product)}
                  onCode={(code) => void handleCode(code)}
                  onCamera={() => setCameraOpen(true)}
                />

                {itemsError && (
                  <p className="flex items-center gap-1.5 text-sm font-medium text-destructive">
                    <AlertCircle className="size-4" /> {itemsError}
                  </p>
                )}

                {fields.length === 0 ? (
                  <div className="flex flex-col items-center gap-1 rounded-lg border border-dashed border-border px-4 py-8 text-center">
                    <PackagePlus className="size-6 text-muted-foreground" />
                    <p className="text-sm font-medium text-foreground">No products yet</p>
                    <p className="text-xs text-muted-foreground">
                      Type a few letters of a name, code or serial, or scan. Scanning again adds one more.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-border rounded-lg border border-border">
                    {fields.map((rowField, index) => {
                      const line = watchedItems[index];
                      const product = productList.find((p) => p.id === line?.productId);
                      const qty = Number(line?.quantity) || 0;
                      const overStock = product && qty > product.currentStock;
                      return (
                        <li
                          key={rowField.id}
                          id={`line-${line?.productId}`}
                          className={cn(
                            'space-y-2 p-3 transition-colors duration-700',
                            flashId === line?.productId && 'bg-primary/10',
                          )}
                        >
                          <div className="flex items-start gap-3">
                            <Thumb product={product} className="size-11" />
                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-2 text-sm font-medium text-foreground">
                                {product?.name ?? 'Product not for sale'}
                              </p>
                              <p className="text-xs text-muted-foreground">
                                {product && (
                                  <>
                                    Code <span className="font-mono">{product.productCode}</span> ·{' '}
                                    {formatCurrency(product.wholesalePrice)} each ·{' '}
                                    <span
                                      className={cn(
                                        'whitespace-nowrap tabular-nums',
                                        product.currentStock - qty < 0
                                          ? 'font-medium text-destructive'
                                          : 'text-success',
                                      )}
                                    >
                                      {Math.max(product.currentStock - qty, 0)} left
                                    </span>
                                  </>
                                )}
                              </p>
                              <SearchPicker
                                items={productList}
                                value=""
                                onChange={(id) => changeProduct(index, id)}
                                getId={(p) => p.id}
                                getSearchText={productSearchText}
                                title="Change product"
                                placeholder="Change"
                                searchPlaceholder="Name, code, brand or model"
                                emptyText="No products found"
                                loading={productsLoading}
                                className="mt-0.5 min-h-0 w-auto gap-0.5 border-0 bg-transparent p-0 text-xs text-primary shadow-none hover:bg-transparent hover:underline dark:bg-transparent [&_span]:text-primary"
                                renderValue={() => null}
                                renderItem={(p) => <ProductPickerRow product={p} price={p.wholesalePrice} />}
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => remove(index)}
                              aria-label="Remove product"
                              className="-mr-1 -mt-1 flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center rounded-md border border-input">
                              <button
                                type="button"
                                aria-label="Less"
                                onClick={() => setQuantity(index, qty - 1)}
                                disabled={qty <= Math.max(1, line?.serials.length ?? 0)}
                                className="flex size-10 items-center justify-center text-foreground disabled:opacity-40"
                              >
                                <Minus className="size-4" />
                              </button>
                              <FormField
                                control={form.control}
                                name={`items.${index}.quantity`}
                                render={({ field }) => (
                                  <input
                                    {...field}
                                    type="number"
                                    inputMode="numeric"
                                    min={1}
                                    aria-label="Quantity"
                                    onFocus={(e) => e.target.select()}
                                    className="h-10 w-14 border-x border-input bg-transparent text-center text-base tabular-nums outline-none [appearance:textfield] focus:bg-muted/40 sm:text-sm [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                  />
                                )}
                              />
                              <button
                                type="button"
                                aria-label="More"
                                onClick={() => setQuantity(index, qty + 1)}
                                className="flex size-10 items-center justify-center text-foreground"
                              >
                                <Plus className="size-4" />
                              </button>
                            </div>
                            <LineTotal
                              control={form.control}
                              index={index}
                              products={productList}
                              perItemDiscount={perItemDiscount}
                            />
                          </div>

                          {form.formState.errors.items?.[index]?.quantity && (
                            <p className="text-xs font-medium text-destructive">
                              Quantity must be a whole number, 1 or more
                            </p>
                          )}

                          {overStock && (
                            <p className="flex items-center gap-1 text-xs font-medium text-warning-foreground dark:text-warning">
                              <AlertCircle className="size-3 shrink-0" />
                              Only {product.currentStock} in stock, this line asks for {qty}
                            </p>
                          )}

                          {product?.trackSerials && (
                            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Barcode className="size-3.5" />
                              {isEdit
                                ? serialLineNote(assignedFor(product.id).length, line?.serials.length ?? 0, qty)
                                : line?.serials.length
                                  ? `${line.serials.length} of ${qty} serials added`
                                  : 'Serials can be scanned now or when packing'}
                            </p>
                          )}

                          {isEdit && product?.trackSerials && savedFor(product.id).length > 0 && (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap gap-1.5">
                                {savedFor(product.id).map((serial) => {
                                  const off = dropped.includes(serial);
                                  return (
                                    <span
                                      key={serial}
                                      className={cn(
                                        'inline-flex items-center gap-1 rounded-md border py-0.5 pl-2 pr-0.5 font-mono text-xs',
                                        off
                                          ? 'border-dashed border-border bg-muted/40 text-muted-foreground'
                                          : 'border-border bg-muted/40 text-foreground',
                                      )}
                                    >
                                      <span className={cn(off && 'line-through')}>{serial}</span>
                                      {off ? (
                                        <button
                                          type="button"
                                          onClick={() => setDropped((d) => d.filter((s) => s !== serial))}
                                          className="rounded px-1.5 py-0.5 font-sans text-[11px] font-medium text-primary hover:bg-primary/10"
                                        >
                                          Undo
                                        </button>
                                      ) : (
                                        <button
                                          type="button"
                                          aria-label={`Take serial ${serial} off this order`}
                                          onClick={() => setDropped((d) => [...d, serial])}
                                          className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                                        >
                                          <X className="size-3" />
                                        </button>
                                      )}
                                    </span>
                                  );
                                })}
                              </div>
                              {savedFor(product.id).some((s) => dropped.includes(s)) && (
                                <p className="rounded-md border border-warning/30 bg-warning/10 px-2 py-1.5 text-xs text-foreground">
                                  When you save,{' '}
                                  {savedFor(product.id)
                                    .filter((s) => dropped.includes(s))
                                    .join(', ')}{' '}
                                  comes off this order and is back in stock, ready to sell again.
                                </p>
                              )}
                            </div>
                          )}

                          {line && line.serials.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {line.serials.map((serial) => (
                                <span
                                  key={serial}
                                  className="inline-flex items-center gap-1 rounded-md border border-success/30 bg-success/5 py-0.5 pl-2 pr-0.5 font-mono text-xs text-foreground"
                                >
                                  {serial}
                                  <button
                                    type="button"
                                    aria-label={`Remove serial ${serial}`}
                                    onClick={() => removeSerial(index, serial)}
                                    className="flex size-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                                  >
                                    <X className="size-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}

                          {perItemDiscount && (
                            <div className="flex items-start gap-2">
                              <span className="pt-2 text-xs text-muted-foreground">Discount</span>
                              <FormField
                                control={form.control}
                                name={`items.${index}.discountType`}
                                render={({ field }) => (
                                  <Segmented
                                    value={field.value}
                                    onChange={field.onChange}
                                    options={[
                                      { value: 'PERCENTAGE', label: '%' },
                                      { value: 'FIXED', label: 'Amount' },
                                    ]}
                                  />
                                )}
                              />
                              <FormField
                                control={form.control}
                                name={`items.${index}.discountValue`}
                                render={({ field }) => (
                                  <FormItem className="w-24">
                                    <FormControl>
                                      <Input
                                        type="number"
                                        inputMode="decimal"
                                        min={0}
                                        step="0.01"
                                        placeholder="0"
                                        className="h-9 text-base tabular-nums sm:text-sm"
                                        {...field}
                                      />
                                    </FormControl>
                                    <FormMessage className="text-xs" />
                                  </FormItem>
                                )}
                              />
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* 3 · Optional extras, folded away */}
            <Card>
              <button
                type="button"
                onClick={() => setMoreOpen((o) => !o)}
                className="flex w-full items-center justify-between gap-3 p-4 text-left sm:px-5"
                aria-expanded={moreOpen}
              >
                <span>
                  <span className="block text-sm font-semibold text-foreground">Discount and options</span>
                  <span className="block text-xs text-muted-foreground">
                    {[
                      discountChoice === 'NONE'
                        ? 'No discount'
                        : discountChoice === 'ORDER'
                          ? 'Order discount'
                          : 'Discount per product',
                      recordAsCompleted ? `Completed sale · ${saleDate}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </span>
                <ChevronDown
                  className={cn('size-4 shrink-0 text-muted-foreground transition-transform', moreOpen && 'rotate-180')}
                />
              </button>
              {moreOpen && (
                <CardContent className="space-y-4 border-t border-border p-4 sm:p-5">
                  <div className="space-y-2">
                    <p className="text-sm font-medium text-foreground">Discount</p>
                    <Segmented
                      value={discountChoice}
                      onChange={chooseDiscount}
                      options={[
                        { value: 'NONE', label: 'None' },
                        { value: 'ORDER', label: 'Whole order' },
                        { value: 'PRODUCT', label: 'Per product' },
                      ]}
                    />
                    {discountChoice === 'ORDER' && (
                      <div className="flex items-start gap-2">
                        <FormField
                          control={form.control}
                          name="discountType"
                          render={({ field }) => (
                            <Segmented
                              value={field.value}
                              onChange={field.onChange}
                              options={[
                                { value: 'PERCENTAGE', label: '%' },
                                { value: 'FIXED', label: 'Amount' },
                              ]}
                            />
                          )}
                        />
                        <FormField
                          control={form.control}
                          name="discountValue"
                          render={({ field }) => (
                            <FormItem className="w-32">
                              <FormControl>
                                <Input
                                  type="number"
                                  inputMode="decimal"
                                  min={0}
                                  step="0.01"
                                  placeholder="0"
                                  className="h-9 text-base tabular-nums sm:text-sm"
                                  {...field}
                                />
                              </FormControl>
                              <FormMessage className="text-xs" />
                            </FormItem>
                          )}
                        />
                      </div>
                    )}
                    {discountChoice === 'PRODUCT' && (
                      <p className="text-xs text-muted-foreground">Set a discount on each product above</p>
                    )}
                  </div>

                  {!isEdit && (
                    <FormField
                      control={form.control}
                      name="recordAsCompleted"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between gap-3 border-t border-border pt-4">
                          <div className="min-w-0">
                            <FormLabel className="cursor-pointer text-sm font-medium">Already delivered</FormLabel>
                            <p className="text-xs text-muted-foreground">Complete the sale now and make the invoice</p>
                          </div>
                          <FormControl>
                            <Switch checked={field.value} onCheckedChange={field.onChange} />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                  )}

                  {recordAsCompleted && (
                    <FormField
                      control={form.control}
                      name="saleDate"
                      render={({ field }) => (
                        <FormItem className="sm:max-w-56">
                          <FormLabel>Sale date</FormLabel>
                          <FormControl>
                            <div className="relative">
                              <Calendar className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                              <Input
                                type="date"
                                max={new Date().toISOString().slice(0, 10)}
                                className="h-10 pl-9 text-base sm:text-sm"
                                {...field}
                              />
                            </div>
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  )}
                </CardContent>
              )}
            </Card>
          </div>

          {/* Summary: pinned beside the order on wide screens, at the bottom on phones. */}
          <aside className="space-y-4 lg:sticky lg:top-20">
            <section className="hidden overflow-hidden rounded-2xl border border-border bg-card shadow-sm lg:block">
              {/* Navy band with the total, like the dashboard banner. */}
              <div className="relative isolate overflow-hidden bg-brand-navy px-5 pb-5 pt-4 text-white">
                <span
                  aria-hidden
                  className="absolute -right-16 -top-16 -z-10 size-48 rounded-full bg-primary/50 blur-3xl"
                />
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/60">
                  {isEdit ? 'New total' : recordAsCompleted ? 'Sale total' : 'Order total'}
                </p>
                <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{formatCurrency(toPay)}</p>
                <div className="mt-3 flex items-center gap-2 rounded-lg bg-white/10 px-2.5 py-2 ring-1 ring-white/10">
                  <Store className="size-4 shrink-0 text-white/70" />
                  <span className={cn('min-w-0 truncate text-sm', customer ? 'font-medium' : 'text-white/60')}>
                    {customer?.businessName ?? 'No customer yet'}
                  </span>
                </div>
              </div>

              <div className="space-y-4 p-5">
                {fields.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                    Products you add show here
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {watchedItems.slice(0, 4).map((item) => {
                      const product = productList.find((p) => p.id === item.productId);
                      const qty = Number(item.quantity) || 0;
                      return (
                        <li key={item.productId} className="flex items-center gap-2.5 text-sm">
                          <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-md bg-primary/10 px-1 text-xs font-semibold tabular-nums text-primary">
                            {qty}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-foreground">{product?.name ?? 'Product'}</span>
                          <span className="shrink-0 tabular-nums text-muted-foreground">
                            {formatCurrency(qty * unitPrice(productList, item.productId))}
                          </span>
                        </li>
                      );
                    })}
                    {watchedItems.length > 4 && (
                      <li className="pl-8 text-xs text-muted-foreground">And {watchedItems.length - 4} more</li>
                    )}
                  </ul>
                )}

                <dl className="space-y-2 rounded-xl bg-muted/50 p-3 text-sm">
                  <SummaryRow label={`Subtotal · ${unitCount} ${unitCount === 1 ? 'unit' : 'units'}`}>
                    {formatCurrency(subtotal)}
                  </SummaryRow>
                  {discountAmountTotal > 0 && (
                    <SummaryRow label="Discount" tone="text-success">
                      {formatCurrency(discountAmountTotal)} off
                    </SummaryRow>
                  )}
                  {walletCredit > 0 && (
                    <SummaryRow label="From wallet" tone="text-success">
                      {formatCurrency(walletCredit)} off
                    </SummaryRow>
                  )}
                  <div className="flex items-center justify-between gap-3 border-t border-border pt-2">
                    <dt className="font-semibold text-foreground">To pay</dt>
                    <dd className="font-semibold tabular-nums text-foreground">{formatCurrency(toPay)}</dd>
                  </div>
                </dl>

                {recordAsCompleted && (
                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Calendar className="size-3.5" /> Completed sale dated {saleDate}
                  </p>
                )}

                <div className="space-y-2">
                  <Button type="submit" loading={pending} className="h-11 w-full rounded-full text-[15px]">
                    {isEdit ? 'Save changes' : recordAsCompleted ? 'Complete sale' : 'Create order'}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => router.back()}
                    className="w-full rounded-full text-muted-foreground"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </section>
          </aside>

          <div className="sticky bottom-0 z-20 -mx-4 border-t border-border bg-background/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur sm:-mx-6 sm:px-6 lg:hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-xs text-muted-foreground">
                  {unitCount} {unitCount === 1 ? 'unit' : 'units'}
                  {discountAmountTotal > 0 && ` · Discount ${formatCurrency(discountAmountTotal)}`}
                  {walletCredit > 0 && ` · Wallet ${formatCurrency(walletCredit)}`}
                </p>
                <p className="text-lg font-semibold tabular-nums text-foreground">{formatCurrency(toPay)}</p>
              </div>
              <Button type="submit" loading={pending} className="h-11 shrink-0 rounded-full px-6">
                {isEdit ? 'Save changes' : recordAsCompleted ? 'Complete sale' : 'Create order'}
              </Button>
            </div>
          </div>
        </form>
      </Form>

      {cameraOpen && (
        <CameraScanDialog
          open={cameraOpen}
          onOpenChange={setCameraOpen}
          mode="multi"
          title="Scan products"
          description="Scan each box barcode or serial label. Each scan adds one."
          ignore={allSerials}
          onDetect={(code) => void handleCode(code)}
        />
      )}
    </div>
  );
}

/** Edit screen: serials already on the line, new ones saved with the order, out of the quantity. */
function serialLineNote(assigned: number, added: number, qty: number) {
  if (assigned + added === 0) return 'Type or scan a serial to add it, or add them later from the order';
  const parts = [`${assigned} of ${qty} with a serial`];
  if (added > 0) parts.push(`${added} more added when you save`);
  return parts.join(', ');
}
