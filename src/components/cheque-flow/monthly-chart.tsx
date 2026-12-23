'use client';

import { BarChart3 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Skeleton } from '@/components/ui/skeleton';
import { monthLabel, shortMonthLabel } from '@/lib/cheque-flow';
import { cn, formatCurrency } from '@/lib/utils';
import type { ChequeFlowMonthly } from '@/lib/api/types';

// Bars are never below zero, so the axis needs no minus sign.
const compact = (v: number) =>
  v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`;

const LEGEND = [
  { label: 'In, cleared', className: 'bg-success' },
  { label: 'In, pending', className: 'bg-success/35' },
  { label: 'Out, cleared', className: 'bg-warning' },
  { label: 'Out, pending', className: 'bg-warning/35' },
];

/**
 * Money in and out per month (pending and cleared, bounced and cancelled left
 * out). Each side is one bar: solid for cleared, light for pending. Under the
 * chart, one chip per month says whether it ended ahead or short; a bar or a
 * chip opens that month.
 */
export function MonthlyChart({
  data,
  selectedMonth,
  onSelectMonth,
}: {
  data: ChequeFlowMonthly | undefined;
  selectedMonth: string | null;
  onSelectMonth: (month: string) => void;
}) {
  if (!data) return <Skeleton className="h-[420px] rounded-2xl" />;
  const rows = data.months.map((m) => ({ ...m, label: shortMonthLabel(m.month) }));
  const empty = rows.every((r) => !r.receipts && !r.payments);
  const totalIn = rows.reduce((sum, r) => sum + r.receipts, 0);
  const totalOut = rows.reduce((sum, r) => sum + r.payments, 0);
  const net = totalIn - totalOut;
  const shortMonths = rows.filter((r) => r.net < 0).length;
  const fade = (month: string) => (selectedMonth && month !== selectedMonth ? 0.35 : 1);

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <header className="space-y-3 border-b bg-gradient-to-br from-primary/[0.06] to-transparent px-4 py-4">
        <div className="flex items-center gap-2.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <BarChart3 className="size-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold">Money in and out by month</h3>
            <p className="text-xs text-muted-foreground">
              {monthLabel(data.from.slice(0, 7))} to {monthLabel(data.to.slice(0, 7))} · Tap a month to open it
              {data.filtered && (
                <span className="font-medium text-warning-foreground dark:text-warning"> · Matching cheques only</span>
              )}
            </p>
          </div>
        </div>
        {!empty && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Money in" value={formatCurrency(totalIn)} className="text-success" />
            <Stat
              label="Money out"
              value={formatCurrency(totalOut)}
              className="text-warning-foreground dark:text-warning"
            />
            <Stat
              label={net < 0 ? 'Short by' : 'Ahead by'}
              value={formatCurrency(Math.abs(net))}
              className={net < 0 ? 'text-destructive' : 'text-success'}
            />
            <Stat
              label="Months short"
              value={shortMonths === 0 ? 'None' : `${shortMonths} of ${rows.length}`}
              className={shortMonths > 0 ? 'text-destructive' : 'text-success'}
            />
          </div>
        )}
      </header>

      {empty ? (
        <div className="flex flex-col items-center gap-2 px-4 py-14 text-center">
          <span className="grid size-11 place-items-center rounded-full bg-muted">
            <BarChart3 className="size-5 text-muted-foreground" />
          </span>
          <p className="text-sm font-medium">No cheques in these months yet</p>
          <p className="text-xs text-muted-foreground">Months fill in as cheques are recorded</p>
        </div>
      ) : (
        <div className="space-y-3 px-4 py-4">
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {LEGEND.map((item) => (
              <span key={item.label} className="inline-flex items-center gap-1.5">
                <span className={cn('size-2.5 rounded-sm', item.className)} />
                {item.label}
              </span>
            ))}
          </div>

          <div className="h-[260px] w-full select-none">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                barGap={3}
                barCategoryGap="22%"
                margin={{ top: 4, right: 4, left: -8, bottom: 0 }}
                onClick={(state) => {
                  const label = (state as { activeLabel?: string } | null)?.activeLabel;
                  const row = rows.find((r) => r.label === label);
                  if (row) onSelectMonth(row.month);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={{ stroke: 'var(--border)' }}
                  interval="preserveStartEnd"
                  tick={({ x, y, payload }) => {
                    const row = rows.find((r) => r.label === payload.value);
                    const active = row?.month === selectedMonth;
                    return (
                      <text
                        x={x}
                        y={Number(y) + 12}
                        textAnchor="middle"
                        fontSize={11}
                        fontWeight={active ? 700 : 400}
                        fill={active ? 'var(--foreground)' : 'var(--muted-foreground)'}
                      >
                        {payload.value}
                      </text>
                    );
                  }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--muted-foreground)', fontSize: 11 }}
                  tickFormatter={compact}
                  width={44}
                />
                <Tooltip
                  cursor={{ fill: 'var(--muted)', opacity: 0.6, radius: 6 }}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const m = payload[0].payload as (typeof rows)[number];
                    return (
                      <div className="min-w-[210px] space-y-1.5 rounded-xl border border-border bg-popover px-3 py-2.5 text-xs text-popover-foreground shadow-lg">
                        <p className="font-semibold">{monthLabel(m.month)}</p>
                        <TipLine
                          label="In"
                          value={m.receipts}
                          sub={`${formatCurrency(m.receiptsCleared)} cleared, ${formatCurrency(m.receiptsPending)} pending`}
                          className="text-success"
                        />
                        <TipLine
                          label="Out"
                          value={m.payments}
                          sub={`${formatCurrency(m.paymentsCleared)} cleared, ${formatCurrency(m.paymentsPending)} pending`}
                          className="text-warning-foreground dark:text-warning"
                        />
                        <div className="border-t pt-1.5">
                          <TipLine
                            label={m.net < 0 ? 'Short by' : 'Ahead by'}
                            value={Math.abs(m.net)}
                            className={m.net < 0 ? 'text-destructive' : 'text-success'}
                          />
                        </div>
                      </div>
                    );
                  }}
                />
                <Bar
                  dataKey="receiptsCleared"
                  stackId="in"
                  name="In, cleared"
                  fill="var(--success)"
                  maxBarSize={26}
                  cursor="pointer"
                >
                  {rows.map((r) => (
                    <Cell key={r.month} fillOpacity={fade(r.month)} />
                  ))}
                </Bar>
                <Bar
                  dataKey="receiptsPending"
                  stackId="in"
                  name="In, pending"
                  fill="var(--success)"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                  cursor="pointer"
                >
                  {rows.map((r) => (
                    <Cell key={r.month} fillOpacity={0.35 * fade(r.month)} />
                  ))}
                </Bar>
                <Bar
                  dataKey="paymentsCleared"
                  stackId="out"
                  name="Out, cleared"
                  fill="var(--warning)"
                  maxBarSize={26}
                  cursor="pointer"
                >
                  {rows.map((r) => (
                    <Cell key={r.month} fillOpacity={fade(r.month)} />
                  ))}
                </Bar>
                <Bar
                  dataKey="paymentsPending"
                  stackId="out"
                  name="Out, pending"
                  fill="var(--warning)"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={26}
                  cursor="pointer"
                >
                  {rows.map((r) => (
                    <Cell key={r.month} fillOpacity={0.35 * fade(r.month)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* One chip per month: ahead or short, and a quick way to open it. */}
          <div className="-mx-4 overflow-x-auto px-4 pb-1">
            <div className="flex gap-2">
              {rows.map((r) => {
                const active = r.month === selectedMonth;
                const quiet = !r.receipts && !r.payments;
                return (
                  <button
                    key={r.month}
                    type="button"
                    onClick={() => onSelectMonth(r.month)}
                    aria-pressed={active}
                    className={cn(
                      'min-w-[6.5rem] shrink-0 rounded-xl border px-3 py-2 text-left transition-colors',
                      active
                        ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/30'
                        : 'border-border hover:bg-muted/60',
                    )}
                  >
                    <span className="block text-[11px] font-medium text-muted-foreground">{r.label}</span>
                    <span
                      className={cn(
                        'block text-xs font-semibold tabular-nums',
                        quiet ? 'text-muted-foreground' : r.net < 0 ? 'text-destructive' : 'text-success',
                      )}
                    >
                      {quiet ? 'No cheques' : `${r.net < 0 ? 'Short' : 'Ahead'} ${compact(Math.abs(r.net))}`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card px-3 py-2">
      <p className="text-[11px] font-medium text-muted-foreground">{label}</p>
      <p className={cn('truncate text-sm font-bold tabular-nums', className)}>{value}</p>
    </div>
  );
}

function TipLine({ label, value, sub, className }: { label: string; value: number; sub?: string; className?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">
        <span className={cn('font-semibold tabular-nums', className)}>{formatCurrency(value)}</span>
        {sub && <span className="block text-[10px] text-muted-foreground">{sub}</span>}
      </span>
    </div>
  );
}
