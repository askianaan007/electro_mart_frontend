import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api/endpoints';

export const balanceSheetKeys = {
  all: ['balance-sheet'] as const,
  summary: () => [...balanceSheetKeys.all, 'summary'] as const,
  history: (after: number) => [...balanceSheetKeys.all, 'history', after] as const,
};

export function useBalanceSheetSummary() {
  return useQuery({
    queryKey: balanceSheetKeys.summary(),
    queryFn: () => api.balanceSheet.summary(),
  });
}

/**
 * How the difference came about. Loaded after the summary (opening the
 * sheet records a check), and again whenever the summary is refreshed.
 */
export function useBalanceHistory(summaryUpdatedAt: number) {
  return useQuery({
    queryKey: balanceSheetKeys.history(summaryUpdatedAt),
    queryFn: () => api.balanceSheet.history(),
    enabled: summaryUpdatedAt > 0,
    placeholderData: (previous) => previous,
  });
}
