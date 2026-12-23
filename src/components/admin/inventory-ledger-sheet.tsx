'use client';

import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, History, Loader2, PencilLine, User } from 'lucide-react';
import { Badge, type BadgeProps } from '@/components/ui/badge';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { TableSkeleton } from '@/components/loading-state';
import { PaginationBar } from '@/components/pagination-bar';
import { ChoiceChips, ClearFiltersButton, DateRangeField, InvalidRangeNote } from '@/components/filters/list-filters';
import { useInventoryLedger } from '@/hooks/use-inventory';
import { cn, formatDateTime } from '@/lib/utils';
import type { InventoryLogType } from '@/lib/api/types';

const TYPE_LABEL: Record<InventoryLogType, { label: string; variant: BadgeProps['variant']; dot: string }> = {
  PURCHASE: { label: 'Purchase', variant: 'default', dot: 'bg-primary' },
  SALE: { label: 'Sale', variant: 'success', dot: 'bg-success' },
  ADJUSTMENT: { label: 'Adjustment', variant: 'warning', dot: 'bg-warning' },
  RESERVE: { label: 'Reserved', variant: 'purple', dot: 'bg-purple-500' },
  RELEASE: { label: 'Released', variant: 'info', dot: 'bg-sky-500' },
};
const TYPE_CHIPS = [
  { value: 'all' as const, label: 'All' },
  ...(Object.keys(TYPE_LABEL) as InventoryLogType[]).map((value) => ({
    value,
    label: TYPE_LABEL[value].label,
    dot: TYPE_LABEL[value].dot,
  })),
];

const unitWord = (n: number) => (n === 1 ? 'unit' : 'units');

/** "In 5" in green or "Out 2" in red: the word says which way, never a plus or minus sign. */
function Movement({ quantityIn, quantityOut }: { quantityIn: number; quantityOut: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {quantityIn > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-success">
          <ArrowDownLeft className="size-3" /> In {quantityIn}
        </span>
      )}
      {quantityOut > 0 && (
        <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold tabular-nums text-destructive">
          <ArrowUpRight className="size-3" /> Out {quantityOut}
        </span>
      )}
      {!quantityIn && !quantityOut && <span className="text-xs text-muted-foreground">No change</span>}
    </span>
  );
}

export function InventoryLedgerSheet({
  productId,
  productName,
  currentStock,
  onOpenChange,
  onAdjust,
}: {
  productId: string | null;
  productName?: string;
  currentStock?: number;
  onOpenChange: (open: boolean) => void;
  /** Opens Adjust stock for this product. */
  onAdjust?: () => void;
}) {
  const [page, setPage] = useState(1);
  const [type, setType] = useState<'all' | InventoryLogType>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const activeCount = [type !== 'all', !!dateFrom || !!dateTo].filter(Boolean).length;
  const filtersActive = activeCount > 0;
  const invalidRange = !!dateFrom && !!dateTo && dateTo < dateFrom;

  const { data, isLoading, isFetching, isError, error, refetch } = useInventoryLedger(productId ?? undefined, {
    page,
    limit: 15,
    type: type === 'all' ? undefined : type,
    dateFrom: dateFrom || undefined,
    dateTo: invalidRange ? undefined : dateTo || undefined,
  });

  function clearFilters() {
    setType('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  }

  return (
    <Sheet
      open={!!productId}
      onOpenChange={(open) => {
        if (!open) clearFilters();
        onOpenChange(open);
      }}
    >
      <SheetContent
        side="right"
        title="Stock history"
        className="flex h-full w-full max-w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl lg:max-w-4xl"
      >
        <div className="shrink-0">
          <SheetHeader className="space-y-1 px-4 pb-4 pr-12 pt-[max(1rem,env(safe-area-inset-top))] sm:px-5 sm:pr-14 sm:pt-5">
            <SheetTitle className="flex items-center gap-2">
              <History className="size-[18px] text-muted-foreground" />
              <span>Stock history</span>
              {isFetching && !isLoading && (
                <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Refreshing" />
              )}
            </SheetTitle>
            <p className="truncate text-sm text-muted-foreground">{productName ?? 'Every stock movement'}</p>
            {(currentStock !== undefined || onAdjust) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                {currentStock !== undefined && (
                  <span
                    className={cn(
                      'inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold tabular-nums',
                      currentStock <= 0 ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success',
                    )}
                  >
                    {currentStock} {unitWord(currentStock)} in stock
                  </span>
                )}
                {onAdjust && (
                  <Button variant="outline" size="sm" className="h-8 rounded-full" onClick={onAdjust}>
                    <PencilLine /> Adjust
                  </Button>
                )}
              </div>
            )}
          </SheetHeader>

          {/* Filters: type chips, then the date range. */}
          <div className="space-y-3 border-y border-border bg-muted/20 px-4 py-3 sm:px-5">
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <ChoiceChips
                label="Type"
                value={type}
                options={TYPE_CHIPS}
                onChange={(value) => {
                  setType(value);
                  setPage(1);
                }}
              />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <DateRangeField
                from={dateFrom}
                to={dateTo}
                onChange={(from, to) => {
                  setDateFrom(from);
                  setDateTo(to);
                  setPage(1);
                }}
                className="sm:max-w-sm"
              />
              <ClearFiltersButton count={activeCount} onClear={clearFilters} />
            </div>
            <InvalidRangeNote from={dateFrom} to={dateTo} />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {isLoading ? (
            <TableSkeleton rows={6} />
          ) : isError ? (
            <QueryErrorState error={error} onRetry={() => refetch()} />
          ) : !data || data.data.length === 0 ? (
            filtersActive ? (
              <EmptyState icon={History} title="No matching movements" description="Try other filters" />
            ) : (
              <EmptyState
                icon={History}
                title="No stock movements yet"
                description="Purchases, sales and adjustments show here"
              />
            )
          ) : (
            <>
              {/* Wide screens */}
              <div className={cn('hidden sm:block', isFetching && 'opacity-60 transition-opacity')}>
                <Table className="min-w-[650px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead className="min-w-[220px]">Details</TableHead>
                      <TableHead>Change</TableHead>
                      <TableHead className="text-right">Stock after</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.data.map((log) => {
                      const typeInfo = TYPE_LABEL[log.type] ?? { label: log.type, variant: 'muted' as const };
                      return (
                        <TableRow key={log.id}>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {formatDateTime(log.createdAt)}
                          </TableCell>
                          <TableCell>
                            <Badge variant={typeInfo.variant}>{typeInfo.label}</Badge>
                          </TableCell>
                          <TableCell className="max-w-md whitespace-normal">
                            <p className="break-words leading-snug text-foreground">{log.description || 'No note'}</p>
                            {log.performedBy && (
                              <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                                <User className="size-3" />
                                {log.performedBy}
                              </p>
                            )}
                          </TableCell>
                          <TableCell>
                            <Movement quantityIn={log.quantityIn} quantityOut={log.quantityOut} />
                          </TableCell>
                          <TableCell className="text-right font-semibold tabular-nums">
                            {log.balanceAfter}{' '}
                            <span className="text-xs font-normal text-muted-foreground">
                              {unitWord(log.balanceAfter)}
                            </span>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Phones */}
              <ul className={cn('divide-y divide-border sm:hidden', isFetching && 'opacity-60 transition-opacity')}>
                {data.data.map((log) => {
                  const typeInfo = TYPE_LABEL[log.type] ?? { label: log.type, variant: 'muted' as const };
                  return (
                    <li key={log.id} className="space-y-2 px-4 py-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <Badge variant={typeInfo.variant}>{typeInfo.label}</Badge>
                        <span className="text-xs text-muted-foreground">{formatDateTime(log.createdAt)}</span>
                      </div>
                      <p className="break-words text-sm leading-snug text-foreground">{log.description || 'No note'}</p>
                      {log.performedBy && (
                        <p className="flex items-center gap-1 text-xs text-muted-foreground">
                          <User className="size-3" />
                          {log.performedBy}
                        </p>
                      )}
                      <div className="flex items-center justify-between gap-2 pt-0.5">
                        <Movement quantityIn={log.quantityIn} quantityOut={log.quantityOut} />
                        <span className="text-xs text-muted-foreground">
                          Stock after{' '}
                          <span className="text-sm font-semibold tabular-nums text-foreground">{log.balanceAfter}</span>
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        {data?.meta && (
          <div className="shrink-0 pb-[env(safe-area-inset-bottom)]">
            <PaginationBar meta={data.meta} onPageChange={setPage} />
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
