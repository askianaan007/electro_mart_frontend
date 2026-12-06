import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { AlertDialogDescription, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const TONE = {
  primary: 'bg-primary/10 text-primary',
  success: 'bg-success/10 text-success',
  warning: 'bg-warning/15 text-warning',
  danger: 'bg-destructive/10 text-destructive',
};

export const ORDER_FORM_CONTENT = 'gap-4 scroll-pb-24 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]';
export const ORDER_FORM_FOOTER =
  'border-t border-border bg-card pt-3 max-sm:sticky max-sm:bottom-0 max-sm:pb-3 max-sm:*:min-h-11';
export const ORDER_ALERT_FOOTER = 'border-t border-border pt-3 max-sm:*:min-h-11';

export function OrderDialogHeading({
  title,
  description,
  icon: Icon,
  tone = 'primary',
  alert = false,
}: {
  title: ReactNode;
  description: ReactNode;
  icon: LucideIcon;
  tone?: keyof typeof TONE;
  alert?: boolean;
}) {
  const Header = alert ? AlertDialogHeader : DialogHeader;
  const Title = alert ? AlertDialogTitle : DialogTitle;
  const Description = alert ? AlertDialogDescription : DialogDescription;
  return (
    <Header className="flex-row items-start gap-3">
      <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', TONE[tone])}>
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0 space-y-1 [overflow-wrap:anywhere]">
        <Title className="text-lg">{title}</Title>
        <Description>{description}</Description>
      </div>
    </Header>
  );
}
