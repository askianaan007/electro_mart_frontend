'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Image from 'next/image';
import {
  Barcode,
  BadgePercent,
  Boxes,
  CheckCircle2,
  EyeOff,
  MoreHorizontal,
  Package,
  PackageX,
  Pencil,
  Plus,
  Power,
  Search,
  Tags,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { AccountStatusBadge } from '@/components/status-badge';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ProductFormDialog } from '@/components/admin/product-form-dialog';
import { CategoryManagerDialog } from '@/components/admin/category-manager-dialog';
import { ProductAvailabilityOverrideDialog } from '@/components/admin/product-availability-override-dialog';
import { ProductCommissionRulesDialog } from '@/components/admin/product-commission-rules-dialog';
import { ProductBarcodesDialog } from '@/components/scan/product-barcodes-dialog';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { CountTiles } from '@/components/count-tiles';
import { ChoiceChips, ClearFiltersButton, SearchField } from '@/components/filters/list-filters';
import { PRIMARY_ACTION, SECONDARY_ACTION } from '@/lib/action-classes';
import { TableSkeleton } from '@/components/loading-state';
import { useDeleteProduct, useProducts, useSetProductStatus } from '@/hooks/use-products';
import { useAllCategories } from '@/hooks/use-categories';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useMissingSerials } from '@/hooks/use-product-units';
import { cn, formatCurrency } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api/error';
import type { Product } from '@/lib/api/types';

function ProductRowActions({
  product,
  onDeleteRequest,
  onAvailabilityOverride,
  onCommissionRules,
  onAddBarcodes,
  onEdit,
}: {
  product: Product;
  onDeleteRequest: () => void;
  onAvailabilityOverride: () => void;
  onCommissionRules: () => void;
  onAddBarcodes: () => void;
  onEdit?: () => void;
}) {
  const setStatus = useSetProductStatus();

  function toggleStatus() {
    const next = product.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setStatus.mutate(
      { id: product.id, status: next },
      {
        onSuccess: () => toast.success(next === 'ACTIVE' ? 'Product is active' : 'Product is inactive'),
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-9 rounded-full" aria-label="Product actions">
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {onEdit && (
          <DropdownMenuItem onClick={onEdit}>
            <Pencil className="size-4" />
            Edit
          </DropdownMenuItem>
        )}
        {product.currentStock > 0 && (
          <DropdownMenuItem onClick={onAddBarcodes}>
            <Barcode className="size-4" />
            Add barcodes
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={toggleStatus}>
          {product.status === 'ACTIVE' ? <EyeOff className="size-4" /> : <Power className="size-4" />}
          {product.status === 'ACTIVE' ? 'Make inactive' : 'Make active'}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onAvailabilityOverride}>
          <UserCheck className="size-4" />
          Rep availability
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onCommissionRules}>
          <BadgePercent className="size-4" />
          Commission rules
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onDeleteRequest}>
          <Trash2 className="size-4" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Tap to register barcodes for pieces bought without them. */
function MissingBarcodesBadge({
  count,
  onClick,
  className,
}: {
  count: number | undefined;
  onClick: () => void;
  className?: string;
}) {
  if (!count) return null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs font-medium text-warning-foreground transition-colors hover:bg-warning/20 dark:text-warning',
        className,
      )}
    >
      <Barcode className="size-3.5" />
      {count} missing barcode{count === 1 ? '' : 's'}
    </button>
  );
}

const STATUS_CHIPS = [
  { value: 'all' as const, label: 'All' },
  { value: 'ACTIVE' as const, label: 'Active', dot: 'bg-success' },
  { value: 'INACTIVE' as const, label: 'Inactive', dot: 'bg-muted-foreground' },
];
const STOCK_CHIPS = [
  { value: 'all' as const, label: 'All' },
  { value: 'out' as const, label: 'Out of stock', dot: 'bg-destructive' },
];

function ProductThumb({ product }: { product: Product }) {
  return (
    <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
      {product.imageUrl ? (
        <Image src={product.imageUrl} alt={product.name} width={44} height={44} className="size-full object-cover" />
      ) : (
        <Package className="size-5 text-muted-foreground" />
      )}
    </div>
  );
}

function StockCount({ stock, large }: { stock: number; large?: boolean }) {
  return (
    <span
      className={cn(
        'font-semibold tabular-nums',
        large ? 'text-base' : 'text-sm',
        stock <= 0 ? 'text-destructive' : 'text-foreground',
      )}
    >
      {stock}
      <span className="ml-1 text-xs font-normal text-muted-foreground">{stock === 1 ? 'unit' : 'units'}</span>
    </span>
  );
}

export default function ProductsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Products />
    </Suspense>
  );
}

function Products() {
  const params = useSearchParams();
  // Filters live in the URL, so Back from a dialog or another page keeps them.
  const search = params.get('q') ?? '';
  const statusParam = params.get('status');
  const status: 'ACTIVE' | 'INACTIVE' | 'all' =
    statusParam === 'ACTIVE' || statusParam === 'INACTIVE' ? statusParam : 'all';
  const category = params.get('category') ?? '';
  const outOfStockOnly = params.get('stock') === 'out';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());

  function setFilters(updates: Partial<Record<'q' | 'status' | 'category' | 'stock' | 'page', string | number>>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all' && !(key === 'page' && value === 1)) url.searchParams.set(key, String(value));
      else url.searchParams.delete(key);
    }
    if (!('page' in updates)) url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  const [formOpen, setFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | undefined>(undefined);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [availabilityOverrideProduct, setAvailabilityOverrideProduct] = useState<Product | null>(null);
  const [commissionRulesProduct, setCommissionRulesProduct] = useState<Product | null>(null);
  const [barcodesProduct, setBarcodesProduct] = useState<Product | null>(null);
  const { data: missingSerials } = useMissingSerials();

  const deleteProduct = useDeleteProduct();
  const { data: categories } = useAllCategories();

  const { data, isLoading, isFetching, isError, error, refetch } = useProducts({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
    status: status === 'all' ? undefined : status,
    category: category || undefined,
    outOfStockOnly: outOfStockOnly || undefined,
  });
  // Counts for the tiles cover every product, not just this page.
  const allCount = useProducts({ page: 1, limit: 1 });
  const activeCount = useProducts({ page: 1, limit: 1, status: 'ACTIVE' });
  const outCount = useProducts({ page: 1, limit: 1, outOfStockOnly: true });
  const totalProducts = allCount.data?.meta.total ?? 0;
  const activeProducts = activeCount.data?.meta.total ?? 0;
  const outOfStock = outCount.data?.meta.total ?? 0;
  const totalCategories = categories?.data?.length ?? 0;

  const filterCount = [search.trim(), status !== 'all', category, outOfStockOnly].filter(Boolean).length;
  const filtersActive = filterCount > 0;

  function clearFilters() {
    setFilters({ q: '', status: 'all', category: '', stock: '' });
  }

  function openEdit(product: Product) {
    setEditingProduct(product);
    setFormOpen(true);
  }

  function openCreate() {
    setEditingProduct(undefined);
    setFormOpen(true);
  }

  function confirmDelete() {
    if (!deletingProduct) return;
    deleteProduct.mutate(deletingProduct.id, {
      onSuccess: () => {
        toast.success('Product deleted');
        setDeletingProduct(null);
      },
      onError: (error) => {
        toast.error(getErrorMessage(error));
        setDeletingProduct(null);
      },
    });
  }

  const actionsFor = (product: Product) => ({
    product,
    onDeleteRequest: () => setDeletingProduct(product),
    onAvailabilityOverride: () => setAvailabilityOverrideProduct(product),
    onCommissionRules: () => setCommissionRulesProduct(product),
    onAddBarcodes: () => setBarcodesProduct(product),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Prices and stock for every product"
        actions={
          <>
            <Button variant="outline" onClick={() => setCategoryManagerOpen(true)} className={SECONDARY_ACTION}>
              <Tags />
              Categories
            </Button>
            <Button onClick={openCreate} className={PRIMARY_ACTION}>
              <Plus />
              Add product
            </Button>
          </>
        }
      />

      <CountTiles
        tiles={[
          {
            key: 'all',
            label: 'Products',
            note: 'All products',
            value: totalProducts,
            icon: Boxes,
            tone: 'primary',
            active: !filtersActive,
            onClick: clearFilters,
          },
          {
            key: 'active',
            label: 'Active',
            note: 'Shown for sale',
            value: activeProducts,
            icon: CheckCircle2,
            tone: 'success',
            active: status === 'ACTIVE' && !outOfStockOnly,
            onClick: () => setFilters({ status: 'ACTIVE', stock: '' }),
          },
          {
            key: 'out',
            label: 'Out of stock',
            note: outOfStock > 0 ? 'Need restocking' : 'Nothing to restock',
            value: outOfStock,
            icon: PackageX,
            tone: 'destructive',
            alert: true,
            active: outOfStockOnly,
            onClick: () => setFilters({ stock: 'out', status: 'all' }),
          },
          {
            key: 'categories',
            label: 'Categories',
            note: 'Tap to manage',
            value: totalCategories,
            icon: Tags,
            tone: 'purple',
            onClick: () => setCategoryManagerOpen(true),
          },
        ]}
      />

      {/* One filter card: search and category, then chips. */}
      <section
        aria-label="Product filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
      >
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_16rem]">
          <SearchField
            value={search}
            onChange={(value) => setFilters({ q: value })}
            placeholder="Product name or code"
            label="Search products"
          />
          <Select value={category || 'all'} onValueChange={(v) => setFilters({ category: v === 'all' ? '' : v })}>
            <SelectTrigger
              aria-label="Category"
              className={cn('h-11 w-full rounded-lg', category && 'border-primary/50 bg-primary/5')}
            >
              <div className="flex min-w-0 items-center gap-2 [&>span]:truncate">
                <Tags aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <SelectValue />
              </div>
            </SelectTrigger>
            <SelectContent searchable searchPlaceholder="Search categories">
              <SelectItem value="all">All categories</SelectItem>
              {categories?.data.map((c) => (
                <SelectItem key={c.id} value={c.name}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-6">
            <ChoiceChips
              label="Status"
              value={status}
              options={STATUS_CHIPS}
              onChange={(value) => setFilters({ status: value })}
            />
            <ChoiceChips
              label="Stock"
              value={outOfStockOnly ? 'out' : 'all'}
              options={STOCK_CHIPS}
              onChange={(value) => setFilters({ stock: value === 'out' ? 'out' : '' })}
            />
          </div>
          <ClearFiltersButton count={filterCount} onClear={clearFilters} />
        </div>
      </section>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="Products"
          description={data ? `${data.meta.total} products, A to Z` : 'Every product, A to Z'}
          isFetching={isFetching && !isLoading}
          className="pb-3"
        />

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : !data || data.data.length === 0 ? (
          filtersActive ? (
            <EmptyState icon={Search} title="No matching products" description="Try other filters" />
          ) : (
            <EmptyState
              icon={Package}
              title="No products yet"
              description="Add your first product to start selling"
              action={
                <Button onClick={openCreate} className={PRIMARY_ACTION}>
                  <Plus /> Add product
                </Button>
              }
            />
          )
        ) : (
          <>
            {/* Wide screens */}
            <div className={cn('hidden sm:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="hidden md:table-cell">Category</TableHead>
                    <TableHead className="text-right">Wholesale price</TableHead>
                    <TableHead className="text-right">In stock</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="w-12">
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((product) => (
                    <TableRow
                      key={product.id}
                      className={cn('cursor-pointer', product.status !== 'ACTIVE' && 'opacity-70')}
                      onClick={(event) => {
                        // The row opens the product; buttons and menus inside keep their own click.
                        if ((event.target as HTMLElement).closest('button, a, [role="menuitem"]')) return;
                        openEdit(product);
                      }}
                    >
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <ProductThumb product={product} />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{product.name}</p>
                            <p className="text-xs text-muted-foreground">
                              {product.productCode ? `Code ${product.productCode}` : 'No code'}
                              {product.brand && ` · ${product.brand}`}
                            </p>
                            <MissingBarcodesBadge
                              count={missingSerials?.get(product.id)}
                              onClick={() => setBarcodesProduct(product)}
                              className="mt-1"
                            />
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden text-muted-foreground md:table-cell">
                        {product.category ?? 'No category'}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">
                        {formatCurrency(product.wholesalePrice)}
                      </TableCell>
                      <TableCell className="text-right">
                        <StockCount stock={product.currentStock} />
                      </TableCell>
                      <TableCell>
                        <AccountStatusBadge status={product.status} />
                      </TableCell>
                      <TableCell>
                        <ProductRowActions {...actionsFor(product)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            {/* Phones */}
            <ul className={cn('divide-y divide-border sm:hidden', isFetching && 'opacity-60 transition-opacity')}>
              {data.data.map((product) => (
                <li key={product.id} className={cn('space-y-3 px-4 py-4', product.status !== 'ACTIVE' && 'opacity-75')}>
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => openEdit(product)}
                      className="flex min-w-0 flex-1 items-start gap-3 text-left"
                    >
                      <ProductThumb product={product} />
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-semibold text-foreground">{product.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {product.productCode ? `Code ${product.productCode}` : 'No code'}
                          {product.category && ` · ${product.category}`}
                        </span>
                      </span>
                    </button>
                    <ProductRowActions {...actionsFor(product)} onEdit={() => openEdit(product)} />
                  </div>
                  <MissingBarcodesBadge
                    count={missingSerials?.get(product.id)}
                    onClick={() => setBarcodesProduct(product)}
                    className="w-full justify-center py-2"
                  />
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/40 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-[11px] text-muted-foreground">Wholesale price</p>
                      <p className="truncate text-sm font-semibold tabular-nums">
                        {formatCurrency(product.wholesalePrice)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">In stock</p>
                      <StockCount stock={product.currentStock} />
                    </div>
                    <div className="flex flex-col items-end justify-center">
                      <AccountStatusBadge status={product.status} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />
          </>
        )}
      </div>

      <ProductFormDialog open={formOpen} onOpenChange={setFormOpen} product={editingProduct} />
      <CategoryManagerDialog open={categoryManagerOpen} onOpenChange={setCategoryManagerOpen} />
      <ProductAvailabilityOverrideDialog
        open={!!availabilityOverrideProduct}
        onOpenChange={(open) => !open && setAvailabilityOverrideProduct(null)}
        product={availabilityOverrideProduct}
      />
      <ProductCommissionRulesDialog
        open={!!commissionRulesProduct}
        onOpenChange={(open) => !open && setCommissionRulesProduct(null)}
        product={commissionRulesProduct}
      />

      <ProductBarcodesDialog product={barcodesProduct} onOpenChange={(open) => !open && setBarcodesProduct(null)} />

      <AlertDialog open={!!deletingProduct} onOpenChange={(open) => !open && setDeletingProduct(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this product?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingProduct?.name} will be removed for good.
              <br />
              This works only if it has no orders or purchases.
              <br />
              Otherwise make it inactive instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className={buttonVariants({ variant: 'destructive' })}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
