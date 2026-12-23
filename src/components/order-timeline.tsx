import { Check, X } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import type { Order } from '@/lib/api/types';

const STEPS = ['PENDING_APPROVAL', 'APPROVED', 'PACKED', 'DELIVERED', 'COMPLETED'] as const;
const STEP_LABEL: Record<string, string> = {
  PENDING_APPROVAL: 'Submitted',
  APPROVED: 'Approved',
  PACKED: 'Packed',
  DELIVERED: 'Delivered',
  COMPLETED: 'Completed',
};

const STEP_DATE: Record<string, keyof Order> = {
  PENDING_APPROVAL: 'createdAt',
  APPROVED: 'approvedAt',
  PACKED: 'packedAt',
  DELIVERED: 'deliveredAt',
  COMPLETED: 'completedAt',
};

export function OrderTimeline({ order, mobileVertical = false }: { order: Order; mobileVertical?: boolean }) {
  if (order.status === 'REJECTED') {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive [overflow-wrap:anywhere]">
        <X className="size-4 shrink-0" />
        <div>
          <p className="font-medium">Order rejected</p>
          {order.rejectReason && <p className="text-destructive/80">{order.rejectReason}</p>}
        </div>
      </div>
    );
  }

  const currentIndex = STEPS.indexOf(order.status as (typeof STEPS)[number]);

  return (
    <ol className={cn('flex items-start justify-between', mobileVertical && 'max-sm:flex-col max-sm:items-stretch')}>
      {STEPS.map((step, index) => {
        const done = index <= currentIndex;
        const isLast = index === STEPS.length - 1;
        return (
          <li
            key={step}
            aria-current={index === currentIndex ? 'step' : undefined}
            className={cn(
              'flex items-center',
              !isLast && 'flex-1',
              mobileVertical && 'max-sm:flex-col max-sm:items-start',
            )}
          >
            <div
              className={cn(
                'flex flex-col items-center gap-1 sm:gap-1.5',
                mobileVertical && 'max-sm:flex-row max-sm:gap-2.5',
              )}
            >
              <div
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-medium sm:size-7 sm:text-xs',
                  done
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background text-muted-foreground',
                  mobileVertical && index === currentIndex && 'ring-2 ring-primary/25 ring-offset-2 ring-offset-card',
                )}
              >
                {done ? <Check className="size-3 sm:size-3.5" /> : index + 1}
              </div>
              <span
                className={cn(
                  'whitespace-nowrap text-center text-[10px] sm:text-xs',
                  done ? 'font-medium text-foreground' : 'text-muted-foreground',
                  mobileVertical && 'max-sm:text-xs',
                )}
              >
                {STEP_LABEL[step]}
                {done && order[STEP_DATE[step]] && (
                  <span className="block font-normal text-muted-foreground max-sm:inline max-sm:pl-2">
                    {formatDate(order[STEP_DATE[step]] as string)}
                  </span>
                )}
              </span>
            </div>
            {!isLast && (
              <span
                aria-hidden="true"
                className={cn(
                  'mx-1 h-0.5 flex-1 sm:mx-2',
                  index < currentIndex ? 'bg-primary' : 'bg-border',
                  mobileVertical && 'max-sm:my-1 max-sm:ml-[11px] max-sm:h-3 max-sm:w-0.5 max-sm:flex-none',
                )}
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}
