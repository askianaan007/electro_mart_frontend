import { Barcode, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * A strip above a list: how many orders have serial-tracked units with no
 * serial yet. Tapping it shows only those. Used by Orders and Invoices.
 */
export function SerialsMissingStrip({
  count,
  active,
  onToggle,
  noun,
  customerName,
}: {
  count: number;
  active: boolean;
  onToggle: () => void;
  noun: { one: string; many: string };
  customerName?: string;
}) {
  if (count === 0 && !active) return null;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={active}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors',
        active
          ? 'border-warning bg-warning/15 ring-1 ring-warning'
          : 'border-warning/40 bg-warning/10 hover:bg-warning/15',
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-warning/20 text-warning-foreground dark:text-warning">
        <Barcode className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-foreground">
          {count} {count === 1 ? `${noun.one} has` : `${noun.many} have`} units without a serial
        </span>
        <span className="block text-xs text-muted-foreground">
          {active
            ? 'Showing only these. Tap to show all'
            : `Add the serials so each unit gets its certificate and warranty${customerName ? ` for ${customerName}` : ''}`}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-sm font-medium text-warning-foreground dark:text-warning">
        <span className="max-sm:hidden">{active ? 'Show all' : 'Show them'}</span>
        <ChevronRight className="size-4" />
      </span>
    </button>
  );
}

/** "2 serials missing" beside an order or invoice number. */
export function SerialsMissingPill({ count, className }: { count?: number; className?: string }) {
  if (!count) return null;
  return (
    <span
      className={cn(
        'mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning-foreground dark:text-warning',
        className,
      )}
    >
      <Barcode className="size-3" />
      {count} {count === 1 ? 'serial' : 'serials'} missing
    </span>
  );
}
