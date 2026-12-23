'use client';

import { useState } from 'react';
import { Building2, Check, Plus, Search, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAllRepresentatives } from '@/hooks/use-representatives';
import { cn } from '@/lib/utils';

/** First letters of a name, for the small round badge. */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

/** Shown in place of a representative: a customer with none is Electro Mart's own. */
export const ELECTRO_MART = 'Electro Mart';

/** The round Electro Mart badge, used wherever a representative's initials would go. */
export function ElectroMartBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-background',
        className,
      )}
    >
      <Building2 className="size-3.5" />
    </span>
  );
}

/**
 * Picks who looks after a customer. Electro Mart is the default: with no
 * representative chosen, the customer is Electro Mart's own. Choosing a
 * representative replaces Electro Mart; removing every representative brings
 * it back. Electro Mart is not stored as a representative.
 * A customer can have several representatives: the chosen ones show as chips,
 * and the button opens a list to tick more. Only active representatives can be added; one already
 * chosen stays listed even if they were made inactive later.
 */
export function RepresentativePicker({
  value,
  onChange,
  invalid,
}: {
  value: string[];
  onChange: (ids: string[]) => void;
  invalid?: boolean;
}) {
  const { data, isLoading } = useAllRepresentatives();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const reps = data?.data ?? [];
  const chosen = value
    .map((id) => reps.find((rep) => rep.id === id) ?? { id, name: 'Representative', phone: '', status: 'ACTIVE' })
    .sort((a, b) => a.name.localeCompare(b.name));
  const needle = query.trim().toLowerCase();
  const choices = reps
    .filter((rep) => rep.status === 'ACTIVE' || value.includes(rep.id))
    .filter((rep) => !needle || rep.name.toLowerCase().includes(needle) || rep.phone.includes(needle))
    .sort((a, b) => a.name.localeCompare(b.name));

  function toggle(id: string) {
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);
  }

  const showElectroMart = !needle || ELECTRO_MART.toLowerCase().includes(needle);

  return (
    <div
      className={cn(
        'flex min-h-11 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card p-1.5 shadow-xs',
        'border-primary/50 bg-primary/5',
        invalid && 'border-destructive/60',
      )}
    >
      {value.length === 0 && (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-card py-0.5 pl-0.5 pr-2.5 text-xs font-medium shadow-xs">
          <ElectroMartBadge />
          {ELECTRO_MART}
          <span className="font-normal text-muted-foreground">Default</span>
        </span>
      )}
      {chosen.map((rep) => (
        <span
          key={rep.id}
          className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-card py-0.5 pl-0.5 pr-1 text-xs font-medium shadow-xs"
        >
          <span className="flex size-6 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
            {initials(rep.name)}
          </span>
          {rep.name}
          <button
            type="button"
            aria-label={`Remove ${rep.name}`}
            onClick={() => toggle(rep.id)}
            className="flex size-5 items-center justify-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}

      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery('');
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-primary hover:bg-primary/10"
          >
            <Plus className="size-3.5" />
            {value.length ? 'Add another' : 'Change'}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-0">
          <div className="relative border-b border-border">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search representatives"
              aria-label="Search representatives"
              className="h-10 w-full bg-transparent pl-9 pr-3 text-sm outline-none"
            />
          </div>
          <ul className="max-h-64 overflow-y-auto p-1">
            {showElectroMart && (
              <li className="border-b border-border pb-1 mb-1">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={value.length === 0}
                  onClick={() => {
                    onChange([]);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted',
                    value.length === 0 && 'bg-primary/5',
                  )}
                >
                  <ElectroMartBadge className="size-5" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{ELECTRO_MART}</span>
                    <span className="block text-xs text-muted-foreground">No representative</span>
                  </span>
                  {value.length === 0 && <Check className="size-4 text-primary" />}
                </button>
              </li>
            )}
            {isLoading ? (
              <li className="px-3 py-2 text-sm text-muted-foreground">Loading</li>
            ) : choices.length === 0 && !showElectroMart ? (
              <li className="px-3 py-2 text-sm text-muted-foreground">
                {reps.length ? 'No matching representative' : 'No representatives yet'}
              </li>
            ) : (
              choices.map((rep) => {
                const picked = value.includes(rep.id);
                return (
                  <li key={rep.id}>
                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={picked}
                      onClick={() => toggle(rep.id)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted',
                        picked && 'bg-primary/5',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-4 shrink-0 items-center justify-center rounded border',
                          picked ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                        )}
                      >
                        {picked && <Check className="size-3" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{rep.name}</span>
                        <span className="block text-xs text-muted-foreground">
                          {rep.status === 'ACTIVE' ? rep.phone : 'Inactive'}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </PopoverContent>
      </Popover>
    </div>
  );
}
