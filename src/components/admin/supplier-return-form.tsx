'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Check, FileDown, Hourglass, Minus, PackageX, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { StockOutSerialsForProduct } from '@/components/scan/stock-out-serials-field';
import type { SerialScanState } from '@/components/scan/serial-scan-input';
import { useAllSuppliers } from '@/hooks/use-suppliers';
import { useAllProducts } from '@/hooks/use-products';
import { useProductUnits } from '@/hooks/use-product-units';
import { useCreatePurchaseReturn, usePurchasePrices } from '@/hooks/use-purchase-returns';
import { getErrorMessage } from '@/lib/api/error';
import type { Product, PurchasePrice } from '@/lib/api/types';
import { cn, formatCurrency, formatDate } from '@/lib/utils';

const REASONS = ['Product defect', 'Not working', 'Damaged in transit', 'Wrong item', 'Excess stock'];
const OK_SCAN: SerialScanState = { ok: true, pending: false, problems: [] };

interface Line {
  key: string;
  productId: string;
  quantity: number;
  /** Typed by hand; otherwise the purchase price from the bills is used. */
  cost: string | null;
  serials: string[];
  scan: SerialScanState;
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });

/**
 * Send goods back to a supplier, many products at once, no bill needed.
 * Each unit is credited at what Electro Mart paid for it (the latest bill
 * from that supplier, else any bill, else the product cost), never a
 * selling price. The supplier settles it by credit or by sending goods
 * back; a return note goes with the goods.
 */
export function SupplierReturnForm() {
  const router = useRouter();
  const suppliers = useAllSuppliers();
  const products = useAllProducts({ status: 'ACTIVE' });
  const defectives = useProductUnits({ status: 'IN_STOCK', condition: 'DEFECTIVE', limit: 100 });
  const create = useCreatePurchaseReturn();

  const [supplierId, setSupplierId] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [reason, setReason] = useState('');
  const [returnDate, setReturnDate] = useState(today());
  const [withNote, setWithNote] = useState(true);
  const [adding, setAdding] = useState('');

  const productById = useMemo(() => new Map((products.data?.data ?? []).map((p) => [p.id, p])), [products.data]);
  const prices = usePurchasePrices(
    lines.map((l) => l.productId),
    supplierId || undefined,
  );
  const priceById = useMemo(
    () => new Map<string, PurchasePrice>((prices.data ?? []).map((p) => [p.productId, p])),
    [prices.data],
  );
  const supplierName = suppliers.data?.data.find((s) => s.id === supplierId)?.name;

  const costOf = (line: Line) =>
    line.cost !== null ? Number(line.cost) : Number(priceById.get(line.productId)?.unitCost ?? NaN);
  const total = lines.reduce((sum, l) => sum + (Number.isFinite(costOf(l)) ? costOf(l) * l.quantity : 0), 0);
  const units = lines.reduce((sum, l) => sum + l.quantity, 0);
  const picked = new Set(lines.flatMap((l) => l.serials));

  // Defective units in stock, the chosen supplier's first.
  const defectiveUnits = useMemo(() => {
    const list = defectives.data?.data ?? [];
    return [...list].sort(
      (a, b) =>
        Number(b.purchase?.supplier?.id === supplierId) - Number(a.purchase?.supplier?.id === supplierId) ||
        a.product.name.localeCompare(b.product.name),
    );
  }, [defectives.data, supplierId]);
  const fromSupplier = defectiveUnits.filter((u) => supplierId && u.purchase?.supplier?.id === supplierId);

  const update = (key: string, patch: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function addProduct(productId: string, serial?: string) {
    setLines((all) => {
      const existing = all.find((l) => l.productId === productId);
      if (existing) {
        if (!serial || existing.serials.includes(serial)) return all;
        const serials = [...existing.serials, serial];
        return all.map((l) => (l === existing ? { ...l, serials, quantity: Math.max(l.quantity, serials.length) } : l));
      }
      return [
        ...all,
        {
          key: `${productId}-${Date.now()}`,
          productId,
          quantity: 1,
          cost: null,
          serials: serial ? [serial] : [],
          scan: OK_SCAN,
        },
      ];
    });
  }

  function toggleDefective(productId: string, serial: string) {
    const line = lines.find((l) => l.productId === productId);
    if (line?.serials.includes(serial)) {
      const serials = line.serials.filter((s) => s !== serial);
      if (serials.length === 0 && line.quantity <= 1) setLines((all) => all.filter((l) => l !== line));
      else update(line.key, { serials, quantity: Math.max(1, line.quantity - 1) });
    } else addProduct(productId, serial);
  }

  const problems: string[] = [];
  if (!supplierId) problems.push('Pick the supplier');
  if (lines.length === 0) problems.push('Add at least one product');
  for (const line of lines) {
    const product = productById.get(line.productId);
    if (product && line.quantity > product.currentStock)
      problems.push(`Only ${product.currentStock} ${product.name} in stock`);
    if (!Number.isFinite(costOf(line)) || costOf(line) < 0)
      problems.push(`Enter the purchase price of ${product?.name}`);
    if (!line.scan.ok || line.scan.pending) problems.push(`Check the serials of ${product?.name}`);
  }
  if (!reason.trim()) problems.push('Give the reason');

  async function submit() {
    if (problems.length) return toast.error(problems[0]);
    create.mutate(
      {
        supplierId,
        reason: reason.trim(),
        returnDate,
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          unitCost: Math.round(costOf(l) * 100) / 100,
          ...(l.serials.length > 0 && { serials: l.serials }),
        })),
      },
      {
        onSuccess: async (ret) => {
          toast.success(
            `Return ${ret.returnNumber} saved. Waiting for ${supplierName ?? 'the supplier'} to give credit or send goods`,
          );
          if (withNote) {
            try {
              const { downloadReturnNotePdf, returnNoteForSupplierReturn } = await import('@/lib/return-note-pdf');
              await downloadReturnNotePdf(returnNoteForSupplierReturn(ret));
            } catch {
              toast.error('Saved, but the return note could not be made. Download it from the list');
            }
          }
          router.push('/admin/supplier-returns');
        },
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  }

  const productChoices = (products.data?.data ?? []).filter(
    (p) => p.currentStock > 0 && !lines.some((l) => l.productId === p.id),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5">
        {/* 1. Supplier */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5">
          <StepTitle n={1} title="Supplier" />
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_11rem]">
            <div className="space-y-1.5">
              <Label htmlFor="return-supplier">Returning to</Label>
              <Select value={supplierId} onValueChange={setSupplierId}>
                <SelectTrigger id="return-supplier">
                  <SelectValue placeholder="Select supplier" />
                </SelectTrigger>
                <SelectContent searchable searchPlaceholder="Search suppliers…">
                  {suppliers.data?.data.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="return-date">Return date</Label>
              <Input
                id="return-date"
                type="date"
                value={returnDate}
                max={today()}
                onChange={(e) => setReturnDate(e.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            No bill is needed. Goods from many bills can go back together.
          </p>
        </section>

        {/* 2. Defective units waiting in stock */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <StepTitle n={2} title="Defective units in stock" />
            {fromSupplier.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  fromSupplier.forEach((u) => !picked.has(u.serialNumber) && addProduct(u.productId, u.serialNumber))
                }
              >
                <PackageX /> Add all {fromSupplier.length} from {supplierName}
              </Button>
            )}
          </div>
          {defectives.isLoading ? (
            <Skeleton className="h-16 rounded-lg" />
          ) : defectiveUnits.length === 0 ? (
            <p className="rounded-lg bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">
              No defective unit is waiting in stock. Add products below.
            </p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {defectiveUnits.map((u) => {
                const on = picked.has(u.serialNumber);
                const mine = !!supplierId && u.purchase?.supplier?.id === supplierId;
                return (
                  <li key={u.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggleDefective(u.productId, u.serialNumber)}
                      className={cn(
                        'flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors',
                        on
                          ? 'border-destructive/50 bg-destructive/10'
                          : mine
                            ? 'border-destructive/30 bg-card hover:bg-destructive/5'
                            : 'border-border bg-card hover:bg-muted',
                      )}
                    >
                      <span
                        className={cn(
                          'grid size-4 shrink-0 place-items-center rounded border',
                          on ? 'border-destructive bg-destructive text-white' : 'border-border',
                        )}
                      >
                        {on && <Check className="size-3" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-mono text-xs font-medium text-foreground">{u.serialNumber}</span>
                        <span className="block max-w-56 truncate text-[11px] text-muted-foreground">
                          {u.product.name}
                          {u.purchase?.supplier ? ` · ${u.purchase.supplier.name}` : ''}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* 3. Goods going back */}
        <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5">
          <StepTitle n={3} title={`Goods going back${lines.length ? ` (${lines.length})` : ''}`} />
          {lines.length === 0 && (
            <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
              Tick defective units above, or add a product
            </p>
          )}
          <ul className="space-y-3">
            {lines.map((line) => (
              <LineCard
                key={line.key}
                line={line}
                product={productById.get(line.productId)}
                price={priceById.get(line.productId)}
                pricesLoading={prices.isFetching && !priceById.has(line.productId)}
                cost={costOf(line)}
                onChange={(patch) => update(line.key, patch)}
                onRemove={() => setLines((all) => all.filter((l) => l.key !== line.key))}
              />
            ))}
          </ul>
          <div className="space-y-1.5">
            <Label htmlFor="return-add">Add a product</Label>
            <Select
              value={adding}
              onValueChange={(id) => {
                addProduct(id);
                setAdding('');
              }}
            >
              <SelectTrigger id="return-add">
                <SelectValue placeholder="Search a product in stock" />
              </SelectTrigger>
              <SelectContent searchable searchPlaceholder="Search products…">
                {productChoices.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} · {p.currentStock} in stock
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </section>

        {/* 4. Reason */}
        <section className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5">
          <StepTitle n={4} title="Reason" />
          <div className="space-y-1.5">
            <Label htmlFor="return-reason">Reason</Label>
            <div className="flex flex-wrap gap-1.5">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                    reason === r
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            <Input
              id="return-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Or write the reason"
              maxLength={300}
            />
          </div>
          <div className="flex gap-3 rounded-lg bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
            <Hourglass className="mt-0.5 size-4 shrink-0" />
            <p>
              The supplier decides after checking the goods: credit, or replacement goods (any product or price). Until
              then, {formatCurrency(total)} is off what you owe. Record their answer from the list later.
            </p>
          </div>
        </section>
      </div>

      {/* Summary */}
      <aside className="space-y-3 lg:sticky lg:top-20 lg:self-start">
        <div className="space-y-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
          <p className="text-sm font-semibold text-foreground">Return summary</p>
          <dl className="space-y-1.5 text-sm">
            <Row label="Supplier" value={supplierName ?? 'Not picked'} />
            <Row label="Products" value={String(lines.length)} />
            <Row label="Units" value={String(units)} />
            <Row label="With serial" value={String(lines.reduce((n, l) => n + l.serials.length, 0))} />
            <div className="flex items-center justify-between border-t border-primary/20 pt-2">
              <dt className="font-medium text-foreground">Value at purchase price</dt>
              <dd className="font-semibold tabular-nums text-foreground">{formatCurrency(total)}</dd>
            </div>
          </dl>
          <label className="flex cursor-pointer items-start gap-2 rounded-lg bg-card px-3 py-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={withNote}
              onChange={(e) => setWithNote(e.target.checked)}
            />
            <span>
              <span className="flex items-center gap-1.5 font-medium text-foreground">
                <FileDown className="size-3.5" /> Download the return note
              </span>
              <span className="block text-xs text-muted-foreground">
                Print it and send it with the goods for the supplier to sign
              </span>
            </span>
          </label>
          {problems.length > 0 && lines.length > 0 && <p className="text-xs text-destructive">{problems[0]}</p>}
          <Button type="button" className="w-full" onClick={submit} loading={create.isPending}>
            Record return
          </Button>
        </div>
      </aside>
    </div>
  );
}

function StepTitle({ n, title }: { n: number; title: string }) {
  return (
    <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
      <span className="grid size-5 place-items-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
        {n}
      </span>
      {title}
    </h2>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="truncate text-right font-medium tabular-nums text-foreground">{value}</dd>
    </div>
  );
}

function LineCard({
  line,
  product,
  price,
  pricesLoading,
  cost,
  onChange,
  onRemove,
}: {
  line: Line;
  product: Product | undefined;
  price: PurchasePrice | undefined;
  pricesLoading: boolean;
  cost: number;
  onChange: (patch: Partial<Line>) => void;
  onRemove: () => void;
}) {
  const priceNote = price
    ? price.source === 'SUPPLIER_BILL'
      ? `Bought at this on ${price.invoiceNumber}${price.purchaseDate ? `, ${formatDate(price.purchaseDate)}` : ''}`
      : price.source === 'OTHER_BILL'
        ? `From bill ${price.invoiceNumber} (another supplier)`
        : 'Product cost (no bill found)'
    : '';
  return (
    <li className="space-y-3 rounded-xl border border-border bg-background p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-foreground">{product?.name ?? 'Product'}</p>
          <p className="text-xs text-muted-foreground">
            {product?.productCode} · {product?.currentStock ?? 0} in stock
          </p>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 text-destructive hover:text-destructive"
          aria-label={`Remove ${product?.name ?? 'product'}`}
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[9rem_minmax(0,1fr)_8rem]">
        <div className="space-y-1.5">
          <Label>Quantity</Label>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9 shrink-0"
              aria-label="One less"
              disabled={line.quantity <= Math.max(1, line.serials.length)}
              onClick={() => onChange({ quantity: line.quantity - 1 })}
            >
              <Minus />
            </Button>
            <Input
              type="number"
              min={1}
              inputMode="numeric"
              className="text-center tabular-nums"
              value={line.quantity}
              onChange={(e) => onChange({ quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-9 shrink-0"
              aria-label="One more"
              disabled={!!product && line.quantity >= product.currentStock}
              onClick={() => onChange({ quantity: line.quantity + 1 })}
            >
              <Plus />
            </Button>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Purchase price per unit</Label>
          <Input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            className="tabular-nums"
            placeholder={pricesLoading ? 'Looking up…' : ''}
            value={line.cost ?? (Number.isFinite(cost) ? String(cost) : '')}
            onChange={(e) => onChange({ cost: e.target.value })}
          />
          <p className="truncate text-[11px] text-muted-foreground">
            {line.cost !== null && price && Number(line.cost) !== Number(price.unitCost) ? (
              <button
                type="button"
                className="font-medium text-primary hover:underline"
                onClick={() => onChange({ cost: null })}
              >
                Use the bill price {formatCurrency(price.unitCost)}
              </button>
            ) : (
              priceNote
            )}
          </p>
        </div>
        <div className="col-span-2 space-y-1.5 sm:col-span-1">
          <Label>Line value</Label>
          <p className="flex h-9 items-center justify-end rounded-md bg-muted/50 px-3 text-sm font-semibold tabular-nums">
            {Number.isFinite(cost) ? formatCurrency(cost * line.quantity) : '—'}
          </p>
        </div>
      </div>
      {product?.trackSerials && (
        <StockOutSerialsForProduct
          productId={line.productId}
          context="PURCHASE_RETURN"
          quantity={line.quantity}
          value={line.serials}
          onChange={(serials) => onChange({ serials, quantity: Math.max(line.quantity, serials.length) })}
          onStateChange={(scan) => onChange({ scan })}
          label="Serials going back to the supplier"
        />
      )}
    </li>
  );
}
