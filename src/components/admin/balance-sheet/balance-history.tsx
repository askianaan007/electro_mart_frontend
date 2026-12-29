'use client';

import Link from 'next/link';
import { ArrowDownRight, ArrowUpRight, CheckCircle2, ChevronRight, History, PackageSearch } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useBalanceHistory } from '@/hooks/use-balance-sheet';
import { actionLabel } from '@/lib/activity-actions';
import { cn, formatCurrency, formatDate, formatDateTime } from '@/lib/utils';
import type {
  BalanceHandAdjustment,
  BalanceHistoryEvent,
  BalanceHistoryResponse,
  BalanceHistoryStep,
} from '@/lib/api/types';

const n = (value: string | number | null | undefined) => Number(value ?? 0) || 0;
const small = (value: number) => Math.abs(value) < 0.005;
const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatCurrency(Math.abs(value))}`;

/** The balance sheet lines, in the same words as the sheet, by side. */
const SIDES: { side: 'has' | 'owes' | 'investors' | 'explained'; title: string; lines: Record<string, string> }[] = [
  {
    side: 'has',
    title: 'Has',
    lines: {
      cashAndBank: 'Cash on hand',
      chequesInHand: 'Customer cheques to deposit',
      accountsReceivable: 'Customers owe you',
      inventory: 'Stock on the shelf',
      stockOnOpenOrders: 'Stock on orders in progress',
      refundChequesReceivable: 'Supplier refund cheques to deposit',
      supplierAdvances: 'Suppliers owe you',
    },
  },
  {
    side: 'owes',
    title: 'Owes',
    lines: {
      accountsPayable: 'Suppliers, unpaid bills',
      supplierChequesIssued: 'Your cheques not cleared yet',
      refundChequesIssued: 'Refund cheques to customers',
      customerAdvances: 'Customer money kept for later',
    },
  },
  {
    side: 'investors',
    title: "Investors' part",
    lines: {
      capitalContributions: 'Money put in',
      ownerWithdrawals: 'Money taken out',
      accumulatedEarnings: 'Profit kept',
      cashAdjustments: 'Opening balance and corrections',
    },
  },
  {
    side: 'explained',
    title: 'Already explained',
    lines: {
      knownCostPriceDifference: 'Bills at another price',
      knownUnallocatedEquityDifference: 'Profit share not given to anyone',
      knownTransportChargeDifference: 'Transport charges',
    },
  },
];

const STOCK_LINES = ['inventory', 'stockOnOpenOrders'];
const BY_HAND = new Set(['ADJUSTED_INVENTORY', 'CREATED_PRODUCT']);

/** Plain words for why one check left the books out of balance. */
function whyText(event: BalanceHistoryEvent): string {
  const c = event.lineChanges;
  const has = n(c.totalAssets);
  const owes = n(c.totalLiabilities);
  const investors = n(c.totalEquity);
  const stockMoved = STOCK_LINES.some((k) => !small(n(c[k])));
  const amount = formatCurrency(Math.abs(n(event.change)));

  if (event.actions.length === 0 && event.activityCount === 0)
    return `Nothing saved in the app explains this change of ${amount}. It may come from a change made outside the app, such as a script or a direct database edit.`;
  if (stockMoved && event.actions.some((a) => BY_HAND.has(a.action)))
    return `Stock was added or removed by hand. Nothing records where it came from or went: no bill, no payment, no profit, so the books moved by ${amount} on one side only.`;
  const moved = [!small(has), !small(owes), !small(investors)];
  if (moved[0] && !moved[1] && !moved[2])
    return `What the business has changed by ${signed(has)}, but nothing it owes and nothing in the investors' part changed with it.`;
  if (!moved[0] && moved[1] && !moved[2])
    return `What the business owes changed by ${signed(owes)}, with no matching change in what it has.`;
  if (!moved[0] && !moved[1] && moved[2])
    return `The investors' part changed by ${signed(investors)}, with no matching change in what the business has or owes.`;
  if (!moved[0] && !moved[1] && !moved[2])
    return `Only the already-explained amounts moved, by ${amount}; see the lines below.`;
  const part = (value: number) => (small(value) ? 'no change' : signed(value));
  return `The sides moved by different amounts (has ${part(has)}, owes ${part(owes)}, investors ${part(investors)}). They should move so that has − owes = investors' part; ${amount} did not.`;
}

/**
 * "How the difference happened": every check where the unexplained amount
 * moved, newest first, each with an arrow from the old amount to the new,
 * the reason in plain words, the lines that moved and links to the actions.
 * Before tracking started, hand stock adjustments rebuilt from the stock log.
 */
export function BalanceHistory({ summaryUpdatedAt }: { summaryUpdatedAt: number }) {
  const { data, isLoading, isError } = useBalanceHistory(summaryUpdatedAt);

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <header className="flex items-start gap-3 border-b border-border px-4 py-3 sm:px-5">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
          <History className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight">How the difference happened</h2>
          <p className="text-xs text-muted-foreground">
            Each time the books went out of balance: what was saved, which lines moved, and why
          </p>
        </div>
      </header>
      {isLoading ? (
        <div className="space-y-2 p-4 sm:p-5">
          <Skeleton className="h-16 rounded-xl" />
          <Skeleton className="h-16 rounded-xl" />
        </div>
      ) : isError || !data ? (
        <p className="px-4 py-4 text-sm text-muted-foreground sm:px-5">
          The history could not be loaded. Refresh to try again.
        </p>
      ) : (
        <Body data={data} />
      )}
    </section>
  );
}

function Body({ data }: { data: BalanceHistoryResponse }) {
  const unexplained = n(data.unexplained);
  const before = data.beforeTracking;
  const untraced = n(before.untraced);
  const steps = [...before.steps].reverse();
  const shown = data.events.length + before.steps.filter((s) => s.kind === 'item').length;

  return (
    <div className="space-y-4 px-4 py-4 sm:px-5">
      <div
        className={cn(
          'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 rounded-xl px-3 py-2.5 text-sm',
          small(unexplained)
            ? 'bg-success/10 text-success'
            : 'border border-warning/30 bg-warning/10 text-warning-foreground dark:text-warning',
        )}
      >
        <span className="font-semibold">
          {small(unexplained)
            ? 'Nothing is unexplained right now'
            : `${formatCurrency(Math.abs(unexplained))} not explained, made of ${shown} ${shown === 1 ? 'step' : 'steps'} below`}
        </span>
        {data.trackingSince && (
          <span className="text-xs opacity-80">
            Checked after every save since {formatDateTime(data.trackingSince)}
            {data.lastCheckedAt && `, last ${formatDateTime(data.lastCheckedAt)}`}
          </span>
        )}
      </div>

      {data.productGaps.length > 0 && (
        <div className="rounded-xl bg-muted/40 p-3">
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <PackageSearch className="size-4" /> Products whose units don&apos;t add up
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            What came in from suppliers against what is on the shelf, sold, on orders or taken back
          </p>
          <ul className="mt-2 space-y-1 text-sm">
            {data.productGaps.map((g) => (
              <li key={g.productId} className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0">
                  <span className="font-medium">{g.productName}</span>{' '}
                  <span className="text-muted-foreground">
                    {Math.abs(g.units)} {Math.abs(g.units) === 1 ? 'unit' : 'units'} {g.units > 0 ? 'more' : 'fewer'}{' '}
                    than the bills, sales and returns explain
                  </span>
                </span>
                <span className="shrink-0 tabular-nums font-semibold">
                  {Math.abs(g.units)} × {formatCurrency(g.costPrice)} = {formatCurrency(Math.abs(n(g.value)))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ol className="space-y-2">
        {data.events.map((e) => (
          <TrackedRow key={e.id} event={e} />
        ))}
        {data.events.length === 0 && data.trackingSince && (
          <li className="rounded-xl border border-dashed border-border px-3 py-2.5 text-xs text-muted-foreground">
            Nothing has moved the difference since tracking started. Every new change will show here with the action
            that caused it.
          </li>
        )}
      </ol>

      {before.steps.length > 0 && (
        <div className="space-y-2">
          <p className="border-t border-border pt-3 text-xs font-medium text-muted-foreground">
            Before tracking started{data.trackingSince ? ` on ${formatDate(data.trackingSince)}` : ''}: stock adjusted
            by hand, rebuilt from the stock history at today&apos;s cost prices
          </p>
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <StepRow key={stepKey(s, i)} step={s} />
            ))}
          </ol>
          {!small(untraced) && (
            <p className="text-xs text-muted-foreground">
              {formatCurrency(Math.abs(untraced))} of the difference when tracking started is not in the stock history.
              It came from something older that can&apos;t be traced back.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

const stepKey = (s: BalanceHistoryStep, i: number) =>
  s.kind === 'item' ? `${s.at}-${s.productId}` : `g-${s.firstAt}-${i}`;

function Arrow({ from, to }: { from: number; to: number }) {
  const grew = Math.abs(to) > Math.abs(from);
  return (
    <span
      className={cn(
        'grid size-7 shrink-0 place-items-center rounded-full',
        grew ? 'bg-destructive/10 text-destructive' : 'bg-success/10 text-success',
      )}
      aria-label={grew ? 'The difference grew' : 'The difference shrank'}
    >
      {grew ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}
    </span>
  );
}

function Move({ from, to }: { from: number; to: number }) {
  return (
    <span className="shrink-0 text-right tabular-nums">
      <span className="text-xs text-muted-foreground">
        {formatCurrency(Math.abs(from))} → {formatCurrency(Math.abs(to))}
      </span>
      <span
        className={cn(
          'block text-sm font-semibold',
          Math.abs(to) > Math.abs(from) ? 'text-destructive' : 'text-success',
        )}
      >
        {signed(to - from)}
      </span>
    </span>
  );
}

function TrackedRow({ event }: { event: BalanceHistoryEvent }) {
  const from = n(event.from);
  const to = n(event.to);
  const first = event.actions[0];
  const more = Math.max(event.activityCount, event.actions.length) - 1;
  const title = first ? `${actionLabel(first.action)}${more > 0 ? ` and ${more} more` : ''}` : 'No saved action';
  const moved = SIDES.map((side) => ({
    ...side,
    rows: Object.entries(side.lines)
      .map(([key, label]) => ({ key, label, value: n(event.lineChanges[key]) }))
      .filter((r) => !small(r.value)),
  })).filter((side) => side.rows.length > 0);

  return (
    <li className="rounded-xl border border-border p-3">
      <div className="flex items-start gap-3">
        <Arrow from={from} to={to} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">{title}</p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(first?.createdAt ?? event.checkedAt)}
            {first?.adminName && ` · ${first.adminName}`}
          </p>
        </div>
        <Move from={from} to={to} />
      </div>
      <p className="mt-2 text-sm">{whyText(event)}</p>
      {moved.length > 0 && (
        <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
          {moved.map((side) => (
            <div key={side.side} className="rounded-lg bg-muted/40 px-2.5 py-2">
              <dt className="font-medium text-muted-foreground">{side.title}</dt>
              {side.rows.map((r) => (
                <dd key={r.key} className="flex justify-between gap-2">
                  <span className="truncate">{r.label}</span>
                  <span className="shrink-0 tabular-nums font-medium">{signed(r.value)}</span>
                </dd>
              ))}
            </div>
          ))}
        </dl>
      )}
      {event.actions.length > 0 ? (
        <ul className="mt-2 space-y-1">
          {event.actions.map((a) => (
            <li key={a.id}>
              <Link
                href={`/admin/activity-log?entry=${a.id}`}
                className="group flex items-start gap-1.5 text-xs text-muted-foreground hover:text-foreground"
              >
                <ChevronRight className="mt-0.5 size-3 shrink-0 text-primary" />
                <span className="min-w-0">
                  <span className="font-medium text-primary group-hover:underline">{actionLabel(a.action)}</span>
                  {a.details && `: ${a.details}`}
                </span>
              </Link>
            </li>
          ))}
          {event.activityCount > event.actions.length && (
            <li className="text-xs text-muted-foreground">
              {event.activityCount - event.actions.length} earlier entries in this time are in the activity log
            </li>
          )}
        </ul>
      ) : (
        event.trigger && <p className="mt-2 text-xs text-muted-foreground">Seen at: {event.trigger}</p>
      )}
    </li>
  );
}

function adjustmentText(a: BalanceHandAdjustment) {
  const units = `${a.units > 0 ? '+' : '−'}${Math.abs(a.units)}`;
  return `${a.productName} ${units} × ${formatCurrency(a.costPrice)}${a.reason ? `, "${a.reason}"` : ''}`;
}

function StepRow({ step }: { step: BalanceHistoryStep }) {
  if (step.kind === 'group') {
    return (
      <li className="rounded-xl bg-muted/30">
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2 text-xs text-muted-foreground">
            <CheckCircle2 className="size-4 shrink-0 text-success" />
            <span className="min-w-0 flex-1">
              {step.count} stock adjustments,{' '}
              {formatDate(step.firstAt) === formatDate(step.lastAt)
                ? formatDate(step.firstAt)
                : `${formatDate(step.firstAt)} to ${formatDate(step.lastAt)}`}
              , cancelled each other out (net 0)
            </span>
            <ChevronRight className="size-3.5 shrink-0 transition-transform group-open:rotate-90" />
          </summary>
          <ul className="space-y-1 px-3 pb-2 pl-10 text-xs">
            {step.items.map((a, i) => (
              <li key={`${a.at}-${i}`} className="flex flex-wrap justify-between gap-x-3">
                <span className="min-w-0 text-muted-foreground">
                  {formatDateTime(a.at)} · {adjustmentText(a)}
                </span>
                <span className="shrink-0 tabular-nums">{signed(n(a.value))}</span>
              </li>
            ))}
          </ul>
        </details>
      </li>
    );
  }
  const from = n(step.from);
  const to = n(step.to);
  const value = n(step.value);
  const opening = step.reason === 'Opening stock';
  return (
    <li className="rounded-xl border border-border p-3">
      <div className="flex items-start gap-3">
        <Arrow from={from} to={to} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {opening ? 'Opening stock on a new product' : 'Adjusted stock by hand'}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatDateTime(step.at)}
            {step.adminName && ` · ${step.adminName}`}
          </p>
        </div>
        <Move from={from} to={to} />
      </div>
      <p className="mt-2 text-sm">
        {adjustmentText(step)}.{' '}
        {value > 0
          ? `Stock went up by ${formatCurrency(value)} with no bill, payment or profit behind it.`
          : `Stock went down by ${formatCurrency(-value)} with no sale, return or expense behind it.`}
      </p>
      <dl className="mt-2 grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-muted/40 px-2.5 py-2">
          <dt className="font-medium text-muted-foreground">Has</dt>
          <dd className="flex justify-between gap-2">
            <span>Stock on the shelf</span>
            <span className="tabular-nums font-medium">{signed(value)}</span>
          </dd>
        </div>
        <div className="rounded-lg bg-muted/40 px-2.5 py-2">
          <dt className="font-medium text-muted-foreground">Owes and investors&apos; part</dt>
          <dd>No change</dd>
        </div>
      </dl>
      {step.activityId && (
        <Link
          href={`/admin/activity-log?entry=${step.activityId}`}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
        >
          Open in activity log <ChevronRight className="size-3" />
        </Link>
      )}
    </li>
  );
}
