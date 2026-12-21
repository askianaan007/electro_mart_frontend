'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { usePrint } from '@/hooks/use-print';

/** The Print action for invoice/statement pages: waits for the document to be ready, shows progress, reports failures. */
export function PrintButton({
  variant = 'outline',
  disabled,
  label = 'Print',
  className,
}: {
  variant?: 'default' | 'outline';
  disabled?: boolean;
  label?: string;
  className?: string;
}) {
  const { print, isPrinting } = usePrint();
  return (
    <Button variant={variant} className={cn(className)} onClick={print} loading={isPrinting} disabled={disabled} aria-busy={isPrinting}>
      {!isPrinting && <Printer />}
      {isPrinting ? 'Preparing…' : label}
    </Button>
  );
}
