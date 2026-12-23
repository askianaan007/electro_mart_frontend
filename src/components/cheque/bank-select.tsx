'use client';

import { useMemo, useState } from 'react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBankNames } from '@/hooks/use-payments';
import { BANKS, bankGroupKey, findBank, isNoBank, OTHER_BANK, unlistedBankNames } from '@/lib/banks';
import { cn } from '@/lib/utils';

const EARLIER = 'earlier:';

/**
 * Bank picker for cheques: the listed Sri Lankan banks, the other bank names
 * typed on earlier cheques, then "Other bank" with a box to type a new name.
 *
 * Names typed before this list existed are matched by letters only, so "BOC",
 * "Peoples " and "PEOPLES BANK" show as their listed bank, and each unlisted
 * bank shows once whatever its case. Nothing already saved is rewritten: an
 * old payment keeps its typed name unless another bank is picked.
 */
export function BankSelect({
  value,
  onChange,
  invalid,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  className?: string;
}) {
  const { data: usedNames } = useBankNames();
  const earlier = useMemo(() => unlistedBankNames(usedNames ?? []), [usedNames]);

  const known = findBank(value);
  // An unlisted name typed before, matched whatever its case or spacing.
  const earlierMatch =
    !known && value.trim() ? earlier.find((name) => bankGroupKey(name) === bankGroupKey(value)) : undefined;
  // Picking "Other bank" keeps its name box open while typing, even when the
  // name typed matches a bank. Otherwise a saved name the lists do not have
  // shows in the box.
  const [otherChosen, setOtherChosen] = useState(false);
  const showOther = otherChosen || (!known && !earlierMatch && !!value.trim() && !isNoBank(value));

  const choice = showOther ? OTHER_BANK : known ? known.name : earlierMatch ? EARLIER + earlierMatch : '';

  return (
    <div className={cn('space-y-2', className)}>
      <Select
        value={choice}
        onValueChange={(next) => {
          if (next === OTHER_BANK) {
            setOtherChosen(true);
            onChange('');
            return;
          }
          setOtherChosen(false);
          onChange(next.startsWith(EARLIER) ? next.slice(EARLIER.length) : next);
        }}
      >
        <SelectTrigger aria-invalid={invalid} className="w-full max-sm:h-11">
          <SelectValue placeholder="Choose a bank" />
        </SelectTrigger>
        <SelectContent>
          {BANKS.map((bank) => (
            // Search also finds a bank by the short names typed before ("boc", "peoples").
            <SelectItem key={bank.id} value={bank.name} textValue={`${bank.name} ${bank.aliases.join(' ')}`}>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: bank.primary }} />
                {bank.name}
              </span>
            </SelectItem>
          ))}
          {/* Banks typed on earlier cheques that are not in the list, grey dot. */}
          {earlier.map((name) => (
            <SelectItem key={name} value={EARLIER + name} textValue={name}>
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-muted-foreground/50" />
                {name}
              </span>
            </SelectItem>
          ))}
          <SelectItem value={OTHER_BANK}>{OTHER_BANK}</SelectItem>
        </SelectContent>
      </Select>
      {showOther && (
        <Input
          autoFocus
          aria-label="Bank name"
          placeholder="Type the bank name"
          aria-invalid={invalid}
          className="max-sm:h-11"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}
