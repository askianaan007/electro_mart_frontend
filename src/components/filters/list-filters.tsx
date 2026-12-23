'use client';

import { useEffect, useRef } from 'react';
import { CalendarRange, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { businessToday, cn } from '@/lib/utils';

/**
 * Filter parts shared by list pages and list tabs, so every filter looks and
 * works the same: tap chips, a date range box, a search box and Clear all.
 * Reference: the invoices list, src/app/admin/invoices/page.tsx.
 */

function shiftDays(isoDate: string, days: number) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Any time, Today, Last 7 days, This month, in business dates. */
export function getDatePresets() {
  const today = businessToday();
  return [
    { label: 'Any time', from: '', to: '' },
    { label: 'Today', from: today, to: today },
    { label: 'Last 7 days', from: shiftDays(today, -6), to: today },
    { label: 'This month', from: `${today.slice(0, 8)}01`, to: today },
  ];
}

export function ChipGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

/** A tap chip; the chosen one is solid blue. */
export function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30 max-sm:h-9',
        active
          ? 'border-primary bg-primary text-primary-foreground shadow-xs [&>span]:bg-primary-foreground'
          : 'border-border bg-card text-foreground/80 hover:border-primary/40 hover:bg-primary/5 hover:text-primary',
      )}
    >
      {children}
    </button>
  );
}

/** Chips for one choice; `dot` is the colour of the matching status badge. */
export function ChoiceChips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | 'all';
  options: { value: T | 'all'; label: string; dot?: string }[];
  onChange: (value: T | 'all') => void;
}) {
  return (
    <ChipGroup label={label}>
      {options.map((option) => (
        <FilterChip key={option.value} active={value === option.value} onClick={() => onChange(option.value)}>
          {option.dot && <span aria-hidden="true" className={cn('size-2 rounded-full', option.dot)} />}
          {option.label}
        </FilterChip>
      ))}
    </ChipGroup>
  );
}

/** Any time, Today, Last 7 days, This month. */
export function DateChips({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  return (
    <ChipGroup label="Date">
      {getDatePresets().map((preset) => (
        <FilterChip
          key={preset.label}
          active={from === preset.from && to === preset.to}
          onClick={() => onChange(preset.from, preset.to)}
        >
          {preset.label}
        </FilterChip>
      ))}
    </ChipGroup>
  );
}

/** "From to To" box. Light blue while used, red when the range is the wrong way round. */
export function DateRangeField({
  from,
  to,
  onChange,
  className,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  className?: string;
}) {
  const invalid = Boolean(from && to && from > to);
  return (
    <div
      className={cn(
        'flex h-11 items-center gap-1 rounded-lg border border-input bg-card px-2 shadow-xs',
        (from || to) && 'border-primary/50 bg-primary/5',
        invalid && 'border-destructive/60 bg-destructive/5',
        className,
      )}
    >
      <CalendarRange aria-hidden="true" className="ml-1 size-4 shrink-0 text-muted-foreground" />
      <input
        type="date"
        aria-label="From date"
        value={from}
        onChange={(event) => onChange(event.target.value, to)}
        className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none lg:w-32 lg:flex-none"
      />
      <span className="text-xs text-muted-foreground">to</span>
      <input
        type="date"
        aria-label="To date"
        value={to}
        onChange={(event) => onChange(from, event.target.value)}
        className="min-w-0 flex-1 bg-transparent px-1 text-sm outline-none lg:w-32 lg:flex-none"
      />
    </div>
  );
}

/**
 * Search box with its own X. It types freely and reports every change; the
 * page debounces the value it sends to the backend.
 */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  label: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  // Typing stays immediate; a value changed from outside (Clear all, Back) shows here.
  useEffect(() => {
    if (input.current && input.current.value !== value) input.current.value = value;
  }, [value]);

  return (
    <div className={cn('relative', className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        ref={input}
        type="search"
        aria-label={label}
        placeholder={placeholder}
        defaultValue={value}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-lg bg-muted/40 pl-10 pr-10 focus-visible:bg-card [&::-webkit-search-cancel-button]:hidden"
      />
      {value.trim() && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            if (input.current) input.current.value = '';
            onChange('');
          }}
          className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/** Shown only while a filter is on, with how many are on. */
export function ClearFiltersButton({ count, onClear }: { count: number; onClear: () => void }) {
  if (count === 0) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClear}
      className="self-start text-muted-foreground hover:text-destructive lg:self-auto"
    >
      <X className="size-3.5" />
      Clear all
      <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums">{count}</span>
    </Button>
  );
}

export function InvalidRangeNote({ from, to }: { from: string; to: string }) {
  if (!(from && to && from > to)) return null;
  return (
    <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
      Choose an end date on or after the start date.
    </p>
  );
}
