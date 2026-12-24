'use client';

import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CountTile {
  key: string;
  label: string;
  /** One short phrase under the label, shown on wider screens. */
  note?: string;
  value: number;
  /** Shown instead of the number, such as an amount of money. */
  display?: string;
  icon: LucideIcon;
  tone: 'primary' | 'success' | 'destructive' | 'warning' | 'purple';
  /** Red number when there is something to act on, like out of stock. */
  alert?: boolean;
  onClick?: () => void;
  active?: boolean;
}

const TONE: Record<CountTile['tone'], string> = {
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success/10 text-success',
  destructive: 'bg-destructive/10 text-destructive',
  warning: 'bg-warning/15 text-warning-foreground dark:text-warning',
  purple: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
};

/**
 * A row of small count tiles for list pages (Inventory, Products): count,
 * label, short note and an icon on wider screens. A tile with onClick filters
 * the list, and the chosen one gets a blue ring.
 */
export function CountTiles({ tiles, className }: { tiles: CountTile[]; className?: string }) {
  return (
    <div
      className={cn(
        'grid gap-2 sm:gap-3',
        tiles.length === 4 ? 'grid-cols-2 lg:grid-cols-4' : 'grid-cols-3',
        className,
      )}
    >
      {tiles.map((tile) => {
        const body = (
          <>
            <span className={cn('hidden size-9 shrink-0 place-items-center rounded-lg sm:grid', TONE[tile.tone])}>
              <tile.icon className="size-4" />
            </span>
            <span className="min-w-0">
              <span
                className={cn(
                  'block text-xl font-bold leading-tight tabular-nums',
                  tile.alert && tile.value > 0 ? 'text-destructive' : 'text-foreground',
                )}
              >
                {tile.display ?? tile.value}
              </span>
              <span className="block truncate text-xs font-medium text-muted-foreground">{tile.label}</span>
              {tile.note && (
                <span className="hidden truncate text-[11px] text-muted-foreground/80 md:block">{tile.note}</span>
              )}
            </span>
          </>
        );
        const base = cn(
          'flex items-center gap-3 rounded-xl border bg-card px-3 py-2.5 text-left shadow-xs sm:px-4 sm:py-3',
          tile.active ? 'border-primary ring-1 ring-primary/30' : 'border-border',
        );
        return tile.onClick ? (
          <button
            key={tile.key}
            type="button"
            onClick={tile.onClick}
            aria-pressed={tile.active}
            className={cn(base, 'transition-colors hover:bg-muted/50')}
          >
            {body}
          </button>
        ) : (
          <div key={tile.key} className={base}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
