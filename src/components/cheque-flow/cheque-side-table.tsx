'use client';

import Link from 'next/link';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Link2,
  MoreVertical,
  Pencil,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SIDE_META, STATUS_META, dueLabel, formatDay, sideTotals } from '@/lib/cheque-flow';
import { ChequeViewButton, chequeFlowCheque, chequeFlowDetails } from '@/components/cheque/cheque-view';
import { cn, formatCurrency } from '@/lib/utils';
import type { ChequeFlowDirection, ChequeFlowEntry, ChequeFlowStatus } from '@/lib/api/types';

export interface ChequeRowActions {
  onEdit: (entry: ChequeFlowEntry) => void;
  onDelete: (entry: ChequeFlowEntry) => void;
  /** CLEARED opens the date prompt; the others apply at once. */
  onStatus: (entry: ChequeFlowEntry, status: ChequeFlowStatus) => void;
  /** Id of a row whose change is saving. */
  busyId?: string | null;
}

const STATUS_STYLE: Record<ChequeFlowStatus, { pill: string; dot: string; edge: string }> = {
  PENDING: {
    pill: 'bg-warning/12 text-warning-foreground ring-warning/30 dark:text-warning',
    dot: 'bg-warning',
    edge: 'before:bg-warning',
  },
  CLEARED: { pill: 'bg-success/10 text-success ring-success/25', dot: 'bg-success', edge: 'before:bg-success' },
  BOUNCED: {
    pill: 'bg-destructive/10 text-destructive ring-destructive/25',
    dot: 'bg-destructive',
    edge: 'before:bg-destructive',
  },
  CANCELLED: {
    pill: 'bg-muted text-muted-foreground ring-border',
    dot: 'bg-muted-foreground',
    edge: 'before:bg-muted-foreground/50',
  },
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A small calendar tile: the cheque date at a glance. */
function DateTile({ date, tone }: { date: string; tone: string }) {
  const [y, m, d] = date.split('-');
  return (
    <div
      className={cn(
        'flex w-12 shrink-0 flex-col items-center self-start overflow-hidden rounded-lg border bg-card text-center shadow-xs',
        tone,
      )}
      aria-hidden="true"
    >
      <span className="w-full py-0.5 text-[10px] font-semibold uppercase tracking-wide">{MONTHS[Number(m) - 1]}</span>
      <span className="text-lg font-bold leading-none text-foreground tabular-nums">{Number(d)}</span>
      <span className="pb-1 pt-0.5 text-[10px] text-muted-foreground tabular-nums">{y}</span>
    </div>
  );
}

function StatusPill({ entry }: { entry: ChequeFlowEntry }) {
  const style = STATUS_STYLE[entry.status];
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset',
        style.pill,
      )}
    >
      <span className={cn('size-1.5 rounded-full', style.dot)} />
      {STATUS_META[entry.status].label}
    </span>
  );
}

function DueBadge({ entry }: { entry: ChequeFlowEntry }) {
  const label = dueLabel(entry);
  if (!label) return null;
  const overdue = entry.dueState === 'overdue';
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium',
        overdue ? 'bg-destructive/10 text-destructive' : 'bg-warning/12 text-warning-foreground dark:text-warning',
      )}
    >
      <Clock className="size-3" /> {label}
    </span>
  );
}

/** Bounced and cancelled cheques left out of the totals; only the parts that are there. */
function notCountedLine(totals: { bounced: number; cancelled: number }) {
  const parts = [
    totals.bounced > 0 && `${formatCurrency(totals.bounced)} bounced`,
    totals.cancelled > 0 && `${formatCurrency(totals.cancelled)} cancelled`,
  ].filter(Boolean);
  return `Not counted: ${parts.join(', ')}`;
}

const STATUS_ACTION: Record<ChequeFlowStatus, { label: string; icon: typeof Clock }> = {
  CLEARED: { label: 'Mark cleared', icon: CheckCircle2 },
  PENDING: { label: 'Back to pending', icon: Clock },
  BOUNCED: { label: 'Mark bounced', icon: XCircle },
  CANCELLED: { label: 'Mark cancelled', icon: Ban },
};
const ACTION_ORDER: ChequeFlowStatus[] = ['CLEARED', 'PENDING', 'BOUNCED', 'CANCELLED'];

function RowMenu({ entry, actions }: { entry: ChequeFlowEntry; actions: ChequeRowActions }) {
  const busy = actions.busyId === entry.id;
  const linked = entry.source !== 'MANUAL';
  // Linked cheques follow their own page's rules (the server says which moves are allowed now).
  const statuses = ACTION_ORDER.filter((s) => entry.allowedStatuses.includes(s));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 rounded-full"
          aria-label="Cheque actions"
          loading={busy}
          disabled={busy}
        >
          {!busy && <MoreVertical />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {statuses.map((status) => {
          const { label, icon: Icon } = STATUS_ACTION[status];
          return (
            <DropdownMenuItem key={status} onSelect={() => actions.onStatus(entry, status)}>
              <Icon /> {label}
            </DropdownMenuItem>
          );
        })}
        {linked && statuses.length === 0 && (
          <DropdownMenuItem disabled className="text-xs">
            No change allowed now
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {linked ? (
          entry.link && (
            <DropdownMenuItem asChild>
              <Link href={entry.link}>
                <ExternalLink /> Open in {entry.sourceLabel}
              </Link>
            </DropdownMenuItem>
          )
        ) : (
          <>
            <DropdownMenuItem onSelect={() => actions.onEdit(entry)}>
              <Pencil /> Edit
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onSelect={() => actions.onDelete(entry)}>
              <Trash2 /> {entry.duplicateOf ? 'Remove the copy' : 'Delete'}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Where a cheque came from, and whether it is a manual copy of a linked one. */
function SourceTag({ entry }: { entry: ChequeFlowEntry }) {
  if (entry.duplicateOf) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
        <Copy className="size-3" /> Also in {entry.duplicateOf.label}, not counted
      </span>
    );
  }
  if (entry.source === 'MANUAL') return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-primary/8 px-2 py-0.5 text-[11px] font-medium text-primary">
      <Link2 className="size-3" /> {entry.kindLabel ?? `From ${entry.sourceLabel}`}
    </span>
  );
}

const notCounted = (e: ChequeFlowEntry) => e.status === 'BOUNCED' || e.status === 'CANCELLED' || !!e.duplicateOf;

function ChequeRow({ entry: e, actions, isIn }: { entry: ChequeFlowEntry; actions: ChequeRowActions; isIn: boolean }) {
  const canClear = e.status === 'PENDING' && e.allowedStatuses.includes('CLEARED') && !e.duplicateOf;
  const busy = actions.busyId === e.id;
  const dueTone =
    e.dueState === 'overdue'
      ? 'border-destructive/40 text-destructive'
      : e.dueState
        ? 'border-warning/45 text-warning-foreground dark:text-warning'
        : 'border-border text-muted-foreground';
  return (
    <li
      data-cheque-row
      className={cn(
        'relative flex gap-3 px-4 py-3.5 transition-colors hover:bg-muted/50',
        // A thin coloured edge on the left says the status before anything is read.
        "before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-r-full before:content-['']",
        STATUS_STYLE[e.status].edge,
        e.dueState === 'overdue' && 'bg-destructive/[0.04]',
        e.dueState === 'today' && 'bg-warning/[0.07]',
        e.duplicateOf && 'opacity-60',
      )}
    >
      <DateTile date={e.chequeDate} tone={dueTone} />

      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold leading-snug">{e.partyName}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/80">
                {e.chequeNumber ? `Cheque No ${e.chequeNumber}` : 'No number'}
              </span>
              {' · '}
              {e.bankName || 'Unknown bank'}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <p
              className={cn(
                'text-base font-bold tabular-nums leading-snug',
                notCounted(e)
                  ? 'text-muted-foreground line-through'
                  : isIn
                    ? 'text-success'
                    : 'text-warning-foreground dark:text-warning',
              )}
            >
              {formatCurrency(e.amount)}
            </p>
            <StatusPill entry={e} />
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <DueBadge entry={e} />
          {e.status === 'CLEARED' && (
            <span className="text-[11px] text-muted-foreground">
              {e.clearedDate ? `Cleared on ${formatDay(e.clearedDate)}` : 'Cleared, no date'}
            </span>
          )}
          <SourceTag entry={e} />
          {e.invoiceRef && (
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
              {e.invoiceRef}
            </span>
          )}
        </div>
        {e.remarks && <p className="mt-1 break-words text-xs italic text-muted-foreground">{e.remarks}</p>}

        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <ChequeViewButton
            cheque={chequeFlowCheque(e)}
            details={chequeFlowDetails(e)}
            title={e.chequeNumber ? `Cheque No ${e.chequeNumber}` : 'Cheque'}
          />
          {canClear && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => actions.onStatus(e, 'CLEARED')}
              className="h-7 rounded-full border-success/40 px-2.5 text-xs text-success hover:bg-success/10 hover:text-success"
            >
              <CheckCircle2 className="size-3.5" /> Mark cleared
            </Button>
          )}
          <div className="ml-auto">
            <RowMenu entry={e} actions={actions} />
          </div>
        </div>
      </div>
    </li>
  );
}

/** One side (customer or supplier) of a month, as a list of cheque cards. */
export function ChequeSideTable({
  direction,
  entries,
  actions,
  filtered,
  title,
}: {
  direction: ChequeFlowDirection;
  entries: ChequeFlowEntry[];
  actions: ChequeRowActions;
  filtered: boolean;
  /** Overrides the default heading (e.g. the month in the All-months view). */
  title?: string;
}) {
  const meta = SIDE_META[direction];
  const isIn = direction === 'RECEIVABLE';
  const totals = sideTotals(entries);
  const Icon = isIn ? ArrowDownLeft : ArrowUpRight;
  const tone = isIn ? 'text-success' : 'text-warning-foreground dark:text-warning';
  const clearedShare = totals.total > 0 ? Math.round((totals.cleared / totals.total) * 100) : 0;

  return (
    <section
      aria-label={meta.title}
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm"
    >
      <header
        className={cn(
          'space-y-3 border-b px-4 py-4',
          isIn
            ? 'border-success/20 bg-gradient-to-br from-success/[0.10] to-transparent'
            : 'border-warning/25 bg-gradient-to-br from-warning/[0.14] to-transparent',
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className={cn(
                'grid size-10 shrink-0 place-items-center rounded-xl text-white shadow-sm',
                isIn ? 'bg-success' : 'bg-warning',
              )}
            >
              <Icon className="size-5" />
            </span>
            <div className="min-w-0">
              <h3 className="truncate text-base font-semibold">{title ?? meta.title}</h3>
              <p className="text-xs text-muted-foreground">
                {entries.length} cheque{entries.length === 1 ? '' : 's'}
                {totals.pendingCount > 0 && ` · ${totals.pendingCount} ${meta.verb}`}
              </p>
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Total</p>
            <p className={cn('text-lg font-bold tabular-nums leading-tight', tone)}>{formatCurrency(totals.total)}</p>
          </div>
        </div>

        {totals.total > 0 && (
          <div className="space-y-1.5">
            <div
              className="flex h-2 overflow-hidden rounded-full bg-warning/25"
              role="img"
              aria-label={`${clearedShare} percent cleared`}
            >
              <div className="h-full rounded-full bg-success" style={{ width: `${clearedShare}%` }} />
            </div>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs">
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-success" />
                <span className="text-muted-foreground">Cleared</span>
                <span className="font-semibold tabular-nums">{formatCurrency(totals.cleared)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-warning" />
                <span className="text-muted-foreground">Pending</span>
                <span className="font-semibold tabular-nums">{formatCurrency(totals.pending)}</span>
              </span>
            </div>
          </div>
        )}
        {(totals.bounced > 0 || totals.cancelled > 0) && (
          <p className="text-[11px] text-muted-foreground">{notCountedLine(totals)}</p>
        )}
      </header>

      {entries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-4 py-12 text-center">
          <span
            className={cn('grid size-11 place-items-center rounded-full', isIn ? 'bg-success/10' : 'bg-warning/12')}
          >
            <Icon className={cn('size-5', tone)} />
          </span>
          <p className="text-sm font-medium">
            {filtered ? 'No matching cheques' : `No ${meta.short.toLowerCase()} cheques yet`}
          </p>
          <p className="text-xs text-muted-foreground">
            {filtered ? 'Try other filters' : 'They show here when one is recorded'}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {entries.map((e) => (
            <ChequeRow key={e.id} entry={e} actions={actions} isIn={isIn} />
          ))}
        </ul>
      )}
      {filtered && entries.length > 0 && (
        <p className="border-t bg-warning/[0.06] px-4 py-1.5 text-[11px] font-medium text-warning-foreground dark:text-warning">
          Matching cheques only
        </p>
      )}
    </section>
  );
}
