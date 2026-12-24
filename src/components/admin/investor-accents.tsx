import { cn } from '@/lib/utils';
import type { Investor } from '@/lib/api/types';

/** One colour per investor, used on their card and in the profit split bar. */
export const ACCENTS = [
  { band: 'from-blue-600 to-indigo-600', bar: 'bg-blue-600', soft: 'bg-blue-600/10 text-blue-700 dark:text-blue-300' },
  {
    band: 'from-emerald-600 to-teal-600',
    bar: 'bg-emerald-600',
    soft: 'bg-emerald-600/10 text-emerald-700 dark:text-emerald-300',
  },
  {
    band: 'from-violet-600 to-fuchsia-600',
    bar: 'bg-violet-600',
    soft: 'bg-violet-600/10 text-violet-700 dark:text-violet-300',
  },
  {
    band: 'from-amber-500 to-orange-600',
    bar: 'bg-amber-500',
    soft: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  { band: 'from-sky-500 to-cyan-600', bar: 'bg-sky-500', soft: 'bg-sky-500/10 text-sky-700 dark:text-sky-300' },
  { band: 'from-rose-500 to-pink-600', bar: 'bg-rose-500', soft: 'bg-rose-500/10 text-rose-700 dark:text-rose-300' },
] as const;
export type Accent = (typeof ACCENTS)[number];

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

/** How the profit is shared out: one coloured piece per investor, the rest grey. */
export function ShareSplit({ investors }: { investors: Pick<Investor, 'id' | 'name' | 'profitSharePercentage'>[] }) {
  const total = investors.reduce((sum, i) => sum + Number(i.profitSharePercentage), 0);
  return (
    <div className="rounded-xl border border-border bg-muted/30 p-3">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-semibold text-foreground">Profit split</span>
        <span className={cn('tabular-nums', total > 100 ? 'text-destructive' : 'text-muted-foreground')}>
          {total}% of 100 given
        </span>
      </div>
      <div className="mt-2 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        {investors.map((investor, index) => (
          <div
            key={investor.id}
            className={cn(ACCENTS[index % ACCENTS.length].bar, 'border-r-2 border-card last:border-r-0')}
            style={{ width: `${Math.min(100, Number(investor.profitSharePercentage))}%` }}
          />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {investors.map((investor, index) => (
          <li key={investor.id} className="inline-flex min-w-0 items-center gap-1.5">
            <span className={cn('size-2 shrink-0 rounded-full', ACCENTS[index % ACCENTS.length].bar)} />
            <span className="truncate">{investor.name}</span>
            <span className="font-semibold text-foreground tabular-nums">
              {Number(investor.profitSharePercentage)}%
            </span>
          </li>
        ))}
        {total < 100 && (
          <li className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-muted-foreground/30" />
            Not given <span className="font-semibold text-foreground tabular-nums">{100 - total}%</span>
          </li>
        )}
      </ul>
    </div>
  );
}

/** Same colour for an investor on every page: by their place in the investor list. */
export function accentFor(id: string, order: { id: string }[]) {
  const index = order.findIndex((i) => i.id === id);
  return ACCENTS[(index < 0 ? 0 : index) % ACCENTS.length];
}
