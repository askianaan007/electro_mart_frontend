'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Barcode,
  Boxes,
  CheckCircle2,
  ChevronRight,
  Package,
  ScanLine,
  ShieldAlert,
  ShoppingBag,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { ChoiceChips, ClearFiltersButton, SearchField } from '@/components/filters/list-filters';
import { PageHeader } from '@/components/page-header';
import { PaginationBar } from '@/components/pagination-bar';
import { QueryErrorState } from '@/components/query-error-state';
import { SectionHeader } from '@/components/section-header';
import { TableSkeleton } from '@/components/loading-state';
import { HighlightedSerial } from '@/components/scan/highlighted-serial';
import { RegisterSerialsDialog } from '@/components/scan/register-serials-dialog';
import { UnitStatusBadge } from '@/components/scan/unit-status-badge';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useProductUnits, useSerialCoverage } from '@/hooks/use-product-units';
import { PRIMARY_ACTION } from '@/lib/action-classes';
import type { ProductUnitListRow, ProductUnitStatus, SerialCoverageRow } from '@/lib/api/types';
import { cn, formatDate } from '@/lib/utils';

type Warranty = 'ACTIVE' | 'ENDING' | 'EXPIRED';
type FilterKey = 'q' | 'status' | 'defective' | 'warranty' | 'product' | 'tab' | 'page';

const STATUS_CHIPS: { value: ProductUnitStatus | 'all'; label: string; dot?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'IN_STOCK', label: 'In stock', dot: 'bg-success' },
  { value: 'ALLOCATED', label: 'On an order', dot: 'bg-info' },
  { value: 'SOLD', label: 'Sold', dot: 'bg-primary' },
  { value: 'RETURNED_TO_SUPPLIER', label: 'With supplier', dot: 'bg-purple-500' },
  { value: 'WRITTEN_OFF', label: 'Written off', dot: 'bg-muted-foreground' },
];
const WARRANTY_CHIPS: { value: Warranty | 'all'; label: string; dot?: string }[] = [
  { value: 'all', label: 'Any' },
  { value: 'ACTIVE', label: 'Running', dot: 'bg-success' },
  { value: 'ENDING', label: 'Ends in 30 days', dot: 'bg-warning' },
  { value: 'EXPIRED', label: 'Ended', dot: 'bg-destructive' },
];
const STATUSES = new Set(STATUS_CHIPS.map((c) => c.value));
const WARRANTIES = new Set(WARRANTY_CHIPS.map((c) => c.value));

export default function SerialUnitsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <SerialUnits />
    </Suspense>
  );
}

function SerialUnits() {
  const router = useRouter();
  const params = useSearchParams();
  // Filters live in the URL, so Back from a unit keeps them.
  const tab = params.get('tab') === 'coverage' ? 'coverage' : 'units';
  const search = params.get('q') ?? '';
  const statusParam = params.get('status') ?? 'all';
  const status = (STATUSES.has(statusParam as ProductUnitStatus) ? statusParam : 'all') as ProductUnitStatus | 'all';
  const warrantyParam = params.get('warranty') ?? 'all';
  const warranty = (WARRANTIES.has(warrantyParam as Warranty) ? warrantyParam : 'all') as Warranty | 'all';
  const defective = params.get('defective') === '1';
  const productId = params.get('product') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());

  function setFilters(updates: Partial<Record<FilterKey, string | number>>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all' && !(key === 'page' && value === 1)) url.searchParams.set(key, String(value));
      else url.searchParams.delete(key);
    }
    if (!('page' in updates)) url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  const filterCount = [search, status !== 'all', warranty !== 'all', defective, productId].filter(Boolean).length;
  function clearFilters() {
    setFilters({ q: '', status: '', warranty: '', defective: '', product: '' });
  }

  const coverage = useSerialCoverage();
  const tracked = useMemo(() => coverage.data ?? [], [coverage.data]);
  const withoutSerial = tracked.reduce((sum, row) => sum + Math.max(0, row.gap), 0);
  const productsShort = tracked.filter((row) => row.gap > 0).length;
  const chosenProduct = tracked.find((row) => row.id === productId);

  // Counts cover every unit, not only this page.
  const scope = productId ? { productId } : {};
  const all = useProductUnits({ page: 1, limit: 1, ...scope });
  const inStock = useProductUnits({ page: 1, limit: 1, status: 'IN_STOCK', ...scope });
  const sold = useProductUnits({ page: 1, limit: 1, status: 'SOLD', ...scope });
  const ending = useProductUnits({ page: 1, limit: 1, warranty: 'ENDING', ...scope });
  const endingCount = ending.data?.meta.total ?? 0;

  const list = useProductUnits({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    productId: productId || undefined,
    status: status === 'all' ? undefined : status,
    condition: defective ? 'DEFECTIVE' : undefined,
    warranty: warranty === 'all' ? undefined : warranty,
  });
  const { data, dataUpdatedAt, isLoading, isFetching, isError, error, refetch } = list;
  const total = data?.meta.total ?? 0;
  const onlyStatus = (s: ProductUnitStatus) => ({ status: s, warranty: '', defective: '', tab: '' });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Serial units"
        description="Every unit with a serial, and where it is now"
        actions={
          <Button asChild className={PRIMARY_ACTION}>
            <Link href="/admin/scan">
              <ScanLine />
              Scan
            </Link>
          </Button>
        }
      />

      <CountTiles
        tiles={[
          {
            key: 'in',
            label: 'In stock',
            note: `${all.data?.meta.total ?? 0} units in all`,
            value: inStock.data?.meta.total ?? 0,
            icon: Package,
            tone: 'success',
            active: tab === 'units' && status === 'IN_STOCK' && warranty === 'all',
            onClick: () => setFilters(onlyStatus('IN_STOCK')),
          },
          {
            key: 'sold',
            label: 'Sold',
            note: 'With customers',
            value: sold.data?.meta.total ?? 0,
            icon: ShoppingBag,
            tone: 'primary',
            active: tab === 'units' && status === 'SOLD' && warranty === 'all',
            onClick: () => setFilters(onlyStatus('SOLD')),
          },
          {
            key: 'ending',
            label: 'Warranty ending',
            note: 'In the next 30 days',
            value: endingCount,
            icon: ShieldAlert,
            tone: 'warning',
            alert: true,
            active: tab === 'units' && warranty === 'ENDING',
            onClick: () => setFilters({ warranty: 'ENDING', status: '', defective: '', tab: '' }),
          },
          {
            key: 'gap',
            label: 'No serial yet',
            note:
              withoutSerial > 0 ? `${productsShort} ${productsShort === 1 ? 'product' : 'products'}` : 'All covered',
            value: withoutSerial,
            icon: Barcode,
            tone: 'destructive',
            alert: true,
            active: tab === 'coverage',
            onClick: () => setFilters({ tab: tab === 'coverage' ? '' : 'coverage' }),
          },
        ]}
      />

      <div className="inline-flex rounded-full border border-border bg-card p-1 shadow-xs" role="tablist">
        {(
          [
            ['units', 'Units', Barcode],
            ['coverage', 'Coverage', Boxes],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setFilters({ tab: value === 'units' ? '' : value })}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-sm font-medium transition-colors',
              tab === value ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon className="size-4" />
            {label}
            {value === 'coverage' && withoutSerial > 0 && (
              <span
                className={cn(
                  'rounded-full px-1.5 text-[11px] tabular-nums',
                  tab === value ? 'bg-white/20' : 'bg-destructive/10 text-destructive',
                )}
              >
                {withoutSerial}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'coverage' ? (
        <CoverageTab
          rows={tracked}
          isLoading={coverage.isLoading}
          isError={coverage.isError}
          error={coverage.error}
          onRetry={() => coverage.refetch()}
          onShowUnits={(id) => setFilters({ tab: '', product: id, status: '', warranty: '', defective: '', q: '' })}
        />
      ) : (
        <>
          <section
            aria-label="Unit filters"
            className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
          >
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_16rem]">
              <SearchField
                value={search}
                onChange={(value) => setFilters({ q: value })}
                placeholder="Serial, product, order or customer"
                label="Search units"
              />
              <Select value={productId || 'all'} onValueChange={(v) => setFilters({ product: v === 'all' ? '' : v })}>
                <SelectTrigger
                  aria-label="Product"
                  className={cn('h-11 w-full rounded-lg', productId && 'border-primary/50 bg-primary/5')}
                >
                  <div className="flex min-w-0 items-center gap-2 [&>span]:truncate">
                    <Package aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    <SelectValue />
                  </div>
                </SelectTrigger>
                <SelectContent searchable searchPlaceholder="Search products">
                  <SelectItem value="all">All products</SelectItem>
                  {tracked.map((row) => (
                    <SelectItem key={row.id} value={row.id} textValue={`${row.name} ${row.productCode}`}>
                      {row.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-3 border-t border-border pt-4 xl:flex-row xl:items-center xl:justify-between">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
                <ChoiceChips
                  label="Status"
                  value={status}
                  options={STATUS_CHIPS}
                  onChange={(value) => setFilters({ status: value })}
                />
                <ChoiceChips
                  label="Warranty"
                  value={warranty}
                  options={WARRANTY_CHIPS}
                  onChange={(value) => setFilters({ warranty: value })}
                />
                <ChoiceChips
                  label="Condition"
                  value={defective ? 'DEFECTIVE' : 'all'}
                  options={[
                    { value: 'all', label: 'Any' },
                    { value: 'DEFECTIVE', label: 'Defective', dot: 'bg-warning' },
                  ]}
                  onChange={(value) => setFilters({ defective: value === 'DEFECTIVE' ? '1' : '' })}
                />
              </div>
              <ClearFiltersButton count={filterCount} onClear={clearFilters} />
            </div>
          </section>

          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <SectionHeader
              title={chosenProduct ? chosenProduct.name : 'Units'}
              description={
                data
                  ? `${total} ${total === 1 ? 'unit' : 'units'}${debouncedSearch ? ` matching ${debouncedSearch}` : ', newest first'}`
                  : undefined
              }
              isFetching={isFetching && !isLoading}
              className="pb-3"
            />

            {isLoading ? (
              <TableSkeleton rows={6} />
            ) : isError ? (
              <QueryErrorState error={error} onRetry={() => refetch()} />
            ) : !data || data.data.length === 0 ? (
              <EmptyState
                icon={Barcode}
                title={filterCount ? 'No matching units' : 'No units yet'}
                description={
                  filterCount
                    ? 'Try other filters'
                    : 'Turn on Track serial numbers for a product, then scan serials when goods arrive'
                }
              />
            ) : (
              <>
                <div className="hidden lg:block">
                  <Table className="table-fixed">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[19%]">Serial</TableHead>
                        <TableHead className="w-[23%]">Product</TableHead>
                        <TableHead className="w-[19%]">Status</TableHead>
                        <TableHead className="w-[21%]">Customer</TableHead>
                        <TableHead className="w-[14%]">Warranty</TableHead>
                        <TableHead className="w-[4%]" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {data.data.map((unit) => (
                        <TableRow
                          key={unit.id}
                          className="cursor-pointer"
                          onClick={() => router.push(`/admin/units/${unit.id}`)}
                        >
                          <TableCell>
                            <Link
                              href={`/admin/units/${unit.id}`}
                              title={unit.serialNumber}
                              onClick={(e) => e.stopPropagation()}
                              className="block truncate font-mono font-medium text-foreground hover:text-primary"
                            >
                              <HighlightedSerial serial={unit.serialNumber} search={debouncedSearch} />
                            </Link>
                            <p className="truncate text-xs text-muted-foreground">
                              <SourceText unit={unit} />
                            </p>
                          </TableCell>
                          <TableCell>
                            <ProductCell product={unit.product} />
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            <UnitStatusBadge status={unit.status} condition={unit.condition} />
                          </TableCell>
                          <TableCell>
                            {unit.order ? (
                              <Link
                                href={`/admin/orders/${unit.order.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="group block min-w-0"
                              >
                                <span
                                  className="block truncate text-sm text-foreground group-hover:text-primary"
                                  title={unit.order.dealer.businessName}
                                >
                                  {unit.order.dealer.businessName}
                                </span>
                                <span className="block truncate text-xs text-muted-foreground">
                                  Order {unit.order.orderNumber}
                                </span>
                              </Link>
                            ) : (
                              <span className="text-sm text-muted-foreground">Not sold</span>
                            )}
                          </TableCell>
                          <TableCell>
                            <WarrantyCell expiresAt={unit.warrantyExpiresAt} now={dataUpdatedAt} />
                          </TableCell>
                          <TableCell className="text-right">
                            <ChevronRight className="ml-auto size-4 text-muted-foreground" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <ul className="space-y-2 border-t border-border p-3 lg:hidden">
                  {data.data.map((unit) => (
                    <li key={unit.id}>
                      <Link
                        href={`/admin/units/${unit.id}`}
                        className="block rounded-xl border border-border bg-card p-3 active:bg-muted/50"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <span className="min-w-0 break-all font-mono text-sm font-semibold text-foreground">
                            <HighlightedSerial serial={unit.serialNumber} search={debouncedSearch} />
                          </span>
                          <UnitStatusBadge status={unit.status} condition={unit.condition} />
                        </div>
                        <div className="mt-1.5">
                          <ProductCell product={unit.product} />
                        </div>
                        <div className="mt-2.5 grid grid-cols-2 gap-2 rounded-lg bg-muted/50 p-2.5 text-xs">
                          <div className="min-w-0">
                            <p className="text-muted-foreground">Customer</p>
                            <p className="truncate font-medium text-foreground">
                              {unit.order ? unit.order.dealer.businessName : 'Not sold'}
                            </p>
                          </div>
                          <div className="min-w-0">
                            <p className="text-muted-foreground">Warranty</p>
                            <WarrantyCell expiresAt={unit.warrantyExpiresAt} now={dataUpdatedAt} compact />
                          </div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
                <PaginationBar meta={data.meta} onPageChange={(p) => setFilters({ page: p })} />
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SourceText({ unit }: { unit: ProductUnitListRow }) {
  if (unit.purchase) return <>Purchase {unit.purchase.invoiceNumber}</>;
  return <>{unit.source === 'REPLACEMENT' ? 'Replacement' : 'Existing stock'}</>;
}

function CoverageTab({
  rows,
  isLoading,
  isError,
  error,
  onRetry,
  onShowUnits,
}: {
  rows: SerialCoverageRow[];
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  onRetry: () => void;
  onShowUnits: (productId: string) => void;
}) {
  const [registering, setRegistering] = useState<SerialCoverageRow | null>(null);
  // Products that still need serials come first, the biggest gap on top.
  const sorted = useMemo(
    () =>
      [...rows].sort((a, b) => Number(b.problem) - Number(a.problem) || b.gap - a.gap || a.name.localeCompare(b.name)),
    [rows],
  );
  const short = rows.filter((row) => row.gap > 0).length;

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
      <SectionHeader
        title="Coverage"
        description={
          rows.length
            ? short
              ? `${short} of ${rows.length} products have units without a serial`
              : `All ${rows.length} products have a serial on every unit`
            : 'Units here against units with a serial'
        }
        className="pb-3"
      />
      {isLoading ? (
        <TableSkeleton rows={4} />
      ) : isError ? (
        <QueryErrorState error={error} onRetry={onRetry} />
      ) : sorted.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No tracked products yet"
          description="Turn on Track serial numbers in a product to start"
        />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {sorted.map((row) => {
            const covered = row.held > 0 ? Math.min(100, Math.round((row.serialsHeld / row.held) * 100)) : 100;
            return (
              <li key={row.id} className="space-y-3 px-4 py-4 sm:px-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onShowUnits(row.id)}
                        className="truncate text-left font-medium text-foreground hover:text-primary"
                        title={`Show units of ${row.name}`}
                      >
                        {row.name}
                      </button>
                      <span className="font-mono text-xs text-muted-foreground">Code {row.productCode}</span>
                      {!row.trackSerials && <Badge variant="muted">Tracking off</Badge>}
                      {row.problem && (
                        <Badge variant="destructive">
                          <AlertTriangle /> More serials than units
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      <span className="font-semibold text-foreground tabular-nums">{row.serialsHeld}</span> of{' '}
                      <span className="tabular-nums">{row.held}</span> units here have a serial · {row.currentStock} in
                      stock, {row.reserved} on orders
                    </p>
                  </div>
                  {row.gap > 0 ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 rounded-full"
                      onClick={() => setRegistering(row)}
                    >
                      <ScanLine />
                      Add {row.gap} {row.gap === 1 ? 'serial' : 'serials'}
                    </Button>
                  ) : (
                    !row.problem && (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-success">
                        <CheckCircle2 className="size-4" /> All covered
                      </span>
                    )
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className={row.gap > 0 ? 'h-full bg-warning' : 'h-full bg-success'}
                      style={{ width: `${covered}%` }}
                    />
                  </div>
                  <span className="w-10 text-right text-xs font-medium tabular-nums text-muted-foreground">
                    {covered}%
                  </span>
                </div>
                <dl className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  <Stat
                    label="In stock"
                    value={row.inStock}
                    note={row.defectiveInStock > 0 ? `${row.defectiveInStock} defective` : undefined}
                  />
                  <Stat label="On an order" value={row.allocated} />
                  <Stat label="Sold" value={row.sold} />
                  <Stat label="With supplier" value={row.returnedToSupplier} />
                  <Stat label="Written off" value={row.writtenOff} />
                </dl>
              </li>
            );
          })}
        </ul>
      )}
      {registering && (
        <RegisterSerialsDialog
          open={!!registering}
          onOpenChange={(open) => !open && setRegistering(null)}
          productId={registering.id}
          productName={registering.name}
          max={registering.gap}
        />
      )}
    </div>
  );
}

function ProductCell({ product }: { product: ProductUnitListRow['product'] }) {
  const meta = [product.brand, product.model].filter(Boolean).join(' · ');
  return (
    <div className="min-w-0">
      <p className="truncate text-sm font-medium text-foreground" title={product.name}>
        {product.name}
      </p>
      <p className="truncate text-xs text-muted-foreground">
        Code <span className="font-mono">{product.productCode}</span>
        {meta && ` · ${meta}`}
      </p>
    </div>
  );
}

// `now` is when the list was fetched, so days left stays stable across re-renders.
function WarrantyCell({ expiresAt, now, compact }: { expiresAt: string | null; now: number; compact?: boolean }) {
  if (!expiresAt) return <p className={cn('text-muted-foreground', compact ? 'font-medium' : 'text-xs')}>None yet</p>;
  const days = Math.ceil((new Date(expiresAt).getTime() - now) / 86_400_000);
  const tone =
    days < 0 ? 'text-destructive' : days <= 30 ? 'text-warning-foreground dark:text-warning' : 'text-success';
  const hint =
    days < 0
      ? 'Ended'
      : days === 0
        ? 'Ends today'
        : days <= 30
          ? `${days} ${days === 1 ? 'day' : 'days'} left`
          : 'Running';
  if (compact) {
    return (
      <p className={cn('truncate font-medium', tone)}>
        {hint} · {formatDate(expiresAt)}
      </p>
    );
  }
  return (
    <div className="text-xs">
      <p className={cn('font-medium', tone)}>{hint}</p>
      <p className="text-muted-foreground">Until {formatDate(expiresAt)}</p>
    </div>
  );
}

function Stat({ label, value, note }: { label: string; value: number; note?: string }) {
  return (
    <div className="rounded-md bg-muted/50 px-2.5 py-1.5">
      <dt className="truncate text-[11px] text-muted-foreground">{label}</dt>
      <dd className="text-sm font-semibold tabular-nums text-foreground">
        {value}
        {note && <span className="ml-1 text-[11px] font-normal text-warning-foreground dark:text-warning">{note}</span>}
      </dd>
    </div>
  );
}
