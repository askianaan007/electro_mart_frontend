'use client';

import { useState } from 'react';
import Link from 'next/link';
import { toast } from 'sonner';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Boxes,
  CheckCircle2,
  Download,
  ChevronRight,
  Coins,
  FileSpreadsheet,
  HandCoins,
  Info,
  Landmark,
  PackageOpen,
  PiggyBank,
  Printer,
  RefreshCw,
  Scale,
  ShoppingCart,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { QueryErrorState } from '@/components/query-error-state';
import { Rise } from '@/components/admin/dashboard/rise';
import { BalanceHistory } from '@/components/admin/balance-sheet/balance-history';
import { useBalanceSheetSummary } from '@/hooks/use-balance-sheet';
import { downloadBalanceSheetPdf } from '@/lib/balance-sheet-pdf';
import { cn, formatCurrency, formatDate } from '@/lib/utils';
import type { BalanceSheetResponse } from '@/lib/api/types';

const n = (value: string | number | null | undefined) => Number(value ?? 0) || 0;
const abs = (value: string | number | null | undefined) => Math.abs(n(value));
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

type Row = {
  key: string;
  label: string;
  note: string;
  value: number;
  icon: typeof Wallet;
  href?: string;
  /** Shown even at zero. */
  always?: boolean;
  /** Takes away from the group, like money taken out. */
  less?: boolean;
};

/** Plain lines for each side, in the order people think about them. */
function sides(data: BalanceSheetResponse) {
  const a = data.assets.current;
  const l = data.liabilities.current;
  const e = data.equity;
  const r = data.reconciliation;
  const c = data.counts;
  const unallocated = n(r.knownUnallocatedEquityDifference);

  const have: Row[] = [
    {
      key: 'cash',
      label: 'Cash on hand',
      note: 'Cash and bank, after every payment in and out',
      value: n(a.cashAndBank),
      icon: Wallet,
      href: '/admin/liquid-cash',
      always: true,
    },
    {
      key: 'cheques',
      label: 'Customer cheques to deposit',
      note: c
        ? `${plural(c.customerCheques, 'cheque', 'cheques')} received, not cleared yet`
        : 'Received, not cleared yet',
      value: n(a.chequesInHand),
      icon: Banknote,
      href: '/admin/cheque-flow',
    },
    {
      key: 'ar',
      label: 'Customers owe you',
      note: 'Unpaid invoices of completed orders',
      value: n(a.accountsReceivable),
      icon: Users,
      href: '/admin/dealers',
      always: true,
    },
    {
      key: 'stock',
      label: 'Stock on the shelf',
      note: 'Every unit in stock, at its cost price',
      value: n(a.inventory),
      icon: Boxes,
      href: '/admin/inventory',
      always: true,
    },
    {
      key: 'open',
      label: 'Stock on orders in progress',
      note: `${plural(r.inFlightOrderCount, 'order', 'orders')} approved, packed or delivered, not completed yet, at cost`,
      value: n(a.stockOnOpenOrders),
      icon: PackageOpen,
      href: '/admin/orders',
    },
    {
      key: 'refundIn',
      label: 'Supplier refund cheques to deposit',
      note: 'Suppliers paid you back by cheque, not cleared yet',
      value: n(a.refundChequesReceivable),
      icon: Banknote,
      href: '/admin/refunds',
    },
    {
      key: 'advances',
      label: 'Suppliers owe you',
      note: 'Paid or returned more than you bought',
      value: n(a.supplierAdvances),
      icon: Truck,
      href: '/admin/credits?state=OWED',
    },
  ];

  const owe: Row[] = [
    {
      key: 'ap',
      label: 'Suppliers, unpaid bills',
      note: 'Bought on credit, still to pay',
      value: n(l.accountsPayable),
      icon: Truck,
      href: '/admin/credits?state=OWE',
      always: true,
    },
    {
      key: 'supCheques',
      label: 'Your cheques not cleared yet',
      note: c
        ? `${plural(c.supplierCheques, 'cheque', 'cheques')} given to suppliers, money still in the bank`
        : 'Given to suppliers, money still in the bank',
      value: n(l.supplierChequesIssued),
      icon: Landmark,
      href: '/admin/cheque-flow',
    },
    {
      key: 'wallet',
      label: 'Customer money kept for later',
      note: 'Paid extra, to use on their next invoice',
      value: n(l.customerAdvances),
      icon: PiggyBank,
      href: '/admin/dealers',
    },
    {
      key: 'refundOut',
      label: 'Refund cheques to customers',
      note: 'Written, not cleared yet',
      value: n(l.refundChequesIssued),
      icon: Banknote,
      href: '/admin/refunds',
    },
  ];

  const own: Row[] = [
    {
      key: 'in',
      label: 'Money put in',
      note: 'Capital the investors added',
      value: abs(e.capitalContributions),
      icon: TrendingUp,
      href: '/admin/investments?type=DEPOSIT',
      always: true,
    },
    {
      key: 'out',
      label: 'Money taken out',
      note: 'Capital the investors took back',
      value: abs(e.ownerWithdrawals),
      icon: HandCoins,
      href: '/admin/investments?type=WITHDRAWAL',
      always: true,
      less: true,
    },
    {
      key: 'earn',
      label: n(e.accumulatedEarnings) < 0 ? 'Loss so far' : 'Profit kept',
      note: 'Profit from completed sales, less every expense',
      value: abs(e.accumulatedEarnings),
      icon: Coins,
      href: '/admin/sales-analysis',
      always: true,
      less: n(e.accumulatedEarnings) < 0,
    },
    {
      key: 'unalloc',
      label: 'Profit share not given to anyone',
      note: `Shares add up to ${Number(r.investorPercentageTotal)}%, so this part has no owner yet`,
      value: abs(unallocated),
      icon: Info,
      href: '/admin/investments',
      less: unallocated > 0,
    },
    {
      key: 'adjust',
      label: 'Opening balance and corrections',
      note: 'Cash the business had before, and cash fixes',
      value: abs(e.cashAdjustments),
      icon: Scale,
      href: '/admin/liquid-cash',
      less: n(e.cashAdjustments) < 0,
    },
  ];

  const show = (rows: Row[]) => rows.filter((row) => row.always || Math.abs(row.value) >= 0.005);
  return { have: show(have), owe: show(owe), own: show(own) };
}

export default function BalanceSheetPage() {
  const { data, isLoading, isError, error, refetch, isFetching, dataUpdatedAt } = useBalanceSheetSummary();

  if (isError) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-xs">
        <QueryErrorState error={error} onRetry={() => refetch()} title="Couldn't load the balance sheet" />
      </div>
    );
  }
  if (isLoading || !data) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-72 rounded-2xl" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-96 rounded-2xl" />
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    );
  }

  const { have, owe, own } = sides(data);
  const totalAssets = n(data.summary.totalAssets);
  const totalLiabilities = n(data.summary.totalLiabilities);
  const totalEquity = n(data.summary.totalEquity);

  return (
    <div className="balance-sheet min-w-0 space-y-5 sm:space-y-6">
      <style>{`@media print { aside, header, nav, .no-print { display: none !important; } .balance-sheet { color: #000; } }`}</style>
      <Hero
        data={data}
        totals={{ totalAssets, totalLiabilities, totalEquity }}
        updatedAt={dataUpdatedAt}
        refreshing={isFetching}
        onRefresh={() => refetch()}
      />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] [&>*]:min-w-0">
        <Rise step={1}>
          <Side
            title="What the business has"
            caption="Everything it owns or is owed, today"
            total={totalAssets}
            totalLabel="Total it has"
            rows={have}
            tone="success"
          />
        </Rise>
        <div className="space-y-4">
          <Rise step={2}>
            <Side
              title="What the business owes"
              caption="Money that must still go out"
              total={totalLiabilities}
              totalLabel="Total it owes"
              rows={owe}
              tone="destructive"
            />
          </Rise>
          <Rise step={3}>
            <Side
              title="What belongs to the investors"
              caption="Their capital and the profit kept"
              total={totalEquity}
              totalLabel="Investors' part"
              rows={own}
              tone="primary"
              footer={
                <Link
                  href="/admin/equity"
                  className="no-print inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                >
                  See each investor <ArrowRight className="size-3" />
                </Link>
              }
            />
          </Rise>
        </div>
      </div>

      <Rise step={4}>
        <AddsUp data={data} />
      </Rise>

      <Rise step={5}>
        <BalanceHistory summaryUpdatedAt={dataUpdatedAt} />
      </Rise>

      <Rise step={6}>
        <Notes data={data} />
      </Rise>
    </div>
  );
}

function Hero({
  data,
  totals,
  updatedAt,
  refreshing,
  onRefresh,
}: {
  data: BalanceSheetResponse;
  totals: { totalAssets: number; totalLiabilities: number; totalEquity: number };
  updatedAt: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const r = data.reconciliation;
  const { totalAssets, totalLiabilities, totalEquity } = totals;
  const net = totalAssets - totalLiabilities;
  const status =
    r.status === 'BALANCED'
      ? { label: 'Adds up', icon: CheckCircle2, cls: 'bg-emerald-400/15 text-emerald-200 ring-emerald-300/30' }
      : r.status === 'BALANCED_WITH_KNOWN_TIMING_DIFFERENCE'
        ? {
            label: `Adds up, ${formatCurrency(abs(r.knownDifference))} explained below`,
            icon: CheckCircle2,
            cls: 'bg-emerald-400/15 text-emerald-200 ring-emerald-300/30',
          }
        : {
            label: `${formatCurrency(abs(r.unexplainedDifference))} not explained, see below`,
            icon: AlertTriangle,
            cls: 'bg-amber-400/15 text-amber-200 ring-amber-300/30',
          };
  const StatusIcon = status.icon;
  const [downloading, setDownloading] = useState(false);
  const scale = Math.max(totalAssets, totalLiabilities + Math.max(0, totalEquity), 1);

  return (
    <Rise
      step={0}
      className="relative isolate rounded-2xl border border-white/10 bg-brand-navy p-4 text-white shadow-lg shadow-brand-navy/20 sm:p-6 print:bg-white print:text-black print:shadow-none"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-2xl bg-[radial-gradient(ellipse_at_top_right,#2357e6_0%,transparent_70%)] opacity-35 print:hidden"
      />
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div
            aria-hidden="true"
            className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/20 sm:size-12"
          >
            <FileSpreadsheet className="size-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">Balance sheet</h1>
            <p className="mt-1 max-w-xl text-sm text-white/75">
              What the business has, what it owes, and what is left for the investors, right now
            </p>
          </div>
        </div>
        <div className="no-print flex flex-wrap gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            loading={refreshing}
            className="bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
          >
            {!refreshing && <RefreshCw />}
            Refresh
          </Button>
          <Button
            variant="ghost"
            size="sm"
            loading={downloading}
            onClick={async () => {
              setDownloading(true);
              try {
                await downloadBalanceSheetPdf(data, `balance-sheet-${new Date().toISOString().slice(0, 10)}.pdf`);
              } catch {
                toast.error("Couldn't make the PDF, try again");
              } finally {
                setDownloading(false);
              }
            }}
            className="bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
          >
            {!downloading && <Download />}
            PDF
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.print()}
            className="bg-white/10 text-white ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
          >
            <Printer />
            Print
          </Button>
        </div>
      </div>

      <div className="mt-5 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-stretch">
        <Total label="It has" value={totalAssets} tone="text-emerald-300" />
        <Op symbol="minus" />
        <Total label="It owes" value={totalLiabilities} tone="text-rose-300" />
        <Op symbol="equals" />
        <Total
          label={net < 0 ? 'Short by' : 'Left for the investors'}
          value={Math.abs(net)}
          tone={net < 0 ? 'text-rose-300' : 'text-white'}
          strong
        />
      </div>

      {/* Two bars of the same scale: what it has, against what it owes plus the investors' part. */}
      <div className="mt-4 space-y-2" aria-hidden="true">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/10">
          <div className="bg-emerald-400" style={{ width: `${(totalAssets / scale) * 100}%` }} />
        </div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/10">
          <div className="bg-rose-400" style={{ width: `${(totalLiabilities / scale) * 100}%` }} />
          <div className="bg-sky-400" style={{ width: `${(Math.max(0, totalEquity) / scale) * 100}%` }} />
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/65">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-emerald-400" /> Has
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-rose-400" /> Owes
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-sky-400" /> Investors&apos; part {formatCurrency(abs(totalEquity))}
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
        <span
          className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ring-1', status.cls)}
        >
          <StatusIcon className="size-3.5" />
          {status.label}
        </span>
        <span className="text-white/60">
          As of {formatDate(new Date(updatedAt || data.asOf).toISOString())},{' '}
          {new Date(updatedAt || data.asOf).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        </span>
      </div>
    </Rise>
  );
}

function Total({ label, value, tone, strong }: { label: string; value: number; tone: string; strong?: boolean }) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 ring-1 sm:block sm:p-3',
        strong ? 'bg-white/[0.12] ring-white/25' : 'bg-white/[0.07] ring-white/10',
      )}
    >
      <p className="text-xs text-white/70">{label}</p>
      <p
        className={cn(
          'font-bold tabular-nums tracking-tight [overflow-wrap:anywhere] sm:mt-1',
          strong ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl',
          tone,
        )}
      >
        {formatCurrency(value)}
      </p>
    </div>
  );
}

/** The minus and equals between the hero totals, as words for screen readers. */
function Op({ symbol }: { symbol: 'minus' | 'equals' }) {
  return (
    <div className="hidden items-center justify-center text-lg font-semibold text-white/50 sm:flex" aria-label={symbol}>
      {symbol === 'minus' ? '−' : '='}
    </div>
  );
}

const TONE = {
  success: { icon: 'bg-success/10 text-success', total: 'text-success', bar: 'bg-success' },
  destructive: { icon: 'bg-destructive/10 text-destructive', total: 'text-destructive', bar: 'bg-destructive' },
  primary: { icon: 'bg-primary/10 text-primary', total: 'text-primary', bar: 'bg-primary' },
} as const;

function Side({
  title,
  caption,
  total,
  totalLabel,
  rows,
  tone,
  footer,
}: {
  title: string;
  caption: string;
  total: number;
  totalLabel: string;
  rows: Row[];
  tone: keyof typeof TONE;
  footer?: React.ReactNode;
}) {
  const t = TONE[tone];
  const biggest = Math.max(...rows.map((row) => row.value), 1);
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-b border-border px-4 py-3 sm:px-5">
        <div className="min-w-0 flex-1">
          <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
          <p className="text-xs text-muted-foreground">{caption}</p>
        </div>
        <p className={cn('ml-auto shrink-0 text-lg font-bold tabular-nums', t.total)}>
          {formatCurrency(Math.abs(total))}
        </p>
      </header>
      <ul className="divide-y divide-border">
        {rows.map((row) => {
          const Icon = row.icon;
          const body = (
            <>
              <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', t.icon)}>
                <Icon className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 text-sm font-medium text-foreground">{row.label}</span>
                  <span
                    className={cn(
                      'shrink-0 text-sm font-semibold tabular-nums',
                      row.less ? 'text-destructive' : 'text-foreground',
                    )}
                  >
                    {row.less && <span className="mr-1 text-[11px] font-medium">Less</span>}
                    {formatCurrency(row.value)}
                  </span>
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{row.note}</span>
                {!row.less && row.value > 0 && (
                  <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                    <span
                      className={cn('block h-full rounded-full opacity-70', t.bar)}
                      style={{ width: `${(row.value / biggest) * 100}%` }}
                    />
                  </span>
                )}
              </span>
              {row.href && (
                <ChevronRight className="no-print size-4 shrink-0 self-center text-muted-foreground/50 transition-transform group-hover:translate-x-0.5" />
              )}
            </>
          );
          return (
            <li key={row.key}>
              {row.href ? (
                <Link
                  href={row.href}
                  className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-muted/40 sm:px-5"
                >
                  {body}
                </Link>
              ) : (
                <div className="flex items-start gap-3 px-4 py-3 sm:px-5">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
      <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-4 py-3 sm:px-5">
        <span className="text-sm font-semibold">{totalLabel}</span>
        <span className={cn('text-base font-bold tabular-nums', t.total)}>{formatCurrency(Math.abs(total))}</span>
        {footer && <div className="w-full">{footer}</div>}
      </footer>
    </section>
  );
}

const SOURCE_LABEL = { PURCHASE: 'Bill', RETURN: 'Return', REPLACEMENT: 'Replacement' } as const;

/** Checks the two sides: what is left should equal the investors' part; any gap is named. */
function AddsUp({ data }: { data: BalanceSheetResponse }) {
  const r = data.reconciliation;
  const raw = n(data.summary.rawDifference);
  const unexplained = n(r.unexplainedDifference);
  const left = n(data.summary.totalAssets) - n(data.summary.totalLiabilities);
  const costGap = n(r.knownCostPriceDifference);
  const unalloc = n(r.knownUnallocatedEquityDifference);
  const transport = n(r.knownTransportChargeDifference);
  const balanced = Math.abs(raw) < 0.005;

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
      <header className="flex items-start gap-3 border-b border-border px-4 py-3 sm:px-5">
        <span
          className={cn(
            'grid size-9 shrink-0 place-items-center rounded-lg',
            Math.abs(unexplained) < 0.005 ? 'bg-success/10 text-success' : 'bg-warning/15 text-warning-foreground',
          )}
        >
          {Math.abs(unexplained) < 0.005 ? <CheckCircle2 className="size-4" /> : <AlertTriangle className="size-4" />}
        </span>
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight">Does it add up?</h2>
          <p className="text-xs text-muted-foreground">
            What is left after paying everything should match the investors&apos; part
          </p>
        </div>
      </header>

      <dl className="space-y-1.5 px-4 py-3 text-sm sm:px-5">
        <Check label="Left after paying everything" value={left} />
        <Check label="Investors' part" value={n(data.summary.totalEquity)} />
        <div className="flex items-baseline justify-between gap-3 border-t border-border pt-2 font-semibold">
          <dt>{balanced ? 'They match' : 'Difference'}</dt>
          <dd className={cn('tabular-nums', balanced ? 'text-success' : 'text-foreground')}>
            {formatCurrency(abs(raw))}
          </dd>
        </div>
      </dl>

      {!balanced && (
        <div className="space-y-3 border-t border-border px-4 py-3 sm:px-5">
          {Math.abs(costGap) >= 0.005 && (
            <Explained
              title="Bills booked at another price than the cost price"
              amount={costGap}
              text="Stock and profit are worked out with each product's cost price today. These lines were bought or returned at a different price, so the two sides differ by this much. If the cost price is wrong, change it on the product; if the price on the bill was a discount, nothing needs fixing."
            >
              <ul className="mt-2 divide-y divide-border overflow-hidden rounded-xl border border-border text-xs">
                {r.costPriceGaps.map((gap, i) => {
                  const content = (
                    <>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-foreground">{gap.productName}</span>
                        <span className="block text-muted-foreground tabular-nums">
                          {SOURCE_LABEL[gap.source]} {gap.reference}, {formatDate(gap.date)}: {gap.quantity} at{' '}
                          {formatCurrency(gap.unitCost)}, cost price now {formatCurrency(gap.costPrice)}
                        </span>
                      </span>
                      <span
                        className={cn(
                          'shrink-0 font-semibold tabular-nums',
                          n(gap.difference) < 0 ? 'text-destructive' : 'text-foreground',
                        )}
                      >
                        {n(gap.difference) < 0 && <span className="mr-1 font-medium">Less</span>}
                        {formatCurrency(abs(gap.difference))}
                      </span>
                    </>
                  );
                  return (
                    <li key={`${gap.source}-${gap.reference}-${gap.productId}-${i}`}>
                      {gap.documentId ? (
                        <Link
                          href={`/admin/purchases/${gap.documentId}`}
                          className="flex items-center gap-3 px-3 py-2 hover:bg-muted/40"
                        >
                          {content}
                        </Link>
                      ) : (
                        <div className="flex items-center gap-3 px-3 py-2">{content}</div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </Explained>
          )}
          {Math.abs(unalloc) >= 0.005 && (
            <Explained
              title="Profit share not given to anyone"
              amount={unalloc}
              text={`The investors' shares add up to ${Number(r.investorPercentageTotal)}%, so this part of the profit belongs to no investor yet. Set the shares on the Investments page.`}
            />
          )}
          {Math.abs(transport) >= 0.005 && (
            <Explained
              title="Transport charges with no payment recorded"
              amount={transport}
              text="Transport was taken off supplier bills, but no payment to a transporter or expense was recorded for it."
            />
          )}
          {Math.abs(unexplained) >= 0.005 ? (
            <p className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning-foreground dark:text-warning">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                <span className="font-semibold">{formatCurrency(abs(unexplained))} is not explained yet.</span>{' '}
                Something was recorded on one side only. See how it happened, step by step, below
              </span>
            </p>
          ) : (
            <p className="flex items-center gap-2 text-sm font-medium text-success">
              <CheckCircle2 className="size-4" />
              The whole difference is explained above
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Check({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn('font-medium tabular-nums', value < 0 && 'text-destructive')}>
        {formatCurrency(Math.abs(value))}
      </dd>
    </div>
  );
}

function Explained({
  title,
  amount,
  text,
  children,
}: {
  title: string;
  amount: number;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl bg-muted/40 p-3">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold">{title}</p>
        <p className="shrink-0 text-sm font-semibold tabular-nums">{formatCurrency(abs(amount))}</p>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

/** What the sheet leaves out, in plain words. */
function Notes({ data }: { data: BalanceSheetResponse }) {
  const commission = n(data.memorandum.commissionPayable.value);
  return (
    <section className="rounded-2xl border border-border bg-card p-4 text-xs text-muted-foreground shadow-xs sm:p-5">
      <h2 className="mb-2 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
        <Info className="size-4" /> Good to know
      </h2>
      <ul className="list-disc space-y-1 pl-4">
        {commission > 0 && (
          <li>
            <Link href="/admin/commission" className="font-medium text-primary hover:underline">
              Commission waiting to be paid
            </Link>{' '}
            {formatCurrency(commission)} on{' '}
            {plural(data.memorandum.commissionPayable.pendingOrApprovedLineCount, 'line', 'lines')} is not counted as
            owed yet. It is taken off when the payout is made
          </li>
        )}
        <li>Stock is valued at each product&apos;s cost price today, not the price of each bill</li>
        <li>
          Orders count as sales once they are completed; until then their stock shows as stock on orders in progress
        </li>
        <li>Shop fittings, vehicles, loans and tax are not recorded here, so they are not part of these totals</li>
      </ul>
      <div className="no-print mt-3 flex flex-wrap gap-2">
        <QuickLink href="/admin/liquid-cash" icon={Wallet} label="Liquid cash" />
        <QuickLink href="/admin/credit-balance" icon={Scale} label="Credit balance" />
        <QuickLink href="/admin/equity" icon={Coins} label="Equity" />
        <QuickLink href="/admin/orders" icon={ShoppingCart} label="Orders" />
      </div>
    </section>
  );
}

function QuickLink({ href, icon: Icon, label }: { href: string; icon: typeof Wallet; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
    >
      <Icon className="size-3.5" />
      {label}
    </Link>
  );
}
