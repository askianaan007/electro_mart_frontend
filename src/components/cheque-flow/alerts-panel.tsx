'use client';

import { useState } from 'react';
import { AlertOctagon, BellRing, CalendarClock, ChevronRight, Clock } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { SIDE_META, dueLabel, formatDay } from '@/lib/cheque-flow';
import { cn, formatCurrency } from '@/lib/utils';
import type { ChequeFlowAlertGroup, ChequeFlowAlerts, ChequeFlowEntry } from '@/lib/api/types';

type AlertKind = 'overdue' | 'dueToday' | 'dueSoon';

const KIND: Record<AlertKind, { title: string; icon: typeof Clock; pill: string; iconTone: string; note: string }> = {
  overdue: {
    title: 'Overdue',
    icon: AlertOctagon,
    pill: 'border-destructive/40 bg-destructive/[0.07] text-destructive hover:bg-destructive/[0.12]',
    iconTone: 'bg-destructive/15 text-destructive',
    note: 'Past the cheque date, still pending',
  },
  dueToday: {
    title: 'Due today',
    icon: Clock,
    pill: 'border-warning/45 bg-warning/[0.12] text-warning-foreground hover:bg-warning/[0.18] dark:text-warning',
    iconTone: 'bg-warning/20 text-warning-foreground dark:text-warning',
    note: 'Cheques dated today',
  },
  dueSoon: {
    title: 'Due this week',
    icon: CalendarClock,
    pill: 'border-warning/30 bg-warning/[0.06] text-warning-foreground hover:bg-warning/[0.12] dark:text-warning',
    iconTone: 'bg-warning/15 text-warning-foreground dark:text-warning',
    note: 'Cheques dated in the next 7 days',
  },
};
const ORDER: AlertKind[] = ['overdue', 'dueToday', 'dueSoon'];

/** Money in and out of one alert group, only the sides that have any. */
function inOut(group: ChequeFlowAlertGroup) {
  return [
    group.receivable > 0 && `In ${formatCurrency(group.receivable)}`,
    group.payable > 0 && `Out ${formatCurrency(group.payable)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Pending cheques that need attention, from every month, so an overdue
 * cheque stays visible whichever month is selected. A slim alert bar with one
 * pill per group; a pill opens the cheques in a dialog. Nothing here is ever
 * marked cleared automatically.
 */
export function AlertsPanel({
  alerts,
  month,
  onOpen,
}: {
  alerts: ChequeFlowAlerts | undefined;
  month: string | null;
  onOpen: (entry: ChequeFlowEntry) => void;
}) {
  const [openKind, setOpenKind] = useState<AlertKind | null>(null);
  if (!alerts) return null;
  const kinds = ORDER.filter((kind) => alerts[kind].entries.length > 0);
  if (kinds.length === 0) return null;
  const earlier = month ? alerts.overdue.entries.filter((e) => e.chequeDate.slice(0, 7) !== month).length : 0;
  const open = openKind ? alerts[openKind] : null;
  const meta = openKind ? KIND[openKind] : null;

  return (
    <>
      <section
        aria-label="Cheque alerts"
        className="flex flex-col gap-2.5 rounded-xl border border-border bg-card px-3 py-2.5 shadow-xs sm:flex-row sm:items-center"
      >
        <p className="flex shrink-0 items-center gap-2 px-1 text-sm font-semibold">
          <BellRing aria-hidden="true" className="size-4 text-warning" />
          Needs attention
        </p>
        <div className="flex flex-wrap gap-2">
          {kinds.map((kind) => {
            const { title, icon: Icon, pill } = KIND[kind];
            const group = alerts[kind];
            return (
              <button
                key={kind}
                type="button"
                onClick={() => setOpenKind(kind)}
                className={cn(
                  'inline-flex min-h-10 items-center gap-2 rounded-full border py-1.5 pl-2.5 pr-2 text-sm font-medium transition-colors',
                  pill,
                )}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span>{title}</span>
                <span className="grid min-w-5 place-items-center rounded-full bg-card px-1.5 text-xs font-semibold tabular-nums shadow-xs">
                  {group.entries.length}
                </span>
                <ChevronRight aria-hidden="true" className="size-4 shrink-0 opacity-60" />
              </button>
            );
          })}
        </div>
      </section>

      <Dialog open={!!openKind} onOpenChange={(next) => !next && setOpenKind(null)}>
        <DialogContent title={meta?.title ?? 'Cheques'} className="flex max-h-[85vh] flex-col sm:max-w-lg">
          {open && meta && openKind && (
            <>
              <DialogHeader className="shrink-0">
                <div className="flex items-center gap-2.5">
                  <span className={cn('grid size-9 shrink-0 place-items-center rounded-lg', meta.iconTone)}>
                    <meta.icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <DialogTitle>
                      {meta.title} · {open.entries.length} cheque{open.entries.length === 1 ? '' : 's'}
                    </DialogTitle>
                    <DialogDescription>
                      {openKind === 'overdue' && earlier ? `${earlier} from other months` : meta.note}
                    </DialogDescription>
                  </div>
                </div>
                {inOut(open) && <p className="pt-1 text-sm font-medium tabular-nums">{inOut(open)}</p>}
              </DialogHeader>
              <ul className="-mx-1 min-h-0 flex-1 divide-y divide-border overflow-y-auto px-1">
                {open.entries.map((e) => (
                  <li key={e.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenKind(null);
                        onOpen(e);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-2.5 text-left hover:bg-muted"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium">{e.partyName}</span>
                        <span className="block text-xs text-muted-foreground">
                          {e.source === 'MANUAL' ? SIDE_META[e.direction].short : (e.kindLabel ?? e.sourceLabel)} ·{' '}
                          {formatDay(e.chequeDate)} · {e.chequeNumber ? `Cheque No ${e.chequeNumber}` : 'No number'}
                        </span>
                        {dueLabel(e) && (
                          <span
                            className={cn(
                              'block text-xs font-medium',
                              e.dueState === 'overdue'
                                ? 'text-destructive'
                                : 'text-warning-foreground dark:text-warning',
                            )}
                          >
                            {dueLabel(e)}
                          </span>
                        )}
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={cn(
                            'font-semibold tabular-nums',
                            e.direction === 'RECEIVABLE' ? 'text-success' : 'text-warning-foreground dark:text-warning',
                          )}
                        >
                          {formatCurrency(e.amount)}
                        </span>
                        <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="shrink-0 text-xs text-muted-foreground">Tap a cheque to update it</p>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
