'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Check, Info, Minus, PackageX, Plus, ScanLine, Search } from 'lucide-react';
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
import {
  useCreatePurchaseReturn,
  usePurchaseReturnsForPurchase,
  useUpdatePurchaseReturn,
} from '@/hooks/use-purchase-returns';
import { useStockOutSerialRule } from '@/components/scan/stock-out-serials-field';
import { SerialScanInput, type SerialScanState } from '@/components/scan/serial-scan-input';
import { getErrorMessage } from '@/lib/api/error';
import { serialKey } from '@/lib/serial';
import { businessToday, cn, formatCurrency } from '@/lib/utils';
import type { Purchase, PurchaseReturn, PurchaseUnitRow } from '@/lib/api/types';

const REASONS = ['Faulty on arrival', 'Damaged in transit', 'Wrong model', 'Not working'];

interface Line {
  productId: string;
  name: string;
  code?: string | null;
  unitCost: number;
  bought: number;
  /** Still allowed to go back on this bill (the edited return's own units count back in). */
  returnable: number;
  trackSerials: boolean;
  /** Units of this bill still on the shelf, plus the edited return's own. */
  units: PurchaseUnitRow[];
}

interface Pick {
  ticked: string[];
  extra: string[];
  loose: number;
}

const EMPTY: Pick = { ticked: [], extra: [], loose: 0 };

/**
 * Sends goods from one purchase bill back to its supplier. Each product on
 * the bill gets a card: tick the serials going back from the units this bill
 * brought in, scan one that isn't listed, or count units without a serial.
 * The server checks every serial again on save.
 */
export function PurchaseReturnFormDialog({
  open,
  onOpenChange,
  purchase,
  editingReturn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  purchase: Purchase | null;
  editingReturn?: PurchaseReturn | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={editingReturn ? 'Edit return' : 'Return goods'} className="max-w-2xl" mobileFullScreen>
        {open && purchase && (
          <ReturnBody
            key={`${purchase.id}:${editingReturn?.id ?? 'new'}`}
            purchase={purchase}
            editingReturn={editingReturn ?? null}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReturnBody({
  purchase,
  editingReturn,
  onDone,
}: {
  purchase: Purchase;
  editingReturn: PurchaseReturn | null;
  onDone: () => void;
}) {
  const isEdit = !!editingReturn;
  const createReturn = useCreatePurchaseReturn();
  const updateReturn = useUpdatePurchaseReturn();
  const pending = createReturn.isPending || updateReturn.isPending;
  const { data: existingReturns, isLoading: returnsLoading } = usePurchaseReturnsForPurchase(purchase.id);

  const lines = useMemo<Line[]>(() => {
    const byProduct = new Map<string, Line>();
    for (const item of purchase.items) {
      const line = byProduct.get(item.productId);
      if (line) {
        line.bought += item.quantity;
        continue;
      }
      byProduct.set(item.productId, {
        productId: item.productId,
        name: item.product?.name ?? 'Product',
        code: item.product?.productCode,
        unitCost: Number(item.unitCost),
        bought: item.quantity,
        returnable: 0,
        trackSerials: !!item.product?.trackSerials,
        units: [],
      });
    }
    const returned = new Map<string, number>();
    for (const r of existingReturns ?? []) {
      if (r.id === editingReturn?.id) continue;
      for (const item of r.items) returned.set(item.productId, (returned.get(item.productId) ?? 0) + item.quantity);
    }
    const ownSerials = new Set((editingReturn?.units ?? []).map((u) => serialKey(u.serialNumber)));
    for (const unit of purchase.units ?? []) {
      const line = byProduct.get(unit.productId);
      if (!line) continue;
      if (unit.status === 'IN_STOCK' || ownSerials.has(serialKey(unit.serialNumber))) {
        line.units.push(unit);
        line.trackSerials = true;
      }
    }
    for (const unit of editingReturn?.units ?? []) {
      const line = byProduct.get(unit.productId);
      if (line && !line.units.some((u) => serialKey(u.serialNumber) === serialKey(unit.serialNumber))) {
        line.units.push({ ...unit, status: 'RETURNED_TO_SUPPLIER' });
      }
    }
    // Units of this bill already sold, on an order or written off can't go back.
    const gone = new Map<string, number>();
    for (const unit of purchase.units ?? []) {
      if (unit.status === 'SOLD' || unit.status === 'ALLOCATED' || unit.status === 'WRITTEN_OFF') {
        gone.set(unit.productId, (gone.get(unit.productId) ?? 0) + 1);
      }
    }
    for (const line of byProduct.values()) {
      line.returnable = Math.max(
        0,
        line.bought - (returned.get(line.productId) ?? 0) - (gone.get(line.productId) ?? 0),
      );
      // Faulty units first: those are usually the ones going back.
      line.units.sort((a, b) => Number(b.condition === 'DEFECTIVE') - Number(a.condition === 'DEFECTIVE'));
    }
    return [...byProduct.values()];
  }, [purchase, existingReturns, editingReturn]);

  // Start from the edited return, if any.
  const [picks, setPicks] = useState<Record<string, Pick>>(() => {
    if (!editingReturn) return {};
    const start: Record<string, Pick> = {};
    for (const item of editingReturn.items) {
      const serials = (editingReturn.units ?? [])
        .filter((u) => u.productId === item.productId)
        .map((u) => u.serialNumber);
      start[item.productId] = { ticked: serials, extra: [], loose: Math.max(0, item.quantity - serials.length) };
    }
    return start;
  });
  const [scanStates, setScanStates] = useState<Record<string, SerialScanState>>({});
  const [reason, setReason] = useState(editingReturn?.reason ?? '');
  const [returnDate, setReturnDate] = useState(editingReturn?.returnDate.slice(0, 10) ?? businessToday());
  const [error, setError] = useState<string | null>(null);

  const pickOf = (productId: string) => picks[productId] ?? EMPTY;
  const qtyOf = (productId: string) => {
    const p = pickOf(productId);
    return p.ticked.length + p.extra.length + p.loose;
  };
  function update(productId: string, change: (p: Pick) => Pick) {
    setError(null);
    setPicks((prev) => ({ ...prev, [productId]: change(prev[productId] ?? EMPTY) }));
  }

  const chosen = lines.filter((l) => qtyOf(l.productId) > 0);
  const units = chosen.reduce((s, l) => s + qtyOf(l.productId), 0);
  const credit = chosen.reduce((s, l) => s + qtyOf(l.productId) * l.unitCost, 0);
  const anyReturnable = lines.some((l) => l.returnable > 0);

  function submit() {
    if (units === 0) return setError('Pick at least one unit to send back');
    const over = chosen.find((l) => qtyOf(l.productId) > l.returnable);
    if (over) return setError(`Only ${over.returnable} ${over.name} can go back on this bill`);
    if (!reason.trim()) return setError('Give a reason for the return');
    const badScan = chosen.find((l) => {
      const s = scanStates[l.productId];
      return pickOf(l.productId).extra.length > 0 && s && (!s.ok || s.pending);
    });
    if (badScan) return setError(`Fix the serials marked in red for ${badScan.name}`);

    const items = chosen.map((l) => {
      const p = pickOf(l.productId);
      const serials = [...p.ticked, ...p.extra];
      return { productId: l.productId, quantity: qtyOf(l.productId), ...(serials.length > 0 && { serials }) };
    });
    const body = { reason: reason.trim(), returnDate, items };
    if (editingReturn) {
      updateReturn.mutate(
        { id: editingReturn.id, ...body },
        {
          onSuccess: () => {
            toast.success('Return updated');
            onDone();
          },
          onError: (e) => setError(getErrorMessage(e)),
        },
      );
    } else {
      createReturn.mutate(
        { purchaseId: purchase.id, ...body },
        {
          onSuccess: (saved) => {
            toast.success(
              `Return ${saved.returnNumber ?? ''} recorded, stock and supplier balance updated`.replace('  ', ' '),
            );
            onDone();
          },
          onError: (e) => setError(getErrorMessage(e)),
        },
      );
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {isEdit ? `Edit return ${editingReturn.returnNumber}` : `Return goods to ${purchase.supplier.name}`}
        </DialogTitle>
        <DialogDescription>
          From bill {purchase.invoiceNumber}. Pick the units going back; they leave stock and the supplier owes you for
          them
        </DialogDescription>
      </DialogHeader>

      {returnsLoading ? (
        <p className="text-sm text-muted-foreground">Checking what can still go back…</p>
      ) : !anyReturnable ? (
        <p className="rounded-xl border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Nothing on this bill can go back; it is sold, on orders or already returned
        </p>
      ) : (
        <div className="space-y-3">
          {lines.map((line) => (
            <LineCard
              key={line.productId}
              line={line}
              purchaseId={purchase.id}
              pick={pickOf(line.productId)}
              onChange={(change) => update(line.productId, change)}
              onScanState={(state) => setScanStates((prev) => ({ ...prev, [line.productId]: state }))}
              editing={isEdit}
            />
          ))}
        </div>
      )}

      <div className="space-y-3 border-t border-border pt-4">
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Reason</p>
          <div className="flex flex-wrap gap-1.5">
            {REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setReason(r);
                  setError(null);
                }}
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
            value={reason}
            onChange={(e) => {
              setReason(e.target.value);
              setError(null);
            }}
            placeholder="Or write the reason"
            aria-label="Reason"
          />
        </div>
        <label className="grid gap-1.5 text-sm font-medium sm:max-w-48">
          Return date
          <Input type="date" value={returnDate} max={businessToday()} onChange={(e) => setReturnDate(e.target.value)} />
        </label>
      </div>

      {units > 0 && (
        <div className="space-y-1 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5 text-sm">
          {chosen.map((l) => {
            const p = pickOf(l.productId);
            const serialCount = p.ticked.length + p.extra.length;
            return (
              <div key={l.productId} className="flex justify-between gap-3 text-muted-foreground">
                <span className="min-w-0 truncate">
                  {qtyOf(l.productId)} × {l.name}
                  {serialCount > 0 && ` · ${serialCount} with serial`}
                </span>
                <span className="shrink-0 tabular-nums">{formatCurrency(qtyOf(l.productId) * l.unitCost)}</span>
              </div>
            );
          })}
          <div className="flex justify-between gap-3 border-t border-primary/20 pt-1.5 font-semibold text-foreground">
            <span>
              {units} {units === 1 ? 'unit' : 'units'} back, {purchase.supplier.name} owes you
            </span>
            <span className="shrink-0 tabular-nums">{formatCurrency(credit)}</span>
          </div>
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
        >
          {error}
        </p>
      )}

      {/* Stays in reach above the keyboard on phones. */}
      <DialogFooter className="sticky bottom-0 -mx-5 -mb-5 border-t border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 max-sm:flex-col-reverse sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button type="button" loading={pending} disabled={!anyReturnable || units === 0} onClick={submit}>
          {isEdit ? 'Save changes' : units > 0 ? `Return ${units} ${units === 1 ? 'unit' : 'units'}` : 'Return goods'}
        </Button>
      </DialogFooter>
    </>
  );
}

function LineCard({
  line,
  purchaseId,
  pick,
  onChange,
  onScanState,
  editing,
}: {
  line: Line;
  purchaseId: string;
  pick: Pick;
  onChange: (change: (p: Pick) => Pick) => void;
  onScanState: (state: SerialScanState) => void;
  editing: boolean;
}) {
  const [filter, setFilter] = useState('');
  const [scanOpen, setScanOpen] = useState(pick.extra.length > 0);
  const qty = pick.ticked.length + pick.extra.length + pick.loose;
  const left = line.returnable - qty;
  const done = line.returnable === 0;
  // How many may go without a serial: the shelf's unserialized units (server rule).
  const rule = useStockOutSerialRule(line.productId, qty, line.trackSerials && !editing);
  // A new serial scanned here is one of those unserialized units, so it uses up the same room.
  const looseCap = line.trackSerials && rule ? Math.max(0, rule.row.gap - pick.extra.length) : line.returnable;
  const looseMax = Math.max(0, Math.min(pick.loose + left, looseCap));
  const tickedKeys = new Set(pick.ticked.map(serialKey));
  const shown = filter.trim()
    ? line.units.filter((u) => serialKey(u.serialNumber).includes(serialKey(filter)))
    : line.units;
  const listedKeys = useMemo(() => line.units.map((u) => serialKey(u.serialNumber)), [line.units]);

  function toggle(serial: string) {
    onChange((p) => {
      const key = serialKey(serial);
      if (p.ticked.some((s) => serialKey(s) === key))
        return { ...p, ticked: p.ticked.filter((s) => serialKey(s) !== key) };
      if (p.ticked.length + p.extra.length + p.loose >= line.returnable) {
        // Full: swap a unit without a serial for this one, if any.
        return p.loose > 0 ? { ...p, loose: p.loose - 1, ticked: [...p.ticked, serial] } : p;
      }
      return { ...p, ticked: [...p.ticked, serial] };
    });
  }

  return (
    <div className={cn('rounded-xl border p-3', qty > 0 ? 'border-primary/40 bg-primary/[0.03]' : 'border-border')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-medium text-foreground">{line.name}</p>
          <p className="text-xs text-muted-foreground">
            {line.code ? `${line.code} · ` : ''}
            {line.bought} bought · {done ? 'none left to send back' : `${line.returnable} can go back`} ·{' '}
            {formatCurrency(line.unitCost)} each
          </p>
        </div>
        {qty > 0 && (
          <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground tabular-nums">
            {qty} going back
          </span>
        )}
      </div>

      {!done && (
        <div className="mt-3 space-y-3">
          {line.units.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">
                  Serials from this bill in stock · {line.units.length}
                </p>
                {pick.ticked.length > 0 && (
                  <button
                    type="button"
                    className="text-xs text-muted-foreground underline-offset-2 hover:underline"
                    onClick={() => onChange((p) => ({ ...p, ticked: [] }))}
                  >
                    Untick all
                  </button>
                )}
              </div>
              {line.units.length > 8 && (
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={filter}
                    onChange={(e) => setFilter(e.target.value)}
                    placeholder="Find a serial"
                    className={cn('h-8 pl-8 text-sm', filter && 'font-mono')}
                    aria-label={`Find a serial of ${line.name}`}
                  />
                </div>
              )}
              <ul className="grid max-h-56 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                {shown.map((unit) => {
                  const on = tickedKeys.has(serialKey(unit.serialNumber));
                  const blocked = !on && left <= 0 && pick.loose === 0;
                  return (
                    <li key={unit.id}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        disabled={blocked}
                        onClick={() => toggle(unit.serialNumber)}
                        className={cn(
                          'flex w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors disabled:opacity-50',
                          on ? 'border-primary bg-primary/10' : 'border-border bg-card hover:bg-muted/50',
                        )}
                      >
                        <span
                          className={cn(
                            'grid size-4 shrink-0 place-items-center rounded border',
                            on ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                          )}
                        >
                          {on && <Check className="size-3" />}
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
                          {unit.serialNumber}
                        </span>
                        {unit.condition === 'DEFECTIVE' && (
                          <span className="shrink-0 rounded-full bg-destructive/10 px-1.5 py-0.5 text-[10px] font-medium text-destructive">
                            Faulty
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
                {shown.length === 0 && (
                  <li className="text-xs text-muted-foreground sm:col-span-2">No serial matches {filter}</li>
                )}
              </ul>
            </div>
          )}

          {line.trackSerials &&
            (scanOpen ? (
              <div className="space-y-1.5 rounded-lg border border-dashed border-border p-2.5">
                <div>
                  <p className="text-xs font-semibold text-foreground">Serial not in the list</p>
                  <p className="text-[11px] text-muted-foreground">
                    A serial the system has never seen is registered to this bill and sent back in the same step
                  </p>
                </div>
                <SerialScanInput
                  productId={line.productId}
                  context="PURCHASE_RETURN"
                  purchaseId={purchaseId}
                  value={pick.extra}
                  onChange={(next) =>
                    onChange((p) => ({
                      ...p,
                      // A listed serial typed here just gets ticked.
                      ticked: [
                        ...p.ticked,
                        ...next.filter(
                          (s) =>
                            listedKeys.includes(serialKey(s)) && !p.ticked.some((t) => serialKey(t) === serialKey(s)),
                        ),
                      ],
                      extra: next.filter((s) => !listedKeys.includes(serialKey(s))),
                    }))
                  }
                  max={Math.max(pick.extra.length, pick.extra.length + left)}
                  onStateChange={onScanState}
                  placeholder="Scan or type the serial, then Enter"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setScanOpen(true)}
                disabled={left <= 0}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
              >
                <ScanLine className="size-3.5" />
                Scan a serial not listed, new ones get registered
              </button>
            ))}

          {(looseMax > 0 || pick.loose > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">
                  {line.trackSerials ? 'Units without a serial' : 'Units going back'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {line.trackSerials
                    ? `Up to ${looseMax} on the shelf have no serial`
                    : `Up to ${line.returnable} from this bill`}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9"
                  aria-label="One less"
                  disabled={pick.loose <= 0}
                  onClick={() => onChange((p) => ({ ...p, loose: p.loose - 1 }))}
                >
                  <Minus />
                </Button>
                <span className="w-8 text-center font-semibold tabular-nums">{pick.loose}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9"
                  aria-label="One more"
                  disabled={pick.loose >= looseMax}
                  onClick={() => onChange((p) => ({ ...p, loose: p.loose + 1 }))}
                >
                  <Plus />
                </Button>
              </div>
            </div>
          )}

          {line.trackSerials && line.units.length === 0 && looseMax === 0 && pick.extra.length === 0 && (
            <p className="flex gap-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" />
              None of this bill&apos;s units are listed in stock. Scan the serial of the unit going back; a new one is
              registered as you save
            </p>
          )}
        </div>
      )}
      {done && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <PackageX className="size-3.5" /> Sold, on orders or already sent back
        </p>
      )}
    </div>
  );
}
