'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays,
  ChevronDown,
  FileDown,
  HandCoins,
  Hourglass,
  Link2,
  PackageX,
  Pencil,
  Repeat2,
  Search,
  Trash2,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { TableSkeleton } from '@/components/loading-state';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { PaginationBar } from '@/components/pagination-bar';
import { SectionHeader } from '@/components/section-header';
import { QueryErrorState } from '@/components/query-error-state';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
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
import { PurchaseReturnFormDialog } from '@/components/admin/purchase-return-form-dialog';
import { StandalonePurchaseReturnFormDialog } from '@/components/admin/standalone-purchase-return-form-dialog';
import { ReceiveReplacementDialog } from '@/components/admin/receive-replacement-dialog';
import { ReturnDateDialog } from '@/components/admin/return-date-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useDeletePurchaseReturn, usePurchaseReturns, useSetReturnSettlement } from '@/hooks/use-purchase-returns';
import { usePurchase } from '@/hooks/use-purchases';
import { getErrorMessage } from '@/lib/api/error';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { PurchaseReturn } from '@/lib/api/types';

const RETURN_EDIT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** The Purchases page owns these (in its URL) and shares them with this tab. */
export interface PurchaseListFilters {
  search: string;
  supplierId: string;
  dateFrom: string;
  dateTo: string;
  /** linked: from a purchase bill; standalone: not tied to one. */
  kind: 'all' | 'linked' | 'standalone';
  page: number;
  onPage: (page: number) => void;
  onKind: (kind: 'all' | 'linked' | 'standalone') => void;
  onClear: () => void;
  filterCount: number;
}

/** Returns to suppliers, filtered by the Purchases page. */
export function PurchaseReturnsTab({
  filters,
  children,
}: {
  filters: PurchaseListFilters;
  children?: React.ReactNode;
}) {
  const [editingReturn, setEditingReturn] = useState<PurchaseReturn | null>(null);
  const [deletingReturn, setDeletingReturn] = useState<PurchaseReturn | null>(null);
  const [receiving, setReceiving] = useState<PurchaseReturn | null>(null);
  const [making, setMaking] = useState<string | null>(null);
  const [dating, setDating] = useState<PurchaseReturn | null>(null);
  const setSettlement = useSetReturnSettlement();

  function answer(r: PurchaseReturn, settlement: 'PENDING' | 'CREDIT') {
    setSettlement.mutate(
      { id: r.id, settlement },
      {
        onSuccess: () =>
          toast.success(
            settlement === 'CREDIT'
              ? `${r.returnNumber}: ${r.supplier?.name ?? 'the supplier'} gave credit of ${formatCurrency(r.totalAmount)}`
              : `${r.returnNumber} is waiting for the supplier again`,
          ),
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  }

  async function downloadNote(r: PurchaseReturn) {
    setMaking(r.id);
    try {
      const { downloadReturnNotePdf, returnNoteForSupplierReturn } = await import('@/lib/return-note-pdf');
      await downloadReturnNotePdf(returnNoteForSupplierReturn(r));
    } catch {
      toast.error('Could not make the return note');
    } finally {
      setMaking(null);
    }
  }
  const deletePurchaseReturn = useDeletePurchaseReturn();
  // The list only carries a shallow purchase; the edit dialog needs its lines.
  const { data: editingPurchase } = usePurchase(editingReturn?.purchase?.id);

  const base = {
    search: filters.search || undefined,
    supplierId: filters.supplierId || undefined,
    dateFrom: filters.dateFrom || undefined,
    dateTo: filters.dateTo || undefined,
  };
  const { data, isLoading, isFetching, isError, error, refetch, dataUpdatedAt } = usePurchaseReturns({
    ...base,
    page: filters.page,
    limit: 20,
    linked: filters.kind === 'all' ? undefined : filters.kind === 'linked',
  });
  // Totals per kind for the tiles, whichever kind is picked.
  const all = usePurchaseReturns({ ...base, page: 1, limit: 1 });
  const linked = usePurchaseReturns({ ...base, page: 1, limit: 1, linked: true });
  const standalone = usePurchaseReturns({ ...base, page: 1, limit: 1, linked: false });
  const rows = data?.data ?? [];
  // "Now" for the edit window, from the fetch time so render stays pure.
  const now = dataUpdatedAt;
  const canEdit = (r: PurchaseReturn) =>
    !r.isCancellation &&
    !(r.replacements?.length ?? 0) &&
    now - new Date(r.createdAt).getTime() <= RETURN_EDIT_WINDOW_MS;
  // Deleting stays open until the supplier's answer is recorded.
  const canDelete = (r: PurchaseReturn) =>
    !r.isCancellation && !(r.replacements?.length ?? 0) && r.settlement === 'PENDING';

  function confirmDelete() {
    if (!deletingReturn) return;
    deletePurchaseReturn.mutate(deletingReturn.id, {
      onSuccess: () => {
        toast.success('Return deleted, goods back in stock');
        setDeletingReturn(null);
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  function actions(r: PurchaseReturn, wide?: boolean) {
    return (
      <div className={cn('flex flex-wrap gap-1', wide ? 'border-t border-border pt-2' : 'justify-end')}>
        <Button
          size={wide ? 'sm' : 'icon'}
          variant="ghost"
          className={cn(!wide && 'size-8', wide && 'flex-1')}
          aria-label="Return note PDF"
          title="Return note PDF, to send with the goods"
          loading={making === r.id}
          onClick={() => downloadNote(r)}
        >
          <FileDown className="size-3.5" />
          {wide && 'Return note'}
        </Button>
        <Button
          size={wide ? 'sm' : 'icon'}
          variant="ghost"
          className={cn(!wide && 'size-8', wide && 'flex-1')}
          aria-label="Change return date"
          title="Change the return date"
          onClick={() => setDating(r)}
        >
          <CalendarDays className="size-3.5" />
          {wide && 'Date'}
        </Button>
        {!r.isCancellation && answerMenu(r, wide)}
        {editButtons(r, wide)}
      </div>
    );
  }

  /** The supplier's answer: credit or goods, or back to waiting. */
  function answerMenu(r: PurchaseReturn, wide?: boolean) {
    const replaced = (r.replacements?.length ?? 0) > 0;
    const state = replaced ? 'REPLACEMENT' : (r.settlement ?? 'CREDIT');
    if (state === 'REPLACEMENT')
      return (
        <Button
          size={wide ? 'sm' : 'icon'}
          variant="ghost"
          className={cn('text-success hover:text-success', !wide && 'size-8', wide && 'flex-1')}
          aria-label="Record more replacement goods"
          title="Record more goods the supplier sent"
          onClick={() => setReceiving(r)}
        >
          <Repeat2 className="size-3.5" />
          {wide && 'More goods'}
        </Button>
      );
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant={state === 'PENDING' ? 'outline' : 'ghost'}
            className={cn('h-8 gap-1 px-2 text-xs', wide && 'flex-1')}
            loading={setSettlement.isPending && setSettlement.variables?.id === r.id}
          >
            {state === 'PENDING' ? 'Supplier answered' : 'Change'}
            <ChevronDown className="size-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
            What did {r.supplier?.name ?? 'the supplier'} decide?
          </DropdownMenuLabel>
          {state === 'PENDING' && (
            <DropdownMenuItem onSelect={() => answer(r, 'CREDIT')}>
              <HandCoins />
              <span>
                <span className="block">Gave credit</span>
                <span className="block text-xs text-muted-foreground">
                  {formatCurrency(r.totalAmount)} stays off what you owe
                </span>
              </span>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => setReceiving(r)} disabled={state === 'CREDIT'}>
            <Repeat2 />
            <span>
              <span className="block">Sent replacement goods</span>
              <span className="block text-xs text-muted-foreground">Any product or price</span>
            </span>
          </DropdownMenuItem>
          {state === 'CREDIT' && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => answer(r, 'PENDING')}>
                <Hourglass />
                Set back to waiting
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function editButtons(r: PurchaseReturn, wide?: boolean) {
    if (!canEdit(r) && !canDelete(r)) return null;
    return (
      <>
        {canEdit(r) && (
          <Button
            size={wide ? 'sm' : 'icon'}
            variant="ghost"
            className={cn(!wide && 'size-8', wide && 'flex-1')}
            aria-label="Edit return"
            onClick={() => setEditingReturn(r)}
          >
            <Pencil className="size-3.5" />
            {wide && 'Edit'}
          </Button>
        )}
        {canDelete(r) && (
          <Button
            size={wide ? 'sm' : 'icon'}
            variant="ghost"
            className={cn('text-destructive hover:text-destructive', !wide && 'size-8', wide && 'flex-1')}
            aria-label="Delete return"
            title="Delete while waiting for the supplier: the goods and serials go back into stock"
            onClick={() => setDeletingReturn(r)}
          >
            <Trash2 className="size-3.5" />
            {wide && 'Delete'}
          </Button>
        )}
      </>
    );
  }

  const tile = (q: typeof all) => ({
    value: q.data?.meta.total ?? 0,
    note: q.data?.summary ? formatCurrency(q.data.summary.totalAmount) : undefined,
  });

  return (
    <div className="space-y-6">
      <CountTiles
        tiles={[
          {
            key: 'all',
            label: 'All returns',
            ...tile(all),
            icon: Undo2,
            tone: 'primary',
            active: filters.kind === 'all',
            onClick: () => filters.onKind('all'),
          },
          {
            key: 'linked',
            label: 'From a bill',
            ...tile(linked),
            icon: Link2,
            tone: 'warning',
            active: filters.kind === 'linked',
            onClick: () => filters.onKind(filters.kind === 'linked' ? 'all' : 'linked'),
          },
          {
            key: 'standalone',
            label: 'Damaged stock',
            ...tile(standalone),
            icon: PackageX,
            tone: 'destructive',
            active: filters.kind === 'standalone',
            onClick: () => filters.onKind(filters.kind === 'standalone' ? 'all' : 'standalone'),
          },
        ]}
      />

      {/* The page's filters, kept under the tiles as on the Purchases tab. */}
      {children}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="Returns to suppliers"
          description={
            data
              ? `${data.meta.total} ${data.meta.total === 1 ? 'return' : 'returns'}, ${formatCurrency(data.summary?.totalAmount ?? 0)} credited`
              : undefined
          }
          isFetching={isFetching && !isLoading}
          className="pb-3"
        />
        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : rows.length === 0 ? (
          filters.filterCount > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching returns"
              description="Try other filters"
              action={
                <Button variant="outline" size="sm" onClick={filters.onClear}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState icon={Undo2} title="No returns yet" description="Goods sent back to suppliers show here" />
          )
        ) : (
          <>
            <div className={cn('hidden lg:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-48">Return</TableHead>
                    <TableHead>Supplier and reason</TableHead>
                    <TableHead className="w-48">Goods</TableHead>
                    <TableHead className="w-40 text-right">Credit</TableHead>
                    <TableHead className="w-56" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell>
                        <p className="truncate font-medium tabular-nums text-foreground">{r.returnNumber}</p>
                        <p className="text-xs text-muted-foreground">{formatDate(r.returnDate)}</p>
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <SupplierAndReason r={r} />
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <Goods r={r} />
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums text-destructive">
                        {formatCurrency(r.totalAmount)}
                      </TableCell>
                      <TableCell>{actions(r)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 lg:hidden', isFetching && 'opacity-60')}>
              {rows.map((r) => (
                <li key={r.id} className="rounded-xl border border-border bg-card p-3.5">
                  <SupplierAndReason r={r} />
                  <div className="mt-2.5 flex items-end justify-between gap-3 rounded-lg bg-muted/50 p-2.5">
                    <div className="min-w-0">
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        {r.returnNumber} · {formatDate(r.returnDate)}
                      </p>
                      <Goods r={r} />
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums text-destructive">
                      {formatCurrency(r.totalAmount)}
                    </p>
                  </div>
                  <div className="mt-2">{actions(r, true)}</div>
                </li>
              ))}
            </ul>
            {data && <PaginationBar meta={data.meta} onPageChange={filters.onPage} />}
          </>
        )}
      </div>

      {editingReturn?.purchase ? (
        <PurchaseReturnFormDialog
          open={!!editingReturn && !!editingPurchase}
          onOpenChange={(open) => !open && setEditingReturn(null)}
          purchase={editingPurchase ?? null}
          editingReturn={editingReturn}
        />
      ) : (
        <StandalonePurchaseReturnFormDialog
          open={!!editingReturn && !editingReturn?.purchase}
          onOpenChange={(open) => !open && setEditingReturn(null)}
          supplierId={editingReturn?.supplierId}
          editingReturn={editingReturn}
        />
      )}

      <ReceiveReplacementDialog ret={receiving} onOpenChange={(open) => !open && setReceiving(null)} />
      <ReturnDateDialog ret={dating} onOpenChange={(open) => !open && setDating(null)} />

      <AlertDialog open={!!deletingReturn} onOpenChange={(open) => !open && setDeletingReturn(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete return {deletingReturn?.returnNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingReturn && (
                <>
                  {deletingReturn.items.reduce((n, i) => n + Number(i.quantity), 0)} unit(s) go back into stock
                  {deletingReturn.units?.length
                    ? `, ${deletingReturn.units.length} serial(s) back to In stock with their condition`
                    : ''}
                  , and {formatCurrency(deletingReturn.totalAmount)} is added back to what you owe{' '}
                  {deletingReturn.supplier?.name ?? 'the supplier'}. This cannot be undone.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deletePurchaseReturn.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete return
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SupplierAndReason({ r }: { r: PurchaseReturn }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="break-words font-medium text-foreground">{r.supplier?.name ?? 'Unknown supplier'}</span>
        {r.isCancellation ? (
          <Badge variant="muted">Order cancelled</Badge>
        ) : r.purchase ? (
          <Link
            href={`/admin/purchases/${r.purchase.id}`}
            className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium tabular-nums text-primary hover:underline"
          >
            Bill {r.purchase.invoiceNumber}
          </Link>
        ) : (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            No bill
          </span>
        )}
        <SettlementBadge r={r} />
      </div>
      <p className="break-words text-sm text-muted-foreground">{r.reason}</p>
    </div>
  );
}

/** Credit, waiting for the supplier's replacement goods, or what they sent so far. */
function SettlementBadge({ r }: { r: PurchaseReturn }) {
  if (r.isCancellation) return null;
  const received = (r.replacements ?? []).reduce((sum, x) => sum + Number(x.totalAmount), 0);
  if (received > 0)
    return (
      <span className="rounded-full bg-success/10 px-2 py-0.5 text-[11px] font-medium text-success">
        Replaced {formatCurrency(received)}
      </span>
    );
  if (r.settlement === 'PENDING' || r.settlement === 'REPLACEMENT')
    return (
      <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-medium text-warning-foreground dark:text-warning">
        {r.settlement === 'PENDING' ? 'Waiting for supplier' : 'Waiting for goods'}
      </span>
    );
  return <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Credited</span>;
}

function Goods({ r }: { r: PurchaseReturn }) {
  const first = r.items[0];
  const units = r.items.reduce((sum, item) => sum + Number(item.quantity), 0);
  if (!first) return <span className="text-xs text-muted-foreground">No items</span>;
  return (
    <div className="min-w-0 text-sm">
      <p className="truncate text-foreground">
        {first.product?.name ?? 'Product'}
        {r.items.length > 1 && <span className="text-muted-foreground"> and {r.items.length - 1} more</span>}
      </p>
      <p className="text-xs text-muted-foreground">
        {units} {units === 1 ? 'unit' : 'units'}
        {r.units && r.units.length > 0 && ` · ${r.units.length} with serial`}
      </p>
    </div>
  );
}
