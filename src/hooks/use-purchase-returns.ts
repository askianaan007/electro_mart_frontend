import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/endpoints';
import { purchaseKeys } from './use-purchases';
import { inventoryKeys } from './use-inventory';
import { creditKeys } from './use-credits';
import { creditBalanceKeys } from './use-credit-balance';
import { balanceSheetKeys } from './use-balance-sheet';
import type { PaginationParams } from '@/lib/api/types';

export type PurchaseReturnParams = PaginationParams & {
  supplierId?: string;
  dateFrom?: string;
  dateTo?: string;
  /** true: only returns tied to a purchase; false: only standalone ones. */
  linked?: boolean;
};

export const purchaseReturnKeys = {
  all: ['purchase-returns'] as const,
  lists: () => [...purchaseReturnKeys.all, 'list'] as const,
  list: (params: PurchaseReturnParams) => [...purchaseReturnKeys.lists(), params] as const,
  byPurchase: (purchaseId: string) => [...purchaseReturnKeys.all, 'by-purchase', purchaseId] as const,
};

export function usePurchaseReturns(params: PurchaseReturnParams) {
  return useQuery({
    queryKey: purchaseReturnKeys.list(params),
    queryFn: () => api.purchaseReturns.list(params),
    placeholderData: (prev) => prev,
  });
}

/** Purchase price per product for crediting a return. */
export function usePurchasePrices(productIds: string[], supplierId: string | undefined) {
  const ids = [...new Set(productIds)].sort();
  return useQuery({
    queryKey: [...purchaseReturnKeys.all, 'purchase-prices', supplierId ?? '', ids] as const,
    queryFn: () => api.purchaseReturns.purchasePrices(ids, supplierId),
    enabled: ids.length > 0,
    placeholderData: (prev) => prev,
  });
}

/** Replacement goods received for a return (any product and price). */
export function useReceiveReplacement(returnId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof api.purchaseReturns.receiveReplacement>[1]) =>
      api.purchaseReturns.receiveReplacement(returnId, data),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}

export function useSetReturnSettlement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, settlement }: { id: string; settlement: 'PENDING' | 'CREDIT' }) =>
      api.purchaseReturns.setSettlement(id, settlement),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}

export function useSetReturnDate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, returnDate }: { id: string; returnDate: string }) => api.purchaseReturns.setDate(id, returnDate),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}

export function usePurchaseReturnsForPurchase(purchaseId: string | undefined) {
  return useQuery({
    queryKey: purchaseReturnKeys.byPurchase(purchaseId ?? ''),
    queryFn: () => api.purchaseReturns.listForPurchase(purchaseId as string),
    enabled: !!purchaseId,
  });
}

// A return touches stock, the purchase it's tied to (if any), the
// supplier's credit balance, and dashboard figures derived from purchases;
// invalidate broadly rather than guessing which slice of state is stale.
// Shared by create/update/delete since all three have the same blast radius.
function invalidatePurchaseReturnRelated(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: purchaseReturnKeys.all });
  queryClient.invalidateQueries({ queryKey: purchaseKeys.all });
  queryClient.invalidateQueries({ queryKey: ['products'] });
  queryClient.invalidateQueries({ queryKey: inventoryKeys.all });
  queryClient.invalidateQueries({ queryKey: ['product-units'] });
  queryClient.invalidateQueries({ queryKey: creditKeys.all });
  queryClient.invalidateQueries({ queryKey: creditBalanceKeys.all });
  queryClient.invalidateQueries({ queryKey: balanceSheetKeys.all });
  queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

export function useCreatePurchaseReturn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      purchaseId?: string;
      supplierId?: string;
      reason: string;
      returnDate: string;
      items: { productId: string; quantity: number; unitCost?: number; serials?: string[] }[];
    }) => api.purchaseReturns.create(data),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}

/**
 * Correct a mistaken return's items/reason/date; only allowed within 1
 * day of being recorded (enforced server-side; mirrored client-side via
 * canEditPurchaseReturn).
 */
export function useUpdatePurchaseReturn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      id: string;
      reason: string;
      returnDate: string;
      items: { productId: string; quantity: number; unitCost?: number; serials?: string[] }[];
    }) =>
      api.purchaseReturns.update(data.id, {
        reason: data.reason,
        returnDate: data.returnDate,
        items: data.items,
      }),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}

/** Ties a standalone return to the purchase its goods came from; no money or stock moves. */
export function useLinkPurchaseReturn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; purchaseId: string }) => api.purchaseReturns.link(vars.id, vars.purchaseId),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}

export function useUnlinkPurchaseReturn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.purchaseReturns.unlink(id),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}

export function useDeletePurchaseReturn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.purchaseReturns.remove(id),
    onSuccess: () => invalidatePurchaseReturnRelated(queryClient),
  });
}
