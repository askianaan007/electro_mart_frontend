'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Plus, Tag, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useCreateExpenseCategory, useDeleteExpenseCategory, useExpenseCategories } from '@/hooks/use-expenses';
import { getErrorMessage } from '@/lib/api/error';
import { cn, formatCurrency } from '@/lib/utils';
import type { ExpenseCategory } from '@/lib/api/types';

/** Offered (dashed) until a few types are saved; one tap saves them. */
export const SUGGESTED_TYPES = [
  'Transport',
  'Fuel',
  'Salary',
  'Shop rent',
  'Electricity',
  'Refreshment',
  'Delivery',
  'Bank charges',
];

const key = (v: string) => v.trim().toLowerCase();

/** The saved type an expense description belongs to (description contains it), longest name first. */
export function typeOf(description: string, types: ExpenseCategory[]) {
  const d = key(description);
  return [...types].sort((a, b) => b.name.length - a.name.length).find((t) => d.includes(key(t.name)));
}

/** New chip box: type a name, Enter or Save. */
function NewTypeInput({ onSaved, onCancel }: { onSaved: (name: string) => void; onCancel: () => void }) {
  const [name, setName] = useState('');
  const create = useCreateExpenseCategory();
  function save() {
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    create.mutate(clean, {
      onSuccess: (saved) => {
        toast.success(`${saved.name} saved as an expense type`);
        onSaved(saved.name);
      },
      onError: (e) => toast.error(getErrorMessage(e)),
    });
  }
  return (
    <div className="flex w-full items-center gap-1.5 sm:w-auto">
      <Input
        autoFocus
        value={name}
        maxLength={40}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            save();
          }
          if (e.key === 'Escape') onCancel();
        }}
        placeholder="New type, such as Fuel"
        className="h-8 min-w-0 flex-1 text-sm sm:w-48"
        aria-label="New expense type"
      />
      <Button type="button" size="sm" className="h-8" loading={create.isPending} disabled={!name.trim()} onClick={save}>
        <Check />
        Save
      </Button>
      <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Cancel" onClick={onCancel}>
        <X />
      </Button>
    </div>
  );
}

/**
 * Chips for "What was it for": saved types first, then a New type chip. A
 * tap puts the type at the start of the description, so details can follow
 * (Fuel Murugesh December); the list page filters by the same types.
 */
export function ExpenseTypePicker({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  const { data: types = [] } = useExpenseCategories();
  const create = useCreateExpenseCategory();
  const [adding, setAdding] = useState(false);
  const current = typeOf(value, types);
  const saved = new Set(types.map((t) => key(t.name)));
  const suggestions =
    types.length < 4 ? SUGGESTED_TYPES.filter((s) => !saved.has(key(s))).slice(0, 6 - types.length) : [];

  function pick(name: string) {
    const rest = current ? value.replace(new RegExp(escapeRegExp(current.name), 'i'), '').trim() : value.trim();
    // A description that is just another type's name gets replaced, not added to.
    const details = types.some((t) => key(t.name) === key(rest)) ? '' : rest;
    onChange(details ? `${name} ${details}` : name);
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {types.map((t) => {
        const on = current?.id === t.id;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              on ? onChange(value.replace(new RegExp(escapeRegExp(t.name), 'i'), '').trim()) : pick(t.name)
            }
            aria-pressed={on}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              on
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-card text-muted-foreground hover:text-foreground',
            )}
          >
            {t.name}
            {!!t.count && (
              <span className={cn('tabular-nums', on ? 'text-primary-foreground/70' : 'text-muted-foreground/70')}>
                {t.count}
              </span>
            )}
          </button>
        );
      })}
      {suggestions.map((s) => (
        <button
          key={s}
          type="button"
          disabled={create.isPending}
          title="Save as a type and use it"
          onClick={() =>
            create.mutate(s, {
              onSuccess: (savedType) => pick(savedType.name),
              onError: (e) => toast.error(getErrorMessage(e)),
            })
          }
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
        >
          <Plus className="size-3" />
          {s}
        </button>
      ))}
      {adding ? (
        <NewTypeInput
          onSaved={(name) => {
            setAdding(false);
            pick(name);
          }}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/5 px-3 py-1 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
        >
          <Tag className="size-3" />
          New type
        </button>
      )}
    </div>
  );
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Lists the saved types with how many expenses match; add or remove them. Removing never touches expenses. */
export function ExpenseTypesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: types = [], isLoading } = useExpenseCategories();
  const remove = useDeleteExpenseCategory();
  const create = useCreateExpenseCategory();
  const [adding, setAdding] = useState(false);
  const saved = new Set(types.map((t) => key(t.name)));
  const suggestions = SUGGESTED_TYPES.filter((s) => !saved.has(key(s)));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Expense types" className="max-w-md" mobileFullScreen>
        <DialogHeader>
          <DialogTitle>Expense types</DialogTitle>
          <DialogDescription>
            Quick picks when adding an expense, and filters on this page. An expense counts under a type when what it
            was for contains the type
          </DialogDescription>
        </DialogHeader>

        {adding ? (
          <NewTypeInput onSaved={() => setAdding(false)} onCancel={() => setAdding(false)} />
        ) : (
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => setAdding(true)}>
            <Plus />
            New type
          </Button>
        )}

        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : types.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-3 text-sm text-muted-foreground">
            No types yet. Add one, or tap a suggestion below
          </p>
        ) : (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto rounded-xl border border-border">
            {types.map((t) => (
              <li key={t.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{t.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {t.count
                      ? `${t.count} ${t.count === 1 ? 'expense' : 'expenses'}, ${formatCurrency(t.amount ?? 0)}`
                      : 'Not used yet'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0 text-muted-foreground hover:text-destructive"
                  aria-label={`Remove ${t.name}`}
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(t.id, {
                      onSuccess: () => toast.success(`${t.name} removed, its expenses are unchanged`),
                      onError: (e) => toast.error(getErrorMessage(e)),
                    })
                  }
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}

        {suggestions.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Suggestions</p>
            <div className="flex flex-wrap gap-1.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={create.isPending}
                  onClick={() => create.mutate(s, { onError: (e) => toast.error(getErrorMessage(e)) })}
                  className="inline-flex items-center gap-1 rounded-full border border-dashed border-border px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary"
                >
                  <Plus className="size-3" />
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
