import { apiClient } from './client';
import type {
  ActivityLog,
  ActivityLogDetail,
  ActivityLogSummary,
  ChequeFlowAlerts,
  ChequeFlowEntry,
  ChequeFlowFilters,
  ChequeFlowImportBatch,
  ChequeFlowImportPreview,
  ChequeFlowImportResult,
  ChequeFlowImportRow,
  ChequeFlowInput,
  ChequeFlowList,
  ChequeFlowMonthly,
  ChequeFlowOptions,
  ChequeFlowStatus,
  AdminDashboardSummary,
  AuthResponse,
  Category,
  ChequeStatus,
  CreditsSummary,
  CreditState,
  CashAdjustment,
  Refund,
  RefundParty,
  SupplierAccountStatement,
  PurchaseState,
  PurchaseSummary,
  RefundState,
  RefundSummary,
  DealerDashboardSummary,
  Dealer,
  DealerDetail,
  EquitySummary,
  EquityHistoryEntry,
  EquityHistorySummary,
  LiquidCashSummary,
  LiquidCashHistoryEntry,
  LiquidCashEntryType,
  CreditBalanceSummary,
  BalanceHistoryResponse,
  BalanceSheetResponse,
  CreditBalanceHistoryEntry,
  CreditBalanceEntryType,
  Expense,
  ExpenseSummary,
  ExpenseCategory,
  Invoice,
  OutstandingInvoice,
  InventoryLog,
  InventoryLogType,
  InventoryStockRow,
  Investment,
  InvestmentSummary,
  Investor,
  Order,
  OrderStatus,
  Paginated,
  PaginationParams,
  DeletedPayment,
  Payment,
  PaymentMode,
  InvoiceStatusFilter,
  Product,
  ProductImage,
  Purchase,
  PurchasePrice,
  PurchaseReturn,
  Role,
  SalesAnalysisRow,
  SalesAnalysisSummary,
  SalesReturn,
  Supplier,
  SupplierCreditDetail,
  SupplierPayment,
  SupplierPaymentCategory,
  Representative,
  RepresentativeDetail,
  RepresentativeSalesStats,
  RepresentativeCommissionStats,
  RepresentativeLoginHistoryEntry,
  RepActivityLogEntry,
  ProductAssignment,
  AssignmentScopeType,
  Banner,
  BannerAssignment,
  Brand,
  CategorySalesRow,
  CollectionPerformanceRow,
  CollectionStatus,
  CollectionSubmission,
  CommissionDashboard,
  CommissionRule,
  CommissionSummaryRow,
  OutstandingByRepresentativeRow,
  OverdueCollectionRow,
  ProductSalesRow,
  RepresentativePerformanceRow,
  RepresentativeSettlement,
  ReturnedChequeRow,
  SettlementStatus,
  SettlementSummaryRow,
  OrderUnitLine,
  ProductUnitCondition,
  ProductUnitListRow,
  ProductUnitStatus,
  SerialContext,
  SerialCoverageRow,
  UnlabelledStock,
  DealerCreditUse,
  DealerWallet,
  SerialScanResult,
  SerialSuggestions,
  WarrantyReplacement,
  SerialVerdict,
  UnitDetail,
} from './types';

// Per-line discount is mutually exclusive with the order-wide discount,
// enforced by the backend, mirrored here for the request shape.
type OrderItemInput = {
  productId: string;
  quantity: number;
  discountPercentage?: number;
  discountAmount?: number;
  serials?: string[];
};

export type SalesReturnItemInput = {
  productId: string;
  quantity: number;
  serials?: { serial: string; condition: ProductUnitCondition; faultNote?: string }[];
};

function buildParams<T extends object>(params: T) {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') cleaned[key] = value;
  }
  return cleaned;
}

/** Status filters go as one comma-separated value. */
function chequeFlowParams<T extends ChequeFlowFilters>(params: T) {
  const { status, ...rest } = params;
  return buildParams({ ...rest, status: status?.length ? status.join(',') : undefined });
}

export const api = {
  auth: {
    adminLogin: (email: string, password: string) =>
      apiClient.post<AuthResponse>('/auth/admin/login', { email, password }).then((r) => r.data),
    dealerLogin: (username: string, password: string) =>
      apiClient.post<AuthResponse>('/auth/dealer/login', { username, password }).then((r) => r.data),
    forgotPassword: (identifier: string, role: Role) =>
      apiClient.post<{ message: string }>('/auth/forgot-password', { identifier, role }).then((r) => r.data),
    resetPassword: (token: string, role: Role, newPassword: string) =>
      apiClient.post<{ message: string }>('/auth/reset-password', { token, role, newPassword }).then((r) => r.data),
    logout: (refreshToken: string) =>
      apiClient.post<{ message: string }>('/auth/logout', { refreshToken }).then((r) => r.data),
    me: () => apiClient.get('/auth/me').then((r) => r.data),
  },

  dealers: {
    list: (params: PaginationParams & { status?: string; representativeId?: string }) =>
      apiClient
        .get<
          Paginated<Dealer> & {
            totals?: { owed: string; credit: string; customers?: number; active?: number; withoutRep?: number };
          }
        >('/dealers', {
          params: buildParams(params),
        })
        .then((r) => r.data),
    get: (id: string) => apiClient.get<DealerDetail>(`/dealers/${id}`).then((r) => r.data),
    wallet: (id: string) => apiClient.get<DealerWallet>(`/dealers/${id}/wallet`).then((r) => r.data),
    create: (data: Record<string, unknown>) =>
      apiClient.post<{ dealer: Dealer; temporaryPassword?: string }>('/dealers', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Dealer>(`/dealers/${id}`, data).then((r) => r.data),
    setStatus: (id: string, status: 'ACTIVE' | 'INACTIVE') =>
      apiClient.patch<Dealer>(`/dealers/${id}/status`, { status }).then((r) => r.data),
    resetPassword: (id: string) =>
      apiClient
        .post<{ dealer: Dealer; temporaryPassword: string }>(`/dealers/${id}/reset-password`)
        .then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/dealers/${id}`).then((r) => r.data),
  },

  suppliers: {
    list: (params: PaginationParams) =>
      apiClient
        .get<Paginated<Supplier> & { summary?: { owedToSuppliers: string; owedBySuppliers: string } }>('/suppliers', {
          params: buildParams(params),
        })
        .then((r) => r.data),
    get: (id: string) => apiClient.get<Supplier>(`/suppliers/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>) => apiClient.post<Supplier>('/suppliers', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Supplier>(`/suppliers/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/suppliers/${id}`).then((r) => r.data),
  },

  products: {
    list: (params: PaginationParams & { category?: string; status?: string; outOfStockOnly?: boolean }) =>
      apiClient.get<Paginated<Product>>('/products', { params: buildParams(params) }).then((r) => r.data),
    get: (id: string) => apiClient.get<Product>(`/products/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>) => apiClient.post<Product>('/products', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Product>(`/products/${id}`, data).then((r) => r.data),
    setStatus: (id: string, status: 'ACTIVE' | 'INACTIVE') =>
      apiClient.patch<Product>(`/products/${id}/status`, { status }).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/products/${id}`).then((r) => r.data),
    uploadImages: (id: string, files: File[]) => {
      const form = new FormData();
      files.forEach((file) => form.append('images', file));
      return apiClient
        .post<ProductImage[]>(`/products/${id}/images`, form, { headers: { 'Content-Type': undefined } })
        .then((r) => r.data);
    },
    removeImage: (id: string, imageId: string) =>
      apiClient.delete<{ message: string }>(`/products/${id}/images/${imageId}`).then((r) => r.data),

    setAvailabilityOverride: (id: string, forceAvailable: boolean, reason?: string) =>
      apiClient.post(`/products/${id}/availability-override`, { forceAvailable, reason }).then((r) => r.data),
    removeAvailabilityOverride: (id: string) =>
      apiClient.delete<{ message: string }>(`/products/${id}/availability-override`).then((r) => r.data),

    commissionRules: (id: string) =>
      apiClient.get<CommissionRule[]>(`/products/${id}/commission-rules`).then((r) => r.data),
    createCommissionRule: (id: string, data: Record<string, unknown>) =>
      apiClient.post<CommissionRule>(`/products/${id}/commission-rules`, data).then((r) => r.data),
    updateCommissionRule: (id: string, ruleId: string, data: Record<string, unknown>) =>
      apiClient.patch<CommissionRule>(`/products/${id}/commission-rules/${ruleId}`, data).then((r) => r.data),
    removeCommissionRule: (id: string, ruleId: string) =>
      apiClient.delete<{ message: string }>(`/products/${id}/commission-rules/${ruleId}`).then((r) => r.data),
  },

  categories: {
    list: (params: PaginationParams) =>
      apiClient.get<Paginated<Category>>('/categories', { params: buildParams(params) }).then((r) => r.data),
    create: (data: { name: string }) => apiClient.post<Category>('/categories', data).then((r) => r.data),
    update: (id: string, data: { name: string }) =>
      apiClient.patch<Category>(`/categories/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/categories/${id}`).then((r) => r.data),
  },

  inventory: {
    list: (params: PaginationParams & { status?: 'IN_STOCK' | 'OUT_OF_STOCK' }) =>
      apiClient.get<Paginated<InventoryStockRow>>('/inventory', { params: buildParams(params) }).then((r) => r.data),
    ledger: (
      productId: string,
      params: PaginationParams & { dateFrom?: string; dateTo?: string; type?: InventoryLogType },
    ) =>
      apiClient
        .get<Paginated<InventoryLog>>(`/inventory/${productId}/ledger`, { params: buildParams(params) })
        .then((r) => r.data),
    adjust: (data: {
      productId: string;
      direction: 'IN' | 'OUT';
      quantity: number;
      reason: string;
      serials?: string[];
    }) => apiClient.post<Product>('/inventory/adjustment', data).then((r) => r.data),
  },

  purchases: {
    list: (
      params: PaginationParams & { supplierId?: string; dateFrom?: string; dateTo?: string; state?: PurchaseState },
    ) =>
      apiClient
        .get<Paginated<Purchase> & { summary?: PurchaseSummary }>('/purchases', { params: buildParams(params) })
        .then((r) => r.data),
    get: (id: string) => apiClient.get<Purchase>(`/purchases/${id}`).then((r) => r.data),
    create: (data: {
      supplierId: string;
      invoiceNumber: string;
      purchaseDate: string;
      items: { productId: string; quantity: number; unitCost: number; serials?: string[] }[];
      transportCharges?: number;
    }) => apiClient.post<Purchase>('/purchases', data).then((r) => r.data),
    update: (
      id: string,
      data: {
        supplierId: string;
        invoiceNumber: string;
        purchaseDate: string;
        items: { productId: string; quantity: number; unitCost: number; serials?: string[] }[];
        transportCharges?: number;
      },
    ) => apiClient.patch<Purchase>(`/purchases/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/purchases/${id}`).then((r) => r.data),
    cancel: (id: string, data: { reason: string; cancelDate: string }) =>
      apiClient.post<Purchase>(`/purchases/${id}/cancel`, data).then((r) => r.data),
    reinstate: (id: string) => apiClient.post<Purchase>(`/purchases/${id}/reinstate`).then((r) => r.data),
  },

  purchaseReturns: {
    list: (params: PaginationParams & { supplierId?: string; dateFrom?: string; dateTo?: string; linked?: boolean }) =>
      apiClient
        .get<Paginated<PurchaseReturn> & { summary?: { totalAmount: string } }>('/purchase-returns', {
          params: buildParams(params),
        })
        .then((r) => r.data),
    listForPurchase: (purchaseId: string) =>
      apiClient.get<PurchaseReturn[]>(`/purchase-returns/by-purchase/${purchaseId}`).then((r) => r.data),
    get: (id: string) => apiClient.get<PurchaseReturn>(`/purchase-returns/${id}`).then((r) => r.data),
    create: (data: {
      purchaseId?: string;
      supplierId?: string;
      reason: string;
      returnDate: string;
      items: { productId: string; quantity: number; unitCost?: number; serials?: string[] }[];
    }) => apiClient.post<PurchaseReturn>('/purchase-returns', data).then((r) => r.data),
    setSettlement: (id: string, settlement: 'PENDING' | 'CREDIT') =>
      apiClient.patch<PurchaseReturn>(`/purchase-returns/${id}/settlement`, { settlement }).then((r) => r.data),
    setDate: (id: string, returnDate: string) =>
      apiClient.patch<PurchaseReturn>(`/purchase-returns/${id}/date`, { returnDate }).then((r) => r.data),
    receiveReplacement: (
      id: string,
      data: {
        receivedDate: string;
        reference?: string;
        notes?: string;
        items: { productId: string; quantity: number; unitCost: number; serials?: string[] }[];
        idempotencyKey: string;
      },
    ) => apiClient.post<PurchaseReturn>(`/purchase-returns/${id}/replacements`, data).then((r) => r.data),
    update: (
      id: string,
      data: {
        reason: string;
        returnDate: string;
        items: { productId: string; quantity: number; unitCost?: number; serials?: string[] }[];
      },
    ) => apiClient.patch<PurchaseReturn>(`/purchase-returns/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/purchase-returns/${id}`).then((r) => r.data),
    link: (id: string, purchaseId: string) =>
      apiClient.patch<PurchaseReturn>(`/purchase-returns/${id}/link`, { purchaseId }).then((r) => r.data),
    unlink: (id: string) => apiClient.patch<PurchaseReturn>(`/purchase-returns/${id}/unlink`).then((r) => r.data),
    /** What Electro Mart paid per unit (latest bill from the supplier, else any bill, else the product cost). */
    purchasePrices: (productIds: string[], supplierId?: string) =>
      apiClient
        .get<PurchasePrice[]>('/purchase-returns/purchase-prices', {
          params: { productIds: productIds.join(','), ...(supplierId ? { supplierId } : {}) },
        })
        .then((r) => r.data),
  },

  orders: {
    list: (
      params: PaginationParams & {
        status?: OrderStatus;
        dealerId?: string;
        invoiceId?: string;
        dateFrom?: string;
        dateTo?: string;
        missingSerials?: boolean;
      },
    ) => apiClient.get<Paginated<Order>>('/orders', { params: buildParams(params) }).then((r) => r.data),
    get: (id: string) => apiClient.get<Order>(`/orders/${id}`).then((r) => r.data),
    create: (data: {
      dealerId?: string;
      items: OrderItemInput[];
      discountPercentage?: number;
      discountAmount?: number;
      saleDate?: string;
      /** Pay this much of the new invoice from the dealer's wallet. */
      walletCredit?: number;
    }) => apiClient.post<Order>('/orders', data).then((r) => r.data),
    approve: (id: string, discount?: { discountPercentage?: number; discountAmount?: number }) =>
      apiClient.patch<Order>(`/orders/${id}/approve`, discount ?? {}).then((r) => r.data),
    reject: (id: string, reason: string) =>
      apiClient.patch<Order>(`/orders/${id}/reject`, { reason }).then((r) => r.data),
    updateStatus: (id: string, status: 'PACKED' | 'DELIVERED' | 'COMPLETED') =>
      apiClient.patch<Order>(`/orders/${id}/status`, { status }).then((r) => r.data),
    completeDirectly: (id: string) => apiClient.patch<Order>(`/orders/${id}/complete`).then((r) => r.data),
    revertCompletion: (id: string) => apiClient.patch<Order>(`/orders/${id}/revert-completion`).then((r) => r.data),
    updateItems: (id: string, items: { productId: string; quantity: number }[]) =>
      apiClient.patch<Order>(`/orders/${id}/items`, { items }).then((r) => r.data),
    update: (
      id: string,
      data: {
        dealerId: string;
        items: OrderItemInput[];
        discountPercentage?: number;
        discountAmount?: number;
        saleDate?: string;
      },
    ) => apiClient.patch<Order>(`/orders/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/orders/${id}`).then((r) => r.data),
    resetCounter: () =>
      apiClient.post<{ message: string; nextSerial: number }>('/orders/reset-counter').then((r) => r.data),
  },

  invoices: {
    list: (
      params: PaginationParams & {
        paymentStatus?: InvoiceStatusFilter;
        dealerId?: string;
        dateFrom?: string;
        dateTo?: string;
        missingSerials?: boolean;
      },
    ) => apiClient.get<Paginated<Invoice>>('/invoices', { params: buildParams(params) }).then((r) => r.data),
    get: (id: string) => apiClient.get<Invoice>(`/invoices/${id}`).then((r) => r.data),
    outstanding: () => apiClient.get<OutstandingInvoice[]>('/invoices/outstanding').then((r) => r.data),
    useWalletCredit: (id: string, data: { amount: number; note?: string; sourcePaymentId?: string }) =>
      apiClient.post<DealerCreditUse>(`/invoices/${id}/wallet-credit`, data).then((r) => r.data),
    removeWalletCredit: (useId: string) =>
      apiClient.delete<{ message: string }>(`/wallet-credit/${useId}`).then((r) => r.data),
    resetCounter: () =>
      apiClient.post<{ message: string; nextSerial: number }>('/invoices/reset-counter').then((r) => r.data),
  },

  payments: {
    list: (
      params: PaginationParams & {
        mode?: PaymentMode;
        chequeStatus?: ChequeStatus;
        dealerId?: string;
        dateFrom?: string;
        dateTo?: string;
        sortBy?: 'createdAt' | 'chequeDate';
      },
    ) => apiClient.get<Paginated<Payment>>('/payments', { params: buildParams(params) }).then((r) => r.data),
    /** Bank names typed on earlier cheques, with how many records use each. */
    bankNames: () => apiClient.get<{ name: string; count: number }[]>('/payments/bank-names').then((r) => r.data),
    get: (id: string) => apiClient.get<Payment>(`/payments/${id}`).then((r) => r.data),
    create: (data: {
      invoiceId: string;
      amount: number;
      mode: PaymentMode;
      reference?: string;
      paymentDate: string;
      bankName?: string;
      chequeNumber?: string;
      chequeDate?: string;
      chequeCrossed?: boolean;
      collectedDate?: string;
      remarks?: string;
      /** Resend after a 409 POSSIBLE_DUPLICATE the user confirmed. */
      confirmDuplicate?: boolean;
      /** Accept more than is due; the excess goes to the dealer's wallet. */
      excessToWallet?: boolean;
      /** One cheque for several invoices: the extra pays these other invoices now. */
      applyExcessTo?: { invoiceId: string; amount: number }[];
    }) => apiClient.post<Payment>('/payments', data).then((r) => r.data),
    update: (
      id: string,
      data: {
        amount: number;
        mode: PaymentMode;
        reference?: string;
        paymentDate: string;
        bankName?: string;
        chequeNumber?: string;
        chequeDate?: string;
        chequeCrossed?: boolean;
        collectedDate?: string;
        remarks?: string;
        excessToWallet?: boolean;
      },
    ) => apiClient.patch<Payment>(`/payments/${id}`, data).then((r) => r.data),
    remove: (id: string) =>
      apiClient.delete<{ message: string; revisionId?: string }>(`/payments/${id}`).then((r) => r.data),
    /** `revisionId` = the `lastChange.id` the user saw, so a stale or doubled undo is refused (409). */
    undo: (id: string, revisionId?: string) =>
      apiClient.post<Payment>(`/payments/${id}/undo`, revisionId ? { revisionId } : {}).then((r) => r.data),
    listDeleted: (params: PaginationParams) =>
      apiClient
        .get<Paginated<DeletedPayment>>('/payments/deleted', { params: buildParams(params) })
        .then((r) => r.data),
    updateChequeStatus: (id: string, status: ChequeStatus, excessToWallet?: boolean) =>
      apiClient
        .patch<Payment>(`/payments/${id}/cheque-status`, { status, ...(excessToWallet && { excessToWallet }) })
        .then((r) => r.data),
  },

  activityLog: {
    list: (params: PaginationParams & { action?: string; adminId?: string; dateFrom?: string; dateTo?: string }) =>
      apiClient.get<Paginated<ActivityLog>>('/activity-logs', { params: buildParams(params) }).then((r) => r.data),
    admins: () => apiClient.get<{ id: string; name: string }[]>('/activity-logs/admins').then((r) => r.data),
    get: (id: string) => apiClient.get<ActivityLogDetail>(`/activity-logs/${id}`).then((r) => r.data),
    summary: () => apiClient.get<ActivityLogSummary>('/activity-logs/summary').then((r) => r.data),
    actions: () => apiClient.get<{ action: string; count: number }[]>('/activity-logs/actions').then((r) => r.data),
    clearAll: (password: string) =>
      apiClient
        .delete<{ message: string; count: number }>('/activity-logs', { data: { password } })
        .then((r) => r.data),
  },

  dashboard: {
    admin: () => apiClient.get<AdminDashboardSummary>('/dashboard/admin').then((r) => r.data),
    dealer: () => apiClient.get<DealerDashboardSummary>('/dashboard/dealer').then((r) => r.data),
  },

  investors: {
    list: (params: PaginationParams) =>
      apiClient.get<Paginated<Investor>>('/investors', { params: buildParams(params) }).then((r) => r.data),
    get: (id: string) => apiClient.get<Investor>(`/investors/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>) => apiClient.post<Investor>('/investors', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Investor>(`/investors/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/investors/${id}`).then((r) => r.data),
  },

  investments: {
    list: (
      params: PaginationParams & {
        investorId?: string;
        type?: 'DEPOSIT' | 'WITHDRAWAL';
        mode?: PaymentMode;
        chequeState?: 'PENDING' | 'RETURNED';
        dateFrom?: string;
        dateTo?: string;
      },
    ) =>
      apiClient
        .get<Paginated<Investment> & { summary?: InvestmentSummary }>('/investments', { params: buildParams(params) })
        .then((r) => r.data),
    get: (id: string) => apiClient.get<Investment>(`/investments/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>) => apiClient.post<Investment>('/investments', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Investment>(`/investments/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/investments/${id}`).then((r) => r.data),
    updateChequeStatus: (id: string, status: ChequeStatus) =>
      apiClient.patch<Investment>(`/investments/${id}/cheque-status`, { status }).then((r) => r.data),
  },

  refunds: {
    list: (
      params: PaginationParams & {
        party?: RefundParty;
        dealerId?: string;
        supplierId?: string;
        purchaseId?: string;
        mode?: PaymentMode;
        state?: RefundState;
        dateFrom?: string;
        dateTo?: string;
      },
    ) =>
      apiClient
        .get<Paginated<Refund> & { summary?: RefundSummary }>('/refunds', { params: buildParams(params) })
        .then((r) => r.data),
    available: (party: RefundParty, id: string) =>
      apiClient
        .get<{ party: RefundParty; id: string; availableCredit: number }>(
          `/refunds/available/${party === 'DEALER' ? 'dealer' : 'supplier'}/${id}`,
        )
        .then((r) => r.data),
    create: (data: Record<string, unknown>) => apiClient.post<Refund>('/refunds', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Refund>(`/refunds/${id}`, data).then((r) => r.data),
    updateChequeStatus: (id: string, status: ChequeStatus) =>
      apiClient.patch<Refund>(`/refunds/${id}/cheque-status`, { status }).then((r) => r.data),
    cancel: (id: string, reason: string) =>
      apiClient.patch<Refund>(`/refunds/${id}/cancel`, { reason }).then((r) => r.data),
    restore: (id: string) => apiClient.patch<Refund>(`/refunds/${id}/restore`).then((r) => r.data),
  },

  cashAdjustments: {
    list: (params: PaginationParams) =>
      apiClient
        .get<Paginated<CashAdjustment>>('/cash-adjustments', { params: buildParams(params) })
        .then((r) => r.data),
    create: (data: {
      type: 'OPENING_BALANCE' | 'ADJUSTMENT';
      amount: number;
      adjustmentDate: string;
      reason: string;
      evidenceReference: string;
      password: string;
    }) => apiClient.post<CashAdjustment>('/cash-adjustments', data).then((r) => r.data),
    reverse: (id: string, data: { reason: string; password: string }) =>
      apiClient.post<CashAdjustment>(`/cash-adjustments/${id}/reverse`, data).then((r) => r.data),
  },

  expenses: {
    list: (
      params: PaginationParams & {
        dateFrom?: string;
        dateTo?: string;
        kind?: 'COMMISSION' | 'OTHER';
        category?: string;
      },
    ) =>
      apiClient
        .get<Paginated<Expense> & { summary?: ExpenseSummary }>('/expenses', { params: buildParams(params) })
        .then((r) => r.data),
    get: (id: string) => apiClient.get<Expense>(`/expenses/${id}`).then((r) => r.data),
    categories: () => apiClient.get<ExpenseCategory[]>('/expenses/categories').then((r) => r.data),
    createCategory: (name: string) =>
      apiClient.post<ExpenseCategory>('/expenses/categories', { name }).then((r) => r.data),
    deleteCategory: (id: string) => apiClient.delete(`/expenses/categories/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>) => apiClient.post<Expense>('/expenses', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Expense>(`/expenses/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/expenses/${id}`).then((r) => r.data),
  },

  equity: {
    summary: () => apiClient.get<EquitySummary>('/equity').then((r) => r.data),
    history: (
      params: PaginationParams & {
        type?: 'INVESTMENT' | 'WITHDRAWAL' | 'EXPENSE';
        investorId?: string;
        dateFrom?: string;
        dateTo?: string;
      },
    ) =>
      apiClient
        .get<Paginated<EquityHistoryEntry> & { summary?: EquityHistorySummary }>('/equity/history', {
          params: buildParams(params),
        })
        .then((r) => r.data),
  },

  liquidCash: {
    summary: () => apiClient.get<LiquidCashSummary>('/liquid-cash/summary').then((r) => r.data),
    history: (
      params: PaginationParams & {
        type?: LiquidCashEntryType;
        dateFrom?: string;
        dateTo?: string;
      },
    ) =>
      apiClient
        .get<Paginated<LiquidCashHistoryEntry>>('/liquid-cash/history', { params: buildParams(params) })
        .then((r) => r.data),
  },

  creditBalance: {
    summary: () => apiClient.get<CreditBalanceSummary>('/credit-balance/summary').then((r) => r.data),
    history: (
      params: PaginationParams & {
        type?: CreditBalanceEntryType;
        dateFrom?: string;
        dateTo?: string;
      },
    ) =>
      apiClient
        .get<Paginated<CreditBalanceHistoryEntry>>('/credit-balance/history', { params: buildParams(params) })
        .then((r) => r.data),
  },

  balanceSheet: {
    summary: () => apiClient.get<BalanceSheetResponse>('/balance-sheet').then((r) => r.data),
    history: () => apiClient.get<BalanceHistoryResponse>('/balance-sheet/history').then((r) => r.data),
  },

  productUnits: {
    validate: (data: {
      productId: string;
      serials: string[];
      context: SerialContext;
      orderId?: string;
      purchaseId?: string;
    }) => apiClient.post<SerialVerdict[]>('/product-units/validate', data).then((r) => r.data),
    register: (data: {
      productId: string;
      serials: string[];
      purchaseId?: string;
      receivedAt?: string;
      notes?: string;
      idempotencyKey: string;
    }) => apiClient.post<{ registered: number }>('/product-units', data).then((r) => r.data),
    list: (
      params: PaginationParams & {
        productId?: string;
        status?: ProductUnitStatus;
        condition?: ProductUnitCondition;
        purchaseId?: string;
        orderId?: string;
        warranty?: 'ACTIVE' | 'ENDING' | 'EXPIRED';
      },
    ) =>
      apiClient
        .get<Paginated<ProductUnitListRow>>('/product-units', { params: buildParams(params) })
        .then((r) => r.data),
    coverage: (productId?: string) =>
      apiClient
        .get<SerialCoverageRow[]>('/product-units/coverage', { params: buildParams({ productId }) })
        .then((r) => r.data),
    missing: () =>
      apiClient.get<{ productId: string; missing: number }[]>('/product-units/missing').then((r) => r.data),
    unlabelled: (productId: string) =>
      apiClient.get<UnlabelledStock>(`/product-units/unlabelled/${productId}`).then((r) => r.data),
    warrantyReplacements: (params: PaginationParams) =>
      apiClient
        .get<Paginated<WarrantyReplacement>>('/product-units/warranty-replacements', { params: buildParams(params) })
        .then((r) => r.data),
    suggest: (q: string) =>
      apiClient.get<SerialSuggestions>('/product-units/suggest', { params: { q } }).then((r) => r.data),
    scan: (code: string) =>
      apiClient.get<SerialScanResult>(`/product-units/scan/${encodeURIComponent(code)}`).then((r) => r.data),
    get: (id: string) => apiClient.get<UnitDetail>(`/product-units/${id}`).then((r) => r.data),
    update: (
      id: string,
      data: {
        serialNumber?: string;
        notes?: string | null;
        warrantyStartsAt?: string | null;
        warrantyExpiresAt?: string | null;
        /** The day the customer sold the unit: the warranty runs from it for the product's period. */
        customerSoldAt?: string;
        reason?: string;
      },
    ) => apiClient.patch(`/product-units/${id}`, data).then((r) => r.data),
    /** Deletes the serial record only; stock counts and orders are unchanged. */
    remove: (id: string, reason?: string) =>
      apiClient.delete<{ message: string }>(`/product-units/${id}`, { data: { reason } }).then((r) => r.data),
    setCondition: (id: string, data: { condition: ProductUnitCondition; reason: string }) =>
      apiClient.post(`/product-units/${id}/condition`, data).then((r) => r.data),
    warrantySwap: (
      id: string,
      data: { replacementSerial: string; reason: string; faultNote?: string; idempotencyKey: string },
    ) => apiClient.post(`/product-units/${id}/warranty-swap`, data).then((r) => r.data),
    supplierReplacement: (
      id: string,
      data: { serial: string; replacementId?: string; receivedAt: string; notes?: string; idempotencyKey: string },
    ) => apiClient.post<{ newUnitId: string }>(`/product-units/${id}/supplier-replacement`, data).then((r) => r.data),
    orderUnits: (orderId: string) => apiClient.get<OrderUnitLine[]>(`/orders/${orderId}/units`).then((r) => r.data),
    assignOrderUnits: (
      orderId: string,
      data: { lines: { productId: string; serials: string[] }[]; idempotencyKey: string },
    ) =>
      apiClient
        .put<{ added: number; removed: number; registered: number }>(`/orders/${orderId}/units`, data)
        .then((r) => r.data),
  },

  salesReturns: {
    list: (params: PaginationParams) =>
      apiClient
        .get<Paginated<SalesReturn> & { summary?: { totalAmount: string } }>('/sales-returns', {
          params: buildParams(params),
        })
        .then((r) => r.data),
    get: (id: string) => apiClient.get<SalesReturn>(`/sales-returns/${id}`).then((r) => r.data),
    byOrder: (orderId: string) =>
      apiClient.get<SalesReturn[]>(`/sales-returns/by-order/${orderId}`).then((r) => r.data),
    /** Warranty replacement with another product; the invoice changes by price minus the old unit. */
    warrantyExchange: (
      orderId: string,
      data: {
        unitId: string;
        replacementProductId: string;
        replacementSerial: string;
        price: number;
        reason: string;
        faultNote?: string;
        idempotencyKey: string;
      },
    ) =>
      apiClient
        .post<{
          oldUnitId: string;
          newUnitId: string;
          invoiceChange: string;
        }>(`/sales-returns/warranty-exchange/${orderId}`, data)
        .then((r) => r.data),
    create: (data: { orderId: string; reason: string; returnDate: string; items: SalesReturnItemInput[] }) =>
      apiClient.post<SalesReturn>('/sales-returns', data).then((r) => r.data),
    update: (
      id: string,
      data: {
        reason: string;
        returnDate: string;
        items: SalesReturnItemInput[];
      },
    ) => apiClient.patch<SalesReturn>(`/sales-returns/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/sales-returns/${id}`).then((r) => r.data),
    resetCounter: () =>
      apiClient.post<{ message: string; nextSerial: number }>('/sales-returns/reset-counter').then((r) => r.data),
  },

  credits: {
    summary: (params: PaginationParams & { onlyOutstanding?: boolean; state?: CreditState }) =>
      apiClient.get<CreditsSummary>('/credits', { params: buildParams(params) }).then((r) => r.data),
    detail: (supplierId: string) => apiClient.get<SupplierCreditDetail>(`/credits/${supplierId}`).then((r) => r.data),
    statement: (supplierId: string, params: { dateFrom?: string; dateTo?: string }) =>
      apiClient
        .get<SupplierAccountStatement>(`/credits/${supplierId}/statement`, { params: buildParams(params) })
        .then((r) => r.data),
    settlements: (
      supplierId: string,
      params: PaginationParams & {
        mode?: PaymentMode;
        chequeStatus?: ChequeStatus;
        dateFrom?: string;
        dateTo?: string;
        sortBy?: 'paymentDate' | 'chequeDepositDate';
        sortOrder?: 'asc' | 'desc';
        categoryId?: string;
      },
    ) =>
      apiClient
        .get<
          Paginated<SupplierPayment> & {
            categoryCounts?: { categoryId: string | null; count: number; amount: string }[];
            /** All pages of the filtered list: paid total (bounced cheques left out) and the bounced ones. */
            filteredTotals?: { count: number; amount: string; bouncedCount: number; bouncedAmount: string };
          }
        >(`/credits/${supplierId}/settlements`, { params: buildParams(params) })
        .then((r) => r.data),
    paymentCategories: () =>
      apiClient.get<SupplierPaymentCategory[]>('/credits/payment-categories').then((r) => r.data),
    createPaymentCategory: (name: string) =>
      apiClient.post<SupplierPaymentCategory>('/credits/payment-categories', { name }).then((r) => r.data),
    deletePaymentCategory: (id: string) => apiClient.delete(`/credits/payment-categories/${id}`).then((r) => r.data),
    updateSettlementCategory: (paymentId: string, categoryId: string | null) =>
      apiClient
        .patch<SupplierPayment>(`/credits/settlements/${paymentId}/category`, { categoryId })
        .then((r) => r.data),
    createSettlement: (
      supplierId: string,
      data: {
        amount: number;
        mode: PaymentMode;
        reference?: string;
        paymentDate: string;
        chequeDepositDate?: string;
        bankName?: string;
        remarks?: string;
        categoryId?: string;
        confirmDuplicate?: boolean;
      },
    ) => apiClient.post<SupplierPayment>(`/credits/${supplierId}/settlements`, data).then((r) => r.data),
    updateChequeStatus: (paymentId: string, status: ChequeStatus) =>
      apiClient.patch<SupplierPayment>(`/credits/settlements/${paymentId}/status`, { status }).then((r) => r.data),
    deleteSettlement: (paymentId: string) =>
      apiClient.delete<{ message: string }>(`/credits/settlements/${paymentId}`).then((r) => r.data),
  },

  salesAnalysis: {
    list: (params: PaginationParams & { dateFrom?: string; dateTo?: string; dealerId?: string }) =>
      apiClient
        .get<Paginated<SalesAnalysisRow>>('/sales-analysis', { params: buildParams(params) })
        .then((r) => r.data),
    summary: (params: { dateFrom?: string; dateTo?: string; dealerId?: string; search?: string }) =>
      apiClient
        .get<SalesAnalysisSummary>('/sales-analysis/summary', { params: buildParams(params) })
        .then((r) => r.data),
  },

  // Representative Management (version2_changes_backend.md §3): mirrors api.dealers exactly.
  representatives: {
    list: (params: PaginationParams & { status?: string }) =>
      apiClient.get<Paginated<Representative>>('/representatives', { params: buildParams(params) }).then((r) => r.data),
    get: (id: string) => apiClient.get<RepresentativeDetail>(`/representatives/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>) =>
      apiClient
        .post<{ representative: Representative; temporaryPassword?: string }>('/representatives', data)
        .then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Representative>(`/representatives/${id}`, data).then((r) => r.data),
    setStatus: (id: string, status: string) =>
      apiClient.patch<Representative>(`/representatives/${id}/status`, { status }).then((r) => r.data),
    resetPassword: (id: string) =>
      apiClient
        .post<{ representative: Representative; temporaryPassword: string }>(`/representatives/${id}/reset-password`)
        .then((r) => r.data),
    forcePasswordChange: (id: string) =>
      apiClient.post<Representative>(`/representatives/${id}/force-password-change`).then((r) => r.data),
    unlock: (id: string) => apiClient.post<Representative>(`/representatives/${id}/unlock`).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/representatives/${id}`).then((r) => r.data),

    loginHistory: (id: string, params: PaginationParams) =>
      apiClient
        .get<Paginated<RepresentativeLoginHistoryEntry>>(`/representatives/${id}/login-history`, {
          params: buildParams(params),
        })
        .then((r) => r.data),
    activityLog: (id: string, params: PaginationParams) =>
      apiClient
        .get<Paginated<RepActivityLogEntry>>(`/representatives/${id}/activity-log`, { params: buildParams(params) })
        .then((r) => r.data),
    clearActivityLog: (id: string) =>
      apiClient.delete<{ message: string; count: number }>(`/representatives/${id}/activity-log`).then((r) => r.data),
    salesStats: (id: string) =>
      apiClient.get<RepresentativeSalesStats>(`/representatives/${id}/sales-stats`).then((r) => r.data),
    commissionStats: (id: string) =>
      apiClient.get<RepresentativeCommissionStats>(`/representatives/${id}/commission-stats`).then((r) => r.data),
    settlements: (id: string, params: PaginationParams) =>
      apiClient
        .get<Paginated<RepresentativeSettlement>>(`/representatives/${id}/settlements`, { params: buildParams(params) })
        .then((r) => r.data),

    assignedProducts: (id: string) =>
      apiClient.get<ProductAssignment[]>(`/representatives/${id}/assigned-products`).then((r) => r.data),
    assignProduct: (id: string, scopeType: AssignmentScopeType, scopeValue: string) =>
      apiClient
        .post<ProductAssignment>(`/representatives/${id}/assigned-products`, { scopeType, scopeValue })
        .then((r) => r.data),
    removeProductAssignment: (id: string, assignmentId: string) =>
      apiClient
        .delete<{ message: string }>(`/representatives/${id}/assigned-products/${assignmentId}`)
        .then((r) => r.data),

    assignedBanners: (id: string) =>
      apiClient.get<BannerAssignment[]>(`/representatives/${id}/assigned-banners`).then((r) => r.data),
    assignedCustomers: (id: string, params: PaginationParams) =>
      apiClient
        .get<Paginated<Dealer>>(`/representatives/${id}/assigned-customers`, { params: buildParams(params) })
        .then((r) => r.data),
  },

  // Brand module (version2_changes_backend.md §8): mirrors api.categories.
  brands: {
    list: (params: PaginationParams) =>
      apiClient.get<Paginated<Brand>>('/brands', { params: buildParams(params) }).then((r) => r.data),
    get: (id: string) => apiClient.get<Brand>(`/brands/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>) => apiClient.post<Brand>('/brands', data).then((r) => r.data),
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Brand>(`/brands/${id}`, data).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/brands/${id}`).then((r) => r.data),
    uploadLogo: (id: string, file: File) => {
      const form = new FormData();
      form.append('logo', file);
      return apiClient
        .post<Brand>(`/brands/${id}/logo`, form, { headers: { 'Content-Type': undefined } })
        .then((r) => r.data);
    },
    uploadImage: (id: string, file: File) => {
      const form = new FormData();
      form.append('image', file);
      return apiClient
        .post<Brand>(`/brands/${id}/image`, form, { headers: { 'Content-Type': undefined } })
        .then((r) => r.data);
    },
  },

  // Banner module (version2_changes_backend.md §7): admin CMS + representative assignments.
  banners: {
    list: () => apiClient.get<Banner[]>('/banners').then((r) => r.data),
    get: (id: string) => apiClient.get<Banner>(`/banners/${id}`).then((r) => r.data),
    create: (data: Record<string, unknown>, image: File) => {
      const form = new FormData();
      Object.entries(data).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') form.append(key, String(value));
      });
      form.append('image', image);
      return apiClient.post<Banner>('/banners', form, { headers: { 'Content-Type': undefined } }).then((r) => r.data);
    },
    update: (id: string, data: Record<string, unknown>) =>
      apiClient.patch<Banner>(`/banners/${id}`, data).then((r) => r.data),
    setStatus: (id: string, status: 'ACTIVE' | 'INACTIVE') =>
      apiClient.patch<Banner>(`/banners/${id}/status`, { status }).then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ message: string }>(`/banners/${id}`).then((r) => r.data),
    listAssignments: (id: string) =>
      apiClient.get<BannerAssignment[]>(`/banners/${id}/assignments`).then((r) => r.data),
    assign: (
      id: string,
      data: { representativeId: string; priority?: number; startsAt?: string; expiresAt?: string },
    ) => apiClient.post<BannerAssignment>(`/banners/${id}/assignments`, data).then((r) => r.data),
    removeAssignment: (id: string, assignmentId: string) =>
      apiClient.delete<{ message: string }>(`/banners/${id}/assignments/${assignmentId}`).then((r) => r.data),
  },

  // Commission engine + Settlements (version2_changes_backend.md §9-§12): the commission-side
  // mirror of api.credits.
  commission: {
    dashboard: () => apiClient.get<CommissionDashboard>('/commission/dashboard').then((r) => r.data),
    representativeSummary: (id: string) =>
      apiClient
        .get<{
          representativeId: string;
          representativeName: string;
          pendingCommission: string;
          approvedCommission: string;
          settledCommission: string;
          recentSettlements: RepresentativeSettlement[];
        }>(`/commission/representatives/${id}/summary`)
        .then((r) => r.data),
    settlements: (params: PaginationParams & { status?: SettlementStatus; representativeId?: string }) =>
      apiClient
        .get<Paginated<RepresentativeSettlement>>('/commission/settlements', { params: buildParams(params) })
        .then((r) => r.data),
    createSettlement: (data: { representativeId: string; periodStart: string; periodEnd: string }) =>
      apiClient.post<RepresentativeSettlement>('/commission/settlements', data).then((r) => r.data),
    getSettlement: (id: string) =>
      apiClient.get<RepresentativeSettlement>(`/commission/settlements/${id}`).then((r) => r.data),
    approveSettlement: (id: string) =>
      apiClient.patch<RepresentativeSettlement>(`/commission/settlements/${id}/approve`).then((r) => r.data),
    rejectSettlement: (id: string, reason: string) =>
      apiClient.patch<RepresentativeSettlement>(`/commission/settlements/${id}/reject`, { reason }).then((r) => r.data),
    paySettlement: (
      id: string,
      data: { mode: PaymentMode; reference?: string; chequeNumber?: string; bankName?: string; chequeDate?: string },
    ) => apiClient.patch<RepresentativeSettlement>(`/commission/settlements/${id}/pay`, data).then((r) => r.data),
    updateSettlementChequeStatus: (id: string, status: 'CLEARED' | 'RETURNED') =>
      apiClient
        .patch<RepresentativeSettlement>(`/commission/settlements/${id}/cheque-status`, { status })
        .then((r) => r.data),
    receipt: (id: string) =>
      apiClient.get<RepresentativeSettlement>(`/commission/settlements/${id}/receipt`).then((r) => r.data),
    reverseSettlementPayment: (id: string, reason: string) =>
      apiClient
        .patch<RepresentativeSettlement>(`/commission/settlements/${id}/reverse-payment`, { reason })
        .then((r) => r.data),
  },

  // Customer Collection Management (version2_changes_backend.md §14): admin review queue.
  collections: {
    list: (params: PaginationParams & { status?: CollectionStatus; representativeId?: string }) =>
      apiClient
        .get<Paginated<CollectionSubmission>>('/collections', { params: buildParams(params) })
        .then((r) => r.data),
    get: (id: string) => apiClient.get<CollectionSubmission>(`/collections/${id}`).then((r) => r.data),
    confirm: (id: string, invoiceId?: string) =>
      apiClient.patch<CollectionSubmission>(`/collections/${id}/confirm`, { invoiceId }).then((r) => r.data),
    reject: (id: string, reason: string) =>
      apiClient.patch<CollectionSubmission>(`/collections/${id}/reject`, { reason }).then((r) => r.data),
  },

  // Reporting (version2_changes_backend.md §17): 100% read-only aggregation.
  reports: {
    representativePerformance: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient
        .get<RepresentativePerformanceRow[]>('/reports/representative-performance', { params: buildParams(params) })
        .then((r) => r.data),
    collectionPerformance: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient
        .get<CollectionPerformanceRow[]>('/reports/collection-performance', { params: buildParams(params) })
        .then((r) => r.data),
    outstandingByRepresentative: () =>
      apiClient.get<OutstandingByRepresentativeRow[]>('/reports/outstanding-by-representative').then((r) => r.data),
    commissionSummary: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient
        .get<CommissionSummaryRow[]>('/reports/commission-summary', { params: buildParams(params) })
        .then((r) => r.data),
    settlementSummary: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient
        .get<SettlementSummaryRow[]>('/reports/settlement-summary', { params: buildParams(params) })
        .then((r) => r.data),
    overdueCollections: () => apiClient.get<OverdueCollectionRow[]>('/reports/overdue-collections').then((r) => r.data),
    returnedCheques: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient
        .get<ReturnedChequeRow[]>('/reports/returned-cheques', { params: buildParams(params) })
        .then((r) => r.data),
    salesByProduct: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient.get<ProductSalesRow[]>('/reports/sales/product', { params: buildParams(params) }).then((r) => r.data),
    salesByCategory: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient.get<CategorySalesRow[]>('/reports/sales/category', { params: buildParams(params) }).then((r) => r.data),
    salesByRepresentative: (params: { dateFrom?: string; dateTo?: string }) =>
      apiClient
        .get<RepresentativePerformanceRow[]>('/reports/sales/representative', { params: buildParams(params) })
        .then((r) => r.data),
  },

  chequeFlow: {
    list: (params: ChequeFlowFilters & { month?: string }) =>
      apiClient.get<ChequeFlowList>('/cheque-flow', { params: chequeFlowParams(params) }).then((r) => r.data),
    alerts: () => apiClient.get<ChequeFlowAlerts>('/cheque-flow/alerts').then((r) => r.data),
    monthly: (params: ChequeFlowFilters & { from?: string; to?: string }) =>
      apiClient
        .get<ChequeFlowMonthly>('/cheque-flow/monthly', { params: chequeFlowParams(params) })
        .then((r) => r.data),
    options: () => apiClient.get<ChequeFlowOptions>('/cheque-flow/options').then((r) => r.data),
    create: (data: ChequeFlowInput) => apiClient.post<ChequeFlowEntry>('/cheque-flow', data).then((r) => r.data),
    update: (id: string, data: Partial<ChequeFlowInput>) =>
      apiClient.patch<ChequeFlowEntry>(`/cheque-flow/${id}`, data).then((r) => r.data),
    setStatus: (id: string, status: ChequeFlowStatus, clearedDate?: string) =>
      apiClient
        .patch<ChequeFlowEntry>(`/cheque-flow/${id}/status`, { status, ...(clearedDate && { clearedDate }) })
        .then((r) => r.data),
    remove: (id: string) => apiClient.delete<{ id: string }>(`/cheque-flow/${id}`).then((r) => r.data),
    restore: (id: string) => apiClient.post<ChequeFlowEntry>(`/cheque-flow/${id}/restore`).then((r) => r.data),
    previewImport: (rows: ChequeFlowImportRow[], clearedOnChequeDate: boolean) =>
      apiClient
        .post<ChequeFlowImportPreview>('/cheque-flow/imports/preview', { rows, clearedOnChequeDate })
        .then((r) => r.data),
    commitImport: (data: {
      importKey: string;
      fileName: string;
      rows: ChequeFlowImportRow[];
      mapping?: Record<string, unknown>;
      clearedOnChequeDate: boolean;
    }) => apiClient.post<ChequeFlowImportResult>('/cheque-flow/imports', data).then((r) => r.data),
    imports: () => apiClient.get<ChequeFlowImportBatch[]>('/cheque-flow/imports').then((r) => r.data),
    undoImport: (id: string) =>
      apiClient.delete<{ id: string; removed: number }>(`/cheque-flow/imports/${id}`).then((r) => r.data),
  },
};
