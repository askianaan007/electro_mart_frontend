'use client';

import Link from 'next/link';
import { ArrowUpRight, Barcode, Check, Clock, Copy, History, Mail, SearchX, UserRound } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { QueryErrorState } from '@/components/query-error-state';
import { useActivityLogEntry } from '@/hooks/use-activity-log';
import { actionLabel, actionTone, moduleOf, TARGET_KIND_LABEL, TONE_STYLE } from '@/lib/activity-actions';
import type { ActivityLog, ActivitySerialChange, ActivityTarget } from '@/lib/api/types';
import { cn, formatCurrency } from '@/lib/utils';

const UUID = /"?([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})"?/gi;
const ZONE = 'Asia/Colombo';

export function formatWhen(iso: string, withDate = true) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONE,
    ...(withDate && { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }),
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

/** Module icon in its colour chip. */
export function ActionIcon({ action, className }: { action: string; className?: string }) {
  const area = moduleOf(action);
  const Icon = area.icon;
  return (
    <span className={cn('grid size-9 shrink-0 place-items-center rounded-xl', area.chip, className)}>
      <Icon className="size-4" />
    </span>
  );
}

/** "Order ORD-2026-00105" chip; a link when the record has a page. */
export function TargetChip({ target, className }: { target: ActivityTarget; className?: string }) {
  const body = (
    <>
      <span className="text-muted-foreground">{TARGET_KIND_LABEL[target.kind]}</span>
      <span className="truncate font-medium text-foreground">{target.label}</span>
    </>
  );
  const style = cn(
    'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md border border-border bg-muted/40 px-1.5 py-0.5 text-xs',
    className,
  );
  return target.href ? (
    <Link
      href={target.href}
      onClick={(e) => e.stopPropagation()}
      className={cn(style, 'hover:border-primary/40 hover:bg-primary/5')}
    >
      {body}
    </Link>
  ) : (
    <span className={style}>{body}</span>
  );
}

/** Plain details with any record ids swapped for the record they name. */
export function DetailsText({ text, mentions }: { text: string; mentions?: Record<string, ActivityTarget> }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(UUID)) {
    const at = match.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    const target = mentions?.[match[1].toLowerCase()];
    parts.push(
      target ? (
        <TargetChip key={at} target={target} className="mx-0.5 align-middle" />
      ) : (
        <span key={at} className="font-mono text-xs text-muted-foreground">
          {match[1].slice(0, 8)}…
        </span>
      ),
    );
    last = at + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export /** A JSON details value in a few words: its reason, and how many items it lists. */
function jsonSummary(text: string): string | null {
  if (!text.startsWith('{') && !text.startsWith('[')) return null;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const reason = !Array.isArray(value) && typeof record.reason === 'string' ? record.reason : null;
  const list = Array.isArray(value) ? value : Object.values(record).find(Array.isArray);
  return (
    [reason, list ? `${list.length} item${list.length === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ') ||
    'Details saved, open to see them'
  );
}

/** Details as plain text, for one-line previews: ids become their record name. */
export function plainDetails(text: string, mentions?: Record<string, ActivityTarget>) {
  return (
    jsonSummary(text.trim()) ??
    text.replace(UUID, (_, id: string) => {
      const target = mentions?.[id.toLowerCase()];
      return target ? target.label : `${id.slice(0, 8)}…`;
    })
  );
}

function parseJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

const keyLabel = (key: string) =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replaceAll('_', ' ')
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());

/** A saved JSON details value, as labelled facts. */
function Facts({
  value,
  mentions,
  depth = 0,
}: {
  value: unknown;
  mentions?: Record<string, ActivityTarget>;
  depth?: number;
}) {
  if (value === null || value === undefined || value === '') return <span className="text-muted-foreground">None</span>;
  if (typeof value !== 'object') return <DetailsText text={String(value)} mentions={mentions} />;
  if (Array.isArray(value)) {
    const shown = value.slice(0, 10);
    return (
      <div className="space-y-2">
        {shown.map((item, i) => (
          <div key={i} className="rounded-lg border border-border bg-muted/30 p-2.5">
            <Facts value={item} mentions={mentions} depth={depth + 1} />
          </div>
        ))}
        {value.length > shown.length && (
          <p className="text-xs text-muted-foreground">{value.length - shown.length} more not shown</p>
        )}
      </div>
    );
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(
    // An id field beside its own record says nothing new.
    ([key, v]) => !(key === 'id' && depth > 0 && typeof v === 'string' && !mentions?.[v.toLowerCase()]),
  );
  return (
    <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)]">
      {entries.map(([key, v]) => (
        <div key={key} className="contents">
          <dt className="text-xs font-medium text-muted-foreground sm:pt-0.5">{keyLabel(key)}</dt>
          <dd className="min-w-0 break-words text-sm">
            <Facts value={v} mentions={mentions} depth={depth + 1} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function EntryDetails({ log }: { log: ActivityLog }) {
  const text = log.details?.trim();
  if (!text) return <p className="text-sm text-muted-foreground">No extra notes were saved for this action.</p>;
  const json = parseJson(text);
  if (json && typeof json === 'object') return <Facts value={json} mentions={log.mentions} />;
  return (
    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      <DetailsText text={text} mentions={log.mentions} />
    </p>
  );
}

const SERIAL_CHANGE: Record<string, { label: string; dot: string }> = {
  ASSIGNED_TO_ORDER: { label: 'Added to the order', dot: 'bg-success' },
  UNASSIGNED_FROM_ORDER: { label: 'Taken off the order', dot: 'bg-destructive' },
  MARKED_SOLD: { label: 'Marked sold', dot: 'bg-success' },
  RETURNED_BY_DEALER: { label: 'Returned by the customer', dot: 'bg-warning' },
  DEALER_RETURN_REVERSED: { label: 'Customer return undone', dot: 'bg-destructive' },
  RETURNED_TO_SUPPLIER: { label: 'Sent back to the supplier', dot: 'bg-warning' },
  SUPPLIER_RETURN_REVERSED: { label: 'Supplier return undone', dot: 'bg-destructive' },
  SUPPLIER_RETURN_RELINKED: { label: 'Supplier return moved', dot: 'bg-primary' },
  MARKED_DEFECTIVE: { label: 'Marked defective', dot: 'bg-destructive' },
  MARKED_GOOD: { label: 'Marked good', dot: 'bg-success' },
  WARRANTY_SWAP_OUT: { label: 'Taken back under warranty', dot: 'bg-warning' },
  WARRANTY_SWAP_IN: { label: 'Given as the replacement', dot: 'bg-success' },
  WRITTEN_OFF: { label: 'Written off', dot: 'bg-destructive' },
  WRITE_OFF_REVERSED: { label: 'Write off undone', dot: 'bg-primary' },
  WARRANTY_UPDATED: { label: 'Warranty changed', dot: 'bg-primary' },
  SERIAL_CORRECTED: { label: 'Serial number corrected', dot: 'bg-primary' },
  RELEASED_BY_DATA_CLEAR: { label: 'Released when data was cleared', dot: 'bg-muted-foreground' },
};

const changeStyle = (change: string) =>
  SERIAL_CHANGE[change] ?? {
    label: change
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase()),
    dot: 'bg-primary',
  };

/** The serials an entry moved, grouped by what happened to them. */
function SerialChanges({ serials }: { serials: ActivitySerialChange[] }) {
  const groups = new Map<string, ActivitySerialChange[]>();
  for (const s of serials) groups.set(s.change, [...(groups.get(s.change) ?? []), s]);
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        <Barcode className="size-4 text-muted-foreground" />
        Serial numbers
        <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
          {serials.length}
        </span>
      </h3>
      <div className="divide-y divide-border rounded-xl border border-border">
        {[...groups].map(([change, list]) => {
          const style = changeStyle(change);
          return (
            <div key={change} className="space-y-2 p-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <span aria-hidden="true" className={cn('size-1.5 rounded-full', style.dot)} />
                {style.label}
              </p>
              <ul className="space-y-1.5">
                {list.map((s) => (
                  <li key={s.unitId}>
                    <Link
                      href={`/admin/units/${s.unitId}`}
                      className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 hover:border-primary/40 hover:bg-primary/5"
                    >
                      <span className="font-mono text-sm font-semibold tracking-wide">{s.serialNumber}</span>
                      {s.newlyRegistered && (
                        <span className="rounded-full bg-success/10 px-1.5 text-[11px] font-medium text-success">
                          Newly registered
                        </span>
                      )}
                      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{s.productName}</span>
                      <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function CopyId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(id).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground"
      title={id}
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
      {copied ? 'Copied' : 'Copy record id'}
    </button>
  );
}

function RecordCard({ log }: { log: ActivityLog }) {
  if (!log.targetId) return null;
  const target = log.target;
  if (!target) {
    return (
      <div className="flex items-start gap-3 rounded-xl border border-dashed border-border bg-muted/30 p-3">
        <SearchX className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">This record no longer exists</p>
          <p className="text-xs text-muted-foreground">It was deleted after this, so there is nothing to open.</p>
          <CopyId id={log.targetId} />
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-3 shadow-xs">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {TARGET_KIND_LABEL[target.kind]}
        </p>
        <p className="truncate text-base font-semibold">{target.label}</p>
        {(target.sublabel || target.amount) && (
          <p className="truncate text-sm text-muted-foreground">
            {[target.sublabel, target.amount !== null ? formatCurrency(target.amount) : null]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
      {target.href && (
        <Button asChild size="sm">
          <Link href={target.href}>
            Open
            <ArrowUpRight />
          </Link>
        </Button>
      )}
    </div>
  );
}

/**
 * Full story of one entry. `log` is the row clicked, shown at once; the
 * server then adds the record's history.
 */
export function ActivityEntryDialog({
  entryId,
  log,
  onOpenChange,
  onOpenEntry,
}: {
  entryId: string | null;
  log: ActivityLog | null;
  onOpenChange: (open: boolean) => void;
  onOpenEntry: (id: string) => void;
}) {
  const detail = useActivityLogEntry(entryId);
  const entry = detail.data ?? log;
  const tone = entry ? TONE_STYLE[actionTone(entry.action)] : null;

  return (
    <Dialog open={!!entryId} onOpenChange={onOpenChange}>
      <DialogContent title="Activity details" className="sm:max-w-2xl">
        {!entry ? (
          detail.isError ? (
            <QueryErrorState error={detail.error} onRetry={() => detail.refetch()} />
          ) : (
            <div className="space-y-3">
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="h-20" />
              <Skeleton className="h-28" />
            </div>
          )
        ) : (
          <>
            <DialogHeader className="flex-row items-start gap-3 space-y-0 text-left">
              <ActionIcon action={entry.action} className="size-11" />
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-lg leading-snug">{actionLabel(entry.action)}</DialogTitle>
                <DialogDescription className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="inline-flex items-center gap-1.5">
                    <span className={cn('size-2 rounded-full', tone?.dot)} />
                    {moduleOf(entry.action).label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px]">{entry.action}</span>
                </DialogDescription>
              </div>
            </DialogHeader>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-start gap-2.5 rounded-xl bg-muted/40 p-3">
                <Clock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">When</p>
                  <p className="text-sm font-medium">{formatWhen(entry.createdAt)}</p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl bg-muted/40 p-3">
                <UserRound className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Done by</p>
                  <p className="truncate text-sm font-medium">{entry.admin.name}</p>
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    <Mail className="size-3 shrink-0" />
                    {entry.admin.email}
                  </p>
                </div>
              </div>
            </div>

            <RecordCard log={entry} />

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">What happened</h3>
              <div className="rounded-xl border border-border p-3">
                <EntryDetails log={entry} />
              </div>
            </section>

            {detail.data?.serials && detail.data.serials.length > 0 && <SerialChanges serials={detail.data.serials} />}

            {entry.targetId && (
              <section className="space-y-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold">
                  <History className="size-4 text-muted-foreground" />
                  History of this record
                  {detail.data && detail.data.historyTotal > 0 && (
                    <span className="rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {detail.data.historyTotal}
                    </span>
                  )}
                </h3>
                {!detail.data ? (
                  detail.isError ? (
                    <p className="text-sm text-destructive">Couldn&apos;t load the history, try again</p>
                  ) : (
                    <div className="space-y-2">
                      <Skeleton className="h-12" />
                      <Skeleton className="h-12" />
                    </div>
                  )
                ) : (
                  <ol className="relative space-y-1 before:absolute before:bottom-3 before:left-[0.6875rem] before:top-3 before:w-px before:bg-border">
                    {detail.data.history.map((item) => {
                      const current = item.id === entry.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            disabled={current}
                            onClick={() => onOpenEntry(item.id)}
                            className={cn(
                              'relative flex w-full items-start gap-3 rounded-lg py-2 pl-0 pr-2 text-left transition-colors',
                              current ? 'bg-primary/5' : 'hover:bg-muted/60',
                            )}
                          >
                            <span
                              className={cn(
                                'relative z-10 mt-1 grid size-[1.375rem] shrink-0 place-items-center rounded-full border-2 border-card',
                                TONE_STYLE[actionTone(item.action)].dot,
                              )}
                            />
                            <span className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                                <span className="text-sm font-medium">
                                  {actionLabel(item.action)}
                                  {current && (
                                    <span className="ml-1.5 text-xs font-normal text-primary">This entry</span>
                                  )}
                                </span>
                                <span className="text-xs tabular-nums text-muted-foreground">
                                  {formatWhen(item.createdAt)}
                                </span>
                              </span>
                              {item.details && (
                                <span className="line-clamp-1 text-xs text-muted-foreground">
                                  {plainDetails(item.details, item.mentions ?? entry.mentions)}
                                </span>
                              )}
                              <span className="text-[11px] text-muted-foreground">by {item.admin.name}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
                {detail.data && detail.data.historyTotal > detail.data.history.length && (
                  <p className="text-xs text-muted-foreground">
                    Showing the latest {detail.data.history.length} of {detail.data.historyTotal}
                  </p>
                )}
              </section>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
