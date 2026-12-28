'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OrderDialogHeading } from '@/components/admin/order-dialog-heading';
import { useSetReturnDate } from '@/hooks/use-purchase-returns';
import { getErrorMessage } from '@/lib/api/error';
import type { PurchaseReturn } from '@/lib/api/types';
import { formatDate } from '@/lib/utils';

const dayOf = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });

/** Correct a return's date at any time. Stock, serials and amounts stay as they are. */
export function ReturnDateDialog({
  ret,
  onOpenChange,
}: {
  ret: PurchaseReturn | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={!!ret} onOpenChange={onOpenChange}>
      <DialogContent title="Change return date" className="sm:max-w-sm">
        {ret && <Body key={ret.id} ret={ret} close={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Body({ ret, close }: { ret: PurchaseReturn; close: () => void }) {
  const [date, setDate] = useState(dayOf(ret.returnDate));
  const save = useSetReturnDate();
  const today = dayOf(new Date().toISOString());
  const minDate = ret.purchase?.purchaseDate ? dayOf(ret.purchase.purchaseDate) : undefined;
  const unchanged = date === dayOf(ret.returnDate);

  function submit() {
    if (!date) return toast.error('Pick a date');
    save.mutate(
      { id: ret.id, returnDate: date },
      {
        onSuccess: () => {
          toast.success(`${ret.returnNumber} is now dated ${formatDate(date)}`);
          close();
        },
        onError: (error) => toast.error(getErrorMessage(error)),
      },
    );
  }

  return (
    <>
      <OrderDialogHeading
        icon={CalendarDays}
        title="Change return date"
        description={`${ret.returnNumber}. Only the date changes: stock, serials and amounts stay the same.`}
      />
      <div className="space-y-1.5">
        <Label htmlFor="return-new-date">Return date</Label>
        <Input
          id="return-new-date"
          type="date"
          value={date}
          min={minDate}
          max={today}
          onChange={(e) => setDate(e.target.value)}
        />
        {minDate && <p className="text-xs text-muted-foreground">Not before the bill date, {formatDate(minDate)}</p>}
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="button" onClick={submit} loading={save.isPending} disabled={unchanged}>
          Save date
        </Button>
      </div>
    </>
  );
}
