'use client';

import { useState } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { FitToWidth } from '@/components/fit-to-width';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/page-header';
import { PageSkeleton } from '@/components/loading-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PrintButton } from '@/components/print-button';
import { SupplierAccountStatementPrint, statementDate } from '@/components/admin/supplier-account-statement';
import { creditKeys } from '@/hooks/use-credits';
import { api } from '@/lib/api/endpoints';
import { businessToday } from '@/lib/utils';

function lastDayOfMonth(month: string) {
  const [year, mon] = month.split('-').map(Number);
  const days = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return `${month}-${String(days).padStart(2, '0')}`;
}

/**
 * Reads `?date=` (statement date) and `?start=` (optional period start). The
 * older `?from=YYYY-MM&to=YYYY-MM` links from the statement dialog still work.
 */
function readPeriod(params: URLSearchParams) {
  const today = businessToday();
  const legacyTo = params.get('to');
  const legacyFrom = params.get('from');
  let date = params.get('date') || (legacyTo ? lastDayOfMonth(legacyTo) : today);
  if (date > today) date = today;
  const start = params.get('start') || (legacyFrom ? `${legacyFrom}-01` : '');
  return { date, start: start && start <= date ? start : '' };
}

export default function SupplierStatementPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { date, start } = readPeriod(new URLSearchParams(searchParams.toString()));
  const [draftDate, setDraftDate] = useState(date);
  const [draftStart, setDraftStart] = useState(start);

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: [...creditKeys.all, 'statement', id, start, date],
    queryFn: () => api.credits.statement(id, { dateFrom: start || undefined, dateTo: date }),
    enabled: !!id,
  });

  const invalid = Boolean(draftStart && draftDate && draftStart > draftDate);
  function apply(nextDate = draftDate, nextStart = draftStart) {
    if (!nextDate || (nextStart && nextStart > nextDate)) return;
    const q = new URLSearchParams({ date: nextDate });
    if (nextStart) q.set('start', nextStart);
    router.replace(`/admin/suppliers/${id}/statement?${q.toString()}`);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="print:hidden"
        title={data ? `${data.supplier.name} statement` : 'Supplier statement'}
        description={
          start
            ? `From ${statementDate(start)} to ${statementDate(date)}, with the balance brought forward`
            : `Every purchase, return and payment up to ${statementDate(date)}`
        }
        backHref="/admin/suppliers"
        backLabel="Back to Suppliers"
        actions={<PrintButton variant="default" disabled={isFetching || isLoading || isError || !data} />}
      />

      <section
        aria-label="Statement period"
        className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:flex-row sm:flex-wrap sm:items-end print:hidden"
      >
        <label className="grid gap-1 text-sm">
          <span className="text-xs font-medium text-muted-foreground">Statement date</span>
          <Input
            type="date"
            value={draftDate}
            max={businessToday()}
            onChange={(e) => setDraftDate(e.target.value)}
            className="sm:w-44"
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-xs font-medium text-muted-foreground">Starting from, optional</span>
          <Input
            type="date"
            value={draftStart}
            max={draftDate || undefined}
            onChange={(e) => setDraftStart(e.target.value)}
            className="sm:w-44"
          />
        </label>
        <div className="flex gap-2">
          <Button onClick={() => apply()} disabled={invalid || !draftDate}>
            Show statement
          </Button>
          {(start || date !== businessToday()) && (
            <Button
              variant="ghost"
              onClick={() => {
                const today = businessToday();
                setDraftDate(today);
                setDraftStart('');
                apply(today, '');
              }}
            >
              Full history to today
            </Button>
          )}
        </div>
        {invalid && (
          <p className="text-xs text-destructive sm:basis-full">The start must be on or before the statement date</p>
        )}
      </section>

      {isError ? (
        <div className="rounded-xl border border-border bg-card shadow-xs print:hidden">
          <QueryErrorState error={error} onRetry={() => refetch()} title="Couldn't load this statement" />
        </div>
      ) : isLoading || !data ? (
        <PageSkeleton cards={0} className="print:hidden" />
      ) : (
        <div className="rounded-xl border border-border bg-muted/40 p-2.5 print:border-0 print:bg-transparent print:p-0 sm:p-6">
          <FitToWidth>
            <SupplierAccountStatementPrint data={data} />
          </FitToWidth>
        </div>
      )}
    </div>
  );
}
