'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeftRight,
  Ban,
  CheckCircle2,
  ClipboardCopy,
  History,
  Hourglass,
  MoreHorizontal,
  PencilLine,
  Printer,
  Repeat,
  ShieldCheck,
  StickyNote,
  Trash2,
  Truck,
  Undo2,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton } from '@/components/loading-state';
import { QueryErrorState } from '@/components/query-error-state';
import { OrderStatusBadge, PaymentStatusBadge } from '@/components/status-badge';
import { UnitStatusBadge } from '@/components/scan/unit-status-badge';
import { UnitCertificate } from '@/components/scan/unit-certificate';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PRIMARY_ACTION, SECONDARY_ACTION } from '@/lib/action-classes';
import {
  ConditionDialog,
  CorrectSerialDialog,
  NotesDialog,
  SupplierReplacementDialog,
  WarrantyDialog,
  WarrantySwapDialog,
} from '@/components/scan/unit-action-dialogs';
import { StockAdjustmentDialog } from '@/components/admin/stock-adjustment-dialog';
import { useProductUnit, useRemoveUnit } from '@/hooks/use-product-units';
import { getErrorMessage } from '@/lib/api/error';
import type { UnitTone } from '@/lib/api/types';
import { UNIT_EVENT_LABEL, UNIT_STATUS_LABEL } from '@/lib/serial';
import { cn, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';

const TONE_CLASS: Record<UnitTone, string> = {
  success: 'border-success/30 bg-success/5',
  info: 'border-info/30 bg-info/5',
  warning: 'border-warning/40 bg-warning/10',
  purple: 'border-purple/30 bg-purple/5',
  muted: 'border-border bg-muted/40',
};

const TONE_DOT: Record<UnitTone, string> = {
  success: 'bg-success',
  info: 'bg-info',
  warning: 'bg-warning',
  purple: 'bg-purple',
  muted: 'bg-muted-foreground',
};

type ActionKey = 'correct' | 'warranty' | 'notes' | 'condition' | 'swap' | 'replacement' | 'writeoff' | 'delete';

const EVENT_TONE: Record<string, string> = {
  REGISTERED: 'bg-success',
  MARKED_SOLD: 'bg-primary',
  ASSIGNED_TO_ORDER: 'bg-info',
  RETURNED_BY_DEALER: 'bg-warning',
  RETURNED_TO_SUPPLIER: 'bg-purple',
  MARKED_DEFECTIVE: 'bg-warning',
  WARRANTY_SWAP_OUT: 'bg-warning',
  WARRANTY_SWAP_IN: 'bg-success',
  WRITTEN_OFF: 'bg-destructive',
  SERIAL_CORRECTED: 'bg-muted-foreground',
  WARRANTY_UPDATED: 'bg-muted-foreground',
};

function SideRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <dt className="shrink-0 text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 truncate text-right font-medium text-foreground">{children}</dd>
    </div>
  );
}

/** One labelled line inside a section card. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-0.5 py-1.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-xs text-muted-foreground sm:text-[13px]">{label}</dt>
      <dd className="min-w-0 break-words text-sm text-foreground">{children}</dd>
    </div>
  );
}

function Section({
  title,
  icon: Icon,
  children,
  actions,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <Card className="print:hidden">
      <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="size-4 text-muted-foreground" />
          {title}
        </CardTitle>
        {actions}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** History that ties a serial to other records, so it can't be deleted. */
const DELETE_BLOCKERS = [
  'RETURNED_BY_DEALER',
  'DEALER_RETURN_REVERSED',
  'RETURNED_TO_SUPPLIER',
  'SUPPLIER_RETURN_REVERSED',
  'SUPPLIER_RETURN_RELINKED',
  'WARRANTY_SWAP_IN',
  'WARRANTY_SWAP_OUT',
  'WRITTEN_OFF',
  'WRITE_OFF_REVERSED',
];

function money(value: string | null | undefined) {
  return value == null ? 'N/A' : formatCurrency(value);
}

export default function UnitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, dataUpdatedAt, isLoading, isError, error, refetch } = useProductUnit(id);
  // ?action=warranty opens Edit warranty straight away (from the order's warranty replacements).
  const searchParams = useSearchParams();
  const [action, setAction] = useState<ActionKey | null>(() =>
    searchParams.get('action') === 'warranty' ? 'warranty' : null,
  );
  const removeUnit = useRemoveUnit();
  const [deleteReason, setDeleteReason] = useState('');

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Serial unit" onBack={() => router.back()} />
        <Card>
          <QueryErrorState error={error} onRetry={() => refetch()} />
        </Card>
      </div>
    );
  }
  if (isLoading || !data) return <PageSkeleton cards={3} />;

  const { unit, statusSummary, warranty, currentSale } = data;
  const product = unit.product;
  const neverOnOrder = !data.timeline.some((e) => e.type === 'ASSIGNED_TO_ORDER');
  // Same rule as the server: only the serial record goes, stock and orders keep their numbers.
  const canDelete =
    ['IN_STOCK', 'ALLOCATED', 'SOLD'].includes(unit.status) &&
    !data.timeline.some((e) => DELETE_BLOCKERS.includes(e.type)) &&
    !unit.replacedBy &&
    !unit.replacesUnitId &&
    !unit.replacementId;
  const inStock = unit.status === 'IN_STOCK';
  const onOrder = (unit.status === 'SOLD' || unit.status === 'ALLOCATED') && !!unit.orderId;
  const awaitingReplacement = unit.status === 'RETURNED_TO_SUPPLIER' && !unit.replacedBy;
  const close = (open: boolean) => {
    if (open) return;
    setAction(null);
    if (searchParams.get('action')) router.replace(`/admin/units/${id}`);
  };

  function copyLink() {
    try {
      void navigator.clipboard.writeText(window.location.href);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link');
    }
  }

  function confirmDelete() {
    removeUnit.mutate(
      { id: unit.id, reason: deleteReason.trim() || undefined },
      {
        onSuccess: () => {
          toast.success(`Serial ${unit.serialNumber} deleted, stock unchanged`);
          if (onOrder && unit.orderId) router.push(`/admin/orders/${unit.orderId}`);
          else router.push('/admin/units');
        },
        onError: (err) => {
          toast.error(getErrorMessage(err));
          setAction(null);
        },
      },
    );
  }

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title="Unit certificate"
          onBack={() => router.back()}
          meta={<UnitStatusBadge status={unit.status} condition={unit.condition} />}
          description={`${product.name} · Serial ${unit.serialNumber}`}
          actions={
            // Only what the current status allows; the server checks every rule again.
            // Phones: two even columns, Print across the top; wider screens: one row.
            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap [&>*]:max-sm:w-full">
              <Button className={cn(PRIMARY_ACTION, 'max-sm:col-span-2')} onClick={() => window.print()}>
                <Printer />
                Print certificate
              </Button>
              {onOrder && (
                <Button variant="outline" className={SECONDARY_ACTION} onClick={() => setAction('swap')}>
                  <Repeat />
                  <span className="sm:hidden">Replace unit</span>
                  <span className="max-sm:hidden">Warranty replacement</span>
                </Button>
              )}
              {unit.status === 'SOLD' && (
                <Button variant="outline" className={SECONDARY_ACTION} onClick={() => setAction('warranty')}>
                  <ShieldCheck />
                  Edit warranty
                </Button>
              )}
              {awaitingReplacement && (
                <Button variant="outline" className={SECONDARY_ACTION} onClick={() => setAction('replacement')}>
                  <Truck />
                  Add replacement
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" className={SECONDARY_ACTION} aria-label="More actions">
                    <MoreHorizontal />
                    More
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuItem onClick={() => setAction('notes')}>
                    <StickyNote className="size-4" />
                    {unit.notes ? 'Edit note' : 'Add note'}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={copyLink}>
                    <ClipboardCopy className="size-4" />
                    Copy link
                  </DropdownMenuItem>
                  {inStock && (
                    <DropdownMenuItem onClick={() => setAction('condition')}>
                      {unit.condition === 'GOOD' ? <Wrench className="size-4" /> : <CheckCircle2 className="size-4" />}
                      {unit.condition === 'GOOD' ? 'Mark defective' : 'Mark good'}
                    </DropdownMenuItem>
                  )}
                  {inStock && neverOnOrder && (
                    <DropdownMenuItem onClick={() => setAction('correct')}>
                      <PencilLine className="size-4" />
                      Correct serial
                    </DropdownMenuItem>
                  )}
                  {inStock && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setAction('writeoff')}>
                        <Ban className="size-4" />
                        Write off
                      </DropdownMenuItem>
                    </>
                  )}
                  {canDelete && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => {
                          setDeleteReason('');
                          setAction('delete');
                        }}
                      >
                        <Trash2 className="size-4" />
                        Delete serial
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          }
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <UnitCertificate data={data} now={dataUpdatedAt} />

        {/* Where the unit is now, and what only staff should see. */}
        <aside className="space-y-4 print:hidden">
          <div className={cn('rounded-xl border p-4', TONE_CLASS[statusSummary.tone])}>
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              <span className={cn('size-2 rounded-full', TONE_DOT[statusSummary.tone])} />
              Right now
            </p>
            <p className="mt-1.5 font-semibold text-foreground">{statusSummary.headline}</p>
            <p className="text-sm text-muted-foreground">{statusSummary.subline}</p>
            {warranty.manual && (
              <Badge variant="outline" className="mt-2">
                Warranty changed by hand
              </Badge>
            )}
            {unit.notes && (
              <p className="mt-3 rounded-lg bg-background/70 p-2.5 text-sm text-foreground">
                <StickyNote className="mr-1.5 inline size-3.5 text-muted-foreground" />
                {unit.notes}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Staff only</p>
            <dl className="mt-2 divide-y divide-border text-sm">
              <SideRow label="Unit cost">
                {money(
                  unit.purchase?.items?.find((i) => i.productId === unit.productId)?.unitCost ??
                    data.timeline.find((e) => e.type === 'REGISTERED')?.amount,
                )}
              </SideRow>
              {currentSale && <SideRow label="Sold for">{money(currentSale.netUnitPrice)}</SideRow>}
              {unit.purchase && (
                <SideRow label="Supplier">
                  <Link href={`/admin/suppliers/${unit.purchase.supplier.id}`} className="text-primary hover:underline">
                    {unit.purchase.supplier.name}
                  </Link>
                </SideRow>
              )}
              {unit.purchase && (
                <SideRow label="Purchase">
                  <Link href={`/admin/purchases/${unit.purchase.id}`} className="text-primary hover:underline">
                    {unit.purchase.invoiceNumber}
                  </Link>
                </SideRow>
              )}
              {currentSale && (
                <SideRow label="Order">
                  <span className="inline-flex items-center gap-1.5">
                    <Link href={`/admin/orders/${currentSale.order.id}`} className="text-primary hover:underline">
                      {currentSale.order.orderNumber}
                    </Link>
                    <OrderStatusBadge status={currentSale.order.status} />
                  </span>
                </SideRow>
              )}
              {currentSale?.invoice && (
                <SideRow label="Invoice">
                  <span className="inline-flex items-center gap-1.5">
                    <Link href={`/admin/invoices/${currentSale.invoice.id}`} className="text-primary hover:underline">
                      {currentSale.invoice.invoiceNumber}
                    </Link>
                    <PaymentStatusBadge status={currentSale.invoice.paymentStatus} />
                  </span>
                </SideRow>
              )}
              {currentSale?.dealer.phone && <SideRow label="Customer phone">{currentSale.dealer.phone}</SideRow>}
              {currentSale?.rep && <SideRow label="Representative">{currentSale.rep.name}</SideRow>}
              {unit.replacesUnit && (
                <SideRow label="Replaces">
                  <Link
                    href={`/admin/units/${unit.replacesUnit.id}`}
                    className="font-mono text-primary hover:underline"
                  >
                    {unit.replacesUnit.serialNumber}
                  </Link>
                </SideRow>
              )}
              {unit.replacedBy && (
                <SideRow label="Replaced by">
                  <Link href={`/admin/units/${unit.replacedBy.id}`} className="font-mono text-primary hover:underline">
                    {unit.replacedBy.serialNumber}
                  </Link>
                </SideRow>
              )}
            </dl>
          </div>
        </aside>
      </div>

      {/* E. Customer returns */}
      {data.customerReturns.length > 0 && (
        <Section title={`Customer returns · ${data.customerReturns.length}`} icon={Undo2}>
          <div className="space-y-3">
            {data.customerReturns.map((r) => (
              <div
                key={r.eventId}
                className={cn(
                  'rounded-lg border p-3',
                  r.reversed ? 'border-dashed border-border opacity-70' : 'border-border',
                )}
              >
                <p className="text-sm font-medium text-foreground">
                  {r.returnNumber ?? 'Return'} · {formatDate(r.returnDate)} · from{' '}
                  {r.dealer.businessName ?? 'a customer'}
                  {r.order && (
                    <>
                      {' · Order '}
                      <Link href={`/admin/orders/${r.order.id}`} className="text-primary hover:underline">
                        {r.order.orderNumber}
                      </Link>
                      {r.order.invoice && ` · Invoice ${r.order.invoice.invoiceNumber}`}
                    </>
                  )}
                  {r.reversed && (
                    <Badge variant="muted" className="ml-2">
                      Reversed
                    </Badge>
                  )}
                  {r.documentDeleted && (
                    <Badge variant="muted" className="ml-2">
                      Document deleted
                    </Badge>
                  )}
                </p>
                <dl className="mt-1">
                  <Row label="Reason">
                    {r.reasonNow ?? r.reasonAtTime ?? 'No reason given'}
                    {r.reasonEdited && (
                      <span className="block text-xs text-muted-foreground">First written as {r.reasonAtTime}</span>
                    )}
                  </Row>
                  <Row label="This unit">
                    {r.condition === 'DEFECTIVE' ? 'Defective' : 'Good'}
                    {r.faultNote ? ` · ${r.faultNote}` : ''}
                  </Row>
                  <Row label="Credited for this unit">{money(r.creditedAmount)}</Row>
                  <Row label="Recorded by">
                    {r.recordedBy} · {formatDateTime(r.recordedAt)}
                  </Row>
                  {r.next && (
                    <Row label="Then">
                      {UNIT_EVENT_LABEL[r.next.type] ?? r.next.type}
                      {r.next.documentRef ? ` · ${r.next.documentRef}` : ''} · {formatDate(r.next.eventDate)}
                    </Row>
                  )}
                </dl>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* F. Returns to supplier */}
      {data.supplierReturns.length > 0 && (
        <Section title={`Returns to supplier · ${data.supplierReturns.length}`} icon={ArrowLeftRight}>
          <div className="space-y-3">
            {data.supplierReturns.map((r) => (
              <div
                key={r.eventId}
                className={cn(
                  'rounded-lg border p-3',
                  r.reversed ? 'border-dashed border-border opacity-70' : 'border-border',
                )}
              >
                <p className="text-sm font-medium text-foreground">
                  {r.returnNumber ?? 'Return'} · {formatDate(r.returnDate)} · to{' '}
                  {r.supplier.id ? (
                    <Link href={`/admin/suppliers/${r.supplier.id}`} className="text-primary hover:underline">
                      {r.supplier.name}
                    </Link>
                  ) : (
                    (r.supplier.name ?? 'a supplier')
                  )}
                  {r.purchase && (
                    <>
                      {' · Purchase '}
                      <Link href={`/admin/purchases/${r.purchase.id}`} className="text-primary hover:underline">
                        {r.purchase.invoiceNumber}
                      </Link>
                    </>
                  )}
                  {r.isCancellation && (
                    <Badge variant="purple" className="ml-2">
                      Purchase cancelled
                    </Badge>
                  )}
                  {r.reversed && (
                    <Badge variant="muted" className="ml-2">
                      Reversed
                    </Badge>
                  )}
                  {r.documentDeleted && (
                    <Badge variant="muted" className="ml-2">
                      Document deleted
                    </Badge>
                  )}
                </p>
                <dl className="mt-1">
                  <Row label="Reason">
                    {r.isCancellation && r.purchase?.cancelReason
                      ? r.purchase.cancelReason
                      : (r.reasonNow ?? r.reasonAtTime ?? 'No reason given')}
                    {r.reasonEdited && (
                      <span className="block text-xs text-muted-foreground">First written as {r.reasonAtTime}</span>
                    )}
                  </Row>
                  <Row label="This unit">
                    {r.condition === 'DEFECTIVE' ? 'Defective' : 'Good'}
                    {r.unitCost ? `, unit cost ${formatCurrency(r.unitCost)}` : ''}
                  </Row>
                  {r.replacement && (
                    <Row label="Replacement">
                      {r.replacement.state === 'RECEIVED' ? (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <CheckCircle2 className="size-4 text-success" />
                          <Link
                            href={`/admin/units/${r.replacement.unit.id}`}
                            className="font-mono text-primary hover:underline"
                          >
                            {r.replacement.unit.serialNumber}
                          </Link>
                          received {formatDate(r.replacement.unit.receivedAt)} ·{' '}
                          {UNIT_STATUS_LABEL[r.replacement.unit.status]}
                        </span>
                      ) : (
                        <span className="inline-flex flex-wrap items-center gap-1.5">
                          <Hourglass className="size-4 text-warning" />
                          Waiting {r.replacement.days} {r.replacement.days === 1 ? 'day' : 'days'}
                          {awaitingReplacement && (
                            <Button size="sm" variant="link" onClick={() => setAction('replacement')}>
                              Add replacement
                            </Button>
                          )}
                        </span>
                      )}
                    </Row>
                  )}
                  <Row label="Recorded by">
                    {r.recordedBy} · {formatDateTime(r.recordedAt)}
                  </Row>
                </dl>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* G. Warranty swaps */}
      {data.swaps.length > 0 && (
        <Section title="Warranty replacements" icon={Repeat}>
          <ul className="space-y-2 text-sm">
            {data.swaps.map((swap, index) => (
              <li key={index} className="rounded-lg border border-border p-3">
                <p className="font-medium text-foreground">
                  {swap.type === 'WARRANTY_SWAP_OUT' ? 'Swapped out' : 'Given as a replacement'} ·{' '}
                  {formatDate(swap.eventDate)}
                  {swap.partyName ? ` · ${swap.partyName}` : ''}
                  {swap.documentRef ? ` · ${swap.documentRef}` : ''}
                </p>
                <p className="text-muted-foreground">
                  {[swap.reason, swap.faultNote && `Fault ${swap.faultNote}`, swap.details, `By ${swap.recordedBy}`]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* H. Write-off */}
      {data.writeOff && (
        <Section title="Write off" icon={Ban}>
          <dl>
            <Row label="Date">{formatDate(data.writeOff.eventDate)}</Row>
            <Row label="Reason">{data.writeOff.reason ?? 'No reason given'}</Row>
            <Row label="Recorded by">{data.writeOff.recordedBy}</Row>
          </dl>
        </Section>
      )}

      {/* I. Previous sales */}
      {data.previousSales.length > 0 && (
        <Section title="Previous sales" icon={History}>
          <ul className="divide-y divide-border text-sm">
            {data.previousSales.map((sale, index) => (
              <li key={index} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span>
                  {sale.orderId ? (
                    <Link href={`/admin/orders/${sale.orderId}`} className="text-primary hover:underline">
                      {sale.documentRef ?? 'Order'}
                    </Link>
                  ) : (
                    (sale.documentRef ?? 'Order')
                  )}{' '}
                  · {sale.partyName ?? 'A customer'}
                </span>
                <span className="text-muted-foreground">
                  {formatDate(sale.eventDate)} · {money(sale.amount)}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* Full timeline, newest last, as the server sends it. */}
      <Section title="Full history" icon={History}>
        <ol className="space-y-0">
          {data.timeline.map((event, index) => {
            const tone = EVENT_TONE[event.type] ?? 'bg-primary';
            const last = index === data.timeline.length - 1;
            const detail = [
              event.documentRef,
              event.partyName,
              event.reason,
              event.faultNote && `Fault ${event.faultNote}`,
              event.details,
            ].filter(Boolean);
            return (
              <li key={event.id} className="relative flex gap-3 pb-5 last:pb-0">
                {!last && <span aria-hidden className="absolute left-[7px] top-5 h-[calc(100%-1rem)] w-px bg-border" />}
                <span className={cn('relative mt-1.5 size-[15px] shrink-0 rounded-full ring-4 ring-card', tone)} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <p className="text-sm font-medium text-foreground">{UNIT_EVENT_LABEL[event.type] ?? event.type}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(event.createdAt)}</p>
                  </div>
                  {detail.length > 0 && <p className="text-xs text-muted-foreground">{detail.join(' · ')}</p>}
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    Now {UNIT_STATUS_LABEL[event.statusAfter]?.toLowerCase()},{' '}
                    {event.conditionAfter === 'GOOD' ? 'good' : 'defective'} · By {event.adminName}
                    {event.eventDate.slice(0, 10) !== event.createdAt.slice(0, 10) &&
                      ` · Dated ${formatDate(event.eventDate)}`}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </Section>

      <CorrectSerialDialog unit={unit} open={action === 'correct'} onOpenChange={close} />
      <WarrantyDialog unit={unit} open={action === 'warranty'} onOpenChange={close} />
      <NotesDialog unit={unit} open={action === 'notes'} onOpenChange={close} />
      <ConditionDialog unit={unit} open={action === 'condition'} onOpenChange={close} />
      <WarrantySwapDialog unit={unit} open={action === 'swap'} onOpenChange={close} />
      <SupplierReplacementDialog unit={unit} open={action === 'replacement'} onOpenChange={close} />
      <StockAdjustmentDialog
        open={action === 'writeoff'}
        onOpenChange={close}
        defaultProductId={unit.productId}
        defaultDirection="OUT"
        defaultSerials={writeOffSerials(unit.serialNumber)}
      />

      <AlertDialog open={action === 'delete'} onOpenChange={close}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete serial {unit.serialNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              Only the serial record goes. Stock stays at {product.currentStock ?? 'the same count'}
              {onOrder && currentSale?.order
                ? `, and order ${currentSale.order.orderNumber} keeps its quantity and invoice, with one fewer serial to add again later`
                : ', the unit is just counted without a serial'}
              . A full copy stays in the activity log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="delete-serial-reason">Why delete it</Label>
            <Input
              id="delete-serial-reason"
              value={deleteReason}
              maxLength={300}
              placeholder="Wrong serial typed"
              onChange={(e) => setDeleteReason(e.target.value)}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={removeUnit.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete serial
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// Stable array per serial so the dialog's prefill effect doesn't loop.
const writeOffCache = new Map<string, string[]>();
function writeOffSerials(serial: string) {
  let list = writeOffCache.get(serial);
  if (!list) {
    list = [serial];
    writeOffCache.set(serial, list);
  }
  return list;
}
