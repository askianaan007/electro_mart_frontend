import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/endpoints';
import type { PaginationParams } from '@/lib/api/types';

export type ActivityLogParams = PaginationParams & {
  action?: string;
  adminId?: string;
  dateFrom?: string;
  dateTo?: string;
};

export function useActivityLog(params: ActivityLogParams, enabled = true) {
  return useQuery({
    queryKey: ['activity-log', 'list', params],
    queryFn: () => api.activityLog.list(params),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useActivityLogAdmins() {
  return useQuery({
    queryKey: ['activity-log', 'admins'],
    queryFn: () => api.activityLog.admins(),
    staleTime: 5 * 60 * 1000,
  });
}

/** One entry with its record and that record's history. */
export function useActivityLogEntry(id: string | null) {
  return useQuery({
    queryKey: ['activity-log', 'entry', id],
    queryFn: () => api.activityLog.get(id as string),
    enabled: !!id,
  });
}

export function useActivityLogSummary() {
  return useQuery({
    queryKey: ['activity-log', 'summary'],
    queryFn: () => api.activityLog.summary(),
    staleTime: 30 * 1000,
  });
}

/** Every logged action with its count, for the filters. */
export function useActivityLogActions() {
  return useQuery({
    queryKey: ['activity-log', 'actions'],
    queryFn: () => api.activityLog.actions(),
    staleTime: 60 * 1000,
  });
}

export function useClearActivityLog() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => api.activityLog.clearAll(password),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['activity-log'] }),
  });
}
