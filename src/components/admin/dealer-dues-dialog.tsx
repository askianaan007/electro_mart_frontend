'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Building2, Download, UserRound, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useAllRepresentatives } from '@/hooks/use-representatives';
import { api } from '@/lib/api/endpoints';
import { getErrorMessage } from '@/lib/api/error';
import { downloadDealerDuesPdf, filterDues, scopeDues, totalDue, type DuesScope } from '@/lib/dealer-dues-pdf';
import { formatCurrency } from '@/lib/utils';

/**
 * Asks whose customers to cover (all, Electro Mart's own, or one representative's)
 * and the minimum outstanding amount, then downloads the dues PDF.
 */
export function DealerDuesDialog({
  open,
  onOpenChange,
  initialWho = '',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Start with this choice: 'all', 'electro-mart' or a representative id. */
  initialWho?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Dues PDF" className="sm:max-w-md">
        <DealerDuesBody close={() => onOpenChange(false)} initialWho={initialWho} />
      </DialogContent>
    </Dialog>
  );
}

function DealerDuesBody({ close, initialWho }: { close: () => void; initialWho: string }) {
  const [minAmount, setMinAmount] = useState('0');
  // 'all', 'electro-mart' or a representative id.
  const [who, setWho] = useState(initialWho);
  const { data: reps } = useAllRepresentatives();
  const repList = [...(reps?.data ?? [])].sort((a, b) => a.name.localeCompare(b.name));
  const chosenRep = repList.find((rep) => rep.id === who);
  const scope: DuesScope | null =
    who === 'all'
      ? { kind: 'all' }
      : who === 'electro-mart'
        ? { kind: 'electroMart' }
        : chosenRep
          ? { kind: 'rep', id: chosenRep.id, name: chosenRep.name }
          : null;
  const [saving, setSaving] = useState(false);
  // Always fetched fresh: a report must not show payments from before the last change.
  const { data, isFetching, isError, error, refetch } = useQuery({
    queryKey: ['invoices', 'outstanding'],
    queryFn: api.invoices.outstanding,
    staleTime: 0,
    gcTime: 0,
  });

  const valid = /^\d{1,10}(\.\d{1,2})?$/.test(minAmount.trim());
  const preview = data && valid && scope ? filterDues(scopeDues(data, scope), Number(minAmount)) : null;
  const empty = preview?.dealerCount === 0;

  async function download() {
    if (!data || !preview || !scope || empty || isFetching) return;
    setSaving(true);
    try {
      await downloadDealerDuesPdf(data, Number(minAmount), scope);
      close();
    } catch (e) {
      toast.error(getErrorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Dues PDF</DialogTitle>
        <DialogDescription>Invoices still to be collected.</DialogDescription>
      </DialogHeader>

      <div className="space-y-1.5">
        <Label htmlFor="dues-who">Representative</Label>
        <Select value={who} onValueChange={setWho}>
          <SelectTrigger id="dues-who" className="h-10 w-full" aria-invalid={!scope}>
            <SelectValue placeholder="Choose whose customers" />
          </SelectTrigger>
          <SelectContent searchable={repList.length > 6} searchPlaceholder="Search representatives…">
            <SelectItem value="all" textValue="All customers">
              <span className="flex items-center gap-2">
                <Users className="size-4 text-muted-foreground" />
                All customers
              </span>
            </SelectItem>
            <SelectItem value="electro-mart" textValue="Electro Mart">
              <span className="flex items-center gap-2">
                <Building2 className="size-4 text-muted-foreground" />
                Electro Mart
                <span className="text-xs text-muted-foreground">No representative</span>
              </span>
            </SelectItem>
            {repList.map((rep) => (
              <SelectItem key={rep.id} value={rep.id} textValue={rep.name}>
                <span className="flex items-center gap-2">
                  <UserRound className="size-4 text-muted-foreground" />
                  {rep.name}
                  {rep.status !== 'ACTIVE' && <span className="text-xs text-muted-foreground">Inactive</span>}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {who === 'electro-mart'
            ? 'Only customers with no representative.'
            : chosenRep
              ? `Only customers ${chosenRep.name} looks after.`
              : who === 'all'
                ? 'Every customer.'
                : 'Choose to see the totals.'}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="min-amount">Minimum outstanding amount</Label>
        <Input
          id="min-amount"
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={minAmount}
          onChange={(e) => setMinAmount(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && download()}
          aria-invalid={!valid}
        />
        <p className={valid ? 'text-xs text-muted-foreground' : 'text-xs text-destructive'}>
          {valid ? 'Customers owing less are left out.' : 'Enter 0 or more, up to 2 decimals.'}
        </p>
      </div>

      {isError ? (
        <div className="space-y-2">
          <p className="text-sm text-destructive">{getErrorMessage(error)}</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : !scope ? null : empty ? (
        <p className="text-sm text-muted-foreground">
          {who === 'all' ? 'No customer owes this much.' : 'None of these customers owes this much.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['pending', 'Pending'],
              ['partial', 'Partly paid'],
            ] as const
          ).map(([key, label]) => (
            <div key={key} className="rounded-lg border border-border bg-muted/40 px-3 py-2">
              <p className="text-xs text-muted-foreground">
                {label} {preview ? `(${preview[key].length} invoices)` : ''}
              </p>
              <p className="font-semibold tabular-nums">
                {preview ? formatCurrency(totalDue(preview[key])) : valid ? 'Loading' : 'N/A'}
              </p>
            </div>
          ))}
        </div>
      )}

      <DialogFooter className="flex-row">
        <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={close}>
          Cancel
        </Button>
        <Button
          type="button"
          className="flex-1 sm:flex-none"
          onClick={download}
          loading={saving || isFetching}
          disabled={!scope || !preview || empty || isFetching || isError}
        >
          <Download />
          Download
        </Button>
      </DialogFooter>
    </>
  );
}
