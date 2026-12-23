'use client';

import Image from 'next/image';
import Link from 'next/link';
import { BadgeCheck, CalendarClock, Repeat2, ShieldCheck, ShieldOff, Store, Truck } from 'lucide-react';
import type { UnitDetail } from '@/lib/api/types';
import { code128Bars } from '@/lib/code128';
import { UNIT_STATUS_LABEL } from '@/lib/serial';
import { cn, formatDate } from '@/lib/utils';

/** A scannable Code 128 barcode of the serial, drawn as SVG so it prints sharp. */
export function SerialBarcode({ value, className }: { value: string; className?: string }) {
  const { bars, width } = code128Bars(value);
  if (!width) return null;
  return (
    <svg
      viewBox={`0 0 ${width} 40`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Barcode of serial ${value}`}
      // About 2px per module keeps every bar wide enough for a scanner, so long serials get a wider code.
      style={{ maxWidth: width * 2 }}
      className={cn('h-14 w-full', className)}
    >
      <rect width={width} height={40} fill="#fff" />
      {bars.map((bar) => (
        <rect key={bar.x} x={bar.x} width={bar.w} height={40} fill="#000" />
      ))}
    </svg>
  );
}

const SEAL: Record<string, { ring: string; text: string }> = {
  IN_STOCK: { ring: 'border-success text-success', text: 'In stock' },
  ALLOCATED: { ring: 'border-info text-info', text: 'On an order' },
  SOLD: { ring: 'border-primary text-primary', text: 'Sold' },
  RETURNED_TO_SUPPLIER: { ring: 'border-purple text-purple', text: 'With supplier' },
  WRITTEN_OFF: { ring: 'border-muted-foreground text-muted-foreground', text: 'Written off' },
};

// One box with rows on phones, three cards side by side from sm up.
const FACT_BOX =
  'min-w-0 px-3.5 py-3 sm:rounded-xl sm:border sm:border-border/70 sm:bg-background/60 sm:p-3.5 print:border-neutral-300';

function Fact({
  icon: Icon,
  label,
  title,
  lines,
  href,
}: {
  icon: typeof Truck;
  label: string;
  title: React.ReactNode;
  lines: React.ReactNode[];
  href?: string;
}) {
  return (
    <div className={FACT_BOX}>
      <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Icon className="size-3.5" />
        {label}
      </p>
      <p className="mt-1.5 break-words text-sm font-semibold text-foreground">
        {href ? (
          <Link href={href} className="hover:text-primary print:no-underline">
            {title}
          </Link>
        ) : (
          title
        )}
      </p>
      {lines.filter(Boolean).map((line, i) => (
        <p key={i} className="truncate text-xs text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}

/**
 * The unit's certificate: who made it, where it came from, who has it and how
 * long the warranty runs. Built to print on its own with Print certificate.
 */
export function UnitCertificate({ data, now }: { data: UnitDetail; now: number }) {
  const { unit, warranty, currentSale } = data;
  const product = unit.product;
  const seal = SEAL[unit.status] ?? SEAL.IN_STOCK;
  const certificateNo = `EM-${unit.id.replace(/-/g, '').slice(0, 10).toUpperCase()}`;
  const image = product.images?.[0]?.url ?? product.imageUrl;

  const start = warranty.startsAt ? new Date(warranty.startsAt).getTime() : null;
  const end = warranty.expiresAt ? new Date(warranty.expiresAt).getTime() : null;
  const used = start && end && end > start ? Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100)) : null;
  const days = warranty.daysLeft;
  const warrantyTitle =
    warranty.state === 'VALID'
      ? days === 0
        ? 'Ends today'
        : `${days} ${days === 1 ? 'day' : 'days'} left`
      : warranty.state === 'EXPIRED'
        ? 'Warranty ended'
        : warranty.months || product.warranty
          ? 'Starts when sold'
          : 'No warranty';
  const warrantyTone =
    warranty.state === 'EXPIRED' ? 'bg-destructive' : days !== null && days <= 30 ? 'bg-warning' : 'bg-success';

  return (
    <article
      aria-label="Unit certificate"
      className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm [print-color-adjust:exact] print:rounded-none print:border-2 print:border-neutral-800 print:shadow-none"
    >
      {/* Double frame, like a printed certificate. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-2 hidden rounded-xl border border-primary/15 sm:block print:block print:rounded-none"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-primary/[0.06] blur-2xl print:hidden"
      />

      <header className="relative flex items-center justify-between gap-3 bg-brand-navy px-4 py-3.5 text-white sm:px-7 sm:py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white">
            <Image src="/logo-icon-transparent.png" alt="" width={417} height={410} className="size-7" />
          </span>
          <div className="min-w-0">
            <p className="text-base font-semibold leading-tight">
              Electro <span className="text-brand-red">Mart</span>
            </p>
            <p className="text-[11px] uppercase tracking-[0.18em] text-white/70">Unit certificate</p>
          </div>
        </div>
        <div className="text-right">
          <p className="text-[10px] uppercase tracking-wider text-white/60">Certificate No</p>
          <p className="font-mono text-xs font-semibold sm:text-sm">{certificateNo}</p>
        </div>
      </header>

      <div className="relative space-y-5 px-4 py-5 sm:space-y-6 sm:px-7 sm:py-6">
        <div className="flex items-start justify-between gap-3 sm:gap-5">
          <div className="flex min-w-0 gap-3 sm:gap-4">
            <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl border border-border bg-muted sm:size-20">
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" className="size-full object-cover" />
              ) : (
                <BadgeCheck className="size-7 text-muted-foreground" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground max-sm:hidden">
                This certifies the unit below is in Electro Mart records
              </p>
              <h2 className="text-lg font-semibold leading-snug tracking-tight text-foreground sm:mt-1 sm:text-2xl">
                {product.name}
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                {[product.brand, product.model, `Code ${product.productCode}`].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          {/* Status stamp */}
          <div
            className={cn(
              'grid size-[4.5rem] shrink-0 -rotate-6 place-items-center rounded-full border-[3px] border-double text-center sm:size-24',
              seal.ring,
            )}
          >
            <div className="leading-tight">
              <BadgeCheck className="mx-auto size-4 sm:size-5" />
              <p className="text-[10px] font-bold uppercase tracking-wide sm:text-[11px]">{seal.text}</p>
              <p className="text-[9px] font-semibold uppercase tracking-widest opacity-80">
                {unit.condition === 'DEFECTIVE' ? 'Defective' : 'Verified'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-white px-3 py-3.5 text-center sm:px-4 sm:py-4 print:border-neutral-400">
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-neutral-500">Serial number</p>
          <SerialBarcode value={unit.serialNumber} />
          <p className="break-all font-mono text-lg font-bold tracking-[0.15em] text-neutral-900 sm:text-xl">
            {unit.serialNumber}
          </p>
        </div>

        <WarrantyReplacementNote data={data} />

        <div className="divide-y divide-border/70 rounded-xl border border-border/70 bg-background/60 sm:grid sm:grid-cols-3 sm:gap-3 sm:divide-y-0 sm:rounded-none sm:border-0 sm:bg-transparent print:grid print:grid-cols-3 print:gap-3 print:divide-y-0 print:border-0">
          <Fact
            icon={Truck}
            label="Received"
            title={formatDate(unit.receivedAt)}
            lines={
              unit.purchase
                ? [unit.purchase.supplier.name, `Purchase ${unit.purchase.invoiceNumber}`]
                : unit.source === 'REPLACEMENT'
                  ? ['Supplier replacement', unit.replacesUnit ? `For serial ${unit.replacesUnit.serialNumber}` : null]
                  : ['From existing stock']
            }
          />
          <Fact
            icon={Store}
            label={unit.status === 'ALLOCATED' ? 'On order for' : 'Sold to'}
            title={currentSale ? currentSale.dealer.businessName : 'Not sold yet'}
            href={currentSale ? `/admin/dealers/${currentSale.dealer.id}` : undefined}
            lines={
              currentSale
                ? [
                    currentSale.order.deliveredAt
                      ? `Delivered ${formatDate(currentSale.order.deliveredAt)}`
                      : `Order ${currentSale.order.orderNumber}`,
                    currentSale.invoice ? `Invoice ${currentSale.invoice.invoiceNumber}` : null,
                  ]
                : [UNIT_STATUS_LABEL[unit.status]]
            }
          />
          <div className={FACT_BOX}>
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {warranty.state === 'EXPIRED' ? <ShieldOff className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
              Warranty
            </p>
            <p
              className={cn(
                'mt-1.5 truncate text-sm font-semibold',
                warranty.state === 'EXPIRED'
                  ? 'text-destructive'
                  : warranty.state === 'VALID'
                    ? 'text-success'
                    : 'text-foreground',
              )}
            >
              {warrantyTitle}
            </p>
            {warranty.startsAt && warranty.expiresAt ? (
              <>
                <p className="truncate text-xs text-muted-foreground">
                  {formatDate(warranty.startsAt)} to {formatDate(warranty.expiresAt)}
                </p>
                {used !== null && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className={cn('h-full rounded-full', warrantyTone)} style={{ width: `${100 - used}%` }} />
                  </div>
                )}
              </>
            ) : (
              <p className="truncate text-xs text-muted-foreground">
                {[product.warranty, warranty.months ? `${warranty.months} months` : null].filter(Boolean).join(' · ') ||
                  'None set for this product'}
              </p>
            )}
          </div>
        </div>

        <footer className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4 text-xs text-muted-foreground">
          <div className="space-y-0.5">
            <p className="flex items-center gap-1.5">
              <CalendarClock className="size-3.5" />
              Issued {formatDate(new Date(now).toISOString())}
            </p>
            <p>
              Recorded by {unit.createdByAdminName ?? 'Electro Mart'} on {formatDate(unit.createdAt)}
            </p>
          </div>
          <div className="ml-auto text-right">
            <p className="font-semibold tracking-wide text-foreground">Electro Mart</p>
            <p className="ml-auto mt-1 w-fit whitespace-nowrap border-t border-foreground/40 px-2 pt-1">
              Checked against stock records
            </p>
          </div>
        </footer>
      </div>
    </article>
  );
}

/**
 * Warranty swap, on both units: the defective one names the unit given in its place,
 * the replacement names the defective unit it stands in for. A supplier replacement is not shown here.
 */
function WarrantyReplacementNote({ data }: { data: UnitDetail }) {
  const { unit } = data;
  const swapOut = data.swaps.find((s) => s.type === 'WARRANTY_SWAP_OUT');
  const swapIn = data.swaps.find((s) => s.type === 'WARRANTY_SWAP_IN');
  const givenInstead = unit.replacedBy && unit.replacedBy.source !== 'REPLACEMENT' ? unit.replacedBy : null;
  const standsFor = unit.replacesUnit && unit.source !== 'REPLACEMENT' ? unit.replacesUnit : null;
  if (!givenInstead && !standsFor) return null;

  const rows = [
    standsFor && {
      key: 'in',
      tone: 'border-success/40 bg-success/5 print:border-neutral-400',
      iconTone: 'bg-success/15 text-success',
      title: 'Warranty replacement unit',
      serialLabel: 'Given in place of defective serial',
      serial: standsFor,
      lines: [
        swapIn ? `${formatDate(swapIn.eventDate)}${swapIn.partyName ? ` · ${swapIn.partyName}` : ''}` : null,
        swapIn?.documentRef ? `Order ${swapIn.documentRef}` : null,
        'Warranty carried over from the unit it replaces',
      ],
    },
    givenInstead && {
      key: 'out',
      tone: 'border-warning/50 bg-warning/5 print:border-neutral-400',
      iconTone: 'bg-warning/15 text-warning-foreground dark:text-warning',
      title: 'Replaced under warranty',
      serialLabel: 'Customer was given serial',
      serial: givenInstead,
      lines: [
        swapOut
          ? `Taken back defective ${formatDate(swapOut.eventDate)}${swapOut.partyName ? ` · ${swapOut.partyName}` : ''}`
          : null,
        swapOut?.faultNote ? `Fault: ${swapOut.faultNote}` : swapOut?.reason ? swapOut.reason : null,
        swapOut?.documentRef ? `Order ${swapOut.documentRef}` : null,
      ],
    },
  ].filter((row): row is NonNullable<typeof row> & object => !!row);

  return (
    <div className="grid gap-3">
      {rows.map((row) => (
        <div key={row.key} className={cn('flex items-start gap-3 rounded-xl border p-3.5', row.tone)}>
          <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', row.iconTone)}>
            <Repeat2 className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{row.title}</p>
            <p className="mt-0.5 text-sm text-foreground">
              {row.serialLabel}{' '}
              <Link
                href={`/admin/units/${row.serial.id}`}
                className="font-mono font-semibold text-primary hover:underline print:text-black"
              >
                {row.serial.serialNumber}
              </Link>
            </p>
            {row.lines.filter(Boolean).map((line) => (
              <p key={line} className="text-xs text-muted-foreground">
                {line}
              </p>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
