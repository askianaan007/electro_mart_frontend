export type Role = 'ADMIN' | 'DEALER';
export type AccountStatus = 'ACTIVE' | 'INACTIVE';
export type OrderStatus = 'PENDING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'PACKED' | 'DELIVERED' | 'COMPLETED';
export type PaymentStatus = 'PAID' | 'PENDING' | 'OVERDUE' | 'PARTIAL';
/** Invoice list filter: the stored statuses plus CHEQUE_PENDING (paid, waiting on a cheque). */
export type InvoiceStatusFilter = PaymentStatus | 'CHEQUE_PENDING';
export type PaymentMode = 'CASH' | 'CHEQUE' | 'BANK_TRANSFER';
export type InventoryLogType = 'PURCHASE' | 'SALE' | 'ADJUSTMENT' | 'RESERVE' | 'RELEASE';
export type StockStatus = 'IN_STOCK' | 'OUT_OF_STOCK';
export type ChequeStatus = 'PENDING' | 'CLEARED' | 'RETURNED';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Paginated<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface PaginationParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface ApiErrorShape {
  statusCode: number;
  error: string;
  message: string | string[];
  path: string;
  timestamp: string;
}

export interface AuthUser {
  id: string;
  role: Role;
  name?: string;
  email?: string;
  businessName?: string;
  username?: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  user: AuthUser;
}

export interface JwtPayload {
  sub: string;
  role: Role;
  email?: string;
  username?: string;
  iat: number;
  exp: number;
}

/** A representative in charge of a customer. */
export interface DealerRepresentative {
  id: string;
  name: string;
  phone: string;
  status: string;
}

export interface Dealer {
  id: string;
  /** Representatives in charge of this customer; a customer can have several. */
  representatives?: DealerRepresentative[];
  businessName: string;
  ownerName: string;
  phone: string;
  email: string | null;
  address: string | null;
  district: string | null;
  username: string;
  creditLimit: string;
  unlimitedCredit: boolean;
  outstandingBalance: string;
  /**
   * What the dealer really owes (negative = credit we hold): outstandingBalance
   * plus invoices of orders not completed yet, which it only picks up at
   * completion. Sent by the admin dealer list/detail.
   */
  balance?: string;
  /** Invoiced orders not completed yet (included in `balance`). */
  pendingInvoices?: string;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DealerDetail extends Dealer {
  summary: {
    totalOrders: number;
    totalInvoices: number;
    lifetimeCompletedValue: string;
  };
}

export interface Supplier {
  id: string;
  name: string;
  contact: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  /** List only: what you owe them (positive) or they owe you (negative). */
  balance?: string;
  purchaseCount?: number;
  lastPurchaseAt?: string | null;
}

export interface Category {
  id: string;
  name: string;
  createdAt: string;
}

export interface ProductImage {
  id: string;
  productId: string;
  url: string;
  publicId: string;
  sortOrder: number;
  createdAt: string;
}

export interface Product {
  id: string;
  productCode: string;
  sku: string | null;
  barcode: string | null;
  name: string;
  brand: string | null;
  category: string | null;
  model: string | null;
  description: string | null;
  imageUrl: string | null;
  images?: ProductImage[];
  costPrice?: string;
  wholesalePrice: string;
  currentStock: number;
  warranty: string | null;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
  isOutOfStock: boolean;
  // Representative Portal merchandising (version2_changes_backend.md §1): additive.
  retailPrice: string | null;
  compareAtPrice: string | null;
  isFeatured: boolean;
  /** Each unit carries a scanned serial (Bar_code_plan.md). Optional per product. */
  trackSerials?: boolean;
  /** Stamps each sold unit's warranty expiry; null = no expiry date. */
  warrantyMonths?: number | null;
}

export interface InventoryStockRow {
  id: string;
  productCode: string;
  name: string;
  currentStock: number;
  updatedAt: string;
  status: StockStatus;
}

export interface InventoryLog {
  id: string;
  productId: string;
  type: InventoryLogType;
  quantityIn: number;
  quantityOut: number;
  balanceAfter: number;
  reference: string | null;
  // Human-readable explanation of what caused this movement (resolved
  // server-side from `reference`, e.g. "Purchase invoice #INV-104, Acme
  // Supplies" or "Order #4521, Acme Store") and, where derivable, who did
  // it ("Admin: Jane", "Rep: John"). Both can be null for older rows the
  // server couldn't resolve an actor for.
  description: string;
  performedBy: string | null;
  createdAt: string;
}

export interface PurchaseItem {
  id: string;
  purchaseId: string;
  productId: string;
  quantity: number;
  unitCost: string;
  lineTotal: string;
  product?: Product;
}

export interface Purchase {
  id: string;
  supplierId: string;
  supplier: Supplier;
  invoiceNumber: string;
  purchaseDate: string;
  totalValue: string;
  transportCharges: string;
  adminId: string;
  admin?: { id: string; name: string; email: string };
  createdAt: string;
  /** Set when the order was called off; its remaining goods went back as a cancellation return. */
  cancelledAt: string | null;
  cancelReason: string | null;
  items: PurchaseItem[];
  purchaseReturns?: { totalAmount: string }[];
  /** Serials registered against this purchase (detail only). */
  units?: PurchaseUnitRow[];
}

export interface PurchaseReturnItem {
  id: string;
  purchaseReturnId: string;
  productId: string;
  product?: Product;
  quantity: number;
  unitCost: string;
  lineTotal: string;
}

export interface PurchaseReturn {
  id: string;
  returnNumber: string;
  purchaseId: string | null;
  purchase?: Purchase | null;
  supplierId: string;
  supplier?: Supplier;
  reason: string;
  totalAmount: string;
  returnDate: string;
  createdAt: string;
  /** Created by cancelling its purchase; undone only by reinstating that purchase. */
  isCancellation: boolean;
  items: PurchaseReturnItem[];
  /** Serial units sent back on this return. */
  units?: {
    id: string;
    productId: string;
    serialNumber: string;
    condition: ProductUnitCondition;
    /** The latest fault noted on the unit, if any. */
    /** The newest event with a fault: a warranty fault note, or a Mark defective / Mark good. */
    events?: { faultNote: string | null; reason?: string | null; type?: string }[];
  }[];
  /** CREDIT: value off what is owed; REPLACEMENT: the supplier sends goods instead. */
  /** PENDING: the supplier has not answered yet. Older rows are CREDIT. */
  settlement?: 'PENDING' | 'CREDIT' | 'REPLACEMENT';
  replacements?: PurchaseReturnReplacement[];
}

/** The price a returned unit is credited at: what Electro Mart paid, never a selling price. */
export interface PurchasePrice {
  productId: string;
  unitCost: string;
  /** SUPPLIER_BILL: latest bill from this supplier; OTHER_BILL: from another supplier; PRODUCT_COST: no bill found. */
  source: 'SUPPLIER_BILL' | 'OTHER_BILL' | 'PRODUCT_COST';
  invoiceNumber: string | null;
  purchaseDate: string | null;
}

/** Goods a supplier sent for a return; may be other products at other prices. */
export interface PurchaseReturnReplacement {
  id: string;
  replacementNumber: string;
  totalAmount: string;
  receivedDate: string;
  reference: string | null;
  notes: string | null;
  items: {
    id: string;
    productId: string;
    product: { id: string; name: string };
    quantity: number;
    unitCost: string;
    lineTotal: string;
  }[];
  units: { id: string; productId: string; serialNumber: string }[];
}

export interface SupplierPayment {
  id: string;
  supplierId: string;
  supplier?: Supplier;
  amount: string;
  mode: PaymentMode;
  reference: string | null;
  paymentDate: string;
  chequeStatus: ChequeStatus | null;
  chequeStatusUpdatedAt: string | null;
  chequeDepositDate: string | null;
  /** Cheque settlements; null on older rows. */
  bankName?: string | null;
  remarks: string | null;
  /** What it was for; null when not set. */
  categoryId?: string | null;
  category?: { id: string; name: string } | null;
  createdAt: string;
}

/** A saved purpose for supplier payments (Transport charge...). */
export interface SupplierPaymentCategory {
  id: string;
  name: string;
  /** List only: payments that use it, any supplier. */
  count?: number;
}

export interface CreditSummaryEntry {
  supplierId: string;
  supplierName: string;
  totalPurchases: string;
  totalTransportCharges: string;
  totalReturns: string;
  /** Goods received in place of returned ones; adds back to the payable. */
  totalReplacements?: string;
  totalSettled: string;
  /** Cash the supplier paid back to clear a credit they owed us. */
  totalRefundsReceived?: string;
  creditBalance: string;
  /** Cheques given but not cleared yet; already counted as paid. */
  pendingCheques?: string;
  pendingChequeCount?: number;
}

export type CreditState = 'OWE' | 'OWED' | 'EVEN';

export interface CreditsSummary {
  entries: CreditSummaryEntry[];
  meta: PaginationMeta;
  totals: {
    totalPurchases: string;
    totalTransportCharges: string;
    totalReturns: string;
    totalReplacements?: string;
    totalSettled: string;
    totalRefundsReceived?: string;
    totalCreditBalance: string;
  };
  summary?: {
    counts: { all: number; owe: number; owed: number; even: number };
    owedToSuppliers: string;
    owedBySuppliers: string;
    pendingCheques: string;
  };
}

export interface SupplierCreditDetail {
  supplier: Supplier;
  totalPurchases: string;
  totalTransportCharges: string;
  totalReturns: string;
  totalReplacements?: string;
  totalSettled: string;
  totalRefundsReceived?: string;
  creditBalance: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  allocatedDiscount: string;
  netLineTotal: string;
  netUnitPrice: string;
  product: Product;
}

export interface Order {
  id: string;
  orderNumber: string;
  dealerId: string;
  dealer: Dealer;
  status: OrderStatus;
  subtotal: string;
  discount: string;
  totalAmount: string;
  rejectReason: string | null;
  approvedByAdminId: string | null;
  approvedAt: string | null;
  rejectedAt: string | null;
  packedAt: string | null;
  deliveredAt: string | null;
  completedAt: string | null;
  createdByAdminId: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItem[];
  invoice: Invoice | null;
  salesReturns?: { totalAmount: string }[];
  /** Detail only: serials per product, safe to show the dealer. */
  serialAnnex?: SerialAnnexGroup[];
  /** Detail only (admin): assigned vs required serials per tracked line. */
  serialProgress?: { productId: string; assigned: number; required: number }[];
  /** Admin list only: tracked units still with the customer that have no serial on the order. */
  serialsMissing?: number;
  /** Detail only: defective units replaced under warranty on this order. */
  warrantyReplacements?: WarrantyReplacement[];
}

/** One defective unit taken back under warranty, and the unit given in its place. */
export interface WarrantyReplacement {
  id: string;
  date: string;
  reason: string | null;
  faultNote: string | null;
  product: { id: string; name: string; productCode: string };
  defective: { id: string; serialNumber: string; status: ProductUnitStatus; condition: ProductUnitCondition };
  replacement: {
    id: string | null;
    serialNumber: string;
    status: ProductUnitStatus | null;
    warrantyExpiresAt: string | null;
    /** The replacement's product; differs from `product` after an exchange for another product. */
    product?: { id: string; name: string } | null;
  } | null;
  /** Exchange for another product: how much the invoice changed. Null for a plain swap. */
  invoiceChange?: string | null;
  order: {
    id: string;
    orderNumber: string;
    dealer: { id: string; businessName: string };
    invoice: { id: string; invoiceNumber: string } | null;
  } | null;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  orderId: string;
  order?: Order;
  dealerId: string;
  dealer?: Dealer;
  subtotal: string;
  discountTotal: string;
  grandTotal: string;
  paymentStatus: PaymentStatus;
  dueDate: string | null;
  createdAt: string;
  payments?: Payment[];
  /** Total value of goods returned against this invoice's order. */
  returnedAmount?: string;
  /** grandTotal minus returnedAmount: what's actually still owed. */
  netGrandTotal?: string;
  /** Detail only: printed as the invoice's serial-number page. */
  serialAnnex?: SerialAnnexGroup[];
  /** Defective units replaced under warranty on this invoice's order. */
  warrantyReplacements?: WarrantyReplacement[];
  /** Wallet credit spent on this invoice; pays it like a payment, but isn't new money. */
  creditUses?: DealerCreditUse[];
  /** Admin list only: when the order was delivered, for the invoices PDF. */
  deliveredAt?: string | null;
  /** Admin list only, when searching: serial numbers on this invoice that matched. */
  matchedSerials?: string[];
  /** List only: tracked units on its order that still have no serial. */
  serialsMissing?: number;
}

export interface DealerCreditUse {
  id: string;
  dealerId: string;
  invoiceId: string;
  amount: string;
  note: string | null;
  createdAt: string;
}

/** Money a dealer paid above their invoices (overpayments, returns on paid invoices), kept for later purchases. */
export interface DealerWallet {
  dealerId: string;
  /** Negative = overdrawn (e.g. a cheque that funded spent credit bounced). */
  balance: number;
  /** Spendable now; excess paid by a pending cheque waits until it clears. */
  available: number;
  pending: number;
  used: number;
  refunded: number;
  standalone: number;
  sources: { invoiceId: string; invoiceNumber: string; excess: number; pending: number }[];
  /** Payments whose extra above their invoice can still pay other invoices, pending cheques included. */
  paymentSources?: {
    paymentId: string;
    invoiceId: string;
    invoiceNumber: string;
    mode: PaymentMode;
    chequeStatus: ChequeStatus | null;
    chequeNumber: string | null;
    bankName: string | null;
    paymentDate: string;
    amount: number;
    left: number;
  }[];
  uses: {
    id: string;
    invoiceId: string;
    invoiceNumber: string;
    amount: number;
    note: string | null;
    createdAt: string;
    /** Set when the credit came from one cheque covering several invoices. */
    sourcePaymentId?: string | null;
  }[];
}

export interface Payment {
  id: string;
  invoiceId: string;
  invoice?: Invoice;
  dealerId: string;
  dealer?: Dealer;
  amount: string;
  mode: PaymentMode;
  reference: string | null;
  paymentDate: string;
  createdAt: string;
  chequeStatus: ChequeStatus | null;
  chequeStatusUpdatedAt: string | null;
  bankName: string | null;
  chequeNumber: string | null;
  chequeDate: string | null;
  collectedDate: string | null;
  remarks: string | null;
  /** Crossed with A/C Payee Only. Missing on payments from older servers. */
  chequeCrossed?: boolean;
  /** Admin list only: the newest change that can still be undone. Send its `id` with the undo. */
  lastChange?: { id: string; action: PaymentChangeAction; createdAt: string } | null;
}

export type PaymentChangeAction = 'UPDATED' | 'CHEQUE_STATUS' | 'DELETED';

/** A deleted payment kept for restore: the payment as it was when deleted. */
export interface DeletedPayment extends Omit<Payment, 'invoice' | 'dealer' | 'lastChange'> {
  deletedAt: string;
  dealer: { id: string; businessName: string } | null;
  invoice: { id: string; invoiceNumber: string; orderId: string } | null;
}

export interface Investor {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  profitSharePercentage: string;
  createdAt: string;
  /** List only: counted money in and out (pending or bounced cheques left out). */
  contributed?: string;
  withdrawn?: string;
  netCapital?: string;
  pendingCheques?: string;
  pendingChequeCount?: number;
  entryCount?: number;
  lastEntryAt?: string | null;
}

export interface InvestmentSummary {
  deposited: { count: number; amount: string };
  withdrawn: { count: number; amount: string };
  net: string;
  pendingCheques: { count: number; amount: string };
  bouncedCheques: number;
}

export interface Investment {
  id: string;
  investorId: string;
  investor?: Investor;
  amount: string;
  mode: PaymentMode;
  investmentDate: string;
  reason: string;
  remarks: string | null;
  /** Cheque entries only. null on a cheque recorded before tracking existed (counts as cleared). */
  chequeStatus: ChequeStatus | null;
  chequeStatusUpdatedAt: string | null;
  chequeNumber: string | null;
  bankName: string | null;
  chequeDate: string | null;
  createdAt: string;
}

export interface Expense {
  id: string;
  description: string;
  amount: string;
  expenseDate: string;
  remarks: string | null;
  createdAt: string;
  /** Set when this expense is a commission settlement's payout; it can't be edited or deleted. */
  representativeSettlement?: { id: string; settlementNumber: string; status: SettlementStatus } | null;
}

/** A saved expense type: a quick pick and a filter (description contains the name). */
export interface ExpenseCategory {
  id: string;
  name: string;
  /** List only: expenses whose description contains the name. */
  count?: number;
  amount?: string;
  lastUsed?: string | null;
}

export interface ExpenseSummary {
  /** Within the search and date filters. */
  total: { count: number; amount: string };
  commission: { count: number; amount: string };
  /** Calendar months, whatever the filters. */
  thisMonth: { count: number; amount: string };
  lastMonth: string;
}

export type RefundParty = 'DEALER' | 'SUPPLIER';

/** Money returned to a dealer who holds a credit, or received from a supplier who owes us one. */
export interface Refund {
  id: string;
  refundNumber: string;
  party: RefundParty;
  dealerId: string | null;
  dealer?: { id: string; businessName: string } | null;
  supplierId: string | null;
  supplier?: { id: string; name: string } | null;
  /** Supplier refunds only: the order the refunded money was paid toward. */
  purchaseId: string | null;
  purchase?: { id: string; invoiceNumber: string } | null;
  amount: string;
  mode: PaymentMode;
  refundDate: string;
  reference: string | null;
  reason: string;
  chequeStatus: ChequeStatus | null;
  chequeStatusUpdatedAt: string | null;
  chequeNumber: string | null;
  bankName: string | null;
  chequeDate: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  createdAt: string;
}

export type CashAdjustmentType = 'OPENING_BALANCE' | 'ADJUSTMENT' | 'SETTLEMENT_REVERSAL';

/** An evidenced change to Liquid Cash with no other source record (opening balance, correction). */
export interface CashAdjustment {
  id: string;
  adjustmentNumber: string;
  type: CashAdjustmentType;
  /** Signed: + adds to Liquid Cash, − takes away. */
  amount: string;
  adjustmentDate: string;
  reason: string;
  evidenceReference: string | null;
  reversalOfId: string | null;
  reversalOf?: { id: string; adjustmentNumber: string } | null;
  reversedBy?: { id: string; adjustmentNumber: string } | null;
  settlementId: string | null;
  settlement?: { id: string; settlementNumber: string } | null;
  admin?: { id: string; name: string } | null;
  createdAt: string;
}

export interface EquityEntry {
  investorId: string;
  investorName: string;
  profitSharePercentage: string;
  totalInvestment: string;
  profitShare: string;
  expenseShare: string;
  equity: string;
}

export interface EquitySummary {
  investorCount: number;
  entries: EquityEntry[];
  totals: {
    totalInvestment: string;
    totalProfit: string;
    percentageTotal: string;
    totalExpenses: string;
    totalEquity: string;
  };
}

export interface EquityHistoryEntry {
  id: string;
  type: 'INVESTMENT' | 'WITHDRAWAL' | 'EXPENSE';
  date: string;
  description: string;
  investorId: string | null;
  investorName: string | null;
  /** Signed: money in positive, money out and expenses negative. With one investor picked, an expense is their share. */
  amount: string;
  /** Expenses only: the whole expense. */
  fullAmount?: string | null;
  createdAt: string;
}

/** Totals over every history row the filters match. */
export interface EquityHistorySummary {
  moneyIn: { count: number; amount: string };
  moneyOut: { count: number; amount: string };
  expenses: { count: number; amount: string };
  /** The picked investor's profit share %, when one is picked. */
  investorShare: string | null;
}

export type LiquidCashEntryType =
  'INVESTMENT' | 'DEALER_PAYMENT' | 'SUPPLIER_PAYMENT' | 'EXPENSE' | 'REFUND' | 'ADJUSTMENT';

export interface LiquidCashSummary {
  balance: number;
  /** Net capital: deposits − withdrawals. */
  totalInvestments: number;
  totalDeposits: number;
  totalWithdrawals: number;
  totalCollected: number;
  totalPaidToSuppliers: number;
  totalExpensesPaid: number;
  totalRefundsPaid: number;
  totalRefundsReceived: number;
  /** Signed sum of corrections and settlement-payout reversals (not the opening balance). */
  totalAdjustments: number;
  openingBalance: number;
  /** Legacy rows dated in the future: not yet in `balance`. */
  scheduled: number;
  pendingDealerCheques: number;
  pendingDealerChequeCount: number;
  pendingSupplierCheques: number;
  pendingSupplierChequeCount: number;
  pendingInvestmentCheques: number;
  pendingWithdrawalCheques: number;
  pendingRefundChequesOut: number;
  pendingRefundChequesIn: number;
  /** Every uncleared cheque coming in. Never net this against pendingOut. */
  pendingIn: number;
  /** Every uncleared cheque going out. */
  pendingOut: number;
}

/** What happened in a Liquid Cash history row. Later events are dated corrections to an earlier entry. */
export type LiquidCashEvent =
  | 'RECORDED'
  | 'EDITED'
  | 'DELETED'
  | 'UNDONE'
  | 'RESTORED'
  | 'CANCELLED'
  | 'CHEQUE_PENDING'
  | 'CHEQUE_CLEARED'
  | 'CHEQUE_RETURNED'
  | 'OPENING_BALANCE'
  | 'OPENING_BALANCE_REVERSAL'
  | 'ADJUSTMENT'
  | 'ADJUSTMENT_REVERSAL'
  | 'SETTLEMENT_REVERSAL'
  | (string & {});

export interface LiquidCashHistoryEntry {
  id: string;
  /** The source record (payment, investment, …), shared by its correction rows. */
  sourceId: string;
  type: LiquidCashEntryType;
  event: LiquidCashEvent;
  /** Dated after now: shown, but not in the current balance. */
  isFuture: boolean;
  status: ChequeStatus | null;
  date: string;
  description: string;
  mode: PaymentMode | null;
  reference: string | null;
  /** Real transaction value, even for a cheque that hasn't cleared (or never will). */
  faceAmount: string;
  /** What actually hit the balance: 0 for an uncleared cheque, else equal to faceAmount. */
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  createdAt: string;
}

export type CreditBalanceEntryType =
  | 'PURCHASE'
  | 'TRANSPORT_CHARGE'
  | 'PURCHASE_RETURN'
  | 'REPLACEMENT'
  | 'SETTLEMENT'
  | 'REFUND'
  // Customer wallet movements: money held for dealers is owed back to them.
  | 'WALLET_CREDIT'
  | 'WALLET_USED'
  | 'WALLET_REFUND'
  | 'WALLET_ADJUSTMENT';

export interface CreditBalanceSummary {
  balance: number;
  supplierPayables?: number;
  supplierReceivables?: number;
  netSupplierPosition?: number;
  totalPurchases: number;
  totalTransportCharges: number;
  totalReturns: number;
  totalReplacements?: number;
  totalSettled: number;
  totalRefundsReceived?: number;
  /** Already included in `balance`; informational: what would bounce back onto the balance if returned. */
  pendingChequeSettlements: number;
  /** Extra money customers paid, kept in their wallets, owed back to them. Not part of `balance`. */
  customerWallets?: number;
  customerWalletDealers?: number;
  /** balance (suppliers) + customerWallets. */
  totalOwed?: number;
}

export interface CreditBalanceHistoryEntry {
  id: string;
  type: CreditBalanceEntryType;
  status: ChequeStatus | null;
  date: string;
  description: string;
  mode: PaymentMode | null;
  reference: string | null;
  /** Real transaction value, even for a settlement cheque that later bounces. */
  faceAmount: string;
  /** What actually hit the balance: 0 for a returned cheque, else equal to faceAmount. */
  amount: string;
  balanceBefore: string;
  balanceAfter: string;
  createdAt: string;
}

export type ReconciliationStatus = 'BALANCED' | 'BALANCED_WITH_KNOWN_TIMING_DIFFERENCE' | 'UNBALANCED';

/**
 * GET /balance-sheet: a live (never historical) Assets/Liabilities/Equity snapshot composed
 * from Liquid Cash, Credit Balance, and Equity. All monetary fields are fixed-2-decimal-place
 * strings (never a JS number); the backend computes everything with Prisma.Decimal and only
 * serializes to string at the API boundary. `null` means the category has no underlying data
 * model at all (see `unsupported`); Commission Payable is real but deliberately excluded from
 * every total (see `memorandum`); see balance_sheet.md in the backend repo for the full
 * accounting specification.
 */
/** One activity entry saved between two balance checks. */
export interface BalanceHistoryAction {
  id: string;
  action: string;
  details: string | null;
  targetId: string | null;
  createdAt: string;
  adminName: string | null;
}

/** A balance check where the unexplained difference moved. */
export interface BalanceHistoryEvent {
  id: string;
  checkedAt: string;
  windowFrom: string | null;
  windowTo: string;
  from: string;
  to: string;
  change: string;
  /** Balance sheet lines that moved, by key, signed. */
  lineChanges: Record<string, string>;
  trigger: string | null;
  activityCount: number;
  actions: BalanceHistoryAction[];
}

/** A stock adjustment typed by hand before tracking started. */
export interface BalanceHandAdjustment {
  at: string;
  productId: string;
  productName: string;
  units: number;
  costPrice: string;
  value: string;
  reason: string | null;
  activityId: string | null;
  adminName: string | null;
  details: string | null;
}

export type BalanceHistoryStep =
  | ({ kind: 'item'; from: string; to: string } & BalanceHandAdjustment)
  | { kind: 'group'; at: string; count: number; firstAt: string; lastAt: string; items: BalanceHandAdjustment[] };

export interface BalanceHistoryResponse {
  trackingSince: string | null;
  lastCheckedAt: string | null;
  unexplained: string | null;
  baselineUnexplained: string | null;
  events: BalanceHistoryEvent[];
  beforeTracking: { cutoff: string; total: string; untraced: string | null; steps: BalanceHistoryStep[] };
  /** Products whose units don't add up; units > 0 = more than the records explain. */
  productGaps: { productId: string; productName: string; costPrice: string; units: number; value: string }[];
}

export interface BalanceSheetResponse {
  asOf: string;
  assets: {
    current: {
      cashAndBank: string;
      /** Stock taken for orders not yet completed, at cost. */
      stockOnOpenOrders: string;
      accountsReceivable: string;
      chequesInHand: string;
      /** Supplier refund cheques received, not yet cleared. */
      refundChequesReceivable?: string;
      inventory: string;
      supplierAdvances: string | null;
      prepaidExpenses: null;
      otherCurrentAssets: null;
      totalCurrentAssets: string;
    };
    nonCurrent: {
      fixedAssets: null;
      accumulatedDepreciation: null;
      totalNonCurrentAssets: string;
    };
    totalAssets: string;
  };
  liabilities: {
    current: {
      accountsPayable: string;
      supplierChequesIssued: string;
      /** Dealer refund cheques written, not yet cleared. */
      refundChequesIssued?: string;
      taxPayable: null;
      accruedExpenses: null;
      /** Customer wallet money, extra paid, owed back until used or refunded. */
      customerAdvances: string | null;
      totalCurrentLiabilities: string;
    };
    nonCurrent: {
      loans: null;
      totalNonCurrentLiabilities: string;
    };
    totalLiabilities: string;
  };
  equity: {
    capitalContributions: string;
    ownerWithdrawals: string;
    accumulatedEarnings: string;
    /** EquityService's total: contributions plus attributed earnings. */
    investorEquity?: string;
    /** Opening balance + cash adjustments. */
    cashAdjustments?: string;
    totalEquity: string;
  };
  summary: {
    totalAssets: string;
    totalLiabilities: string;
    totalEquity: string;
    liabilitiesAndEquity: string;
    rawDifference: string;
  };
  reconciliation: {
    /** Stock and profit use the current cost price, supplier bills their own cost. */
    knownCostPriceDifference: string;
    /** The lines behind knownCostPriceDifference, biggest first. */
    costPriceGaps: {
      source: 'PURCHASE' | 'RETURN' | 'REPLACEMENT';
      documentId: string | null;
      reference: string;
      date: string;
      productId: string;
      productName: string;
      quantity: number;
      unitCost: string;
      costPrice: string;
      /** Signed effect on what the business has less what it owes and the investors' part. */
      difference: string;
    }[];
    knownUnallocatedEquityDifference: string;
    /** Transport charges deducted from payables with no recorded counterpart (see accountingWarnings). */
    knownTransportChargeDifference?: string;
    knownDifference: string;
    unexplainedDifference: string;
    inFlightOrderCount: number;
    investorPercentageTotal: string;
    status: ReconciliationStatus;
  };
  memorandum: {
    commissionPayable: {
      value: string;
      includedInTotals: false;
      pendingOrApprovedLineCount: number;
    };
  };
  counts?: { customerCheques: number; supplierCheques: number; openOrders: number };
  accountingWarnings: string[];
  unsupported: string[];
}

export interface SalesReturnItem {
  id: string;
  salesReturnId: string;
  productId: string;
  product?: Product;
  quantity: number;
  unitPrice: string;
  allocatedDiscount: string;
  lineTotal: string;
}

export interface SalesReturn {
  id: string;
  returnNumber: string;
  orderId: string;
  order?: Order;
  dealerId: string;
  dealer?: Dealer;
  reason: string;
  totalAmount: string;
  returnDate: string;
  createdAt: string;
  items: SalesReturnItem[];
  /** Serial units taken back on this return. */
  serials?: {
    productId: string;
    unitId: string;
    serialNumber: string;
    condition: ProductUnitCondition;
    faultNote: string | null;
  }[];
}

export type ActivityTargetKind =
  | 'ORDER'
  | 'INVOICE'
  | 'CUSTOMER'
  | 'PRODUCT'
  | 'PURCHASE'
  | 'PAYMENT'
  | 'SUPPLIER'
  | 'SUPPLIER_PAYMENT'
  | 'EXPENSE'
  | 'INVESTMENT'
  | 'INVESTOR'
  | 'SALES_RETURN'
  | 'PURCHASE_RETURN'
  | 'REPLACEMENT'
  | 'SERIAL'
  | 'CATEGORY'
  | 'BRAND'
  | 'REPRESENTATIVE'
  | 'CHEQUE'
  | 'CHEQUE_IMPORT'
  | 'REFUND'
  | 'CASH_ADJUSTMENT'
  | 'COMMISSION_SETTLEMENT'
  | 'COMMISSION_RULE'
  | 'BANNER'
  | 'ADMIN';

/** What an activity entry points at, looked up by the server. */
export interface ActivityTarget {
  kind: ActivityTargetKind;
  label: string;
  sublabel: string | null;
  amount: string | null;
  href: string | null;
}

export interface ActivityLog {
  id: string;
  adminId: string;
  admin: { id: string; name: string; email: string };
  action: string;
  targetId: string | null;
  details: string | null;
  createdAt: string;
  /** The record targetId names; null when it was deleted since. */
  target?: ActivityTarget | null;
  /** Records named by id inside details, keyed by that id (lowercase). */
  mentions?: Record<string, ActivityTarget>;
}

/** A serial an activity entry changed, from the serial's own history. */
export interface ActivitySerialChange {
  unitId: string;
  serialNumber: string;
  productName: string;
  /** ProductUnitEventType, e.g. ASSIGNED_TO_ORDER. */
  change: string;
  newlyRegistered: boolean;
}

export interface ActivityLogDetail extends ActivityLog {
  /** Entries about the same record, newest first (at most 30). */
  history: ActivityLog[];
  historyTotal: number;
  /** Serials this entry moved; empty when it moved none. */
  serials?: ActivitySerialChange[];
}

export interface ActivityLogSummary {
  today: number;
  week: number;
  total: number;
  /** Deletions, removals, reversals and undos in the last 7 days. */
  removals: number;
  activeAdmins: number;
}

export interface SalesAnalysisRow {
  orderId: string;
  orderNumber: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  dealerId: string;
  dealerName: string;
  date: string | null;
  sellingPrice: string;
  buyingPrice: string;
  profit: string;
}

export interface SalesAnalysisSummary {
  orderCount: number;
  totalSales: string;
  totalBuying: string;
  totalProfit: string;
  totalExpenses: string;
  /** false when a dealer/search filter is applied; expenses can't be attributed, so netProfit = totalProfit. */
  expensesIncluded?: boolean;
  netProfit: string;
}

export interface AdminDashboardSummary {
  todaysSales: string;
  todaysOrders: number;
  pendingApprovals: number;
  outOfStockItems: number;
  outstandingPayments: string;
  outstandingByDealer: {
    id: string;
    businessName: string;
    ownerName: string;
    phone: string;
    outstandingBalance: string;
    creditLimit: string;
    unlimitedCredit: boolean;
  }[];
  recentOrders: Order[];
  monthlyRevenue: { month: string; revenue: string }[];
  topProducts: { product: { id: string; name: string; productCode: string } | null; quantitySold: number }[];
  netSales: number;
  // null when the percentage-change calculation wouldn't be meaningful
  // (previous period negative, or the sign flipped between periods):
  // render "N/A" rather than doing arithmetic on it.
  netSalesChangePct: number | null;
  totalSalesReturn: number;
  totalSalesReturnChangePct: number | null;
  totalPurchaseReturn: number;
  totalPurchaseReturnChangePct: number | null;
  netPurchase: number;
  netPurchaseChangePct: number | null;
  /** This month's change in Liquid Cash: everything, including capital. */
  netCashFlow: number;
  /** This month's change in Liquid Cash excluding investments, withdrawals and adjustments. */
  operatingCashFlow?: number;
  profit: number;
  profitChangePct: number | null;
  totalExpenses: number;
  totalExpensesChangePct: number | null;
  invoiceDuePayments: number;
  invoiceDuePaymentsChangePct: number | null;
  invoiceDue: string;
  liquidCash: number;
  /** All-time cleared dealer collections (cash/bank-transfer immediately, cheque only once CLEARED). */
  totalCollected: number;
  /** Dealer cheques recorded as payments but not yet cleared by the bank: already off Outstanding Payments, not yet in Total Collected. */
  pendingDealerCheques: number;
  creditBalance: number;
  upcomingCheques: UpcomingCheque[];
  chequesDueCount: number;
  chequesDueTotal: number;
  chequesUpcomingCount: number;
}

export interface UpcomingCheque {
  id: string;
  supplierId: string;
  supplierName: string;
  amount: string;
  reference: string | null;
  chequeDepositDate: string;
  daysUntilDue: number;
  isDue: boolean;
}

export interface DealerDashboardSummary {
  outstandingBalance: string;
  creditLimit: string;
  unlimitedCredit: boolean;
  creditRemaining: string;
  pendingOrders: number;
  recentOrders: Order[];
  recentInvoices: Invoice[];
}

// ---------------------------------------------------------------------------
// Representative Portal (Rep_Portal_DOCUMENTATION.md / version2_changes_backend.md)
// ---------------------------------------------------------------------------

export type RepresentativeStatus = 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'INACTIVE';
export type AssignmentScopeType = 'CATEGORY' | 'PRODUCT' | 'BRAND' | 'CAMPAIGN';
export type CommissionType = 'PERCENTAGE' | 'FIXED';
export type CommissionLineStatus = 'PENDING' | 'APPROVED' | 'SETTLED' | 'REVERSED';
export type SettlementStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'PAID' | 'REVERSED';
export type CollectionStatus = 'PENDING_VERIFICATION' | 'CONFIRMED' | 'REJECTED';
export type BannerLinkType = 'NONE' | 'CATEGORY' | 'PRODUCT' | 'BRAND' | 'EXTERNAL_URL';

export interface Representative {
  id: string;
  name: string;
  phone: string;
  email: string;
  username: string;
  nicOrEmployeeId: string | null;
  address: string | null;
  joiningDate: string;
  status: RepresentativeStatus;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface RepresentativeDetail extends Representative {
  summary: {
    totalCustomers: number;
    totalOrders: number;
    lifetimeCompletedValue: string;
  };
}

export interface RepresentativeSalesStats {
  todaysOrders: number;
  monthlyOrders: number;
  pendingOrders: number;
  completedOrders: number;
  revenue: string;
}

export interface RepresentativeCommissionStats {
  pendingCommission: string;
  approvedCommission: string;
  paidCommission: string;
}

export interface RepresentativeLoginHistoryEntry {
  id: string;
  representativeId: string;
  success: boolean;
  failureReason: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  loginAt: string;
}

export interface RepActivityLogEntry {
  id: string;
  representativeId: string;
  action: string;
  targetId: string | null;
  details: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  deviceType: string | null;
  createdAt: string;
}

export interface ProductAssignment {
  id: string;
  representativeId: string;
  scopeType: AssignmentScopeType;
  scopeValue: string;
  createdAt: string;
}

export interface Banner {
  id: string;
  imageUrl: string;
  publicId: string;
  title: string | null;
  subtitle: string | null;
  ctaLabel: string | null;
  linkType: BannerLinkType;
  linkValue: string | null;
  sortOrder: number;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface BannerAssignment {
  id: string;
  representativeId: string;
  bannerId: string;
  banner: Banner;
  priority: number;
  startsAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface Brand {
  id: string;
  name: string;
  logoUrl: string | null;
  logoPublicId: string | null;
  imageUrl: string | null;
  imagePublicId: string | null;
  description: string | null;
  sortOrder: number;
  isFeatured: boolean;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CommissionRule {
  id: string;
  productId: string;
  type: CommissionType;
  value: string;
  startDate: string;
  endDate: string | null;
  isCampaign: boolean;
  campaignName: string | null;
  createdByAdminId: string;
  createdAt: string;
}

export interface CommissionLedgerEntry {
  id: string;
  representativeId: string;
  orderId: string;
  order?: { id: string; orderNumber: string };
  orderItemId: string;
  productId: string;
  product?: { id: string; name: string; productCode: string };
  commissionRuleId: string | null;
  amount: string;
  status: CommissionLineStatus;
  settlementId: string | null;
  createdAt: string;
}

export interface RepresentativeSettlement {
  id: string;
  settlementNumber: string;
  representativeId: string;
  representative?: { id: string; name: string; email: string; phone?: string };
  periodStart: string;
  periodEnd: string;
  totalCommission: string;
  status: SettlementStatus;
  mode: PaymentMode | null;
  chequeStatus: ChequeStatus | null;
  chequeNumber: string | null;
  bankName: string | null;
  chequeDate: string | null;
  expenseId: string | null;
  approvedByAdminId: string | null;
  approvedAt: string | null;
  rejectedReason: string | null;
  /** How a cash/bank-transfer payout was made (receipt or transfer reference). */
  reference?: string | null;
  reversedAt?: string | null;
  reversalReason?: string | null;
  paidAt: string | null;
  createdAt: string;
  lines?: CommissionLedgerEntry[];
}

export interface CommissionDashboard {
  pendingCommission: string;
  approvedCommission: string;
  settledCommission: string;
  pendingSettlementsCount: number;
  paidThisMonthCount: number;
  paidThisMonthTotal: string;
}

export interface CollectionSubmission {
  id: string;
  representativeId: string;
  representative?: { id: string; name: string; email: string };
  customerId: string;
  customer?: { id: string; businessName: string; ownerName: string };
  invoiceId: string | null;
  invoice?: { id: string; invoiceNumber: string; grandTotal: string; paymentStatus: PaymentStatus };
  amount: string;
  mode: PaymentMode;
  chequeNumber: string | null;
  bankName: string | null;
  chequeDate: string | null;
  collectionDate: string;
  notes: string | null;
  chequeImageUrl: string | null;
  status: CollectionStatus;
  verifiedByAdminId: string | null;
  verifiedAt: string | null;
  rejectedReason: string | null;
  resultingPaymentId: string | null;
  createdAt: string;
}

export interface RepresentativePerformanceRow {
  representativeId: string;
  representativeName: string;
  orderCount: number;
  revenue: string;
}

export interface CollectionPerformanceRow {
  representativeId: string;
  representativeName: string;
  confirmed: number;
  rejected: number;
  pending: number;
  confirmedAmount: string;
}

export interface OutstandingByRepresentativeRow {
  representativeId: string;
  representativeName: string;
  customerCount: number;
  outstandingBalance: string;
}

export interface CommissionSummaryRow {
  representativeId: string;
  representativeName: string;
  pending: string;
  approved: string;
  settled: string;
  reversed: string;
}

export interface SettlementSummaryRow {
  status: SettlementStatus;
  count: number;
  totalCommission: string;
}

export interface OverdueCollectionRow {
  orderId: string;
  orderNumber: string;
  customerName: string;
  representativeId: string | null;
  representativeName: string;
  invoiceNumber: string;
  outstandingAmount: string;
  overdueDays: number;
}

export interface ReturnedChequeRow {
  paymentId: string;
  customerName: string;
  invoiceNumber: string | null;
  representativeId: string | null;
  representativeName: string | null;
  chequeNumber: string | null;
  bankName: string | null;
  amount: string;
  chequeStatusUpdatedAt: string | null;
}

export interface ProductSalesRow {
  productId: string;
  productName: string;
  productCode: string;
  quantitySold: number;
  revenue: string;
  orderLineCount: number;
}

export interface CategorySalesRow {
  category: string;
  quantitySold: number;
  revenue: string;
}

// ---------------------------------------------------------------------------
// Serial tracking (Bar_code_plan.md)
// ---------------------------------------------------------------------------

export type ProductUnitStatus = 'IN_STOCK' | 'ALLOCATED' | 'SOLD' | 'RETURNED_TO_SUPPLIER' | 'WRITTEN_OFF';
export type ProductUnitCondition = 'GOOD' | 'DEFECTIVE';
export type ProductUnitSource = 'PURCHASE' | 'REPLACEMENT' | 'OPENING_STOCK';
export type ProductUnitEventType =
  | 'REGISTERED'
  | 'SERIAL_CORRECTED'
  | 'ASSIGNED_TO_ORDER'
  | 'UNASSIGNED_FROM_ORDER'
  | 'MARKED_SOLD'
  | 'RETURNED_BY_DEALER'
  | 'DEALER_RETURN_REVERSED'
  | 'RETURNED_TO_SUPPLIER'
  | 'SUPPLIER_RETURN_REVERSED'
  | 'SUPPLIER_RETURN_RELINKED'
  | 'MARKED_DEFECTIVE'
  | 'MARKED_GOOD'
  | 'WARRANTY_SWAP_OUT'
  | 'WARRANTY_SWAP_IN'
  | 'WRITTEN_OFF'
  | 'WRITE_OFF_REVERSED'
  | 'WARRANTY_UPDATED'
  | 'RELEASED_BY_DATA_CLEAR';

export type SerialContext = 'RECEIVE' | 'ASSIGN' | 'SALES_RETURN' | 'PURCHASE_RETURN' | 'WRITE_OFF';

export type SerialVerdictCode =
  | 'OK'
  | 'NEW_WILL_REGISTER'
  | 'INVALID_FORMAT'
  | 'DUPLICATE_IN_REQUEST'
  | 'ALREADY_EXISTS'
  | 'IS_MODEL_BARCODE'
  | 'NOT_REGISTERED'
  | 'ALREADY_ON_ORDER'
  | 'NOT_IN_STOCK'
  | 'DEFECTIVE'
  | 'NOT_ON_THIS_ORDER'
  | 'OTHER_PURCHASE';

export interface SerialVerdict {
  input: string;
  serialNumber: string | null;
  code: SerialVerdictCode;
  ok: boolean;
  message: string;
  unitId?: string;
}

export interface PurchaseUnitRow {
  id: string;
  productId: string;
  serialNumber: string;
  status: ProductUnitStatus;
  condition: ProductUnitCondition;
}

export interface SerialAnnexGroup {
  productId: string;
  productName: string;
  brand: string | null;
  model: string | null;
  serials: {
    id: string;
    serialNumber: string;
    status: ProductUnitStatus;
    warrantyExpiresAt: string | null;
    replacesSerial: string | null;
  }[];
}

export interface ProductUnit {
  id: string;
  productId: string;
  serialNumber: string;
  serialKey: string;
  status: ProductUnitStatus;
  condition: ProductUnitCondition;
  source: ProductUnitSource;
  replacesUnitId: string | null;
  purchaseId: string | null;
  replacementId: string | null;
  receivedAt: string;
  orderId: string | null;
  allocatedAt: string | null;
  soldAt: string | null;
  warrantyStartsAt: string | null;
  warrantyExpiresAt: string | null;
  warrantyManual: boolean;
  purchaseReturnId: string | null;
  notes: string | null;
  createdByAdminId: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProductUnitListRow extends ProductUnit {
  product: { id: string; name: string; brand: string | null; model: string | null; productCode: string };
  order: { id: string; orderNumber: string; dealer: { businessName: string } } | null;
  purchase: { id: string; invoiceNumber: string; supplier?: { id: string; name: string } } | null;
}

export type UnitTone = 'success' | 'info' | 'warning' | 'purple' | 'muted';

export interface UnitStatusSummary {
  tone: UnitTone;
  headline: string;
  subline: string;
}

/** Suggestions while typing a code on the scan page. */
export interface SerialSuggestions {
  query: string;
  units: {
    id: string;
    serialNumber: string;
    status: ProductUnitStatus;
    condition: ProductUnitCondition;
    product: { id: string; name: string; productCode: string };
    order: { orderNumber: string; dealer: { businessName: string } } | null;
  }[];
  products: {
    id: string;
    name: string;
    productCode: string;
    barcode: string | null;
    currentStock: number;
    trackSerials: boolean;
  }[];
}

export type SerialScanResult =
  | {
      kind: 'UNIT';
      code: string;
      units: {
        id: string;
        serialNumber: string;
        status: ProductUnitStatus;
        condition: ProductUnitCondition;
        product: { id: string; name: string; brand: string | null; model: string | null };
        statusSummary: UnitStatusSummary;
      }[];
    }
  | {
      kind: 'PRODUCT';
      code: string;
      product: {
        id: string;
        name: string;
        brand: string | null;
        model: string | null;
        productCode: string;
        barcode: string | null;
        currentStock: number;
        trackSerials: boolean;
      } | null;
    }
  | { kind: 'NONE'; code: string };

export interface ProductUnitEvent {
  id: string;
  unitId: string;
  type: ProductUnitEventType;
  documentId: string | null;
  documentRef: string | null;
  partyName: string | null;
  reason: string | null;
  faultNote: string | null;
  statusAfter: ProductUnitStatus;
  conditionAfter: ProductUnitCondition;
  eventDate: string;
  amount: string | null;
  details: string | null;
  adminId: string;
  adminName: string;
  createdAt: string;
}

export interface UnitCustomerReturn {
  eventId: string;
  salesReturnId: string | null;
  documentRef: string | null;
  documentDeleted: boolean;
  returnNumber: string | null;
  returnDate: string;
  order: { id: string; orderNumber: string; invoice: { id: string; invoiceNumber: string } | null } | null;
  dealer: { id: string | null; businessName: string | null };
  reasonAtTime: string | null;
  reasonNow: string | null;
  reasonEdited: boolean;
  faultNote: string | null;
  condition: ProductUnitCondition;
  creditedAmount: string | null;
  recordedBy: string;
  recordedAt: string;
  reversed: boolean;
  next: { type: ProductUnitEventType; documentRef: string | null; eventDate: string; documentId: string | null } | null;
}

export interface UnitSupplierReturn {
  eventId: string;
  purchaseReturnId: string | null;
  documentDeleted: boolean;
  returnNumber: string | null;
  returnDate: string;
  supplier: { id: string | null; name: string | null; phone: string | null };
  purchase: { id: string; invoiceNumber: string; cancelReason: string | null } | null;
  isCancellation: boolean;
  reasonAtTime: string | null;
  reasonNow: string | null;
  reasonEdited: boolean;
  condition: ProductUnitCondition;
  unitCost: string | null;
  recordedBy: string;
  recordedAt: string;
  reversed: boolean;
  replacement:
    | {
        state: 'RECEIVED';
        unit: {
          id: string;
          serialNumber: string;
          status: ProductUnitStatus;
          receivedAt: string;
          source: ProductUnitSource;
        };
      }
    | { state: 'AWAITING'; days: number }
    | null;
}

export interface UnitDetail {
  unit: ProductUnit & {
    createdByAdminName: string | null;
    product: Product & { warrantyMonths: number | null };
    purchase: (Purchase & { supplier: Supplier }) | null;
    replacement: { id: string; replacementNumber: string; receivedDate: string } | null;
    purchaseReturn: (PurchaseReturn & { supplier: Supplier }) | null;
    replacesUnit: { id: string; serialNumber: string; status: ProductUnitStatus } | null;
    replacedBy: {
      id: string;
      serialNumber: string;
      status: ProductUnitStatus;
      receivedAt: string;
      source: ProductUnitSource;
    } | null;
  };
  statusSummary: UnitStatusSummary;
  warranty: {
    startsAt: string | null;
    expiresAt: string | null;
    months: number | null;
    text: string | null;
    manual: boolean;
    state: 'NOT_SET' | 'VALID' | 'EXPIRED';
    daysLeft: number | null;
  };
  currentSale: {
    order: {
      id: string;
      orderNumber: string;
      status: OrderStatus;
      approvedAt: string | null;
      deliveredAt: string | null;
      completedAt: string | null;
    };
    invoice: {
      id: string;
      invoiceNumber: string;
      paymentStatus: PaymentStatus;
      dueDate: string | null;
      createdAt: string;
    } | null;
    dealer: Dealer;
    rep: { id: string; name: string; phone: string | null } | null;
    unitPrice: string | null;
    netUnitPrice: string | null;
  } | null;
  customerReturns: UnitCustomerReturn[];
  supplierReturns: UnitSupplierReturn[];
  swaps: {
    type: 'WARRANTY_SWAP_OUT' | 'WARRANTY_SWAP_IN';
    eventDate: string;
    reason: string | null;
    faultNote: string | null;
    documentRef: string | null;
    partyName: string | null;
    details: string | null;
    recordedBy: string;
  }[];
  writeOff: { eventDate: string; reason: string | null; recordedBy: string } | null;
  previousSales: {
    orderId: string | null;
    documentRef: string | null;
    partyName: string | null;
    eventDate: string;
    amount: string | null;
  }[];
  timeline: ProductUnitEvent[];
}

export interface SerialCoverageRow {
  id: string;
  name: string;
  productCode: string;
  trackSerials: boolean;
  currentStock: number;
  reserved: number;
  held: number;
  serialsHeld: number;
  /** Physical units on the shelf without a serial yet (never negative unless `problem`). */
  gap: number;
  inStock: number;
  defectiveInStock: number;
  allocated: number;
  sold: number;
  returnedToSupplier: number;
  writtenOff: number;
  problem: boolean;
}

/** Pieces of one product still without a serial, and the purchases with room for one. */
export interface UnlabelledStock {
  productId: string;
  name: string;
  currentStock: number;
  missing: number;
  purchases: {
    id: string;
    invoiceNumber: string;
    purchaseDate: string;
    supplierName: string;
    quantity: number;
    registered: number;
    room: number;
  }[];
}

export interface OrderUnitLine {
  productId: string;
  product: {
    id: string;
    name: string;
    brand: string | null;
    model: string | null;
    trackSerials: boolean;
    warrantyMonths: number | null;
  };
  quantity: number;
  returnedQty: number;
  /** Units still with the buyer: the most serials this line can carry. */
  required: number;
  assigned: {
    id: string;
    serialNumber: string;
    status: ProductUnitStatus;
    condition: ProductUnitCondition;
    warrantyExpiresAt: string | null;
    replacesSerial: string | null;
  }[];
}

// ---- Cheque Flow (planning register, never touches payments or balances) ----

export type ChequeFlowDirection = 'RECEIVABLE' | 'PAYABLE';
export type ChequeFlowStatus = 'PENDING' | 'CLEARED' | 'BOUNCED' | 'CANCELLED';
export type ChequeFlowDueState = 'overdue' | 'today' | 'soon' | null;

/** Where a cheque was recorded: this page, Payments, Credits (settlements) or Refunds. */
export type ChequeFlowSource = 'MANUAL' | 'PAYMENT' | 'SETTLEMENT' | 'REFUND';

export interface ChequeFlowEntry {
  /** MANUAL: the entry id. Linked rows: prefixed ("pay_…", "set_…", "ref_…"). */
  id: string;
  source: ChequeFlowSource;
  /** The id in its own table (payment / settlement / refund id). */
  sourceId: string;
  sourceLabel: string;
  /** e.g. "Refund to customer", "Advance payment". */
  kindLabel: string | null;
  /** Linked rows: the page where they're edited or deleted. */
  link: string | null;
  /** Statuses it may move to now, by its source page's rules. */
  allowedStatuses: ChequeFlowStatus[];
  /** A manual cheque also recorded in Payments/Credits/Refunds: shown, not counted. */
  duplicateOf: { source: ChequeFlowSource; id: string; label: string } | null;
  direction: ChequeFlowDirection;
  /** Text, leading zeros kept. */
  chequeNumber: string | null;
  bankName: string;
  /** YYYY-MM-DD */
  chequeDate: string;
  partyName: string;
  invoiceRef: string | null;
  amount: number;
  status: ChequeFlowStatus;
  clearedDate: string | null;
  remarks: string | null;
  importBatchId: string | null;
  createdAt: string;
  updatedAt: string;
  /** PENDING only: past its date, due today, or within 7 days. */
  dueState: ChequeFlowDueState;
  daysOverdue: number;
}

export interface ChequeFlowSideTotals {
  /** Pending + cleared; bounced and cancelled are kept out. */
  total: number;
  pending: number;
  cleared: number;
  bounced: number;
  cancelled: number;
  count: number;
  pendingCount: number;
  clearedCount: number;
  bouncedCount: number;
  cancelledCount: number;
}

export interface ChequeFlowSummary {
  receivable: ChequeFlowSideTotals;
  payable: ChequeFlowSideTotals;
  /** Pending customer − pending supplier. Negative = additional funds required. */
  netPending: number;
}

export interface ChequeFlowTimelineDay {
  date: string;
  receipts: number;
  payments: number;
  net: number;
  cumulative: number;
  shortfall: boolean;
}

export interface ChequeFlowList {
  month: string | null;
  today: string;
  filtered: boolean;
  truncated: boolean;
  /** Manual cheques also recorded in Payments/Credits/Refunds (listed, not counted). */
  duplicates: number;
  entries: ChequeFlowEntry[];
  summary: ChequeFlowSummary;
  timeline: ChequeFlowTimelineDay[];
}

export interface ChequeFlowAlertGroup {
  entries: ChequeFlowEntry[];
  receivable: number;
  payable: number;
}

export interface ChequeFlowAlerts {
  today: string;
  overdue: ChequeFlowAlertGroup;
  dueToday: ChequeFlowAlertGroup;
  dueSoon: ChequeFlowAlertGroup;
}

export interface ChequeFlowMonth {
  month: string;
  receipts: number;
  receiptsPending: number;
  receiptsCleared: number;
  payments: number;
  paymentsPending: number;
  paymentsCleared: number;
  net: number;
  netPending: number;
}

export interface ChequeFlowMonthly {
  from: string;
  to: string;
  filtered: boolean;
  months: ChequeFlowMonth[];
}

export interface ChequeFlowOptions {
  banks: string[];
  customers: string[];
  suppliers: string[];
  customerSuggestions: string[];
  supplierSuggestions: string[];
}

export interface ChequeFlowFilters {
  source?: ChequeFlowSource;
  direction?: ChequeFlowDirection;
  status?: ChequeFlowStatus[];
  bank?: string;
  customer?: string;
  supplier?: string;
  search?: string;
}

export interface ChequeFlowInput {
  direction: ChequeFlowDirection;
  chequeNumber?: string;
  bankName: string;
  chequeDate: string;
  partyName: string;
  invoiceRef?: string;
  amount: number;
  status?: ChequeFlowStatus;
  clearedDate?: string;
  remarks?: string;
}

/** A spreadsheet row after column mapping, sent as-is, checked by the server. */
export interface ChequeFlowImportRow {
  sourceRow?: number;
  direction: ChequeFlowDirection;
  chequeNumber?: string | number | null;
  bankName?: string | number | null;
  chequeDate?: string | null;
  partyName?: string | number | null;
  invoiceRef?: string | number | null;
  amount?: string | number | null;
  status?: string | number | null;
  clearedDate?: string | null;
  remarks?: string | number | null;
}

export interface ChequeFlowImportRowResult {
  index: number;
  sourceRow: number | null;
  result: 'ready' | 'duplicate' | 'error';
  errors: string[];
  warnings: string[];
  duplicateOf?: 'register' | 'file' | 'linked';
  entry?: Omit<ChequeFlowEntry, 'id' | 'importBatchId' | 'createdAt' | 'updatedAt' | 'dueState' | 'daysOverdue'>;
}

export interface ChequeFlowImportPreview {
  rows: ChequeFlowImportRowResult[];
  ready: number;
  duplicates: number;
  errors: number;
}

export interface ChequeFlowImportResult {
  importId: string;
  inserted: number;
  skipped: number;
  replayed: boolean;
}

export interface ChequeFlowImportBatch {
  id: string;
  fileName: string;
  inserted: number;
  skipped: number;
  undoneAt: string | null;
  createdAt: string;
}

/** One invoice with money still due, for the dealer dues report. */
export interface OutstandingInvoice {
  invoiceId: string;
  invoiceNumber: string;
  dealer: {
    id: string;
    businessName: string;
    ownerName: string | null;
    phone: string | null;
    /** Representatives in charge of the customer; empty when Electro Mart looks after them. */
    representatives?: { id: string; name: string }[];
  };
  invoiceDate: string;
  deliveredAt: string | null;
  /** Grand total less returns. */
  amount: number;
  paid: number;
  due: number;
}

/** Refunds list filter: active, cancelled, or cheques not yet cleared. */
export type RefundState = 'ACTIVE' | 'CANCELLED' | 'CHEQUE_PENDING';

/** Totals over every refund matching the filters (party aside), not one page. */
export interface RefundSummary {
  paidOut: { count: number; amount: string };
  received: { count: number; amount: string };
  chequesPending: { count: number; amount: string };
  cancelled: { count: number };
}

/** Purchases list filter: open orders, ones with goods sent back, or called off. */
export type PurchaseState = 'ACTIVE' | 'RETURNS' | 'CANCELLED';

/** Totals over every purchase matching the filters (state aside). */
export interface PurchaseSummary {
  active: { count: number; value: string };
  withReturns: { count: number; value: string };
  cancelled: { count: number };
}

export type StatementEntryType =
  'INVOICE' | 'TRANSPORT' | 'RETURN' | 'REPLACEMENT' | 'CHEQUE' | 'BOUNCED' | 'TRANSFER' | 'CASH' | 'REFUND';

export interface StatementEntry {
  date: string;
  reference: string;
  type: StatementEntryType;
  description: string;
  mode: string;
  quantity: number | null;
  unitPrice: number | null;
  debit: number;
  credit: number;
  balance: number;
}

/** GET /credits/:supplierId/statement: ledger on a cleared basis, then pending cheques. */
export interface SupplierAccountStatement {
  supplier: Pick<Supplier, 'id' | 'name' | 'contact' | 'phone' | 'email' | 'address'>;
  statementDate: string;
  dateFrom: string | null;
  openingBalance: number;
  entries: StatementEntry[];
  totals: { debit: number; credit: number; closing: number };
  pending: { date: string; reference: string; description: string; mode: string; amount: number; balance: number }[];
  summary: {
    invoiced: { count: number; amount: number };
    returns: { count: number; amount: number };
    replacements: { count: number; amount: number };
    netPurchase: number;
    transport: { count: number; amount: number };
    chequesIssued: { count: number; amount: number };
    chequesBounced: { count: number; amount: number };
    transfers: { count: number; amount: number };
    refunds: { count: number; amount: number };
    paymentsCleared: { count: number; amount: number };
    balanceCleared: number;
    pendingCheques: { count: number; amount: number };
    balanceAfterPending: number;
  };
}
