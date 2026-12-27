'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Check, Minus, Plus, Repeat2, ScanLine, ShieldAlert, ShieldCheck, Undo2, X } from 'lucide-react';
import { OrderDialogHeading, ORDER_FORM_CONTENT, ORDER_FORM_FOOTER } from '@/components/admin/order-dialog-heading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { useOrder } from '@/hooks/use-orders';
import { useCreateSalesReturn, useSalesReturnsForOrder, useUpdateSalesReturn } from '@/hooks/use-sales-returns';
import {
  useAssignOrderUnits,
  useOrderUnits,
  useProductUnits,
  useSerialSuggestions,
  useWarrantyExchange,
  useWarrantySwapFor,
} from '@/hooks/use-product-units';
import { useAllProducts } from '@/hooks/use-products';
import { HighlightedSerial } from '@/components/scan/highlighted-serial';
import { getErrorMessage } from '@/lib/api/error';
import { newIdempotencyKey, serialKey } from '@/lib/serial';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Order, OrderUnitLine, Product, ProductUnitCondition, SalesReturn } from '@/lib/api/types';

type Mode = 'CREDIT' | 'WARRANTY';
type Pick = { condition: ProductUnitCondition; note: string };
type SerialOption = { serialNumber: string; warrantyExpiresAt: string | null };

const compact = (text: string) => text.replace(/\s+/g, '').toUpperCase();

type FinderOption = { key: string; serialNumber: string; sub: ReactNode; disabledReason?: string };

/**
 * Type part of a serial, or scan it: matches show as you type, with the typed part marked.
 * Arrow keys and Enter pick; a scanner's Enter picks the exact or only match.
 */
function SerialFinder({
  id,
  text,
  onTextChange,
  options,
  onPick,
  placeholder,
  minChars = 1,
  loading,
  emptyText,
}: {
  id: string;
  text: string;
  onTextChange: (text: string) => void;
  options: FinderOption[];
  onPick: (key: string) => void;
  placeholder: string;
  minChars?: number;
  loading?: boolean;
  emptyText: string;
}) {
  const [active, setActive] = useState(0);
  const key = compact(text);
  const open = key.length >= minChars;
  const shown = open ? options.slice(0, 6) : [];
  const usable = shown.filter((o) => !o.disabledReason);

  function pick(option: FinderOption | undefined) {
    if (!option || option.disabledReason) return;
    onPick(option.key);
    onTextChange('');
    setActive(0);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (shown.length === 0) return;
      setActive((i) => (i + (event.key === 'ArrowDown' ? 1 : shown.length - 1)) % shown.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const exact = usable.find((o) => compact(o.serialNumber) === key);
      pick(
        exact ??
          (shown[active] && !shown[active].disabledReason
            ? shown[active]
            : usable.length === 1
              ? usable[0]
              : undefined),
      );
    } else if (event.key === 'Escape' && text) {
      event.stopPropagation();
      onTextChange('');
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <ScanLine className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-list`}
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(e) => {
            onTextChange(e.target.value);
            setActive(0);
          }}
          onKeyDown={onKeyDown}
          placeholder={placeholder}
          className={cn('h-11 pl-9 pr-9', text && 'font-mono')}
        />
        {text && (
          <button
            type="button"
            aria-label="Clear"
            onClick={() => onTextChange('')}
            className="absolute right-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          className="overflow-hidden rounded-lg border border-border bg-popover shadow-sm"
        >
          {shown.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-muted-foreground">{loading ? 'Searching' : emptyText}</li>
          ) : (
            shown.map((o, index) => (
              <li key={o.key} role="option" aria-selected={index === active} aria-disabled={!!o.disabledReason}>
                <button
                  type="button"
                  disabled={!!o.disabledReason}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => pick(o)}
                  className={cn(
                    'flex w-full items-center gap-3 px-3 py-2 text-left disabled:cursor-not-allowed disabled:opacity-55',
                    index === active && !o.disabledReason && 'bg-muted',
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-sm text-foreground">
                      <HighlightedSerial serial={o.serialNumber} search={text} />
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">{o.sub}</span>
                  </span>
                  {o.disabledReason && (
                    <span className="shrink-0 text-xs text-muted-foreground">{o.disabledReason}</span>
                  )}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Customer return, started from one order. Two kinds:
 * Return for credit: units of this order come back to stock, the customer is credited.
 * Warranty replacement: a defective unit comes back and a new one goes out; no money changes.
 * Only this order's own units and products can be picked.
 */
export function SalesReturnFormDialog({
  open,
  onOpenChange,
  orderId,
  editingReturn,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: string | null;
  editingReturn?: SalesReturn | null;
}) {
  const effectiveOrderId = editingReturn?.orderId ?? orderId;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={editingReturn ? 'Edit return' : 'Customer return'}
        mobileFullScreen
        className={`${ORDER_FORM_CONTENT} sm:max-w-2xl`}
        onInteractOutside={(event) => event.preventDefault()}
      >
        {open && effectiveOrderId && (
          <ReturnBody
            key={`${effectiveOrderId}:${editingReturn?.id ?? 'new'}`}
            orderId={effectiveOrderId}
            editingReturn={editingReturn ?? null}
            close={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReturnBody({
  orderId,
  editingReturn,
  close,
}: {
  orderId: string;
  editingReturn: SalesReturn | null;
  close: () => void;
}) {
  const { data: order, isLoading, dataUpdatedAt } = useOrder(orderId);
  const { data: units } = useOrderUnits(orderId);
  const [chosen, setChosen] = useState<Mode | null>(editingReturn ? 'CREDIT' : null);
  const creditAllowed = order?.status === 'COMPLETED';
  const swapAllowed = order?.status === 'DELIVERED' || order?.status === 'COMPLETED';
  const mode: Mode = chosen ?? (creditAllowed || !swapAllowed ? 'CREDIT' : 'WARRANTY');

  return (
    <>
      <OrderDialogHeading
        icon={mode === 'WARRANTY' ? Repeat2 : Undo2}
        tone="warning"
        title={editingReturn ? 'Edit return' : 'Customer return'}
        description={
          order
            ? `Order ${order.orderNumber} for ${order.dealer.businessName}. Only items from this order can come back.`
            : 'Loading the order'
        }
      />
      {isLoading || !order || !units ? (
        <div className="space-y-2" aria-busy="true" aria-label="Loading order">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      ) : !swapAllowed ? (
        <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Items can come back once the order is delivered.
        </p>
      ) : (
        <>
          {!editingReturn && (
            <div role="radiogroup" aria-label="Kind of return" className="grid gap-2 sm:grid-cols-2">
              <ModeCard
                active={mode === 'CREDIT'}
                disabled={!creditAllowed}
                onSelect={() => setChosen('CREDIT')}
                icon={Undo2}
                title="Return for credit"
                text={creditAllowed ? 'Back to stock, customer credited' : 'Complete the order first'}
              />
              <ModeCard
                active={mode === 'WARRANTY'}
                onSelect={() => setChosen('WARRANTY')}
                icon={Repeat2}
                title="Warranty replacement"
                text="Defective unit back, the same or another product out"
              />
            </div>
          )}
          {mode === 'CREDIT' ? (
            <CreditForm order={order} units={units} editingReturn={editingReturn} close={close} />
          ) : (
            <WarrantyForm order={order} units={units} now={dataUpdatedAt} close={close} />
          )}
        </>
      )}
    </>
  );
}

function ModeCard({
  active,
  disabled,
  onSelect,
  icon: Icon,
  title,
  text,
}: {
  active: boolean;
  disabled?: boolean;
  onSelect: () => void;
  icon: typeof Undo2;
  title: string;
  text: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex items-start gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        active ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50',
      )}
    >
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-lg',
          active ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
        )}
      >
        <Icon className="size-4" />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-foreground">{title}</span>
        <span className="block text-xs text-muted-foreground">{text}</span>
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Return for credit

function CreditForm({
  order,
  units,
  editingReturn,
  close,
}: {
  order: Order;
  units: OrderUnitLine[];
  editingReturn: SalesReturn | null;
  close: () => void;
}) {
  const { data: existingReturns } = useSalesReturnsForOrder(order.id);
  const createReturn = useCreateSalesReturn();
  const updateReturn = useUpdateSalesReturn();
  const pending = createReturn.isPending || updateReturn.isPending;

  // Serial picks keyed by serial number; loose counts are units without a serial.
  const [picks, setPicks] = useState<Record<string, Pick>>(() =>
    Object.fromEntries(
      (editingReturn?.serials ?? []).map((u) => [u.serialNumber, { condition: u.condition, note: u.faultNote ?? '' }]),
    ),
  );
  const [loose, setLoose] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const item of editingReturn?.items ?? []) {
      const withSerial = (editingReturn?.serials ?? []).filter((u) => u.productId === item.productId).length;
      map[item.productId] = Math.max(0, item.quantity - withSerial);
    }
    return map;
  });
  const [reason, setReason] = useState(editingReturn?.reason ?? '');
  const [returnDate, setReturnDate] = useState(
    () => editingReturn?.returnDate.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
  );
  const [showErrors, setShowErrors] = useState(false);
  const [find, setFind] = useState('');

  const rows = useMemo(() => {
    const returnedByOthers = new Map<string, number>();
    for (const r of existingReturns ?? []) {
      if (r.id === editingReturn?.id) continue;
      for (const item of r.items) {
        returnedByOthers.set(item.productId, (returnedByOthers.get(item.productId) ?? 0) + item.quantity);
      }
    }
    return order.items.map((item) => {
      const remaining = item.quantity - (returnedByOthers.get(item.productId) ?? 0);
      const line = units.find((l) => l.productId === item.productId);
      const options: SerialOption[] = [
        ...(line?.assigned ?? [])
          .filter((u) => u.status === 'SOLD')
          .map((u) => ({ serialNumber: u.serialNumber, warrantyExpiresAt: u.warrantyExpiresAt })),
        ...(editingReturn?.serials ?? [])
          .filter((u) => u.productId === item.productId)
          .map((u) => ({ serialNumber: u.serialNumber, warrantyExpiresAt: null })),
      ];
      return { item, line, remaining, options, looseMax: Math.max(0, remaining - options.length) };
    });
  }, [order.items, units, existingReturns, editingReturn]);

  const lines = rows.map((row) => {
    const picked = row.options.filter((o) => picks[o.serialNumber]);
    const looseCount = Math.min(loose[row.item.productId] ?? 0, row.looseMax);
    return { ...row, picked, looseCount, quantity: picked.length + looseCount };
  });
  const chosenLines = lines.filter((l) => l.quantity > 0);
  const refund = chosenLines.reduce((sum, l) => sum + Number(l.item.netUnitPrice) * l.quantity, 0);
  const missingNote = chosenLines.some((l) =>
    l.picked.some((o) => picks[o.serialNumber].condition === 'DEFECTIVE' && !picks[o.serialNumber].note.trim()),
  );

  function toggle(serial: string) {
    setPicks((prev) => {
      const next = { ...prev };
      if (next[serial]) delete next[serial];
      else next[serial] = { condition: 'GOOD', note: '' };
      return next;
    });
  }

  function submit() {
    setShowErrors(true);
    if (chosenLines.length === 0) return toast.error('Pick what came back');
    if (missingNote) return toast.error('Say what is wrong with each defective unit');
    if (!reason.trim()) return toast.error('Add a reason');
    const items = chosenLines.map((l) => ({
      productId: l.item.productId,
      quantity: l.quantity,
      ...(l.picked.length > 0 && {
        serials: l.picked.map((o) => ({
          serial: o.serialNumber,
          condition: picks[o.serialNumber].condition,
          faultNote: picks[o.serialNumber].note.trim() || undefined,
        })),
      }),
    }));
    const done = {
      onSuccess: () => {
        toast.success(editingReturn ? 'Return updated' : 'Return recorded, stock and credit updated');
        close();
      },
      onError: (error: unknown) => toast.error(getErrorMessage(error)),
    };
    if (editingReturn) {
      updateReturn.mutate({ id: editingReturn.id, orderId: order.id, reason: reason.trim(), returnDate, items }, done);
    } else {
      createReturn.mutate({ orderId: order.id, reason: reason.trim(), returnDate, items }, done);
    }
  }

  const anyLeft = lines.some((l) => l.remaining > 0);

  return (
    <>
      {!anyLeft ? (
        <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
          Everything on this order has already come back.
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm font-semibold text-foreground">What came back</p>
          {lines.some((l) => l.options.length > 0 && l.remaining > 0) && (
            <SerialFinder
              id="return-find"
              text={find}
              onTextChange={setFind}
              placeholder="Type or scan a serial from this order"
              emptyText="No serial on this order matches"
              options={lines
                .filter((l) => l.remaining > 0)
                .flatMap((l) =>
                  l.options
                    .filter((o) => compact(o.serialNumber).includes(compact(find)))
                    .map((o) => ({
                      key: o.serialNumber,
                      serialNumber: o.serialNumber,
                      sub: l.item.product.name,
                      disabledReason: picks[o.serialNumber] ? 'Picked' : undefined,
                    })),
                )}
              onPick={(serial) => toggle(serial)}
            />
          )}
          {lines.map((l) => (
            <div
              key={l.item.productId}
              className={cn(
                'rounded-xl border p-3.5',
                l.quantity > 0 ? 'border-primary/40 bg-primary/[0.03]' : 'border-border bg-card',
                l.remaining <= 0 && 'opacity-60',
              )}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <p className="min-w-0 font-medium text-foreground">{l.item.product.name}</p>
                <p className="text-xs text-muted-foreground">
                  {l.remaining <= 0
                    ? 'All returned'
                    : `${l.remaining} with the customer · ${formatCurrency(l.item.netUnitPrice)} each`}
                </p>
              </div>

              {l.options.length > 0 && l.remaining > 0 && (
                <ul className="mt-2.5 space-y-1.5">
                  {l.options.map((o) => {
                    const pick = picks[o.serialNumber];
                    return (
                      <li key={serialKey(o.serialNumber)} className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => toggle(o.serialNumber)}
                          aria-pressed={!!pick}
                          className={cn(
                            'flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors',
                            pick ? 'border-primary bg-card' : 'border-dashed border-border hover:bg-muted/50',
                          )}
                        >
                          <span
                            className={cn(
                              'grid size-5 shrink-0 place-items-center rounded border',
                              pick ? 'border-primary bg-primary text-primary-foreground' : 'border-border',
                            )}
                          >
                            {pick && <Check className="size-3.5" />}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-mono text-sm text-foreground">
                            {o.serialNumber}
                          </span>
                          {pick && (
                            <span
                              className={cn(
                                'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                                pick.condition === 'GOOD'
                                  ? 'bg-success/10 text-success'
                                  : 'bg-warning/15 text-warning-foreground dark:text-warning',
                              )}
                            >
                              {pick.condition === 'GOOD' ? 'Good' : 'Defective'}
                            </span>
                          )}
                        </button>
                        {pick && (
                          <div className="grid gap-1.5 pl-7 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-center">
                            <ConditionToggle
                              value={pick.condition}
                              onChange={(condition) =>
                                setPicks((prev) => ({
                                  ...prev,
                                  [o.serialNumber]: { ...prev[o.serialNumber], condition },
                                }))
                              }
                            />
                            <Input
                              value={pick.note}
                              onChange={(e) =>
                                setPicks((prev) => ({
                                  ...prev,
                                  [o.serialNumber]: { ...prev[o.serialNumber], note: e.target.value },
                                }))
                              }
                              placeholder={
                                pick.condition === 'DEFECTIVE' ? 'What is wrong, e.g. no display' : 'Note, optional'
                              }
                              aria-invalid={showErrors && pick.condition === 'DEFECTIVE' && !pick.note.trim()}
                              className="h-9 text-sm"
                              maxLength={500}
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {l.looseMax > 0 && (
                <div className="mt-2.5 flex items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground">
                    {l.options.length > 0 ? 'Units without a serial' : 'Quantity back'}
                  </span>
                  <Stepper
                    value={l.looseCount}
                    max={l.looseMax}
                    onChange={(n) => setLoose((prev) => ({ ...prev, [l.item.productId]: n }))}
                  />
                </div>
              )}
              {l.looseMax > 0 && l.line && l.item.product.trackSerials && !editingReturn && (
                <AddMissingSerial
                  order={order}
                  line={l.line}
                  onAdded={(serial) => setPicks((prev) => ({ ...prev, [serial]: { condition: 'GOOD', note: '' } }))}
                />
              )}

              {l.quantity > 0 && (
                <p className="mt-2 text-right text-xs text-muted-foreground">
                  {l.quantity} {l.quantity === 1 ? 'unit' : 'units'} ·{' '}
                  <span className="font-medium text-foreground">
                    {formatCurrency(Number(l.item.netUnitPrice) * l.quantity)} credit
                  </span>
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="return-reason">Reason</Label>
          <Input
            id="return-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Not selling, damaged, wrong model"
            aria-invalid={showErrors && !reason.trim()}
            maxLength={500}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="return-date">Return date</Label>
          <Input id="return-date" type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
        </div>
      </div>

      {refund > 0 && (
        <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3 text-sm">
          <span className="text-muted-foreground">
            Credit to {order.dealer.businessName}
            {Number(order.discount) > 0 && <span className="block text-xs">At the price paid after discount</span>}
          </span>
          <span className="text-lg font-semibold tabular-nums text-foreground">{formatCurrency(refund)}</span>
        </div>
      )}

      <DialogFooter className={ORDER_FORM_FOOTER}>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="button" onClick={submit} loading={pending} disabled={!anyLeft}>
          {editingReturn ? 'Save changes' : 'Record return'}
        </Button>
      </DialogFooter>
    </>
  );
}

function ConditionToggle({
  value,
  onChange,
}: {
  value: ProductUnitCondition;
  onChange: (value: ProductUnitCondition) => void;
}) {
  return (
    <div className="grid w-fit grid-cols-2 gap-0.5 rounded-lg border border-border bg-muted/60 p-0.5 text-xs">
      {(['GOOD', 'DEFECTIVE'] as const).map((condition) => (
        <button
          key={condition}
          type="button"
          onClick={() => onChange(condition)}
          aria-pressed={value === condition}
          className={cn(
            'rounded-md px-3 py-1.5 font-medium',
            value === condition
              ? condition === 'GOOD'
                ? 'bg-card text-success shadow-xs'
                : 'bg-card text-warning-foreground shadow-xs dark:text-warning'
              : 'text-muted-foreground',
          )}
        >
          {condition === 'GOOD' ? 'Good' : 'Defective'}
        </button>
      ))}
    </div>
  );
}

function Stepper({ value, max, onChange }: { value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center rounded-lg border border-border">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-9 rounded-r-none"
        aria-label="One less"
        disabled={value <= 0}
        onClick={() => onChange(value - 1)}
      >
        <Minus className="size-4" />
      </Button>
      <span className="w-10 text-center text-sm tabular-nums">{value}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-9 rounded-l-none"
        aria-label="One more"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus className="size-4" />
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Warranty replacement

function WarrantyForm({
  order,
  units,
  now,
  close,
}: {
  order: Order;
  units: OrderUnitLine[];
  now: number;
  close: () => void;
}) {
  const candidates = units.flatMap((line) =>
    line.assigned
      .filter((u) => u.status === 'SOLD' || u.status === 'ALLOCATED')
      .map((u) => ({ ...u, productId: line.productId, productName: line.product.name })),
  );
  const [unitId, setUnitId] = useState<string | null>(candidates.length === 1 ? candidates[0].id : null);
  const [fault, setFault] = useState('');
  const [reason, setReason] = useState('Warranty claim');
  const [serials, setSerials] = useState<string[]>([]);
  const [findOld, setFindOld] = useState('');
  const [findNew, setFindNew] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const [showErrors, setShowErrors] = useState(false);
  const swap = useWarrantySwapFor();
  const exchange = useWarrantyExchange(order.id);
  // Another product, when the same one isn't in stock: the invoice changes by the price difference.
  const [kind, setKind] = useState<'SAME' | 'OTHER'>('SAME');
  const [other, setOther] = useState<Product | null>(null);
  const [price, setPrice] = useState('');
  // Tracked lines with units sold before serials were kept.
  const missing = units.filter((line) => line.product.trackSerials && line.assigned.length < line.required);
  // A serial just added picks its unit once the refreshed list has it.
  const [pendingPick, setPendingPick] = useState<string | null>(null);
  if (pendingPick) {
    const added = candidates.find((c) => serialKey(c.serialNumber) === serialKey(pendingPick));
    if (added) {
      setPendingPick(null);
      setUnitId(added.id);
    }
  }

  const unit = candidates.find((c) => c.id === unitId) ?? null;
  const suggestions = useSerialSuggestions(unit ? findNew : '');
  const fresh = !suggestions.isFetching && suggestions.data?.query === compact(findNew);
  const newOptions: FinderOption[] = (fresh ? (suggestions.data?.units ?? []) : [])
    .filter((u) => u.product.id === unit?.productId && u.id !== unit?.id)
    .map((u) => ({
      key: u.serialNumber,
      serialNumber: u.serialNumber,
      sub: u.order ? `On ${u.order.orderNumber}, ${u.order.dealer.businessName}` : u.product.name,
      disabledReason: u.status !== 'IN_STOCK' ? 'Not in stock' : u.condition !== 'GOOD' ? 'Defective' : undefined,
    }));
  const inStock = useProductUnits(
    { productId: unit?.productId, status: 'IN_STOCK', condition: 'GOOD', limit: 6 },
    !!unit,
  );

  function submit() {
    setShowErrors(true);
    if (!unit) return toast.error('Pick the defective unit');
    if (!fault.trim()) return toast.error('Say what is wrong with it');
    if (serials.length !== 1) return toast.error('Scan or pick the replacement unit');
    if (kind === 'OTHER') {
      const charge = Number(price);
      if (!other) return toast.error('Pick the product to give instead');
      if (!Number.isFinite(charge) || charge < 0) return toast.error('Enter what the customer pays for it');
      exchange.mutate(
        {
          unitId: unit.id,
          replacementProductId: other.id,
          replacementSerial: serials[0],
          price: Math.round(charge * 100) / 100,
          reason: reason.trim(),
          faultNote: fault.trim(),
          idempotencyKey,
        },
        {
          onSuccess: (result) => {
            const change = Number(result.invoiceChange);
            toast.success(
              `${unit.serialNumber} exchanged for ${other.name} ${serials[0]}${
                change > 0
                  ? `, invoice up by ${formatCurrency(change)}`
                  : change < 0
                    ? `, invoice down by ${formatCurrency(-change)}`
                    : ', invoice unchanged'
              }`,
            );
            close();
          },
          onError: (error) => {
            toast.error(getErrorMessage(error));
            setIdempotencyKey(newIdempotencyKey());
          },
        },
      );
      return;
    }
    swap.mutate(
      {
        id: unit.id,
        data: { replacementSerial: serials[0], reason: reason.trim(), faultNote: fault.trim(), idempotencyKey },
      },
      {
        onSuccess: () => {
          toast.success(`${unit.serialNumber} replaced with ${serials[0]}`);
          close();
        },
        onError: (error) => {
          toast.error(getErrorMessage(error));
          setIdempotencyKey(newIdempotencyKey());
        },
      },
    );
  }

  return (
    <>
      {missing.map((line) => (
        <AddMissingSerial key={line.productId} order={order} line={line} onAdded={(serial) => setPendingPick(serial)} />
      ))}
      {candidates.length === 0 ? (
        missing.length === 0 && (
          <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
            Nothing on this order can be replaced under warranty.
          </p>
        )
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-foreground">Which unit is defective</p>
          {candidates.length > 3 && (
            <SerialFinder
              id="swap-find"
              text={findOld}
              onTextChange={setFindOld}
              placeholder="Type or scan the defective serial"
              emptyText="No serial on this order matches"
              options={candidates
                .filter((c) => compact(c.serialNumber).includes(compact(findOld)))
                .map((c) => ({ key: c.id, serialNumber: c.serialNumber, sub: c.productName }))}
              onPick={(id) => {
                setUnitId(id);
                setSerials([]);
              }}
            />
          )}
          <ul className="grid max-h-72 gap-1.5 overflow-y-auto" role="radiogroup" aria-label="Defective unit">
            {(unit && candidates.length > 3 ? [unit] : candidates).map((c) => {
              const expired = !!c.warrantyExpiresAt && new Date(c.warrantyExpiresAt).getTime() < now;
              const active = c.id === unitId;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setUnitId(c.id);
                      setSerials([]);
                    }}
                    className={cn(
                      'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors',
                      active ? 'border-primary bg-primary/5 ring-1 ring-primary' : 'border-border hover:bg-muted/50',
                    )}
                  >
                    <span
                      className={cn(
                        'grid size-4 shrink-0 place-items-center rounded-full border',
                        active ? 'border-primary' : 'border-muted-foreground/40',
                      )}
                    >
                      {active && <span className="size-2 rounded-full bg-primary" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-mono text-sm text-foreground">{c.serialNumber}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {c.productName}
                        {c.replacesSerial && ` · already a replacement for ${c.replacesSerial}`}
                      </span>
                    </span>
                    <span
                      className={cn(
                        'flex shrink-0 items-center gap-1 text-xs',
                        !c.warrantyExpiresAt ? 'text-muted-foreground' : expired ? 'text-destructive' : 'text-success',
                      )}
                    >
                      {expired ? <ShieldAlert className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
                      {!c.warrantyExpiresAt
                        ? 'No warranty date'
                        : expired
                          ? `Ended ${formatDate(c.warrantyExpiresAt)}`
                          : `Until ${formatDate(c.warrantyExpiresAt)}`}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {unit && (
        <div className="space-y-4 rounded-xl border border-border bg-muted/30 p-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="swap-fault">What is wrong with {unit.serialNumber}</Label>
            <Input
              id="swap-fault"
              value={fault}
              onChange={(e) => setFault(e.target.value)}
              placeholder="No display, lines on screen, no sound"
              aria-invalid={showErrors && !fault.trim()}
              maxLength={500}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <p className="text-sm font-medium text-foreground">What the customer gets</p>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="Replacement">
              {(
                [
                  ['SAME', `Another ${unit.productName}`],
                  ['OTHER', 'A different product'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={kind === value}
                  onClick={() => {
                    setKind(value);
                    setSerials([]);
                    setFindNew('');
                  }}
                  className={cn(
                    'truncate rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
                    kind === value
                      ? 'bg-card text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {kind === 'OTHER' ? (
            <OtherProductExchange
              order={order}
              unit={unit}
              product={other}
              onProduct={(next) => {
                setOther(next);
                setSerials([]);
                setFindNew('');
                const line = next ? order.items.find((i) => i.productId === next.id) : undefined;
                setPrice(next ? String(Number(line?.unitPrice ?? next.wholesalePrice)) : '');
              }}
              serials={serials}
              onSerials={setSerials}
              findNew={findNew}
              onFindNew={setFindNew}
              price={price}
              onPrice={setPrice}
            />
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="swap-new">Replacement unit given to the customer</Label>
              {serials.length === 1 ? (
                <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/5 px-3 py-2">
                  <Check className="size-4 shrink-0 text-success" />
                  <span className="min-w-0 flex-1 truncate font-mono text-sm font-medium text-foreground">
                    {serials[0]}
                  </span>
                  <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => setSerials([])}>
                    Change
                  </Button>
                </div>
              ) : (
                <SerialFinder
                  id="swap-new"
                  text={findNew}
                  onTextChange={setFindNew}
                  minChars={2}
                  loading={!fresh}
                  placeholder={`Type or scan a ${unit.productName} serial`}
                  emptyText={`No ${unit.productName} serial matches`}
                  options={newOptions}
                  onPick={(serial) => setSerials([serial])}
                />
              )}
              {serials.length === 0 && !findNew && (inStock.data?.data.length ?? 0) > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-xs text-muted-foreground">In stock:</span>
                  {inStock
                    .data!.data.filter((u) => u.id !== unit.id)
                    .map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => setSerials([u.serialNumber])}
                        className="rounded-full border border-border bg-card px-2.5 py-1 font-mono text-xs text-foreground hover:border-primary hover:text-primary"
                      >
                        {u.serialNumber}
                      </button>
                    ))}
                </div>
              )}
              {inStock.data && inStock.data.data.length === 0 && (
                <p className="text-xs text-destructive">
                  No good {unit.productName} in stock to give.{' '}
                  <button
                    type="button"
                    onClick={() => setKind('OTHER')}
                    className="font-medium text-primary underline-offset-2 hover:underline"
                  >
                    Give a different product
                  </button>
                </p>
              )}
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="swap-reason">Reason</Label>
            <Input
              id="swap-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              aria-invalid={showErrors && !reason.trim()}
              maxLength={500}
            />
          </div>
        </div>
      )}

      {unit && serials.length === 1 && kind === 'SAME' && (
        <div className="grid gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-muted-foreground">Comes back as defective</p>
            <p className="font-mono font-medium text-foreground">{unit.serialNumber}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Goes to {order.dealer.businessName}</p>
            <p className="font-mono font-medium text-foreground">{serials[0]}</p>
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            The new unit keeps the same warranty
            {unit.warrantyExpiresAt ? `, until ${formatDate(unit.warrantyExpiresAt)}` : ''}. Both serials show on
            {order.invoice ? ` invoice ${order.invoice.invoiceNumber}` : ' the invoice'} and on each unit&apos;s
            certificate. No stock count or money changes.
          </p>
        </div>
      )}

      <DialogFooter className={ORDER_FORM_FOOTER}>
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button
          type="button"
          onClick={submit}
          loading={swap.isPending || exchange.isPending}
          disabled={candidates.length === 0}
        >
          {kind === 'OTHER' ? 'Exchange unit' : 'Replace unit'}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Old orders sold before serials were kept: type the serial on the returned unit
 * to put it on this order. It is dated to the delivery, warranty counted from
 * then, so its certificate shows the full history. Then it can be returned.
 */
function AddMissingSerial({
  order,
  line,
  onAdded,
}: {
  order: Order;
  line: OrderUnitLine;
  onAdded: (serial: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const assign = useAssignOrderUnits(order.id);
  const without = line.required - line.assigned.length;
  const value = text.trim();

  function save() {
    if (!value) return;
    if (line.assigned.some((u) => serialKey(u.serialNumber) === serialKey(value))) {
      onAdded(value);
      setText('');
      return;
    }
    assign.mutate(
      {
        lines: [{ productId: line.productId, serials: [...line.assigned.map((u) => u.serialNumber), value] }],
        idempotencyKey,
      },
      {
        onSuccess: () => {
          toast.success(`${value} added to ${order.orderNumber}`);
          onAdded(value);
          setText('');
          setOpen(false);
          setIdempotencyKey(newIdempotencyKey());
        },
        onError: (error) => {
          toast.error(getErrorMessage(error));
          setIdempotencyKey(newIdempotencyKey());
        },
      },
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-2.5 flex w-full items-center gap-2 rounded-lg border border-dashed border-primary/40 bg-primary/[0.03] px-3 py-2 text-left text-sm text-primary hover:bg-primary/5"
      >
        <Plus className="size-4 shrink-0" />
        <span className="min-w-0">
          <span className="block font-medium">Add the serial of a returned {line.product.name}</span>
          <span className="block text-xs text-muted-foreground">
            {without} sold without a serial. It gets a certificate dated to the sale
          </span>
        </span>
      </button>
    );
  }
  return (
    <div className="mt-2.5 space-y-2 rounded-lg border border-primary/40 bg-card p-3">
      <Label htmlFor={`missing-${line.productId}`}>Serial on the returned {line.product.name}</Label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <ScanLine className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id={`missing-${line.productId}`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                save();
              }
            }}
            placeholder="Type or scan the serial"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            maxLength={200}
            className={cn('h-10 pl-9', value && 'font-mono')}
          />
        </div>
        <Button type="button" onClick={save} loading={assign.isPending} disabled={!value} className="h-10">
          Add
        </Button>
        <Button type="button" variant="ghost" className="h-10" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Recorded as sold on {order.orderNumber}
        {order.deliveredAt ? `, delivered ${formatDate(order.deliveredAt)}` : ''}, with warranty from that date.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Warranty replacement with a different product

/**
 * Pick another product from stock, its serial and what the customer pays
 * for it. Shows the price gap to the old unit and how the invoice changes:
 * the price can go down to match the old unit, so nothing more is owed.
 */
function OtherProductExchange({
  order,
  unit,
  product,
  onProduct,
  serials,
  onSerials,
  findNew,
  onFindNew,
  price,
  onPrice,
}: {
  order: Order;
  unit: { id: string; productId: string; productName: string; serialNumber: string };
  product: Product | null;
  onProduct: (product: Product | null) => void;
  serials: string[];
  onSerials: (serials: string[]) => void;
  findNew: string;
  onFindNew: (text: string) => void;
  price: string;
  onPrice: (price: string) => void;
}) {
  const [findProduct, setFindProduct] = useState('');
  const products = useAllProducts({ status: 'ACTIVE' });
  const needle = findProduct.trim().toLowerCase();
  const choices = (products.data?.data ?? [])
    .filter((p) => p.trackSerials && p.currentStock > 0 && p.id !== unit.productId)
    .filter(
      (p) =>
        !needle ||
        p.name.toLowerCase().includes(needle) ||
        p.productCode.toLowerCase().includes(needle) ||
        (p.brand ?? '').toLowerCase().includes(needle),
    )
    .slice(0, 6);

  const suggestions = useSerialSuggestions(product ? findNew : '');
  const fresh = !suggestions.isFetching && suggestions.data?.query === compact(findNew);
  const serialOptions: FinderOption[] = (fresh ? (suggestions.data?.units ?? []) : [])
    .filter((u) => u.product.id === product?.id)
    .map((u) => ({
      key: u.serialNumber,
      serialNumber: u.serialNumber,
      sub: u.order ? `On ${u.order.orderNumber}` : u.product.name,
      disabledReason: u.status !== 'IN_STOCK' ? 'Not in stock' : u.condition !== 'GOOD' ? 'Defective' : undefined,
    }));
  const inStock = useProductUnits(
    { productId: product?.id, status: 'IN_STOCK', condition: 'GOOD', limit: 6 },
    !!product,
  );

  const oldNet = Number(order.items.find((i) => i.productId === unit.productId)?.netUnitPrice ?? 0);
  const line = product ? order.items.find((i) => i.productId === product.id) : undefined;
  const listPrice = product ? Number(line?.unitPrice ?? product.wholesalePrice) : 0;
  const charge = price === '' ? NaN : Number(price);
  const valid = Number.isFinite(charge) && charge >= 0 && charge <= listPrice;
  const change = valid ? Math.round((charge - oldNet) * 100) / 100 : 0;
  const matchOld = Math.min(oldNet, listPrice);

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="exchange-product">Product given instead</Label>
        {product ? (
          <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/5 px-3 py-2">
            <Check className="size-4 shrink-0 text-success" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{product.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {product.productCode} · {formatCurrency(listPrice)} · {product.currentStock} in stock
              </span>
            </span>
            <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => onProduct(null)}>
              Change
            </Button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Input
              id="exchange-product"
              value={findProduct}
              onChange={(e) => setFindProduct(e.target.value)}
              placeholder="Product name, code or brand"
              autoComplete="off"
            />
            {products.isLoading ? (
              <Skeleton className="h-24 rounded-lg" />
            ) : choices.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {needle ? 'No product in stock matches' : 'No other serial-kept product is in stock'}
              </p>
            ) : (
              <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                {choices.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => {
                        onProduct(p);
                        setFindProduct('');
                      }}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/60"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-foreground">{p.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {p.productCode} · {p.currentStock} in stock
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-medium tabular-nums">
                        {formatCurrency(p.wholesalePrice)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {product && (
        <div className="space-y-1.5">
          <Label htmlFor="exchange-serial">{product.name} serial given to the customer</Label>
          {serials.length === 1 ? (
            <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/5 px-3 py-2">
              <Check className="size-4 shrink-0 text-success" />
              <span className="min-w-0 flex-1 truncate font-mono text-sm font-medium text-foreground">
                {serials[0]}
              </span>
              <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => onSerials([])}>
                Change
              </Button>
            </div>
          ) : (
            <SerialFinder
              id="exchange-serial"
              text={findNew}
              onTextChange={onFindNew}
              minChars={2}
              loading={!fresh}
              placeholder={`Type or scan a ${product.name} serial`}
              emptyText={`No ${product.name} serial matches`}
              options={serialOptions}
              onPick={(serial) => onSerials([serial])}
            />
          )}
          {serials.length === 0 && !findNew && (inStock.data?.data.length ?? 0) > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-xs text-muted-foreground">In stock:</span>
              {inStock.data!.data.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onSerials([u.serialNumber])}
                  className="rounded-full border border-border bg-card px-2.5 py-1 font-mono text-xs text-foreground hover:border-primary hover:text-primary"
                >
                  {u.serialNumber}
                </button>
              ))}
            </div>
          )}
          {inStock.data && inStock.data.data.length === 0 && (
            <p className="text-xs text-destructive">No serial of {product.name} is in stock and good</p>
          )}
        </div>
      )}

      {product && (
        <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
          <p className="text-sm font-semibold text-foreground">Price difference</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
            <dt className="text-muted-foreground">{unit.productName} cost them</dt>
            <dd className="text-right tabular-nums">{formatCurrency(oldNet)}</dd>
            <dt className="text-muted-foreground">{product.name} price</dt>
            <dd className="text-right tabular-nums">{formatCurrency(listPrice)}</dd>
            <dt className="font-medium text-foreground">Difference</dt>
            <dd
              className={cn(
                'text-right font-semibold tabular-nums',
                listPrice - oldNet > 0 ? 'text-warning-foreground dark:text-warning' : 'text-success',
              )}
            >
              {listPrice - oldNet > 0 ? '+' : ''}
              {formatCurrency(listPrice - oldNet)}
            </dd>
          </dl>
          <div className="space-y-1.5">
            <Label htmlFor="exchange-price">Customer pays for the {product.name}</Label>
            <Input
              id="exchange-price"
              type="number"
              inputMode="decimal"
              min={0}
              max={listPrice}
              step="0.01"
              value={price}
              onChange={(e) => onPrice(e.target.value)}
              aria-invalid={!valid}
              className="tabular-nums"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => onPrice(String(listPrice))}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs font-medium',
                  charge === listPrice ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted',
                )}
              >
                Full price {formatCurrency(listPrice)}
              </button>
              <button
                type="button"
                onClick={() => onPrice(String(matchOld))}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-xs font-medium',
                  charge === matchOld ? 'border-primary bg-primary/10 text-primary' : 'border-border hover:bg-muted',
                )}
              >
                Same as the old unit {formatCurrency(matchOld)}
              </button>
            </div>
            {!valid && (
              <p className="text-xs text-destructive">Enter an amount from 0 up to {formatCurrency(listPrice)}</p>
            )}
            {valid && listPrice - charge > 0 && (
              <p className="text-xs text-muted-foreground">
                Discount on the {product.name}: {formatCurrency(listPrice - charge)}
              </p>
            )}
          </div>
          {valid && (
            <p
              className={cn(
                'rounded-lg px-3 py-2 text-sm font-medium',
                change > 0
                  ? 'bg-warning/10 text-foreground'
                  : change < 0
                    ? 'bg-primary/5 text-foreground'
                    : 'bg-success/10 text-foreground',
              )}
            >
              {change > 0
                ? `Invoice ${order.invoice?.invoiceNumber ?? ''} goes up by ${formatCurrency(change)}: the customer owes that much more.`
                : change < 0
                  ? `Invoice ${order.invoice?.invoiceNumber ?? ''} goes down by ${formatCurrency(-change)}. If it was already paid, the extra shows as wallet credit.`
                  : `No price difference: invoice ${order.invoice?.invoiceNumber ?? ''} stays the same.`}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {unit.serialNumber} comes back as a defective {unit.productName} (its stock goes up by 1) and the{' '}
            {product.name} leaves stock. On the invoice, one {unit.productName} becomes one {product.name}. The new unit
            keeps the old warranty end date.
          </p>
        </div>
      )}
    </div>
  );
}
