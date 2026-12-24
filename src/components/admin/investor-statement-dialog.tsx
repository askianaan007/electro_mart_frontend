'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileText } from 'lucide-react';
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
import { businessToday, cn } from '@/lib/utils';
import type { Investor } from '@/lib/api/types';

/** YYYY-MM, `back` months before this one. */
function monthsAgo(back: number) {
  const [y, m] = businessToday().slice(0, 7).split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 - back, 1));
  return d.toISOString().slice(0, 7);
}

function presets() {
  const now = monthsAgo(0);
  const year = now.slice(0, 4);
  return [
    { key: 'month', label: 'This month', from: now, to: now },
    { key: 'three', label: 'Last 3 months', from: monthsAgo(2), to: now },
    { key: 'year', label: 'This year', from: `${year}-01`, to: now },
    { key: 'last', label: 'Last year', from: `${Number(year) - 1}-01`, to: `${Number(year) - 1}-12` },
  ];
}

/** Picks the months for a printable investor statement, then opens it. */
export function InvestorStatementDialog({
  open,
  onOpenChange,
  investor,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  investor: Investor | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Investor statement" className="max-w-md">
        {open && investor && (
          <StatementPicker key={investor.id} investor={investor} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function StatementPicker({ investor, onDone }: { investor: Investor; onDone: () => void }) {
  const router = useRouter();
  const options = presets();
  const [fromMonth, setFromMonth] = useState(options[0].from);
  const [toMonth, setToMonth] = useState(options[0].to);
  const thisMonth = options[0].to;
  const error =
    !fromMonth || !toMonth
      ? 'Choose both months'
      : fromMonth > toMonth
        ? 'The start month must come before the end month'
        : null;

  function open() {
    if (error) return;
    onDone();
    router.push(`/admin/investors/${investor.id}/statement?from=${fromMonth}&to=${toMonth}`);
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>Statement for {investor.name}</DialogTitle>
        <DialogDescription>Money in and out in these months, plus where their capital stands now</DialogDescription>
      </DialogHeader>

      <div className="flex flex-wrap gap-1.5">
        {options.map((p) => {
          const on = p.from === fromMonth && p.to === toMonth;
          return (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                setFromMonth(p.from);
                setToMonth(p.to);
              }}
              className={cn(
                'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                on
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="investor-statement-from">From</Label>
          <Input
            id="investor-statement-from"
            type="month"
            value={fromMonth}
            max={toMonth || thisMonth}
            onChange={(e) => setFromMonth(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="investor-statement-to">To</Label>
          <Input
            id="investor-statement-to"
            type="month"
            value={toMonth}
            min={fromMonth || undefined}
            max={thisMonth}
            onChange={(e) => setToMonth(e.target.value)}
          />
        </div>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onDone}>
          Cancel
        </Button>
        <Button onClick={open} disabled={!!error}>
          <FileText />
          Open statement
        </Button>
      </DialogFooter>
    </>
  );
}
