'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Factory,
  FileText,
  Mail,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CountTiles } from '@/components/count-tiles';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { PageHeader } from '@/components/page-header';
import { SectionHeader } from '@/components/section-header';
import { TableSkeleton } from '@/components/loading-state';
import { ClearFiltersButton, SearchField } from '@/components/filters/list-filters';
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SupplierFormDialog } from '@/components/admin/supplier-form-dialog';
import { SupplierStatementDialog } from '@/components/admin/supplier-statement-dialog';
import { useDeleteSupplier, useSuppliers } from '@/hooks/use-suppliers';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { getErrorMessage } from '@/lib/api/error';
import { PRIMARY_ACTION } from '@/lib/action-classes';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { Supplier } from '@/lib/api/types';

export default function SuppliersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <Suppliers />
    </Suspense>
  );
}

function Suppliers() {
  const params = useSearchParams();
  const search = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const debouncedSearch = useDebouncedValue(search.trim());

  const [formOpen, setFormOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | undefined>(undefined);
  const [deletingSupplier, setDeletingSupplier] = useState<Supplier | null>(null);
  const [statementSupplier, setStatementSupplier] = useState<Supplier | null>(null);

  const deleteSupplier = useDeleteSupplier();
  const { data, isLoading, isFetching, isError, error, refetch } = useSuppliers({
    page,
    limit: 20,
    search: debouncedSearch || undefined,
  });
  // Unfiltered, so the count tile stays the same while searching.
  const everyone = useSuppliers({ page: 1, limit: 1 });
  const summary = data?.summary ?? everyone.data?.summary;
  const rows = data?.data ?? [];

  function setFilters(updates: { q?: string; page?: number }) {
    const url = new URL(window.location.href);
    if ('q' in updates) {
      if (updates.q) url.searchParams.set('q', updates.q);
      else url.searchParams.delete('q');
    }
    if (updates.page && updates.page > 1) url.searchParams.set('page', String(updates.page));
    else url.searchParams.delete('page');
    window.history.replaceState(null, '', url);
  }

  function openCreate() {
    setEditingSupplier(undefined);
    setFormOpen(true);
  }

  function openEdit(supplier: Supplier) {
    setEditingSupplier(supplier);
    setFormOpen(true);
  }

  function confirmDelete() {
    if (!deletingSupplier) return;
    deleteSupplier.mutate(deletingSupplier.id, {
      onSuccess: () => {
        toast.success('Supplier deleted');
        setDeletingSupplier(null);
      },
      onError: (error) => {
        toast.error(getErrorMessage(error));
        setDeletingSupplier(null);
      },
    });
  }

  function menu(supplier: Supplier, className?: string) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className={cn('size-8', className)} aria-label="Supplier actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={`/admin/purchases?supplierId=${supplier.id}`}>
              <ShoppingBag />
              Purchases
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setStatementSupplier(supplier)}>
            <FileText />
            Statement
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openEdit(supplier)}>
            <Pencil />
            Edit
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => setDeletingSupplier(supplier)}>
            <Trash2 />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Suppliers"
        description="Who you buy stock from, and where you stand with each"
        actions={
          <Button className={PRIMARY_ACTION} onClick={openCreate}>
            <Plus />
            Add supplier
          </Button>
        }
      />

      {/* On phones the count drops out (the list header has it), leaving room for the amounts. */}
      <CountTiles
        className="max-sm:grid-cols-2 max-sm:[&>*:first-child]:hidden"
        tiles={[
          {
            key: 'all',
            label: 'Suppliers',
            note: 'Everyone you buy from',
            value: everyone.data?.meta.total ?? 0,
            icon: Factory,
            tone: 'primary',
          },
          {
            key: 'owe',
            label: 'You owe suppliers',
            note: 'Still to pay',
            value: Number(summary?.owedToSuppliers ?? 0),
            display: summary ? formatCurrency(summary.owedToSuppliers) : '0.00',
            icon: ArrowUpRight,
            tone: 'destructive',
          },
          {
            key: 'owed',
            label: 'Suppliers owe you',
            note: 'Credit to collect or use',
            value: Number(summary?.owedBySuppliers ?? 0),
            display: summary ? formatCurrency(summary.owedBySuppliers) : '0.00',
            icon: ArrowDownLeft,
            tone: 'success',
          },
        ]}
      />

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="All suppliers"
          description={
            data ? `${data.meta.total} ${data.meta.total === 1 ? 'supplier' : 'suppliers'}, A to Z` : undefined
          }
          isFetching={isFetching && !isLoading}
          className="pb-3"
          actions={<ClearFiltersButton count={search ? 1 : 0} onClear={() => setFilters({ q: '' })} />}
        />
        <div className="px-4 pb-4 sm:px-5">
          <SearchField
            value={search}
            onChange={(value) => setFilters({ q: value })}
            placeholder="Name, contact, phone or email"
            label="Search suppliers"
          />
        </div>
        {isLoading ? (
          <TableSkeleton rows={5} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : rows.length === 0 ? (
          search ? (
            <EmptyState
              icon={Search}
              title="No matching suppliers"
              description="Try another search"
              action={
                <Button variant="outline" size="sm" onClick={() => setFilters({ q: '' })}>
                  Clear search
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Factory}
              title="No suppliers yet"
              description="Add a supplier to start recording purchases"
              action={
                <Button size="sm" onClick={openCreate}>
                  <Plus />
                  Add supplier
                </Button>
              }
            />
          )
        ) : (
          <>
            <div className={cn('hidden md:block', isFetching && 'opacity-60 transition-opacity')}>
              <Table className="table-fixed">
                <TableHeader>
                  <TableRow>
                    <TableHead>Supplier</TableHead>
                    <TableHead className="w-64">Reach them</TableHead>
                    <TableHead className="w-44">Purchases</TableHead>
                    <TableHead className="w-44 text-right">Balance</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((supplier) => (
                    <TableRow key={supplier.id}>
                      <TableCell className="whitespace-normal">
                        <SupplierName supplier={supplier} />
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <ContactLinks supplier={supplier} />
                      </TableCell>
                      <TableCell>
                        <PurchasesCell supplier={supplier} />
                      </TableCell>
                      <TableCell className="text-right">
                        <BalanceCell supplier={supplier} />
                      </TableCell>
                      <TableCell>{menu(supplier)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ul className={cn('space-y-2 border-t border-border p-3 md:hidden', isFetching && 'opacity-60')}>
              {rows.map((supplier) => (
                <li key={supplier.id} className="rounded-xl border border-border bg-card p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <SupplierName supplier={supplier} />
                    </div>
                    {menu(supplier, '-mr-2 -mt-1 shrink-0')}
                  </div>
                  <div className="mt-2">
                    <ContactLinks supplier={supplier} />
                  </div>
                  <div className="mt-2.5 flex items-end justify-between gap-3 rounded-lg bg-muted/50 p-2.5">
                    <PurchasesCell supplier={supplier} />
                    <div className="shrink-0 text-right">
                      <BalanceCell supplier={supplier} />
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            {data && <PaginationBar meta={data.meta} onPageChange={(next) => setFilters({ page: next })} />}
          </>
        )}
      </div>

      <SupplierFormDialog open={formOpen} onOpenChange={setFormOpen} supplier={editingSupplier} />
      <SupplierStatementDialog
        open={!!statementSupplier}
        onOpenChange={(open) => !open && setStatementSupplier(null)}
        supplier={statementSupplier}
      />

      <AlertDialog open={!!deletingSupplier} onOpenChange={(open) => !open && setDeletingSupplier(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deletingSupplier?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The supplier is removed for good. This only works when there are no purchases with them
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              disabled={deleteSupplier.isPending}
              className={buttonVariants({ variant: 'destructive' })}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function SupplierName({ supplier }: { supplier: Supplier }) {
  const initials = supplier.name
    .split(/\s+/)
    .filter((word) => /^[a-z0-9]/i.test(word))
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-xs font-semibold text-primary">
        {initials || <Factory className="size-4" />}
      </span>
      <div className="min-w-0">
        <Link
          href={`/admin/suppliers/${supplier.id}/statement`}
          className="break-words font-medium text-foreground hover:text-primary hover:underline"
        >
          {supplier.name}
        </Link>
        <p className="break-words text-xs text-muted-foreground">{supplier.contact || 'No contact person'}</p>
      </div>
    </div>
  );
}

function ContactLinks({ supplier }: { supplier: Supplier }) {
  if (!supplier.phone && !supplier.email) return <p className="text-xs text-muted-foreground">No phone or email</p>;
  return (
    <div className="flex min-w-0 flex-col gap-1 text-sm">
      {supplier.phone && (
        <a
          href={`tel:${supplier.phone.replace(/\s+/g, '')}`}
          className="inline-flex items-center gap-1.5 tabular-nums text-foreground hover:text-primary"
        >
          <Phone className="size-3.5 shrink-0 text-muted-foreground" />
          {supplier.phone}
        </a>
      )}
      {supplier.email && (
        <a
          href={`mailto:${supplier.email}`}
          className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground hover:text-primary"
        >
          <Mail className="size-3.5 shrink-0" />
          <span className="truncate">{supplier.email}</span>
        </a>
      )}
    </div>
  );
}

function PurchasesCell({ supplier }: { supplier: Supplier }) {
  const count = supplier.purchaseCount ?? 0;
  if (count === 0) return <p className="text-xs text-muted-foreground">No purchases yet</p>;
  return (
    <div className="min-w-0">
      <Link
        href={`/admin/purchases?supplierId=${supplier.id}`}
        className="text-sm font-medium text-primary hover:underline"
      >
        {count} {count === 1 ? 'purchase' : 'purchases'}
      </Link>
      {supplier.lastPurchaseAt && (
        <p className="text-xs text-muted-foreground">Last {formatDate(supplier.lastPurchaseAt)}</p>
      )}
    </div>
  );
}

/** Positive balance: you owe them. Negative: they owe you. */
function BalanceCell({ supplier }: { supplier: Supplier }) {
  const balance = Number(supplier.balance ?? 0);
  if (Math.abs(balance) < 0.005) {
    return <span className="text-xs font-medium text-muted-foreground">Settled</span>;
  }
  const youOwe = balance > 0;
  return (
    <div>
      <p className={cn('font-semibold tabular-nums', youOwe ? 'text-destructive' : 'text-success')}>
        {formatCurrency(Math.abs(balance))}
      </p>
      <p className="text-xs text-muted-foreground">{youOwe ? 'You owe' : 'Owes you'}</p>
    </div>
  );
}
