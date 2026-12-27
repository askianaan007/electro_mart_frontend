import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api/endpoints';
import { orderKeys } from './use-orders';
import { purchaseKeys } from './use-purchases';
import { invoiceKeys } from './use-invoices';
import { productKeys } from './use-products';
import type { PaginationParams, ProductUnitCondition, ProductUnitStatus, SerialContext } from '@/lib/api/types';

export type UnitListParams = PaginationParams & {
  productId?: string;
  status?: ProductUnitStatus;
  condition?: ProductUnitCondition;
  purchaseId?: string;
  orderId?: string;
  warranty?: 'ACTIVE' | 'ENDING' | 'EXPIRED';
};

export const productUnitKeys = {
  all: ['product-units'] as const,
  list: (params: UnitListParams) => [...productUnitKeys.all, 'list', params] as const,
  detail: (id: string) => [...productUnitKeys.all, 'detail', id] as const,
  coverage: (productId?: string) => [...productUnitKeys.all, 'coverage', productId ?? 'all'] as const,
  missing: () => [...productUnitKeys.all, 'missing'] as const,
  unlabelled: (productId: string) => [...productUnitKeys.all, 'unlabelled', productId] as const,
  scan: (code: string) => [...productUnitKeys.all, 'scan', code] as const,
  orderUnits: (orderId: string) => [...productUnitKeys.all, 'order', orderId] as const,
  validate: (key: unknown) => [...productUnitKeys.all, 'validate', key] as const,
};

// Serial changes show up on orders (badge + annex), invoices (page 2),
// purchases (registered serials) and every unit view.
function invalidateUnitRelated(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: productUnitKeys.all });
  queryClient.invalidateQueries({ queryKey: orderKeys.all });
  queryClient.invalidateQueries({ queryKey: purchaseKeys.all });
  queryClient.invalidateQueries({ queryKey: invoiceKeys.all });
  // Registering a serial turns tracking on for the product.
  queryClient.invalidateQueries({ queryKey: productKeys.all });
}

export function useProductUnits(params: UnitListParams, enabled = true) {
  return useQuery({
    queryKey: productUnitKeys.list(params),
    queryFn: () => api.productUnits.list(params),
    placeholderData: (prev) => prev,
    enabled,
  });
}

export function useProductUnit(id: string | undefined) {
  return useQuery({
    queryKey: productUnitKeys.detail(id ?? ''),
    queryFn: () => api.productUnits.get(id as string),
    enabled: !!id,
  });
}

export function useSerialCoverage(productId?: string, enabled = true) {
  return useQuery({
    queryKey: productUnitKeys.coverage(productId),
    queryFn: () => api.productUnits.coverage(productId),
    enabled,
  });
}

/** productId → pieces still without a serial (tracked products only). */
export function useMissingSerials() {
  return useQuery({
    queryKey: productUnitKeys.missing(),
    queryFn: api.productUnits.missing,
    select: (rows) => new Map(rows.map((row) => [row.productId, row.missing])),
  });
}

export function useUnlabelledStock(productId: string | undefined) {
  return useQuery({
    queryKey: productUnitKeys.unlabelled(productId ?? ''),
    queryFn: () => api.productUnits.unlabelled(productId as string),
    enabled: !!productId,
  });
}

export function useOrderUnits(orderId: string | undefined) {
  return useQuery({
    queryKey: productUnitKeys.orderUnits(orderId ?? ''),
    queryFn: () => api.productUnits.orderUnits(orderId as string),
    enabled: !!orderId,
  });
}

/** Read-only check of a scanned list for a context; no writes. */
export function useValidateSerials(
  input: { productId: string; serials: string[]; context: SerialContext; orderId?: string; purchaseId?: string } | null,
) {
  return useQuery({
    queryKey: productUnitKeys.validate(input),
    queryFn: () => api.productUnits.validate(input!),
    enabled: !!input && !!input.productId && input.serials.length > 0,
    placeholderData: (prev) => prev,
    staleTime: 0,
  });
}

/** Defective units replaced under warranty, newest first. */
export function useWarrantyReplacements(params: PaginationParams) {
  return useQuery({
    queryKey: [...productUnitKeys.all, 'warranty-replacements', params] as const,
    queryFn: () => api.productUnits.warrantyReplacements(params),
    placeholderData: (prev) => prev,
  });
}

/** Serials and products matching part of a code, while typing. Two characters or more. */
export function useSerialSuggestions(q: string) {
  const query = q.replace(/\s+/g, '').toUpperCase();
  return useQuery({
    queryKey: ['product-units', 'suggest', query],
    queryFn: () => api.productUnits.suggest(query),
    enabled: query.length >= 2,
    placeholderData: (prev) => prev,
    staleTime: 15_000,
  });
}

export function useScanCode() {
  return useMutation({ mutationFn: (code: string) => api.productUnits.scan(code) });
}

export function useRegisterUnits() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: api.productUnits.register,
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}

export function useAssignOrderUnits(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { lines: { productId: string; serials: string[] }[]; idempotencyKey: string }) =>
      api.productUnits.assignOrderUnits(orderId, data),
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}

export function useUpdateUnit(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof api.productUnits.update>[1]) => api.productUnits.update(id, data),
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}

export function useRemoveUnit() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => api.productUnits.remove(id, reason),
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}

export function useSetUnitCondition(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { condition: ProductUnitCondition; reason: string }) => api.productUnits.setCondition(id, data),
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}

export function useWarrantySwap(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof api.productUnits.warrantySwap>[1]) => api.productUnits.warrantySwap(id, data),
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}

/** Warranty swap where the unit is chosen in the form, not known up front. */
export function useWarrantySwapFor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof api.productUnits.warrantySwap>[1] }) =>
      api.productUnits.warrantySwap(id, data),
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}

/** Warranty replacement with another product: touches stock, the order, its invoice and the balance. */
export function useWarrantyExchange(orderId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof api.salesReturns.warrantyExchange>[1]) =>
      api.salesReturns.warrantyExchange(orderId, data),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

export function useSupplierReplacement(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Parameters<typeof api.productUnits.supplierReplacement>[1]) =>
      api.productUnits.supplierReplacement(id, data),
    onSuccess: () => invalidateUnitRelated(queryClient),
  });
}
