'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Minus, Plus, Repeat2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { OrderDialogHeading } from '@/components/admin/order-dialog-heading';
import { SerialScanInput, type SerialScanState } from '@/components/scan/serial-scan-input';
import { useAllProducts } from '@/hooks/use-products';
import { usePurchasePrices, useReceiveReplacement } from '@/hooks/use-purchase-returns';
import { getErrorMessage } from '@/lib/api/error';
import type { PurchaseReturn } from '@/lib/api/types';
import { newIdempotencyKey } from '@/lib/serial';
import { cn, formatCurrency } from '@/lib/utils';

interface Line {
  key: string;
  productId: string;
  quantity: number;
  cost: string | null;
  serials: string[];
  scan: SerialScanState;
}

const OK_SCAN: SerialScanState = { ok: true, pending: false, problems: [] };
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });

/**
 * Goods the supplier sent back for a return. They need not be the same
 * product or price: each line goes into stock, and their value is added
 * back to what is owed (the return had taken its value off).
 */
export function ReceiveReplacementDialog({
  ret,
  onOpenChange,
}: {
  ret: PurchaseReturn | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={!!ret} onOpenChange={onOpenChange}>
      <DialogContent
        title="Replacement received"
        mobileFullScreen
        className="sm:max-w-2xl"
        onInteractOutside={(e) => e.preventDefault()}
      >
        {ret && <Body key={ret.id} ret={ret} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ ret, close }: { ret: PurchaseReturn; close: () => void }) {
  const products = useAllProducts({ status: 'ACTIVE' });
  const receive = useReceiveReplacement(ret.id);
  // Start with what went back; the user changes product, count or price as received.
  const [lines, setLines] = useState<Line[]>(() =>
    ret.items.map((item) => ({
      key: item.id,
      productId: item.productId,
      quantity: Math.max(1, Number(item.quantity) - receivedOf(ret, item.productId)),
      cost: null,
      serials: [],
      scan: OK_SCAN,
    })),
  );
  const [receivedDate, setReceivedDate] = useState(today());
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [key, setKey] = useState(newIdempotencyKey);
  const [adding, setAdding] = useState('');

  const productById = useMemo(() => new Map((products.data?.data ?? []).map((p) => [p.id, p])), [products.data]);
  const prices = usePurchasePrices(
    lines.map((l) => l.productId),
    ret.supplierId,
  );
  const priceOf = (id: string) => (prices.data ?? []).find((p) => p.productId === id);
  const costOf = (l: Line) => (l.cost !== null ? Number(l.cost) : Number(priceOf(l.productId)?.unitCost ?? NaN));
  const value = lines.reduce((sum, l) => sum + (Number.isFinite(costOf(l)) ? costOf(l) * l.quantity : 0), 0);
  const already = (ret.replacements ?? []).reduce((sum, r) => sum + Number(r.totalAmount), 0);
  const gap = Math.round((Number(ret.totalAmount) - already - value) * 100) / 100;
  const update = (k: string, patch: Partial<Line>) =>
    setLines((all) => all.map((l) => (l.key === k ? { ...l, ...patch } : l)));

  const problem =
    lines.length === 0
      ? 'Add what the supplier sent'
      : lines.find((l) => !Number.isFinite(costOf(l)) || costOf(l) < 0)
        ? 'Enter a price for each line'
        : lines.find((l) => !l.scan.ok || l.scan.pending)
          ? 'Check the serials marked in red'
          : null;

  function submit() {
    if (problem) return toast.error(problem);
    receive.mutate(
      {
        receivedDate,
        reference: reference.trim() || undefined,
        notes: notes.trim() || undefined,
        idempotencyKey: key,
        items: lines.map((l) => ({
          productId: l.productId,
          quantity: l.quantity,
          unitCost: Math.round(costOf(l) * 100) / 100,
          ...(l.serials.length > 0 && { serials: l.serials }),
        })),
      },
      {
        onSuccess: () => {
          toast.success(`Replacement recorded: ${formatCurrency(value)} in stock and added back to what you owe`);
          close();
        },
        onError: (error) => {
          toast.error(getErrorMessage(error));
          setKey(newIdempotencyKey());
        },
      },
    );
  }

  return (
    <>
      <OrderDialogHeading
        icon={Repeat2}
        tone="success"
        title="Replacement received"
        description={`${ret.supplier?.name ?? 'Supplier'} sent goods for return ${ret.returnNumber}. They can be other products at other prices.`}
      />
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="rep-date">Received on</Label>
            <Input
              id="rep-date"
              type="date"
              value={receivedDate}
              max={today()}
              onChange={(e) => setReceivedDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rep-ref">Supplier note or bill no. (optional)</Label>
            <Input id="rep-ref" value={reference} maxLength={100} onChange={(e) => setReference(e.target.value)} />
          </div>
        </div>

        <ul className="space-y-3">
          {lines.map((line) => {
            const product = productById.get(line.productId);
            return (
              <li key={line.key} className="space-y-3 rounded-xl border border-border bg-background p-3">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Label>Product received</Label>
                    <Select
                      value={line.productId}
                      onValueChange={(productId) =>
                        update(line.key, { productId, cost: null, serials: [], scan: OK_SCAN })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select product" />
                      </SelectTrigger>
                      <SelectContent searchable searchPlaceholder="Search products…">
                        {(products.data?.data ?? []).map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-9 shrink-0 text-destructive hover:text-destructive"
                    aria-label="Remove line"
                    onClick={() => setLines((all) => all.filter((l) => l.key !== line.key))}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-2 gap-3">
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
                        onClick={() => update(line.key, { quantity: line.quantity - 1 })}
                      >
                        <Minus />
                      </Button>
                      <Input
                        type="number"
                        min={1}
                        className="text-center tabular-nums"
                        value={line.quantity}
                        onChange={(e) =>
                          update(line.key, { quantity: Math.max(1, Math.floor(Number(e.target.value) || 1)) })
                        }
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="size-9 shrink-0"
                        aria-label="One more"
                        onClick={() => update(line.key, { quantity: line.quantity + 1 })}
                      >
                        <Plus />
                      </Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Value per unit</Label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      className="tabular-nums"
                      value={line.cost ?? (Number.isFinite(costOf(line)) ? String(costOf(line)) : '')}
                      onChange={(e) => update(line.key, { cost: e.target.value })}
                    />
                  </div>
                </div>
                {product?.trackSerials && (
                  <div className="space-y-1.5">
                    <Label>New serials</Label>
                    <SerialScanInput
                      productId={line.productId}
                      context="RECEIVE"
                      value={line.serials}
                      max={line.quantity}
                      onChange={(serials) =>
                        update(line.key, { serials, quantity: Math.max(line.quantity, serials.length) })
                      }
                      onStateChange={(scan) => update(line.key, { scan })}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <Select
          value={adding}
          onValueChange={(productId) => {
            setLines((all) => [
              ...all,
              { key: `${productId}-${Date.now()}`, productId, quantity: 1, cost: null, serials: [], scan: OK_SCAN },
            ]);
            setAdding('');
          }}
        >
          <SelectTrigger aria-label="Add another product">
            <SelectValue placeholder="Add another product" />
          </SelectTrigger>
          <SelectContent searchable searchPlaceholder="Search products…">
            {(products.data?.data ?? []).map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="space-y-1.5">
          <Label htmlFor="rep-notes">Note (optional)</Label>
          <Input id="rep-notes" value={notes} maxLength={500} onChange={(e) => setNotes(e.target.value)} />
        </div>

        <dl className="grid gap-1.5 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-sm">
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Returned goods</dt>
            <dd className="tabular-nums">{formatCurrency(ret.totalAmount)}</dd>
          </div>
          {already > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Replaced before</dt>
              <dd className="tabular-nums">{formatCurrency(already)}</dd>
            </div>
          )}
          <div className="flex justify-between">
            <dt className="text-muted-foreground">Received now</dt>
            <dd className="font-medium tabular-nums">{formatCurrency(value)}</dd>
          </div>
          <div className="flex justify-between border-t border-primary/20 pt-1.5">
            <dt className="font-medium">
              {gap > 0 ? 'Still credited to you' : gap < 0 ? 'You owe more' : 'Fully replaced'}
            </dt>
            <dd
              className={cn(
                'font-semibold tabular-nums',
                gap < 0 ? 'text-warning-foreground dark:text-warning' : 'text-success',
              )}
            >
              {formatCurrency(Math.abs(gap))}
            </dd>
          </div>
        </dl>
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="button" onClick={submit} loading={receive.isPending}>
          Record replacement
        </Button>
      </div>
    </>
  );
}

function receivedOf(ret: PurchaseReturn, productId: string) {
  return (ret.replacements ?? [])
    .flatMap((r) => r.items)
    .filter((i) => i.productId === productId)
    .reduce((sum, i) => sum + Number(i.quantity), 0);
}
