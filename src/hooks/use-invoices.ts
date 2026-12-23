import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/endpoints';
import type { InvoiceStatusFilter, PaginationParams } from '@/lib/api/types';

type InvoiceParams = PaginationParams & {
  paymentStatus?: InvoiceStatusFilter;
  dealerId?: string;
  dateFrom?: string;
  dateTo?: string;
  missingSerials?: boolean;
};

export const invoiceKeys = {
  all: ['invoices'] as const,
  lists: () => [...invoiceKeys.all, 'list'] as const,
  list: (params: InvoiceParams) => [...invoiceKeys.lists(), params] as const,
  detail: (id: string) => [...invoiceKeys.all, 'detail', id] as const,
};

export function useInvoices(params: InvoiceParams, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: invoiceKeys.list(params),
    queryFn: () => api.invoices.list(params),
    enabled: options?.enabled,
    placeholderData: (prev) => prev,
  });
}

export function useInvoice(id: string | undefined) {
  return useQuery({
    queryKey: invoiceKeys.detail(id ?? ''),
    queryFn: () => api.invoices.get(id as string),
    enabled: !!id,
  });
}

export function useResetInvoiceCounter() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.invoices.resetCounter(),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: invoiceKeys.all }),
  });
}
