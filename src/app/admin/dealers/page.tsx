'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  MoreHorizontal,
  Pencil,
  PiggyBank,
  Plus,
  Search,
  Trash2,
  UserRound,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button, buttonVariants } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState } from '@/components/empty-state';
import { QueryErrorState } from '@/components/query-error-state';
import { PaginationBar } from '@/components/pagination-bar';
import { AccountStatusBadge } from '@/components/status-badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { DealerFormDialog } from '@/components/admin/dealer-form-dialog';
import { DealerDuesDialog } from '@/components/admin/dealer-dues-dialog';
import { HeroKpiCard } from '@/components/admin/dashboard/hero-kpi-card';
import { ELECTRO_MART, ElectroMartBadge, initials } from '@/components/admin/representative-picker';
import { ChoiceChips, ClearFiltersButton, SearchField } from '@/components/filters/list-filters';
import { SectionHeader } from '@/components/section-header';
import { PageHeader } from '@/components/page-header';
import { TableSkeleton } from '@/components/loading-state';
import { useCustomer, useDeleteDealer, useResetDealerPassword, useSetDealerStatus } from '@/hooks/use-dealers';
import { useAllRepresentatives } from '@/hooks/use-representatives';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useRowLink } from '@/hooks/use-row-link';
import { PRIMARY_ACTION, SECONDARY_ACTION } from '@/lib/action-classes';
import { cn, formatCurrency } from '@/lib/utils';
import { getErrorMessage } from '@/lib/api/error';
import type { Dealer, DealerRepresentative } from '@/lib/api/types';

function DealerRowActions({
  dealer,
  onPasswordReset,
  onDeleteRequest,
}: {
  dealer: Dealer;
  onPasswordReset: (credentials: { username: string; temporaryPassword: string }) => void;
  onDeleteRequest: () => void;
}) {
  const setStatus = useSetDealerStatus(dealer.id);
  const resetPassword = useResetDealerPassword();

  function toggleStatus() {
    const next = dealer.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setStatus.mutate(next, {
      onSuccess: () => toast.success(`Customer ${next === 'ACTIVE' ? 'activated' : 'deactivated'}`),
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  function handleResetPassword() {
    resetPassword.mutate(dealer.id, {
      onSuccess: (result) =>
        onPasswordReset({
          username: dealer.username,
          temporaryPassword: result.temporaryPassword,
        }),
      onError: (error) => toast.error(getErrorMessage(error)),
    });
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label="More actions">
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild className="cursor-pointer">
          <Link href={`/admin/dealers/${dealer.id}`} className="flex items-center gap-2">
            <ArrowUpRight className="size-3.5" />
            <span>Open customer</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={handleResetPassword} disabled={resetPassword.isPending} className="cursor-pointer">
          <KeyRound className="size-3.5" />
          <span>Reset password</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={toggleStatus} disabled={setStatus.isPending} className="cursor-pointer">
          <CheckCircle2 className="size-3.5" />
          <span>{dealer.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</span>
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onClick={onDeleteRequest} className="cursor-pointer">
          <Trash2 className="size-3.5" />
          <span>Delete</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Owed by the dealer (positive) or held as their credit (negative). */
function dealerBalance(dealer: Dealer) {
  return Number(dealer.balance ?? dealer.outstandingBalance);
}

function DealerBalance({ dealer }: { dealer: Dealer }) {
  const balance = dealerBalance(dealer);
  if (balance < 0) {
    return (
      <span className="inline-flex items-center gap-1 text-success">
        <span>{formatCurrency(Math.abs(balance))}</span>
        <span className="text-[10px] font-semibold uppercase">Cr</span>
      </span>
    );
  }
  if (balance > 0) {
    return <span className="text-warning-foreground dark:text-warning">{formatCurrency(balance)}</span>;
  }
  return <span className="text-muted-foreground">{formatCurrency(0)}</span>;
}

function CustomerName({ dealer }: { dealer: Dealer }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
        {initials(dealer.businessName)}
      </div>
      <div className="min-w-0">
        <Link
          href={`/admin/dealers/${dealer.id}`}
          className="block font-medium text-foreground hover:text-primary hover:underline"
        >
          {dealer.businessName}
        </Link>
        <div className="truncate text-xs text-muted-foreground [overflow-wrap:normal]" title={`@${dealer.username}`}>
          @{dealer.username}
        </div>
      </div>
    </div>
  );
}

/** Representatives in charge, as small name chips; up to 2, then "+N more". */
function RepresentativeList({ reps }: { reps?: DealerRepresentative[] }) {
  if (!reps?.length) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 py-0.5 pl-0.5 pr-2 text-xs">
        <ElectroMartBadge className="size-5 [&_svg]:size-3" />
        {ELECTRO_MART}
      </span>
    );
  }
  const shown = reps.slice(0, 2);
  const more = reps.length - shown.length;
  return (
    <div className="flex flex-wrap items-center gap-1" title={reps.map((rep) => rep.name).join(', ')}>
      {shown.map((rep) => (
        <span
          key={rep.id}
          className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 py-0.5 pl-0.5 pr-2 text-xs"
        >
          <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-[9px] font-semibold text-primary">
            {initials(rep.name)}
          </span>
          {rep.name}
        </span>
      ))}
      {more > 0 && <span className="text-xs text-muted-foreground">+{more} more</span>}
    </div>
  );
}

export default function CustomerPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} />}>
      <CustomersContent />
    </Suspense>
  );
}

/** Fits the card with no sideways scroll: fixed columns, text wraps. Same as the payments tables. */
const CUSTOMER_TABLE_CLASS =
  'table-fixed [&_th]:whitespace-normal [&_th]:px-3 [&_th]:normal-case [&_th]:tracking-normal [&_td]:whitespace-normal [&_td]:px-3 [&_td]:align-top [&_td]:[overflow-wrap:anywhere]';

const STATUS_CHIPS: {
  value: 'ACTIVE' | 'INACTIVE' | 'all';
  label: string;
  dot?: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'ACTIVE', label: 'Active', dot: 'bg-success' },
  { value: 'INACTIVE', label: 'Inactive', dot: 'bg-muted-foreground' },
];

function CustomersContent() {
  // Filters live in the URL, so Back from a customer keeps them.
  const searchParams = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const statusParam = searchParams.get('status');
  const status = STATUS_CHIPS.some((chip) => chip.value === statusParam)
    ? (statusParam as 'ACTIVE' | 'INACTIVE')
    : 'all';
  const repId = searchParams.get('rep') || 'all';
  const requestedPage = Number(searchParams.get('page') ?? 1);
  const page = Number.isSafeInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const search = useDebouncedValue(q.trim());
  const openRow = useRowLink();

  const [formOpen, setFormOpen] = useState(false);
  const [duesOpen, setDuesOpen] = useState(false);
  const [editingDealer, setEditingDealer] = useState<Dealer | undefined>(undefined);
  const [credentials, setCredentials] = useState<{
    username: string;
    temporaryPassword: string;
  } | null>(null);
  const [deletingDealer, setDeletingDealer] = useState<Dealer | null>(null);
  const deleteDealer = useDeleteDealer();
  const { data: reps } = useAllRepresentatives();

  const { data, isLoading, isFetching, isError, error, refetch } = useCustomer({
    page,
    limit: 20,
    search: search || undefined,
    status: status === 'all' ? undefined : status,
    representativeId: repId === 'all' ? undefined : repId,
  });

  const activeCount = [!!q.trim(), status !== 'all', repId !== 'all'].filter(Boolean).length;
  const filtersActive = activeCount > 0;

  function setFilters(updates: Partial<Record<'q' | 'status' | 'rep' | 'page', string>>) {
    const url = new URL(window.location.href);
    if (!('page' in updates)) url.searchParams.delete('page');
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== 'all') url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
  }

  function clearFilters() {
    setFilters({ q: '', status: '', rep: '' });
  }

  function openCreate() {
    setEditingDealer(undefined);
    setFormOpen(true);
  }

  function openEdit(dealer: Dealer) {
    setEditingDealer(dealer);
    setFormOpen(true);
  }

  function confirmDelete() {
    if (!deletingDealer) return;
    deleteDealer.mutate(deletingDealer.id, {
      onSuccess: () => {
        toast.success('Customer deleted');
        setDeletingDealer(null);
      },
      onError: (error) => {
        toast.error(getErrorMessage(error));
        setDeletingDealer(null);
      },
    });
  }

  // Across every customer, not just this page.
  const totals = data?.totals;
  const customers = totals?.customers ?? data?.meta.total ?? 0;
  const active = totals?.active ?? 0;
  const withoutRep = totals?.withoutRep ?? 0;
  const totalOwed = Number(totals?.owed ?? 0);
  const totalCredit = Number(totals?.credit ?? 0);
  const repName = reps?.data.find((rep) => rep.id === repId)?.name;

  return (
    <div className="min-w-0 space-y-5 sm:space-y-6">
      <PageHeader
        title="Customers"
        description="Accounts, credit and who looks after them"
        actions={
          <>
            <Button variant="outline" onClick={() => setDuesOpen(true)} className={SECONDARY_ACTION}>
              <Download />
              Dues PDF
            </Button>
            <Button onClick={openCreate} className={PRIMARY_ACTION}>
              <Plus />
              Add customer
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <HeroKpiCard
          label="Customers"
          value={customers}
          icon={Users}
          gradient="blue"
          subtitle={isLoading ? 'Loading' : `${active} active · ${customers - active} inactive`}
        />
        <HeroKpiCard
          label="Left to pay"
          value={totalOwed}
          formatValue={formatCurrency}
          icon={Wallet}
          gradient={totalOwed > 0 ? 'orange' : 'green'}
          solid
          subtitle="Owed by all customers"
          onClick={() => setDuesOpen(true)}
          actionLabel="Dues PDF"
        />
        <HeroKpiCard
          label="Credit held"
          value={totalCredit}
          formatValue={formatCurrency}
          icon={PiggyBank}
          gradient="green"
          subtitle="Extra paid by customers"
        />
        <HeroKpiCard
          label="Electro Mart customers"
          value={withoutRep}
          icon={Building2}
          gradient="purple"
          subtitle={`${customers - withoutRep} with a representative`}
          onClick={withoutRep > 0 ? () => setFilters({ rep: 'none' }) : undefined}
          actionLabel="Show them"
        />
      </div>

      <section
        aria-label="Customer filters"
        className="space-y-4 rounded-xl border border-border bg-card p-4 shadow-xs sm:p-5"
      >
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_17rem]">
          <SearchField
            value={q}
            onChange={(value) => setFilters({ q: value })}
            placeholder="Business, owner, phone or username"
            label="Search customers"
          />
          <Select value={repId} onValueChange={(value) => setFilters({ rep: value })}>
            <SelectTrigger
              aria-label="Representative"
              className={cn('h-11 w-full rounded-lg', repId !== 'all' && 'border-primary/50 bg-primary/5')}
            >
              <span className="flex min-w-0 items-center gap-2">
                <UserRound aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <SelectValue placeholder="All representatives" />
              </span>
            </SelectTrigger>
            <SelectContent searchable={(reps?.data.length ?? 0) > 6} searchPlaceholder="Search representatives…">
              <SelectItem value="all">All representatives</SelectItem>
              <SelectItem value="none">Electro Mart (no representative)</SelectItem>
              {reps?.data.map((rep) => (
                <SelectItem key={rep.id} value={rep.id}>
                  {rep.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-3 border-t border-border pt-4 lg:flex-row lg:items-center lg:justify-between">
          <ChoiceChips
            label="Status"
            value={status}
            options={STATUS_CHIPS}
            onChange={(value) => setFilters({ status: value })}
          />
          <ClearFiltersButton count={activeCount} onClear={clearFilters} />
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
        <SectionHeader
          title="All customers"
          description={
            repId === 'none'
              ? 'Electro Mart customers, no representative'
              : repName
                ? `Looked after by ${repName}`
                : 'Newest first'
          }
          isFetching={(isFetching || q.trim() !== search) && !isLoading}
          className="pb-3"
        />

        {isLoading ? (
          <TableSkeleton rows={6} />
        ) : isError ? (
          <QueryErrorState error={error} onRetry={() => refetch()} />
        ) : !data || data.data.length === 0 ? (
          filtersActive ? (
            <EmptyState
              icon={Search}
              title="No matching customers"
              description="Try other filters"
              action={
                <Button variant="outline" size="sm" onClick={clearFilters}>
                  Clear all
                </Button>
              }
            />
          ) : (
            <EmptyState icon={Users} title="No customers yet" description="Add a customer to get started" />
          )
        ) : (
          <>
            <div
              className={cn('hidden border-t border-border lg:block', isFetching && 'opacity-60 transition-opacity')}
            >
              <Table className={CUSTOMER_TABLE_CLASS}>
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Customer</TableHead>
                    <TableHead scope="col" className="w-[26%]">
                      Representatives
                    </TableHead>
                    <TableHead scope="col" className="w-[19%] text-right">
                      Left to pay
                    </TableHead>
                    <TableHead scope="col" className="w-24 text-center">
                      Status
                    </TableHead>
                    <TableHead scope="col" className="w-24 text-center">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.data.map((dealer) => (
                    <TableRow
                      key={dealer.id}
                      onClick={(event) => openRow(event, `/admin/dealers/${dealer.id}`)}
                      className="cursor-pointer"
                    >
                      <TableCell>
                        <CustomerName dealer={dealer} />
                        <div className="mt-1 pl-[2.875rem] text-xs text-muted-foreground">
                          {dealer.ownerName || 'Unknown'}
                          {dealer.phone && (
                            <>
                              {' · '}
                              <a href={`tel:${dealer.phone}`} className="hover:text-primary">
                                {dealer.phone}
                              </a>
                            </>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <RepresentativeList reps={dealer.representatives} />
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="font-semibold tabular-nums">
                          <DealerBalance dealer={dealer} />
                        </div>
                        <div className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {dealer.unlimitedCredit ? 'No limit' : `Limit ${formatCurrency(dealer.creditLimit)}`}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <AccountStatusBadge status={dealer.status} />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            variant="outline"
                            size="icon"
                            className="size-8 rounded-full"
                            aria-label={`Edit ${dealer.businessName}`}
                            title="Edit"
                            onClick={() => openEdit(dealer)}
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <DealerRowActions
                            dealer={dealer}
                            onPasswordReset={setCredentials}
                            onDeleteRequest={() => setDeletingDealer(dealer)}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <div
              className={cn(
                'space-y-3 border-t border-border p-4 lg:hidden',
                isFetching && 'opacity-60 transition-opacity',
              )}
            >
              {data.data.map((dealer) => (
                <div
                  key={dealer.id}
                  onClick={(event) => openRow(event, `/admin/dealers/${dealer.id}`)}
                  className="cursor-pointer space-y-3 rounded-lg border border-border bg-card p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <CustomerName dealer={dealer} />
                    <AccountStatusBadge status={dealer.status} />
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {dealer.ownerName || 'Unknown'}
                    {dealer.phone && (
                      <>
                        {' · '}
                        <a href={`tel:${dealer.phone}`} className="hover:text-primary">
                          {dealer.phone}
                        </a>
                      </>
                    )}
                  </div>
                  <RepresentativeList reps={dealer.representatives} />
                  <div className="grid grid-cols-2 gap-3 border-t border-border pt-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Credit limit</p>
                      <p className="text-sm tabular-nums">
                        {dealer.unlimitedCredit ? 'Unlimited' : formatCurrency(dealer.creditLimit)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-muted-foreground">
                        {dealerBalance(dealer) < 0 ? 'Credit' : 'Left to pay'}
                      </p>
                      <p className="text-sm font-semibold tabular-nums">
                        <DealerBalance dealer={dealer} />
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1">
                    <Button variant="outline" size="sm" className="rounded-full" onClick={() => openEdit(dealer)}>
                      <Pencil className="size-3.5" />
                      Edit
                    </Button>
                    <DealerRowActions
                      dealer={dealer}
                      onPasswordReset={setCredentials}
                      onDeleteRequest={() => setDeletingDealer(dealer)}
                    />
                  </div>
                </div>
              ))}
            </div>

            <PaginationBar
              meta={data.meta}
              onPageChange={(next) => setFilters({ page: next > 1 ? String(next) : '' })}
            />
          </>
        )}
      </section>

      <DealerDuesDialog
        open={duesOpen}
        onOpenChange={setDuesOpen}
        initialWho={repId === 'none' ? 'electro-mart' : repId === 'all' ? '' : repId}
      />

      <DealerFormDialog open={formOpen} onOpenChange={setFormOpen} dealer={editingDealer} onCreated={setCredentials} />

      {/* Credentials Dialog */}
      <Dialog open={!!credentials} onOpenChange={(open) => !open && setCredentials(null)}>
        <DialogContent title="Customer login" className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Customer login</DialogTitle>
            <DialogDescription>Give these to the customer. The password shows only once.</DialogDescription>
          </DialogHeader>

          {credentials && (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">Username</p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-foreground">{credentials.username}</p>
              </div>

              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">Temporary password</p>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="font-mono text-sm font-semibold text-primary">{credentials.temporaryPassword}</p>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Copy password"
                    onClick={() => {
                      navigator.clipboard.writeText(credentials.temporaryPassword);
                      toast.success('Password copied');
                    }}
                    className="size-8"
                  >
                    <Copy className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button onClick={() => setCredentials(null)} className="w-full">
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={!!deletingDealer} onOpenChange={(open) => !open && setDeletingDealer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this customer?</AlertDialogTitle>
            <AlertDialogDescription>
              {deletingDealer?.businessName} will be removed for good. This only works for a customer with no orders,
              invoices or payments.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className={buttonVariants({ variant: 'destructive' })}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
