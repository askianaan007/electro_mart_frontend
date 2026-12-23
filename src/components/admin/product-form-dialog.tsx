'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { toast } from 'sonner';
import {
  Barcode,
  CheckCircle2,
  ChevronDown,
  EyeOff,
  ImageIcon,
  Package,
  Settings2,
  ShieldCheck,
  Store,
  Wallet,
} from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Switch } from '@/components/ui/switch';
import { SearchPicker } from '@/components/search-picker';
import { CategoryManagerDialog } from '@/components/admin/category-manager-dialog';
import { ProductImagesField } from '@/components/admin/product-images-field';
import { useCreateProduct, useUpdateProduct, useUploadProductImages } from '@/hooks/use-products';
import { useAllCategories } from '@/hooks/use-categories';
import { getErrorMessage } from '@/lib/api/error';
import { focusNextOnEnter } from '@/lib/form-keyboard';
import { cn, formatCurrency } from '@/lib/utils';
import type { Product } from '@/lib/api/types';

const numberField = (label: string) =>
  z
    .string()
    .refine((v) => v.trim() !== '' && !Number.isNaN(Number(v)) && Number(v) >= 0, `${label} must be a valid number`);

const optionalNumberField = z
  .string()
  .refine((v) => v.trim() === '' || !Number.isNaN(Number(v)), 'Enter a valid number');

const schema = z.object({
  productCode: z.string().min(1, 'Product code is required'),
  sku: z.string(),
  barcode: z.string(),
  name: z.string().min(1, 'Product name is required'),
  brand: z.string(),
  category: z.string(),
  model: z.string(),
  description: z.string(),
  costPrice: numberField('Cost price'),
  wholesalePrice: numberField('Wholesale price'),
  retailPrice: optionalNumberField,
  compareAtPrice: optionalNumberField,
  isFeatured: z.boolean(),
  currentStock: numberField('Current stock'),
  warranty: z.string(),
  trackSerials: z.boolean(),
  warrantyMonths: z
    .string()
    .refine(
      (v) => v.trim() === '' || (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 240),
      'Whole months, 0 to 240',
    ),
  status: z.enum(['ACTIVE', 'INACTIVE']),
});

type FormValues = z.infer<typeof schema>;

/** Fields inside the folded "Rep Portal" section; an error there unfolds it. */
const PORTAL_FIELDS = ['retailPrice', 'compareAtPrice'] as const;

function defaultValuesFor(product?: Product): FormValues {
  return {
    productCode: product?.productCode ?? '',
    sku: product?.sku ?? '',
    barcode: product?.barcode ?? '',
    name: product?.name ?? '',
    brand: product?.brand ?? '',
    category: product?.category ?? '',
    model: product?.model ?? '',
    description: product?.description ?? '',
    costPrice: product?.costPrice ?? '',
    wholesalePrice: product?.wholesalePrice ?? '',
    retailPrice: product?.retailPrice ?? '',
    compareAtPrice: product?.compareAtPrice ?? '',
    isFeatured: product?.isFeatured ?? false,
    currentStock: product ? String(product.currentStock) : '0',
    warranty: product?.warranty ?? '',
    trackSerials: product?.trackSerials ?? false,
    warrantyMonths: product?.warrantyMonths != null ? String(product.warrantyMonths) : '',
    status: product?.status ?? 'ACTIVE',
  };
}

// Props shared by the typing boxes: "Next" on the phone keyboard, no autofill noise.
const step = { 'data-step': '', enterKeyHint: 'next' as const, autoComplete: 'off', className: 'h-11 sm:h-10' };
const codeStep = { ...step, autoCapitalize: 'characters', autoCorrect: 'off', spellCheck: false };
const money = { ...step, type: 'number', inputMode: 'decimal' as const, min: 0, step: '0.01', placeholder: '0.00' };

/** One card per group of fields, with an icon and a one line hint. */
function Section({
  icon: Icon,
  title,
  hint,
  children,
}: {
  icon: typeof Package;
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-4">
      <header className="flex items-center gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground">{title}</h3>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

/** A folded card for fields most products never need. */
function Fold({
  icon: Icon,
  title,
  hint,
  open,
  onToggle,
  children,
}: {
  icon: typeof Package;
  title: string;
  hint: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-border bg-card">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-2.5 p-4 text-left"
        aria-expanded={open}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-muted text-muted-foreground">
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-foreground">{title}</span>
          <span className="block text-xs text-muted-foreground">{hint}</span>
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')}
        />
      </button>
      {open && <div className="space-y-3 border-t border-border p-4">{children}</div>}
    </section>
  );
}

function Optional() {
  return (
    <span className="ml-1 rounded-full bg-muted px-1.5 py-px text-[10px] font-medium text-muted-foreground">
      Optional
    </span>
  );
}

const WARRANTY_CHIPS = [
  { months: '', label: 'None' },
  { months: '6', label: '6 months' },
  { months: '12', label: '1 year' },
  { months: '24', label: '2 years' },
];

type CreateOptions = {
  /** Called with the new product once it's created (e.g. to add it to a purchase). */
  onCreated?: (product: Product) => void;
  /** Opened from Record Purchase: stock starts at 0 and comes from that purchase. */
  fromPurchase?: boolean;
};

export function ProductFormDialog({
  open,
  onOpenChange,
  product,
  ...createOptions
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product?: Product;
} & CreateOptions) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={product ? 'Edit product' : 'Add product'}
        mobileFullScreen
        className="gap-0 p-0 max-sm:flex max-sm:flex-col sm:max-w-2xl sm:p-0"
      >
        {/* The body unmounts while closed, so every opening starts from the product's current values. */}
        <ProductFormBody product={product} close={() => onOpenChange(false)} {...createOptions} />
      </DialogContent>
    </Dialog>
  );
}

function ProductFormBody({
  product,
  close,
  onCreated,
  fromPurchase,
}: { product?: Product; close: () => void } & CreateOptions) {
  const isEdit = !!product;
  const createProduct = useCreateProduct();
  const updateProduct = useUpdateProduct(product?.id ?? '');
  const uploadImages = useUploadProductImages();
  const pending = createProduct.isPending || updateProduct.isPending;
  const { data: categories } = useAllCategories();
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [stagedImageFiles, setStagedImageFiles] = useState<File[]>([]);
  // An existing barcode isn't shown here but is kept as it is when saving.
  const [defaults] = useState(() => ({
    ...defaultValuesFor(product),
    // Bought from a supplier now: its units usually get their barcodes registered right away.
    ...(!product && fromPurchase ? { trackSerials: true } : {}),
  }));
  // Unfolded when it already holds something.
  const [portalOpen, setPortalOpen] = useState(
    !!(defaults.retailPrice || defaults.compareAtPrice || defaults.isFeatured),
  );
  const [codesOpen, setCodesOpen] = useState(!!defaults.sku);

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });
  const trackSerials = useWatch({ control: form.control, name: 'trackSerials' });
  const [costText, wholesaleText, nameText, codeText] = useWatch({
    control: form.control,
    name: ['costPrice', 'wholesalePrice', 'name', 'productCode'],
  });
  const cost = Number(costText);
  const wholesale = Number(wholesaleText);
  const hasPrices = costText.trim() !== '' && wholesaleText.trim() !== '' && !Number.isNaN(cost + wholesale);
  const profit = wholesale - cost;
  const { isDirty } = form.formState;
  const nothingChanged = isEdit && !isDirty && stagedImageFiles.length === 0;

  const onSubmit = form.handleSubmit(
    (values) => {
      const payload: Record<string, unknown> = {
        productCode: values.productCode,
        sku: values.sku || undefined,
        barcode: values.barcode || undefined,
        name: values.name,
        brand: values.brand || undefined,
        category: values.category || undefined,
        model: values.model || undefined,
        description: values.description || undefined,
        costPrice: Number(values.costPrice),
        wholesalePrice: Number(values.wholesalePrice),
        retailPrice: values.retailPrice ? Number(values.retailPrice) : undefined,
        compareAtPrice: values.compareAtPrice ? Number(values.compareAtPrice) : undefined,
        isFeatured: values.isFeatured,
        warranty: values.warranty || undefined,
        trackSerials: values.trackSerials,
        warrantyMonths: values.warrantyMonths.trim() === '' ? null : Number(values.warrantyMonths),
        status: values.status,
      };

      if (isEdit) {
        updateProduct.mutate(payload, {
          onSuccess: () => {
            toast.success('Product updated');
            close();
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        });
      } else {
        payload.currentStock = Number(values.currentStock);
        createProduct.mutate(payload, {
          onSuccess: (created) => {
            toast.success(fromPurchase ? 'Product added to this purchase' : 'Product added');
            if (stagedImageFiles.length > 0) {
              uploadImages.mutate(
                { id: created.id, files: stagedImageFiles },
                { onError: (error) => toast.error(getErrorMessage(error)) },
              );
            }
            onCreated?.(created);
            close();
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        });
      }
    },
    (errors) => {
      if (PORTAL_FIELDS.some((name) => errors[name])) setPortalOpen(true);
      toast.error('Fix the fields marked in red');
    },
  );

  const priceField = (name: 'costPrice' | 'wholesalePrice', label: string, hint: string) => (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <div className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-medium text-muted-foreground">
                Rs
              </span>
              <Input {...field} {...money} className="h-11 pl-9 tabular-nums sm:h-10" />
            </div>
          </FormControl>
          <FormDescription>{hint}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );

  return (
    <>
      <DialogHeader className="border-b border-border px-5 pb-4 pt-5 max-sm:pt-[max(1.25rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-muted">
            {product?.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={product.imageUrl} alt="" className="size-full object-cover" />
            ) : (
              <Package className="size-5 text-muted-foreground" />
            )}
          </span>
          <div className="min-w-0">
            <DialogTitle>{isEdit ? 'Edit product' : 'Add product'}</DialogTitle>
            <DialogDescription className="truncate">
              {isEdit
                ? [nameText || product.name, codeText ? `Code ${codeText}` : null].filter(Boolean).join(' · ')
                : fromPurchase
                  ? 'Stock comes from this purchase'
                  : 'Name, price and stock to start'}
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={onSubmit} onKeyDown={focusNextOnEnter} className="flex min-h-0 flex-col max-sm:flex-1">
          <div className="flex-1 space-y-4 bg-muted/30 px-4 py-4 sm:px-5">
            <Section icon={Package} title="Basics" hint="What the product is called">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Product name</FormLabel>
                    <FormControl>
                      <Input {...field} {...step} autoCapitalize="words" placeholder="E-MAX 32 inch Smart TV" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField
                  control={form.control}
                  name="productCode"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Product code</FormLabel>
                      <FormControl>
                        <Input {...field} {...codeStep} placeholder="EMX32" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="category"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Category <Optional />
                      </FormLabel>
                      <div className="flex gap-2">
                        <FormControl>
                          <SearchPicker
                            items={categories?.data ?? []}
                            value={categories?.data.find((c) => c.name === field.value)?.id ?? ''}
                            onChange={(id) => field.onChange(categories?.data.find((c) => c.id === id)?.name ?? '')}
                            getId={(category) => category.id}
                            getSearchText={(category) => category.name}
                            title="Choose a category"
                            placeholder={field.value || 'Choose a category'}
                            searchPlaceholder="Search categories"
                            emptyText="No categories"
                            className="h-11 flex-1 sm:h-10"
                            renderValue={(category) => <span className="block truncate">{category.name}</span>}
                            renderItem={(category) => <span className="block truncate">{category.name}</span>}
                          />
                        </FormControl>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="size-11 shrink-0 sm:size-10"
                          onClick={() => setCategoryManagerOpen(true)}
                          title="Manage categories"
                          aria-label="Manage categories"
                        >
                          <Settings2 />
                        </Button>
                      </div>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="brand"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Brand <Optional />
                      </FormLabel>
                      <FormControl>
                        <Input {...field} {...step} autoCapitalize="words" placeholder="E-MAX" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="model"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Model <Optional />
                      </FormLabel>
                      <FormControl>
                        <Input {...field} {...codeStep} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </Section>

            <Section icon={Wallet} title="Price and stock" hint="What you pay and what customers pay">
              <div className="grid grid-cols-2 gap-3">
                {priceField('costPrice', 'Cost price', 'You pay')}
                {priceField('wholesalePrice', 'Wholesale price', 'Customers pay')}
              </div>
              {hasPrices && (
                <p
                  className={cn(
                    'rounded-lg px-3 py-2 text-sm font-medium tabular-nums',
                    profit < 0
                      ? 'bg-destructive/10 text-destructive'
                      : profit === 0
                        ? 'bg-muted text-muted-foreground'
                        : 'bg-success/10 text-success',
                  )}
                >
                  {profit < 0
                    ? `Below cost by ${formatCurrency(Math.abs(profit))} a unit`
                    : profit === 0
                      ? 'No profit at this price'
                      : `Profit ${formatCurrency(profit)} a unit${cost > 0 ? `, ${Math.round((profit / cost) * 100)}% on cost` : ''}`}
                </p>
              )}
              {isEdit ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border px-3 py-2.5">
                  <span
                    className={cn(
                      'text-sm font-semibold tabular-nums',
                      product.currentStock <= 0 ? 'text-destructive' : 'text-foreground',
                    )}
                  >
                    {product.currentStock} {product.currentStock === 1 ? 'unit' : 'units'} in stock
                  </span>
                  <span className="text-xs text-muted-foreground">Change it with a purchase or Adjust stock</span>
                </div>
              ) : (
                <FormField
                  control={form.control}
                  name="currentStock"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Units in stock now</FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          {...step}
                          type="number"
                          inputMode="numeric"
                          min={0}
                          disabled={fromPurchase}
                          className="h-11 tabular-nums sm:h-10 sm:max-w-40"
                        />
                      </FormControl>
                      <FormDescription>
                        {fromPurchase ? 'This purchase adds the stock' : 'Leave 0 if none yet'}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </Section>

            <FormField
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormItem className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {(['ACTIVE', 'INACTIVE'] as const).map((value) => {
                      const active = field.value === value;
                      const Icon = value === 'ACTIVE' ? CheckCircle2 : EyeOff;
                      return (
                        <button
                          key={value}
                          type="button"
                          onClick={() => field.onChange(value)}
                          aria-pressed={active}
                          className={cn(
                            'flex items-center gap-2.5 rounded-xl border bg-card p-3 text-left transition-colors',
                            active
                              ? value === 'ACTIVE'
                                ? 'border-success bg-success/[0.06] ring-1 ring-success/30'
                                : 'border-foreground/40 bg-muted ring-1 ring-foreground/15'
                              : 'border-border hover:bg-muted/50',
                          )}
                        >
                          <Icon
                            className={cn(
                              'size-5 shrink-0',
                              active
                                ? value === 'ACTIVE'
                                  ? 'text-success'
                                  : 'text-foreground'
                                : 'text-muted-foreground',
                            )}
                          />
                          <span className="min-w-0">
                            <span className="block text-sm font-semibold">
                              {value === 'ACTIVE' ? 'Active' : 'Inactive'}
                            </span>
                            <span className="block text-xs text-muted-foreground">
                              {value === 'ACTIVE' ? 'Shown for sale' : 'Hidden from sale'}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </FormItem>
              )}
            />

            <Section icon={ShieldCheck} title="Serials and warranty" hint="Track each unit you sell">
              <FormField
                control={form.control}
                name="trackSerials"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
                    <div className="min-w-0">
                      <FormLabel>Track serial numbers</FormLabel>
                      <FormDescription>Scan each unit when it arrives and when it sells</FormDescription>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="warrantyMonths"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Warranty <Optional />
                    </FormLabel>
                    <div className="flex flex-wrap gap-1.5">
                      {WARRANTY_CHIPS.map((chip) => (
                        <button
                          key={chip.label}
                          type="button"
                          onClick={() => {
                            field.onChange(chip.months);
                            form.setValue('warranty', chip.months ? chip.label : '', { shouldDirty: true });
                          }}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
                            field.value === chip.months
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border text-muted-foreground hover:bg-muted hover:text-foreground',
                          )}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3 pt-1">
                      <div className="space-y-1">
                        <FormControl>
                          <Input
                            {...field}
                            {...step}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            max={240}
                            step={1}
                            placeholder="Months"
                            aria-label="Warranty months"
                          />
                        </FormControl>
                        <FormDescription>
                          {trackSerials ? 'Starts on the delivery date' : 'Number of months'}
                        </FormDescription>
                      </div>
                      <FormField
                        control={form.control}
                        name="warranty"
                        render={({ field: textField }) => (
                          <div className="space-y-1">
                            <Input {...textField} {...step} placeholder="1 year" aria-label="Warranty text" />
                            <FormDescription>Shown to customers</FormDescription>
                          </div>
                        )}
                      />
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </Section>

            <Section icon={ImageIcon} title="Photos and description" hint="Helps reps and customers">
              <ProductImagesField
                productId={product?.id}
                images={product?.images ?? []}
                stagedFiles={stagedImageFiles}
                onStagedFilesChange={setStagedImageFiles}
              />
              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Description <Optional />
                    </FormLabel>
                    <FormControl>
                      <Textarea rows={3} {...field} placeholder="Size, features, what is in the box" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </Section>

            <Fold
              icon={Store}
              title="Rep Portal display"
              hint="Retail price, was price, featured"
              open={portalOpen}
              onToggle={() => setPortalOpen((o) => !o)}
            >
              <div className="grid grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="retailPrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Retail price <Optional />
                      </FormLabel>
                      <FormControl>
                        <Input {...field} {...money} />
                      </FormControl>
                      <FormDescription>Empty uses wholesale</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="compareAtPrice"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Was price <Optional />
                      </FormLabel>
                      <FormControl>
                        <Input {...field} {...money} enterKeyHint="done" />
                      </FormControl>
                      <FormDescription>Shown crossed out</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={form.control}
                name="isFeatured"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
                    <div className="min-w-0">
                      <FormLabel>Featured</FormLabel>
                      <FormDescription>Show first in the Rep Portal</FormDescription>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
            </Fold>

            <Fold
              icon={Barcode}
              title="More codes"
              hint="SKU, if you use one"
              open={codesOpen}
              onToggle={() => setCodesOpen((o) => !o)}
            >
              <FormField
                control={form.control}
                name="sku"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      SKU <Optional />
                    </FormLabel>
                    <FormControl>
                      <Input {...field} {...codeStep} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </Fold>
          </div>

          {/* Pinned to the bottom on phones, so it stays above the keyboard. */}
          <DialogFooter className="sticky bottom-0 z-10 mt-0 flex-row border-t border-border bg-card px-5 py-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <Button type="button" variant="outline" className="h-11 flex-1 sm:h-9 sm:flex-none" onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-11 flex-[2] sm:h-9 sm:flex-none"
              loading={pending}
              disabled={nothingChanged}
            >
              {isEdit ? (nothingChanged ? 'No changes yet' : 'Save changes') : 'Add product'}
            </Button>
          </DialogFooter>
        </form>
      </Form>
      <CategoryManagerDialog
        open={categoryManagerOpen}
        onOpenChange={setCategoryManagerOpen}
        onCategoryCreated={(category) => form.setValue('category', category.name, { shouldDirty: true })}
      />
    </>
  );
}
