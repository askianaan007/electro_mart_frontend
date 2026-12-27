'use client';

import { Suspense, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  CalendarClock,
  CalendarDays,
  ClipboardList,
  Layers,
  Search,
  Trash2,
  UserRound,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { PageHeader } from '@/components/page-header';
import { CountTiles } from '@/components/count-tiles';
import {
  ChoiceChips,
  ClearFiltersButton,
  DateChips,
  DateRangeField,
  getDatePresets,
  InvalidRangeNote,
  SearchField,
} from '@/components/filters/list-filters';
import {
  ActionIcon,
  ActivityEntryDialog,
  DetailsText,
  formatWhen,
  jsonSummary,
  TargetChip,
} from '@/components/admin/activity-entry-dialog';
import {
  useActivityLog,
  useActivityLogActions,
  useActivityLogAdmins,
  useActivityLogSummary,
  useClearActivityLog,
} from '@/hooks/use-activity-log';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { getErrorMessage } from '@/lib/api/error';
import {
  ACTIVITY_MODULES,
  actionLabel,
  actionTone,
  moduleOf,
  REMOVAL_WORDS,
  TARGET_KIND_LABEL,
  TONE_STYLE,
  type ActivityModuleKey,
} from '@/lib/activity-actions';
import type { ActivityLog } from '@/lib/api/types';
import { businessToday, cn, formatCurrency } from '@/lib/utils';

const PAGE_SIZE = 25;
type ModuleFilter = ActivityModuleKey | 'removals';

export default function ActivityLogPage() {
  return (
    <Suspense fallback={<Skeleton className="h-40 rounded-xl" />}>
      <ActivityLogContent />
    </Suspense>
  );
}

const businessDay = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);

function dayHeading(day: string, today: string) {
  const yesterday = new Date(`${today}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (day === today) return 'Today';
  if (day === yesterday.toISOString().slice(0, 10)) return 'Yesterday';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** One line about the entry for the list. */
function RowSummary({ log }: { log: ActivityLog }) {
  const text = log.details?.trim();
  if (!text) return null;
  const summary = jsonSummary(text);
  if (summary) return <>{summary}</>;
  return <DetailsText text={text} mentions={log.mentions} />;
}

function ActivityLogContent() {
  // Filters live in the URL, so Back from an opened record keeps them.
  const params = useSearchParams();
  const search = params.get('q') ?? '';
  const moduleParam = params.get('module') ?? '';
  const area: ModuleFilter | 'all' =
    moduleParam === 'removals' || ACTIVITY_MODULES.some((m) => m.key === moduleParam)
      ? (moduleParam as ModuleFilter)
      : 'all';
  const action = params.get('action') ?? '';
  const adminId = params.get('admin') ?? '';
  const dateFrom = params.get('from') ?? '';
  const dateTo = params.get('to') ?? '';
  const entryId = params.get('entry');
  const requestedPage = Number(params.get('page') ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;

  const searchTerm = search.trim();
  const debouncedSearch = useDebouncedValue(searchTerm);
  const invalidRange = Boolean(dateFrom && dateTo && dateFrom > dateTo);

  const [opened, setOpened] = useState<ActivityLog | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearPassword, setClearPassword] = useState('');
  const clearActivityLog = useClearActivityLog();

  const { data: admins } = useActivityLogAdmins();
  const summary = useActivityLogSummary();
  const actionsQuery = useActivityLogActions();
  const loggedActions = useMemo(() => actionsQuery.data ?? [], [actionsQuery.data]);

  // Modules that have entries, with how many.
  const moduleCounts = useMemo(() => {
    const counts = new Map<ActivityModuleKey, number>();
    for (const { action: a, count } of loggedActions) {
      const key = moduleOf(a).key;
      counts.set(key, (counts.get(key) ?? 0) + count);
    }
    return counts;
  }, [loggedActions]);
  const moduleActions =
    area === 'all'
      ? []
      : loggedActions.filter(({ action: a }) =>
          area === 'removals' ? REMOVAL_WORDS.some((w) => a.includes(w)) : moduleOf(a).key === area,
        );
  const actionParam = action || (area !== 'all' ? moduleActions.map((a) => a.action).join(',') : undefined);
  const waitingForActions = area !== 'all' && !action && moduleActions.length === 0 && actionsQuery.isLoading;

  const { data, isLoading, isFetching, isError, error, refetch, dataUpdatedAt } = useActivityLog(
    {
      page,
      limit: PAGE_SIZE,
      search: debouncedSearch || undefined,
      // An area with nothing logged matches nothing.
      action: area !== 'all' && !actionParam ? 'NONE' : actionParam,
      adminId: adminId || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    },
    !invalidRange && !waitingForActions,
  );
  const today = businessToday(new Date(dataUpdatedAt || summary.dataUpdatedAt || 0));
  const presets = getDatePresets();

  const activeCount = [!!searchTerm, area !== 'all', !!action, !!adminId, !!dateFrom || !!dateTo].filter(
    Boolean,
  ).length;

  function replaceParams(updates: Record<string, string | null>) {
    const url = new URL(window.location.href);
    for (const [key, value] of Object.entries(updates)) {
      if (value) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
  }
  const setFilter = (updates: Record<string, string | null>) => replaceParams({ ...updates, page: null });

  function clearFilters() {
    setFilter({ q: null, module: null, action: null, admin: null, from: null, to: null });
  }

  function openEntry(log: ActivityLog) {
    setOpened(log);
    replaceParams({ entry: log.id });
  }

  function confirmClearAll() {
    clearActivityLog.mutate(clearPassword, {
      onSuccess: (result) => {
        toast.success(`Cleared ${result.count} ${result.count === 1 ? 'entry' : 'entries'}`);
        setClearOpen(false);
        setClearPassword('');
        clearFilters();
      },
      onError: (err) => toast.error(getErrorMessage(err)),
    });
  }

  // Group the page by business day.
  const groups = useMemo(() => {
    const out: { day: string; logs: ActivityLog[] }[] = [];
    for (const log of data?.data ?? []) {
      const day = businessDay(log.createdAt);
      if (out.at(-1)?.day === day) out.at(-1)!.logs.push(log);
      else out.push({ day, logs: [log] });
    }
    return out;
  }, [data]);

  const s = summary.data;
  const week = presets[2];
  const isToday = dateFrom === presets[1].from && dateTo === presets[1].to;
  const isWeek = dateFrom === week.from && dateTo === week.to;

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader
        title="Activity log"
        description="Everything admins did, newest first. Open any entry to see the full story."
        actions={
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={() => setClearOpen(true)}
          >
            <Trash2 />
            Clear all
          </Button>
        }
      />

      <CountTiles
        tiles={[
          {
            key: 'today',
            label: 'Today',
            note: 'Entries so far today',
            value: s?.today ?? 0,
            display: s ? undefined : '…',
            icon: CalendarClock,
            tone: 'primary',
            active: isToday && area === 'all',
            onClick: () => setFilter({ from: presets[1].from, to: presets[1].to, module: null, action: null }),
          },
          {
            key: 'week',
            label: 'Last 7 days',
            note: s ? `${s.activeAdmins} ${s.activeAdmins === 1 ? 'admin' : 'admins'} active` : undefined,
            value: s?.week ?? 0,
            display: s ? undefined : '…',
            icon: CalendarDays,
            tone: 'purple',
            active: isWeek && area === 'all',
            onClick: () => setFilter({ from: week.from, to: week.to, module: null, action: null }),
          },
          {
            key: 'removals',
            label: 'Removed or undone',
            note: 'Deletes and reversals, last 7 days',
            value: s?.removals ?? 0,
            display: s ? undefined : '…',
            icon: Trash2,
            tone: 'destructive',
            alert: (s?.removals ?? 0) > 0,
            active: area === 'removals',
            onClick: () => setFilter({ module: 'removals', action: null, from: week.from, to: week.to }),
          },
          {
            key: 'all',
            label: 'All entries',
            note: 'Since the log was last cleared',
            value: s?.total ?? 0,
            display: s ? undefined : '…',
            icon: Layers,
            tone: 'success',
            active: activeCount === 0,
            onClick: clearFilters,
          },
        ]}
      />

      <section
        aria-label="Activity filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
      >
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_14rem_auto]">
          <SearchField
            value={search}
            onChange={(value) => setFilter({ q: value })}
            label="Search the activity log"
            placeholder="Order or invoice number, customer, product, cheque or admin"
          />
          <Select
            value={adminId || 'all'}
            onValueChange={(value) => setFilter({ admin: value === 'all' ? null : value })}
          >
            <SelectTrigger className="h-11" aria-label="Done by">
              <UserRound className="size-4 text-muted-foreground" />
              <SelectValue placeholder="Everyone" />
            </SelectTrigger>
            <SelectContent searchable searchPlaceholder="Search admins…">
              <SelectItem value="all">Everyone</SelectItem>
              {admins?.map((admin) => (
                <SelectItem key={admin.id} value={admin.id}>
                  {admin.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DateRangeField from={dateFrom} to={dateTo} onChange={(from, to) => setFilter({ from, to })} />
        </div>
        <InvalidRangeNote from={dateFrom} to={dateTo} />

        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <DateChips from={dateFrom} to={dateTo} onChange={(from, to) => setFilter({ from, to })} />
          <ClearFiltersButton count={activeCount} onClear={clearFilters} />
        </div>

        <ChoiceChips<ModuleFilter>
          label="Area"
          value={area}
          onChange={(value) => setFilter({ module: value === 'all' ? null : value, action: null })}
          options={[
            { value: 'all', label: 'Everything' },
            ...ACTIVITY_MODULES.filter((m) => moduleCounts.has(m.key)).map((m) => ({
              value: m.key as ModuleFilter,
              label: m.label,
            })),
            { value: 'removals', label: 'Removed or undone', dot: 'bg-destructive' },
          ]}
        />

        {area !== 'all' && moduleActions.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-muted-foreground">What was done</span>
            <Select
              value={action || 'all'}
              onValueChange={(value) => setFilter({ action: value === 'all' ? null : value })}
            >
              <SelectTrigger className="h-9 w-auto min-w-56" aria-label="What was done">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Every action here</SelectItem>
                {moduleActions.map((a) => (
                  <SelectItem key={a.action} value={a.action}>
                    {actionLabel(a.action)} · {a.count}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <h2 className="text-sm font-semibold">
            {data ? `${data.meta.total.toLocaleString()} ${data.meta.total === 1 ? 'entry' : 'entries'}` : 'Entries'}
          </h2>
          {isFetching && !isLoading && <span className="text-xs text-muted-foreground">Updating…</span>}
        </div>

        {invalidRange ? null : isLoading || waitingForActions ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-16 rounded-lg" />
            ))}
          </div>
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : !data || data.data.length === 0 ? (
          activeCount > 0 ? (
            <EmptyState
              icon={Search}
              title="No matching activity"
              description="Try other filters"
              action={
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear all
                </Button>
              }
            />
          ) : (
            <EmptyState icon={ClipboardList} title="No activity yet" description="What admins do will show here" />
          )
        ) : (
          <>
            <div className={cn(isFetching && 'opacity-60 transition-opacity')}>
              {groups.map((group) => (
                <div key={group.day}>
                  <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-muted/60 px-4 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur sm:px-5">
                    <span>{dayHeading(group.day, today)}</span>
                    <span className="tabular-nums">{group.logs.length}</span>
                  </div>
                  <ul className="divide-y divide-border">
                    {group.logs.map((log) => (
                      <ActivityRow key={log.id} log={log} onOpen={() => openEntry(log)} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <PaginationBar
              meta={data.meta}
              onPageChange={(next) => replaceParams({ page: next > 1 ? String(next) : null })}
            />
          </>
        )}
      </section>

      <ActivityEntryDialog
        entryId={entryId}
        log={opened?.id === entryId ? opened : (data?.data.find((l) => l.id === entryId) ?? null)}
        onOpenChange={(open) => {
          if (!open) {
            setOpened(null);
            replaceParams({ entry: null });
          }
        }}
        onOpenEntry={(id) => {
          setOpened(null);
          replaceParams({ entry: id });
        }}
      />

      <Dialog
        open={clearOpen}
        onOpenChange={(open) => {
          setClearOpen(open);
          if (!open) setClearPassword('');
        }}
      >
        <DialogContent title="Clear activity log">
          <DialogHeader>
            <DialogTitle>Clear the whole activity log?</DialogTitle>
            <DialogDescription>
              Every entry is deleted for good, for all admins and dates, whatever the filters show. One new entry
              records that you cleared it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="size-4 shrink-0" />
            This can&apos;t be undone. Type your admin password to confirm.
          </div>
          <div className="space-y-2">
            <Label htmlFor="clear-log-password">Your password</Label>
            <Input
              id="clear-log-password"
              type="password"
              autoComplete="current-password"
              value={clearPassword}
              onChange={(e) => setClearPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && clearPassword) confirmClearAll();
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setClearOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={confirmClearAll}
              disabled={!clearPassword}
              loading={clearActivityLog.isPending}
            >
              Clear all
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function ActivityRow({ log, onOpen }: { log: ActivityLog; onOpen: () => void }) {
  const tone = TONE_STYLE[actionTone(log.action)];
  return (
    <li>
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpen();
          }
        }}
        className="flex cursor-pointer gap-3 px-4 py-3 transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none sm:px-5"
      >
        <ActionIcon action={log.action} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p className="flex min-w-0 items-center gap-1.5 text-sm font-semibold">
              <span aria-hidden="true" className={cn('size-1.5 shrink-0 rounded-full', tone.dot)} />
              <span className="truncate">{actionLabel(log.action)}</span>
            </p>
            <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {formatWhen(log.createdAt, false)}
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              {log.admin.name}
            </p>
          </div>
          {log.target ? (
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <TargetChip target={log.target} />
              {log.target.sublabel && (
                <span className="truncate text-xs text-muted-foreground">{log.target.sublabel}</span>
              )}
              {log.target.amount !== null && (
                <span className="text-xs font-medium tabular-nums">{formatCurrency(log.target.amount)}</span>
              )}
            </div>
          ) : (
            log.targetId && (
              <p className="text-xs italic text-muted-foreground">{deletedKindLabel(log.action)} no longer exists</p>
            )
          )}
          <p className="line-clamp-2 break-words text-sm text-muted-foreground">
            <RowSummary log={log} />
          </p>
        </div>
      </div>
    </li>
  );
}

/** For a deleted record: the kind its action was about. */
function deletedKindLabel(action: string) {
  const pairs: [RegExp, keyof typeof TARGET_KIND_LABEL][] = [
    [/SALES_RETURN/, 'SALES_RETURN'],
    [/PURCHASE_RETURN/, 'PURCHASE_RETURN'],
    [/SERIAL/, 'SERIAL'],
    [/SUPPLIER_SETTLEMENT/, 'SUPPLIER_PAYMENT'],
    [/CHEQUE_FLOW/, 'CHEQUE'],
    [/PURCHASE/, 'PURCHASE'],
    [/PAYMENT|WALLET/, 'PAYMENT'],
    [/ORDER/, 'ORDER'],
    [/EXPENSE/, 'EXPENSE'],
    [/INVESTMENT|WITHDRAWAL/, 'INVESTMENT'],
    [/INVESTOR/, 'INVESTOR'],
    [/DEALER|CUSTOMER/, 'CUSTOMER'],
    [/PRODUCT/, 'PRODUCT'],
    [/SUPPLIER/, 'SUPPLIER'],
    [/CATEGORY/, 'CATEGORY'],
    [/BRAND/, 'BRAND'],
    [/REPRESENTATIVE/, 'REPRESENTATIVE'],
  ];
  const kind = pairs.find(([p]) => p.test(action))?.[1];
  return kind ? TARGET_KIND_LABEL[kind] : 'This record';
}
