import { businessToday } from '@/lib/utils';

/** True when a deposit date is before today (Sri Lanka time). */
export function depositOverdue(depositDate: string | null) {
  return !!depositDate && depositDate.slice(0, 10) < businessToday();
}
