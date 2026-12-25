'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Check, ChevronsUpDown, Plus, Tag, Trash2 } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useCreatePaymentCategory, useDeletePaymentCategory, usePaymentCategories } from '@/hooks/use-credits';
import { getErrorMessage } from '@/lib/api/error';
import { cn } from '@/lib/utils';

/** Offered until saved; one tap saves and picks. */
export const SUGGESTED_PAYMENT_CATEGORIES = ['Bill payment', 'Transport charge', 'Advance', 'Loading and unloading'];

const key = (v: string) => v.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * "What was it for" dropdown for supplier payments: pick a saved category,
 * type to find one, or add a new one from the same box. Unused categories
 * can be removed from the list; one in use is kept by the server.
 */
export function PaymentCategoryPicker({
  value,
  onChange,
  className,
  id,
}: {
  value: string | null;
  onChange: (categoryId: string | null, name: string | null) => void;
  className?: string;
  id?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const { data: categories = [], isLoading } = usePaymentCategories();
  const create = useCreatePaymentCategory();
  const remove = useDeletePaymentCategory();

  const selected = categories.find((c) => c.id === value) ?? null;
  const q = key(query);
  const shown = q ? categories.filter((c) => key(c.name).includes(q)) : categories;
  const exact = categories.some((c) => key(c.name) === q);
  const saved = new Set(categories.map((c) => key(c.name)));
  const suggestions = SUGGESTED_PAYMENT_CATEGORIES.filter((s) => !saved.has(key(s)) && (!q || key(s).includes(q)));

  function pick(categoryId: string | null, name: string | null) {
    onChange(categoryId, name);
    setOpen(false);
    setQuery('');
  }

  function add(name: string) {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    create.mutate(clean, {
      onSuccess: (category) => {
        toast.success(`${category.name} added`);
        pick(category.id, category.name);
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          className={cn(
            'flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-card px-3 text-left text-sm shadow-xs transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            className,
          )}
        >
          <span className={cn('inline-flex min-w-0 items-center gap-2', !selected && 'text-muted-foreground')}>
            <Tag className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate">{selected ? selected.name : 'Pick what it was for'}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={16}
        className="w-[var(--radix-popover-trigger-width)] min-w-64 max-w-[calc(100vw-2rem)] p-0"
      >
        <div className="border-b border-border p-2">
          <input
            autoFocus
            value={query}
            maxLength={40}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              const match = categories.find((c) => key(c.name) === q);
              if (match) pick(match.id, match.name);
              else if (q) add(query);
            }}
            placeholder="Find or add a category"
            aria-label="Find or add a category"
            className="h-9 w-full rounded-md bg-muted/60 px-2.5 text-sm outline-none placeholder:text-muted-foreground focus:bg-muted"
          />
        </div>
        <ul className="max-h-64 overflow-y-auto p-1" role="listbox">
          {!q && (
            <Option active={!value} onSelect={() => pick(null, null)}>
              <span className="text-muted-foreground">No category</span>
            </Option>
          )}
          {isLoading && <li className="px-2.5 py-2 text-sm text-muted-foreground">Loading…</li>}
          {shown.map((category) => (
            <Option key={category.id} active={category.id === value} onSelect={() => pick(category.id, category.name)}>
              <span className="min-w-0 flex-1 truncate">{category.name}</span>
              {!!category.count && (
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{category.count}</span>
              )}
              {!category.count && category.id !== value && (
                <button
                  type="button"
                  aria-label={`Remove ${category.name}`}
                  title="Remove, not used yet"
                  disabled={remove.isPending}
                  onClick={(e) => {
                    e.stopPropagation();
                    remove.mutate(category.id, {
                      onSuccess: () => toast.success(`${category.name} removed`),
                      onError: (err) => toast.error(getErrorMessage(err)),
                    });
                  }}
                  className="grid size-6 shrink-0 place-items-center rounded text-muted-foreground/60 hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </Option>
          ))}
          {suggestions.map((name) => (
            <Option key={name} onSelect={() => add(name)} disabled={create.isPending}>
              <Plus className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-muted-foreground">{name}</span>
              <span className="shrink-0 text-[11px] text-muted-foreground">Suggested</span>
            </Option>
          ))}
          {q && !exact && !suggestions.some((s) => key(s) === q) && (
            <Option onSelect={() => add(query)} disabled={create.isPending}>
              <Plus className="size-3.5 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate font-medium text-primary">Add &quot;{query.trim()}&quot;</span>
            </Option>
          )}
          {!isLoading && q && shown.length === 0 && exact && (
            <li className="px-2.5 py-2 text-sm text-muted-foreground">No matching category</li>
          )}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function Option({
  active,
  disabled,
  onSelect,
  children,
}: {
  active?: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <li role="option" aria-selected={!!active}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        onClick={() => !disabled && onSelect()}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onSelect();
          }
        }}
        className={cn(
          'flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm outline-none transition-colors hover:bg-muted focus-visible:bg-muted',
          active && 'bg-primary/5 font-medium',
          disabled && 'pointer-events-none opacity-60',
        )}
      >
        <Check className={cn('size-3.5 shrink-0 text-primary', !active && 'invisible')} />
        {children}
      </div>
    </li>
  );
}
