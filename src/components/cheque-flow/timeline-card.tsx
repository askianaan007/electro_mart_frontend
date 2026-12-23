'use client';

import { ArrowDownLeft, ArrowUpRight, CalendarDays, CheckCircle2, TriangleAlert, Wallet } from 'lucide-react';
import { formatDay } from '@/lib/cheque-flow';
import { cn, formatCurrency } from '@/lib/utils';
import type { ChequeFlowTimelineDay } from '@/lib/api/types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// No plus or minus signs: colour and the "Short" word say which way it goes.
const balanceText = (v: number) => (v < 0 ? `Short ${formatCurrency(Math.abs(v))}` : formatCurrency(v));

function weekday(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** A bar whose length is the amount against the biggest day of the month. */
function AmountBar({ value, max, tone, label }: { value: number; max: number; tone: 'in' | 'out'; label: string }) {
  const width = value > 0 && max > 0 ? Math.max(4, Math.round((value / max) * 100)) : 0;
  const isIn = tone === 'in';
  return (
    <div className="grid grid-cols-[2.25rem_minmax(2rem,1fr)_auto] items-center gap-2 text-xs">
      <span className="flex items-center gap-1 text-muted-foreground">
        {isIn ? <ArrowDownLeft className="size-3 text-success" /> : <ArrowUpRight className="size-3 text-warning" />}
        {label}
      </span>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        {width > 0 && (
          <div
            className={cn('h-full rounded-full', isIn ? 'bg-success' : 'bg-warning')}
            style={{ width: `${width}%` }}
          />
        )}
      </div>
      <span
        className={cn(
          'min-w-[4.5rem] text-right font-semibold tabular-nums sm:min-w-[5.5rem]',
          value === 0
            ? 'font-normal text-muted-foreground'
            : isIn
              ? 'text-success'
              : 'text-warning-foreground dark:text-warning',
        )}
      >
        {value ? formatCurrency(value) : 'None'}
      </span>
    </div>
  );
}

/**
 * Day by day: pending cheques expected in and out, and the balance after each
 * day. With `cash`, the balance starts from the cash in hand now, so a day is
 * short only when cash and earlier cheques do not cover it.
 */
export function TimelineCard({
  days,
  periodLabel,
  cash,
}: {
  days: ChequeFlowTimelineDay[];
  periodLabel: string;
  cash?: number;
}) {
  const start = Math.max(0, cash ?? 0);
  const rows = days.map((d) => {
    const balance = d.cumulative + start;
    return { ...d, balance, short: balance < 0 };
  });
  const shortDays = rows.filter((d) => d.short);
  const max = Math.max(0, ...days.map((d) => Math.max(d.receipts, d.payments)));
  const totalIn = days.reduce((sum, d) => sum + d.receipts, 0);
  const totalOut = days.reduce((sum, d) => sum + d.payments, 0);
  const lowest = rows.reduce<(typeof rows)[number] | null>(
    (low, d) => (!low || d.balance < low.balance ? d : low),
    null,
  );

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <header className="space-y-3 border-b bg-gradient-to-br from-primary/[0.06] to-transparent px-4 py-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <CalendarDays className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold">Day by day · {periodLabel}</h3>
            <p className="text-xs text-muted-foreground">
              Pending cheques by date
              {cash !== undefined && `, starting with ${formatCurrency(start)} cash in hand`}
            </p>
          </div>
        </div>

        {days.length > 0 && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Coming in" value={formatCurrency(totalIn)} className="text-success" />
            <Stat
              label="Going out"
              value={formatCurrency(totalOut)}
              className="text-warning-foreground dark:text-warning"
            />
            {cash !== undefined && <Stat label="Cash in hand" value={formatCurrency(start)} icon={Wallet} />}
            {lowest && (
              <Stat
                label="Lowest point"
                value={balanceText(lowest.balance)}
                sub={formatDay(lowest.date)}
                className={lowest.balance < 0 ? 'text-destructive' : 'text-success'}
              />
            )}
          </div>
        )}

        {shortDays.length > 0 ? (
          <p className="flex items-start gap-1.5 rounded-lg bg-destructive/[0.08] px-3 py-2 text-xs font-medium text-destructive">
            <TriangleAlert className="mt-px size-3.5 shrink-0" />
            Short on {shortDays.length} day{shortDays.length === 1 ? '' : 's'}. First on {formatDay(shortDays[0].date)},
            by {formatCurrency(Math.abs(shortDays[0].balance))}.
          </p>
        ) : (
          days.length > 0 && (
            <p className="flex items-center gap-1.5 rounded-lg bg-success/[0.08] px-3 py-2 text-xs font-medium text-success">
              <CheckCircle2 className="size-3.5 shrink-0" />
              Every day is covered
            </p>
          )
        )}
      </header>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-muted">
            <CalendarDays className="size-5 text-muted-foreground" />
          </span>
          <p className="text-sm font-medium">No pending cheques this month</p>
          <p className="text-xs text-muted-foreground">Dates show here when a cheque is waiting</p>
        </div>
      ) : (
        <ol className="relative px-4 py-2">
          {/* The line that joins the days. */}
          <span aria-hidden="true" className="absolute bottom-6 left-[2.75rem] top-6 w-px bg-border" />
          {rows.map((d) => {
            const [, m, day] = d.date.split('-');
            return (
              <li key={d.date} className="relative flex gap-3 py-2.5">
                <div
                  className={cn(
                    'relative z-10 flex w-12 shrink-0 flex-col items-center self-start overflow-hidden rounded-lg border bg-card text-center shadow-xs',
                    d.short ? 'border-destructive/50 text-destructive' : 'border-border text-muted-foreground',
                  )}
                >
                  <span className="pt-0.5 text-[10px] font-semibold uppercase tracking-wide">
                    {MONTHS[Number(m) - 1]}
                  </span>
                  <span className="text-lg font-bold leading-none text-foreground tabular-nums">{Number(day)}</span>
                  <span className="pb-1 pt-0.5 text-[10px]">{weekday(d.date)}</span>
                </div>
                <div
                  className={cn(
                    'min-w-0 flex-1 rounded-xl border px-3 py-2.5',
                    d.short ? 'border-destructive/30 bg-destructive/[0.04]' : 'border-border bg-muted/20',
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      {d.net === 0 ? 'Even that day' : d.net > 0 ? 'More in that day' : 'More out that day'}
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ring-1 ring-inset',
                        d.short
                          ? 'bg-destructive/10 text-destructive ring-destructive/25'
                          : 'bg-success/10 text-success ring-success/25',
                      )}
                    >
                      {d.short && <TriangleAlert className="size-3" />}
                      <span className="font-medium opacity-80">Balance</span> {balanceText(d.balance)}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1.5">
                    <AmountBar value={d.receipts} max={max} tone="in" label="In" />
                    <AmountBar value={d.payments} max={max} tone="out" label="Out" />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Stat({
  label,
  value,
  sub,
  icon: Icon,
  className,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: typeof Wallet;
  className?: string;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card px-3 py-2">
      <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
        {Icon && <Icon className="size-3" />}
        {label}
      </p>
      <p className={cn('truncate text-sm font-bold tabular-nums', className)}>{value}</p>
      {sub && <p className="text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}
