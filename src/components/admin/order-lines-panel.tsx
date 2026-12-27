'use client';

import Link from 'next/link';
import { Barcode, CheckCircle2, ChevronDown, Package } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useOrderUnits } from '@/hooks/use-product-units';
import type { OrderStatus } from '@/lib/api/types';
import { cn } from '@/lib/utils';

/** Orders whose serials count: approved and later. */
const SERIAL_STAGES: OrderStatus[] = ['APPROVED', 'PACKED', 'DELIVERED', 'COMPLETED'];

/** The arrow that opens a row's products. Stops the click so the row doesn't open its page. */
export function ExpandToggle({
  open,
  onToggle,
  label,
  className,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={open ? `Hide products of ${label}` : `Show products of ${label}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
        open && 'bg-muted text-foreground',
        className,
      )}
    >
      <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} />
    </button>
  );
}

/**
 * Products on an order with their count and serials: how many have a serial,
 * how many are missing, and the serial numbers. Loads when opened.
 */
export function OrderLinesPanel({ orderId, status }: { orderId: string; status?: OrderStatus }) {
  const { data: lines, isLoading, isError, refetch } = useOrderUnits(orderId);
  const serialsCount = !status || SERIAL_STAGES.includes(status);

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-12 rounded-lg" />
        <Skeleton className="h-12 rounded-lg" />
      </div>
    );
  }
  if (isError || !lines) {
    return (
      <p className="text-sm text-destructive">
        Couldn&apos;t load the products.{' '}
        <button type="button" onClick={() => refetch()} className="font-medium underline">
          Try again
        </button>
      </p>
    );
  }
  if (lines.length === 0) return <p className="text-sm text-muted-foreground">No products on this order</p>;

  const units = lines.reduce((n, l) => n + l.quantity, 0);
  const missing = serialsCount
    ? lines.filter((l) => l.product.trackSerials).reduce((n, l) => n + Math.max(0, l.required - l.assigned.length), 0)
    : 0;

  return (
    <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {lines.length} {lines.length === 1 ? 'product' : 'products'} · {units} {units === 1 ? 'unit' : 'units'}
        </span>
        {missing > 0 ? (
          <Link
            href={`/admin/orders/${orderId}`}
            className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 font-medium text-warning-foreground hover:bg-warning/25 dark:text-warning"
          >
            <Barcode className="size-3" />
            {missing} {missing === 1 ? 'serial' : 'serials'} missing · Add them
          </Link>
        ) : (
          serialsCount &&
          lines.some((l) => l.product.trackSerials) && (
            <span className="inline-flex items-center gap-1 font-medium text-success">
              <CheckCircle2 className="size-3.5" />
              All serials added
            </span>
          )
        )}
      </div>
      <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
        {lines.map((line) => {
          const tracked = line.product.trackSerials;
          const lineMissing = tracked && serialsCount ? Math.max(0, line.required - line.assigned.length) : 0;
          return (
            <li key={line.productId} className="space-y-1.5 px-3 py-2.5">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                <div className="flex min-w-0 items-start gap-2">
                  <Package className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0">
                    <p className="break-words text-sm font-medium text-foreground">{line.product.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Qty {line.quantity}
                      {line.returnedQty > 0 && ` · ${line.returnedQty} returned`}
                    </p>
                  </div>
                </div>
                {!tracked ? (
                  <span className="text-xs text-muted-foreground">No serial needed</span>
                ) : !serialsCount ? (
                  <span className="text-xs text-muted-foreground">Serials after approval</span>
                ) : lineMissing > 0 ? (
                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning-foreground dark:text-warning">
                    <Barcode className="size-3" />
                    {line.assigned.length} of {line.required} · {lineMissing} missing
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
                    <CheckCircle2 className="size-3" />
                    {line.assigned.length} of {line.required} with a serial
                  </span>
                )}
              </div>
              {line.assigned.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pl-6">
                  {line.assigned.map((unit) => (
                    <Link
                      key={unit.id}
                      href={`/admin/units/${unit.id}`}
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 px-1.5 py-0.5 font-mono text-[11px] text-foreground hover:border-primary/40 hover:bg-primary/5"
                    >
                      <Barcode className="size-3 text-muted-foreground" />
                      {unit.serialNumber}
                    </Link>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
