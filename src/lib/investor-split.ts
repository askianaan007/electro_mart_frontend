import type { Investor } from '@/lib/api/types';

/**
 * Expenses and profit are split by profit share %, as the server does it.
 * `even` when every share is within 0.1 point of the others (33.33, 33.34,
 * 33.33), so one "each" amount can stand for all of them.
 */
export function investorSplit(investors: Pick<Investor, 'id' | 'name' | 'profitSharePercentage'>[]) {
  const shares = investors.map((i) => ({ id: i.id, name: i.name, percent: Number(i.profitSharePercentage) || 0 }));
  const percents = shares.map((s) => s.percent);
  const total = percents.reduce((sum, p) => sum + p, 0);
  const even = shares.length > 0 && Math.max(...percents) - Math.min(...percents) <= 0.1;
  const average = shares.length ? total / shares.length : 0;
  return {
    shares,
    /** Sum of the shares; under 100 leaves part of every cost with no one. */
    total,
    even,
    /** Each investor's part of `amount` when the shares are even. */
    each: (amount: number) => (amount * average) / 100,
    partOf: (amount: number, percent: number) => (amount * percent) / 100,
  };
}
