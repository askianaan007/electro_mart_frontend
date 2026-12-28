'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PageHeader } from '@/components/page-header';
import {
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  InvalidRangeNote,
  SearchField,
} from '@/components/filters/list-filters';
import { PurchaseReturnsTab, type PurchaseListFilters } from '@/components/admin/purchase-returns-tab';
import { useAllSuppliers } from '@/hooks/use-suppliers';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { PRIMARY_ACTION } from '@/lib/action-classes';

/** Returns to suppliers on their own page: the list, notes, replacements, and a new return. */
export default function SupplierReturnsPage() {
  const { data: suppliers } = useAllSuppliers();
  const [search, setSearch] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [kind, setKind] = useState<PurchaseListFilters['kind']>('all');
  const [page, setPage] = useState(1);
  const debounced = useDebouncedValue(search.trim(), 300);
  const invalidRange = !!dateFrom && !!dateTo && dateFrom > dateTo;
  const filterCount = [search, supplierId, dateFrom || dateTo].filter(Boolean).length + (kind !== 'all' ? 1 : 0);

  function clear() {
    setSearch('');
    setSupplierId('');
    setDateFrom('');
    setDateTo('');
    setKind('all');
    setPage(1);
  }

  const filters: PurchaseListFilters = {
    search: debounced,
    supplierId,
    dateFrom: invalidRange ? '' : dateFrom,
    dateTo: invalidRange ? '' : dateTo,
    kind,
    page,
    onPage: setPage,
    onKind: (next) => {
      setKind(next);
      setPage(1);
    },
    onClear: clear,
    filterCount,
  };
  const setDates = (from: string, to: string) => {
    setDateFrom(from);
    setDateTo(to);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Return to supplier"
        description="Goods sent back to suppliers, the return note to send with them, and what the supplier gave back"
        actions={
          <Button asChild className={PRIMARY_ACTION}>
            <Link href="/admin/supplier-returns/new">
              <Plus />
              New return
            </Link>
          </Button>
        }
      />
      <PurchaseReturnsTab filters={filters}>
        <section
          aria-label="Return filters"
          className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
        >
          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_14rem] xl:grid-cols-[minmax(0,1fr)_14rem_auto]">
            <SearchField
              value={search}
              onChange={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder="Return number, reason, bill or supplier"
              label="Search"
            />
            <Select
              value={supplierId || 'all'}
              onValueChange={(value) => {
                setSupplierId(value === 'all' ? '' : value);
                setPage(1);
              }}
            >
              <SelectTrigger aria-label="Supplier">
                <SelectValue placeholder="All suppliers" />
              </SelectTrigger>
              <SelectContent searchable searchPlaceholder="Search suppliers">
                <SelectItem value="all">All suppliers</SelectItem>
                {suppliers?.data.map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DateRangeField from={dateFrom} to={dateTo} onChange={setDates} className="md:col-span-2 xl:col-span-1" />
          </div>
          <InvalidRangeNote from={dateFrom} to={dateTo} />
          <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <DateChips from={dateFrom} to={dateTo} onChange={setDates} />
            <ClearFiltersButton count={filterCount} onClear={clear} />
          </div>
        </section>
      </PurchaseReturnsTab>
    </div>
  );
}
