import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/endpoints';
import { creditBalanceKeys } from './use-credit-balance';
import { balanceSheetKeys } from './use-balance-sheet';
import { liquidCashKeys } from './use-liquid-cash';
import type { CreditState, ChequeStatus, PaymentMode, PaginationParams } from '@/lib/api/types';

export type CreditsSummaryParams = PaginationParams & { onlyOutstanding?: boolean; state?: CreditState };

export type SettlementsParams = PaginationParams & {
  mode?: PaymentMode;
  chequeStatus?: ChequeStatus;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'paymentDate' | 'chequeDepositDate';
  sortOrder?: 'asc' | 'desc';
  /** A payment category id, or NONE. */
  categoryId?: string;
};

export const creditKeys = {
  all: ['credits'] as const,
  summary: (params: CreditsSummaryParams) => [...creditKeys.all, 'summary', params] as const,
  detail: (supplierId: string) => [...creditKeys.all, 'detail', supplierId] as const,
  settlements: (supplierId: string, params: SettlementsParams) =>
    [...creditKeys.all, 'settlements', supplierId, params] as const,
  paymentCategories: () => [...creditKeys.all, 'payment-categories'] as const,
};

export function useCreditsSummary(params: CreditsSummaryParams) {
  return useQuery({
    queryKey: creditKeys.summary(params),
    queryFn: () => api.credits.summary(params),
    placeholderData: (prev) => prev,
  });
}

export function useSupplierCreditDetail(supplierId: string | undefined) {
  return useQuery({
    queryKey: creditKeys.detail(supplierId ?? ''),
    queryFn: () => api.credits.detail(supplierId as string),
    enabled: !!supplierId,
  });
}

export function useSupplierSettlements(supplierId: string | undefined, params: SettlementsParams) {
  return useQuery({
    queryKey: creditKeys.settlements(supplierId ?? '', params),
    queryFn: () => api.credits.settlements(supplierId as string, params),
    enabled: !!supplierId,
    placeholderData: (prev) => prev,
  });
}

export function useCreateSettlement(supplierId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      amount: number;
      mode: PaymentMode;
      reference?: string;
      paymentDate: string;
      chequeDepositDate?: string;
      bankName?: string;
      remarks?: string;
      categoryId?: string;
      // Only sent after the user confirms a 409 POSSIBLE_DUPLICATE.
      confirmDuplicate?: boolean;
    }) => api.credits.createSettlement(supplierId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: creditKeys.all });
      queryClient.invalidateQueries({ queryKey: creditBalanceKeys.all });
      queryClient.invalidateQueries({ queryKey: balanceSheetKeys.all });
      queryClient.invalidateQueries({ queryKey: liquidCashKeys.all });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useUpdateChequeStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { paymentId: string; status: ChequeStatus }) =>
      api.credits.updateChequeStatus(vars.paymentId, vars.status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: creditKeys.all });
      queryClient.invalidateQueries({ queryKey: creditBalanceKeys.all });
      queryClient.invalidateQueries({ queryKey: balanceSheetKeys.all });
      queryClient.invalidateQueries({ queryKey: liquidCashKeys.all });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

export function useDeleteSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (paymentId: string) => api.credits.deleteSettlement(paymentId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: creditKeys.all });
      queryClient.invalidateQueries({ queryKey: creditBalanceKeys.all });
      queryClient.invalidateQueries({ queryKey: balanceSheetKeys.all });
      queryClient.invalidateQueries({ queryKey: liquidCashKeys.all });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

/** Saved supplier payment categories, most used first. */
export function usePaymentCategories() {
  return useQuery({ queryKey: creditKeys.paymentCategories(), queryFn: () => api.credits.paymentCategories() });
}

export function useCreatePaymentCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.credits.createPaymentCategory(name),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: creditKeys.paymentCategories() }),
  });
}

/** Refused by the server while a payment uses it. */
export function useDeletePaymentCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.credits.deletePaymentCategory(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: creditKeys.paymentCategories() }),
  });
}

/** Only the label changes; balances stay the same. */
export function useUpdateSettlementCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { paymentId: string; categoryId: string | null }) =>
      api.credits.updateSettlementCategory(vars.paymentId, vars.categoryId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: creditKeys.all }),
  });
}
