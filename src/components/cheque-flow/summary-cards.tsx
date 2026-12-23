'use client';

import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Scale, TriangleAlert, Wallet } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { HeroKpiCard } from '@/components/admin/dashboard/hero-kpi-card';
import { formatCurrency } from '@/lib/utils';
import type { ChequeFlowSummary } from '@/lib/api/types';

const count = (n: number) => `${n} cheque${n === 1 ? '' : 's'}`;

/** A net amount in words, never with a plus or minus sign: "Ahead by Rs X" or "Short by Rs X". */
export function aheadOrShort(net: number) {
  if (net === 0) return 'Even';
  return `${net > 0 ? 'Ahead by' : 'Short by'} ${formatCurrency(Math.abs(net))}`;
}

/** Bounced and cancelled cheques are left out of the totals; say so only when there are some. */
function leftOut(side: ChequeFlowSummary['receivable']) {
  const parts = [
    side.bounced > 0 && `${formatCurrency(side.bounced)} bounced`,
    side.cancelled > 0 && `${formatCurrency(side.cancelled)} cancelled`,
  ].filter(Boolean);
  return parts.length ? `Not counted: ${parts.join(', ')}` : null;
}

export function SummaryCards({
  summary,
  filtered,
  periodLabel,
  cash,
}: {
  summary: ChequeFlowSummary | undefined;
  filtered: boolean;
  periodLabel: string;
  /** Liquid cash right now. Still loading or not readable: undefined, and the card shows cheques only. */
  cash?: number;
}) {
  if (!summary) {
    return (
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-[132px] rounded-2xl" />
        ))}
      </div>
    );
  }
  const { receivable: r, payable: p, netPending } = summary;
  // What the pending cheques leave you short, minus the cash you already hold.
  const chequeShort = Math.max(0, -netPending);
  const cashOnHand = Math.max(0, cash ?? 0);
  const needed = Math.max(0, chequeShort - cashOnHand);
  const short = needed > 0;
  const coveredByCash = chequeShort > 0 && !short;
  const rLeftOut = leftOut(r);
  const pLeftOut = leftOut(p);

  return (
    <div className="space-y-2">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <HeroKpiCard
          label="To receive"
          value={r.pending}
          formatValue={formatCurrency}
          icon={ArrowDownLeft}
          gradient="green"
          subtitle={`${count(r.pendingCount)} from customers`}
        />
        <HeroKpiCard
          label="To pay"
          value={p.pending}
          formatValue={formatCurrency}
          icon={ArrowUpRight}
          gradient="orange"
          subtitle={`${count(p.pendingCount)} to suppliers`}
        />
        <HeroKpiCard
          label="Received"
          value={r.cleared}
          formatValue={formatCurrency}
          icon={CheckCircle2}
          gradient="teal"
          subtitle={rLeftOut ?? `${count(r.clearedCount)} cleared`}
        />
        <HeroKpiCard
          label="Paid out"
          value={p.cleared}
          formatValue={formatCurrency}
          icon={CheckCircle2}
          gradient="purple"
          subtitle={pLeftOut ?? `${count(p.clearedCount)} cleared`}
        />
        {short ? (
          <HeroKpiCard
            label="Money needed"
            value={needed}
            formatValue={formatCurrency}
            icon={TriangleAlert}
            gradient="red"
            solid
            subtitle={
              cash === undefined
                ? 'More to pay than to receive'
                : `Short ${formatCurrency(chequeShort)}, cash in hand ${formatCurrency(cashOnHand)}`
            }
            href="/admin/liquid-cash"
          />
        ) : coveredByCash ? (
          <HeroKpiCard
            label="Covered by cash"
            value={cashOnHand - chequeShort}
            formatValue={formatCurrency}
            icon={Wallet}
            gradient="green"
            solid
            subtitle={`Cash left after a ${formatCurrency(chequeShort)} gap`}
            href="/admin/liquid-cash"
          />
        ) : (
          <HeroKpiCard
            label="After pending cheques"
            value={Math.max(0, netPending)}
            formatValue={formatCurrency}
            icon={Scale}
            gradient="green"
            solid
            subtitle={netPending > 0 ? 'More to receive than to pay' : 'In and out are even'}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {periodLabel}
        {filtered ? ' · Matching cheques only' : ''}
        {cash === undefined
          ? ' · Pending cheques only'
          : ` · Money needed uses cash in hand now, ${formatCurrency(cashOnHand)}`}
      </p>
    </div>
  );
}
