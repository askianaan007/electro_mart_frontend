'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { SerialScanInput, type SerialScanState } from '@/components/scan/serial-scan-input';
import { useSetUnitCondition, useSupplierReplacement, useUpdateUnit, useWarrantySwap } from '@/hooks/use-product-units';
import { getErrorMessage } from '@/lib/api/error';
import type { UnitDetail } from '@/lib/api/types';
import { newIdempotencyKey } from '@/lib/serial';

type Unit = UnitDetail['unit'];
type DialogProps = { unit: Unit; open: boolean; onOpenChange: (open: boolean) => void };
type BodyProps = { unit: Unit; close: () => void };

const IDLE: SerialScanState = { ok: true, pending: false, problems: [] };

function dateInput(value: string | null | undefined) {
  return value ? value.slice(0, 10) : '';
}

/**
 * Dialog content unmounts while closed, so each body below starts from fresh
 * state every time the dialog opens, no reset effects needed.
 */
function Frame({
  open,
  onOpenChange,
  title,
  description,
  info,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: React.ReactNode;
  /** The finer points, behind an info button beside the title: short lines. */
  info?: string[];
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} className="sm:max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>{title}</DialogTitle>
            {info && (
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label="What happens"
                    className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Info className="size-4" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 p-3 text-sm">
                  <p className="mb-1.5 font-medium text-foreground">What happens</p>
                  <ul className="space-y-1.5 text-muted-foreground">
                    {info.map((line) => (
                      <li key={line} className="flex gap-2">
                        <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-muted-foreground/60" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </PopoverContent>
              </Popover>
            )}
          </div>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}

function Footer({
  close,
  onSubmit,
  submitLabel,
  pending,
  disabled,
  destructive,
}: {
  close: () => void;
  onSubmit: () => void;
  submitLabel: string;
  pending: boolean;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <DialogFooter>
      <Button type="button" variant="outline" onClick={close}>
        Cancel
      </Button>
      <Button
        type="button"
        variant={destructive ? 'destructive' : 'default'}
        onClick={onSubmit}
        loading={pending}
        disabled={disabled}
      >
        {submitLabel}
      </Button>
    </DialogFooter>
  );
}

// ---------------------------------------------------------------------------

export function CorrectSerialDialog({ unit, open, onOpenChange }: DialogProps) {
  return (
    <Frame
      open={open}
      onOpenChange={onOpenChange}
      title="Correct serial number"
      description="Only for a typo on a unit that never went on an order. The old value stays in the history."
    >
      <CorrectSerialBody unit={unit} close={() => onOpenChange(false)} />
    </Frame>
  );
}

function CorrectSerialBody({ unit, close }: BodyProps) {
  const [serial, setSerial] = useState(unit.serialNumber);
  const [reason, setReason] = useState('');
  const update = useUpdateUnit(unit.id);
  return (
    <>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="correct-serial">Serial number</Label>
          <Input id="correct-serial" value={serial} onChange={(e) => setSerial(e.target.value)} className="font-mono" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="correct-reason">Reason</Label>
          <Input
            id="correct-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Typed 0 instead of O"
            maxLength={500}
          />
        </div>
      </div>
      <Footer
        close={close}
        submitLabel="Save correction"
        pending={update.isPending}
        disabled={!serial.trim() || serial.trim() === unit.serialNumber || !reason.trim()}
        onSubmit={() =>
          update.mutate(
            { serialNumber: serial.trim(), reason: reason.trim() },
            {
              onSuccess: () => {
                toast.success('Serial corrected');
                close();
              },
              onError: (error) => toast.error(getErrorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

// ---------------------------------------------------------------------------

export function WarrantyDialog({ unit, open, onOpenChange }: DialogProps) {
  return (
    <Frame
      open={open}
      onOpenChange={onOpenChange}
      title="Edit warranty"
      description="Start it from the day the customer sold the unit, or set the dates by hand. Dates set here are kept; later delivery-date changes won't overwrite them."
    >
      <WarrantyBody unit={unit} close={() => onOpenChange(false)} />
    </Frame>
  );
}

/** Local yyyy-mm-dd plus whole months, the same way the server counts them. */
function addMonthsLocal(day: string, months: number) {
  const [y, m, d] = day.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return first;
}

const showDay = (date: Date | string) =>
  new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function WarrantyBody({ unit, close }: BodyProps) {
  const months = unit.product.warrantyMonths;
  const [mode, setMode] = useState<'SOLD' | 'MANUAL'>(months ? 'SOLD' : 'MANUAL');
  const [soldOn, setSoldOn] = useState('');
  const [startsAt, setStartsAt] = useState(dateInput(unit.warrantyStartsAt));
  const [expiresAt, setExpiresAt] = useState(dateInput(unit.warrantyExpiresAt));
  const [reason, setReason] = useState('');
  const update = useUpdateUnit(unit.id);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const electroMartSale = unit.soldAt
    ? new Date(unit.soldAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })
    : '';
  const invalid =
    mode === 'MANUAL'
      ? !!startsAt && !!expiresAt && expiresAt < startsAt
      : !soldOn || soldOn > today || (!!electroMartSale && soldOn < electroMartSale);
  const ends = mode === 'SOLD' && soldOn && months ? addMonthsLocal(soldOn, months) : null;
  const leftDays = ends ? Math.round((ends.getTime() - Date.parse(today)) / 86_400_000) : null;

  const submit = () =>
    update.mutate(
      mode === 'SOLD'
        ? { customerSoldAt: new Date(soldOn).toISOString(), ...(reason.trim() ? { reason: reason.trim() } : {}) }
        : {
            warrantyStartsAt: startsAt ? new Date(startsAt).toISOString() : null,
            warrantyExpiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
            reason: reason.trim(),
          },
      {
        onSuccess: () => {
          toast.success(ends ? `Warranty running until ${showDay(ends)}` : 'Warranty updated');
          close();
        },
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );

  return (
    <>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="radiogroup" aria-label="How to set it">
          {(
            [
              ['SOLD', "From the customer's sale date"],
              ['MANUAL', 'Set dates by hand'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={mode === value}
              disabled={value === 'SOLD' && !months}
              onClick={() => setMode(value)}
              className={`truncate rounded-md px-2 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 ${
                mode === value ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'SOLD' ? (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="warranty-sold">Day the customer sold it</Label>
              <Input
                id="warranty-sold"
                type="date"
                value={soldOn}
                min={electroMartSale || undefined}
                max={today}
                onChange={(e) => setSoldOn(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                From the customer&apos;s bill or the return note. {unit.product.name} has a {months}-month warranty.
                {electroMartSale && ` Electro Mart sold it on ${showDay(electroMartSale)}.`}
              </p>
            </div>
            {soldOn && invalid && (
              <p className="text-xs text-destructive">
                {soldOn > today ? 'The sale date cannot be in the future' : 'That is before Electro Mart sold it'}
              </p>
            )}
            {ends && !invalid && (
              <div className="grid grid-cols-3 gap-2 rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Starts</p>
                  <p className="font-medium">{showDay(soldOn)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Ends</p>
                  <p className="font-medium">{showDay(ends)}</p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground">Left</p>
                  <p
                    className={`font-medium ${leftDays !== null && leftDays < 0 ? 'text-destructive' : 'text-success'}`}
                  >
                    {leftDays !== null && leftDays < 0 ? 'Ended' : `${leftDays} days`}
                  </p>
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="warranty-start">Starts</Label>
                <Input id="warranty-start" type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="warranty-end">Expires</Label>
                <Input id="warranty-end" type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </div>
            </div>
            {invalid && <p className="text-xs text-destructive">Expiry is before the start date</p>}
          </>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="warranty-reason">{mode === 'SOLD' ? 'Note (optional)' : 'Reason'}</Label>
          <Input
            id="warranty-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              mode === 'SOLD' ? 'e.g. Bill no. 245 from the customer' : 'e.g. Extended warranty agreed with customer'
            }
            maxLength={500}
          />
        </div>
      </div>
      <Footer
        close={close}
        submitLabel={mode === 'SOLD' ? 'Start warranty' : 'Save warranty'}
        pending={update.isPending}
        disabled={invalid || (mode === 'MANUAL' && !reason.trim())}
        onSubmit={submit}
      />
    </>
  );
}

// ---------------------------------------------------------------------------

export function NotesDialog({ unit, open, onOpenChange }: DialogProps) {
  return (
    <Frame open={open} onOpenChange={onOpenChange} title="Unit notes">
      <NotesBody unit={unit} close={() => onOpenChange(false)} />
    </Frame>
  );
}

function NotesBody({ unit, close }: BodyProps) {
  const [notes, setNotes] = useState(unit.notes ?? '');
  const update = useUpdateUnit(unit.id);
  return (
    <>
      <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={4} />
      <Footer
        close={close}
        submitLabel="Save notes"
        pending={update.isPending}
        onSubmit={() =>
          update.mutate(
            { notes: notes.trim() || null },
            {
              onSuccess: () => {
                toast.success('Notes saved');
                close();
              },
              onError: (error) => toast.error(getErrorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

// ---------------------------------------------------------------------------

export function ConditionDialog({ unit, open, onOpenChange }: DialogProps) {
  const target = unit.condition === 'GOOD' ? 'DEFECTIVE' : 'GOOD';
  return (
    <Frame
      open={open}
      onOpenChange={onOpenChange}
      title={target === 'DEFECTIVE' ? 'Mark as defective' : 'Mark as good'}
      description={
        target === 'DEFECTIVE'
          ? 'A defective unit can’t be put on an order until it is marked good again.'
          : 'Use this once the unit has been checked or repaired and can be sold.'
      }
    >
      <ConditionBody unit={unit} close={() => onOpenChange(false)} />
    </Frame>
  );
}

function ConditionBody({ unit, close }: BodyProps) {
  const target = unit.condition === 'GOOD' ? 'DEFECTIVE' : 'GOOD';
  const [reason, setReason] = useState('');
  const setCondition = useSetUnitCondition(unit.id);
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor="condition-reason">{target === 'DEFECTIVE' ? 'What is wrong?' : 'Reason'}</Label>
        <Input
          id="condition-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder={target === 'DEFECTIVE' ? 'e.g. Screen cracked in warehouse' : 'e.g. Repaired by service centre'}
          maxLength={500}
        />
      </div>
      <Footer
        close={close}
        submitLabel={target === 'DEFECTIVE' ? 'Mark defective' : 'Mark good'}
        pending={setCondition.isPending}
        disabled={!reason.trim()}
        destructive={target === 'DEFECTIVE'}
        onSubmit={() =>
          setCondition.mutate(
            { condition: target, reason: reason.trim() },
            {
              onSuccess: () => {
                toast.success(target === 'DEFECTIVE' ? 'Marked defective' : 'Marked good');
                close();
              },
              onError: (error) => toast.error(getErrorMessage(error)),
            },
          )
        }
      />
    </>
  );
}

// ---------------------------------------------------------------------------

// The replacement must already be a registered, in-stock, good unit.
const SWAP_REJECT = {
  NEW_WILL_REGISTER: 'Not registered; register it first (purchase or serial units page)',
} as const;

export function WarrantySwapDialog({ unit, open, onOpenChange }: DialogProps) {
  return (
    <Frame
      open={open}
      onOpenChange={onOpenChange}
      title="Warranty replacement"
      description={`Give the customer a new ${unit.product.name} for ${unit.serialNumber}.`}
      info={[
        `${unit.serialNumber} comes back to you, marked defective.`,
        'The new unit goes on the same order and invoice.',
        'It keeps the same warranty end date.',
        'No money or stock count changes.',
      ]}
    >
      <WarrantySwapBody unit={unit} close={() => onOpenChange(false)} />
    </Frame>
  );
}

function WarrantySwapBody({ unit, close }: BodyProps) {
  const [serials, setSerials] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [faultNote, setFaultNote] = useState('');
  const [scan, setScan] = useState<SerialScanState>(IDLE);
  // One key per opening: a retry after a lost response replays instead of swapping twice.
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const swap = useWarrantySwap(unit.id);
  return (
    <>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label>Replacement unit (in stock, good)</Label>
          <SerialScanInput
            productId={unit.productId}
            context="ASSIGN"
            value={serials}
            onChange={setSerials}
            max={1}
            autoFocus
            reject={SWAP_REJECT}
            onStateChange={setScan}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="swap-reason">Reason</Label>
          <Input
            id="swap-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Dead pixels within warranty"
            maxLength={500}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="swap-fault">Fault on {unit.serialNumber} (optional)</Label>
          <Input
            id="swap-fault"
            value={faultNote}
            onChange={(e) => setFaultNote(e.target.value)}
            placeholder="e.g. Vertical line on left side"
            maxLength={500}
          />
        </div>
      </div>
      <Footer
        close={close}
        submitLabel="Replace unit"
        pending={swap.isPending}
        disabled={serials.length !== 1 || !scan.ok || scan.pending || !reason.trim()}
        onSubmit={() =>
          swap.mutate(
            {
              replacementSerial: serials[0],
              reason: reason.trim(),
              faultNote: faultNote.trim() || undefined,
              idempotencyKey,
            },
            {
              onSuccess: () => {
                toast.success('Unit replaced');
                close();
              },
              onError: (error) => {
                toast.error(getErrorMessage(error));
                setIdempotencyKey(newIdempotencyKey());
              },
            },
          )
        }
      />
    </>
  );
}

// ---------------------------------------------------------------------------

export function SupplierReplacementDialog({ unit, open, onOpenChange }: DialogProps) {
  return (
    <Frame
      open={open}
      onOpenChange={onOpenChange}
      title="Register supplier replacement"
      description={`Scan the unit the supplier sent for ${unit.serialNumber}.`}
      info={[
        'This only gives the new unit its serial.',
        'Add the stock first in Inventory, Stock adjustment, Stock in, or it is refused.',
      ]}
    >
      <SupplierReplacementBody unit={unit} close={() => onOpenChange(false)} />
    </Frame>
  );
}

function SupplierReplacementBody({ unit, close }: BodyProps) {
  const [serials, setSerials] = useState<string[]>([]);
  const [receivedAt, setReceivedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [scan, setScan] = useState<SerialScanState>(IDLE);
  const [idempotencyKey, setIdempotencyKey] = useState(newIdempotencyKey);
  const replace = useSupplierReplacement(unit.id);
  return (
    <>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label>New unit&apos;s serial</Label>
          <SerialScanInput
            productId={unit.productId}
            context="RECEIVE"
            value={serials}
            onChange={setSerials}
            max={1}
            autoFocus
            onStateChange={setScan}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="replacement-date">Received on</Label>
          <Input id="replacement-date" type="date" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="replacement-notes">Note (optional)</Label>
          <Input id="replacement-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
        </div>
      </div>
      <Footer
        close={close}
        submitLabel="Register replacement"
        pending={replace.isPending}
        disabled={serials.length !== 1 || !scan.ok || scan.pending || !receivedAt}
        onSubmit={() =>
          replace.mutate(
            {
              serial: serials[0],
              receivedAt: new Date(receivedAt).toISOString(),
              notes: notes.trim() || undefined,
              idempotencyKey,
            },
            {
              onSuccess: () => {
                toast.success('Replacement registered');
                close();
              },
              onError: (error) => {
                toast.error(getErrorMessage(error));
                setIdempotencyKey(newIdempotencyKey());
              },
            },
          )
        }
      />
    </>
  );
}
