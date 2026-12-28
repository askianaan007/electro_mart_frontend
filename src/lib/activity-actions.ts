import {
  Barcode,
  Box,
  Building2,
  FileCheck2,
  type LucideIcon,
  PiggyBank,
  Receipt,
  Settings2,
  ShoppingCart,
  Truck,
  Undo2,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import type { ActivityTargetKind } from '@/lib/api/types';

/**
 * How the activity log names and groups what admins did. Every action the
 * backend writes has a label here; a new one still reads fine through
 * `actionLabel`'s fallback and lands in its module by keyword.
 */

export type ActivityModuleKey =
  | 'orders'
  | 'payments'
  | 'serials'
  | 'purchases'
  | 'returns'
  | 'suppliers'
  | 'cheques'
  | 'expenses'
  | 'investments'
  | 'customers'
  | 'products'
  | 'representatives'
  | 'system';

export interface ActivityModule {
  key: ActivityModuleKey;
  label: string;
  icon: LucideIcon;
  /** Icon chip colours. */
  chip: string;
}

export const ACTIVITY_MODULES: ActivityModule[] = [
  { key: 'orders', label: 'Orders', icon: ShoppingCart, chip: 'bg-primary/10 text-primary' },
  { key: 'payments', label: 'Payments', icon: Wallet, chip: 'bg-success/10 text-success' },
  { key: 'serials', label: 'Serials', icon: Barcode, chip: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
  { key: 'purchases', label: 'Purchases', icon: Truck, chip: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400' },
  {
    key: 'returns',
    label: 'Returns and refunds',
    icon: Undo2,
    chip: 'bg-orange-500/10 text-orange-600 dark:text-orange-400',
  },
  { key: 'suppliers', label: 'Suppliers', icon: Building2, chip: 'bg-teal-500/10 text-teal-600 dark:text-teal-400' },
  { key: 'cheques', label: 'Cheques', icon: FileCheck2, chip: 'bg-cyan-500/10 text-cyan-700 dark:text-cyan-400' },
  { key: 'expenses', label: 'Expenses', icon: Receipt, chip: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
  {
    key: 'investments',
    label: 'Investments',
    icon: PiggyBank,
    chip: 'bg-purple-500/10 text-purple-600 dark:text-purple-400',
  },
  { key: 'customers', label: 'Customers', icon: Users, chip: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
  { key: 'products', label: 'Products', icon: Box, chip: 'bg-amber-500/15 text-amber-700 dark:text-amber-400' },
  {
    key: 'representatives',
    label: 'Representatives',
    icon: UserCog,
    chip: 'bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400',
  },
  { key: 'system', label: 'System', icon: Settings2, chip: 'bg-muted text-muted-foreground' },
];

const MODULE_BY_KEY = new Map(ACTIVITY_MODULES.map((m) => [m.key, m]));

/** First match wins, so the narrower words come first. */
const MODULE_RULES: [RegExp, ActivityModuleKey][] = [
  [/ACTIVITY_LOG|_COUNTER|EMPTY_DEALER_DATA/, 'system'],
  [/SUPPLIER_RETURN|PURCHASE_RETURN_DATE|RECEIVED_SUPPLIER_REPLACEMENT/, 'returns'],
  [/SERIAL|WARRANTY_SWAP|WARRANTY_EXCHANGE|SUPPLIER_REPLACEMENT/, 'serials'],
  [/SUPPLIER_SETTLEMENT/, 'suppliers'],
  [
    /PRODUCT_SCOPE|REPRESENTATIVE|COMMISSION|SETTLEMENT_PAYMENT|_SETTLEMENT$|SETTLEMENT_CHEQUE|COLLECTION|CASH_ADJUSTMENT/,
    'representatives',
  ],
  [/SALES_RETURN|PURCHASE_RETURN|REPLACEMENT_RECEIPT|REFUND/, 'returns'],
  [/CHEQUE_FLOW/, 'cheques'],
  [/SUPPLIER|^UPDATED_CHEQUE_STATUS$/, 'suppliers'],
  [/PURCHASE/, 'purchases'],
  [/PAYMENT|WALLET_CREDIT/, 'payments'],
  [/ORDER/, 'orders'],
  [/EXPENSE/, 'expenses'],
  [/INVESTMENT|INVESTOR|WITHDRAWAL/, 'investments'],
  [/DEALER|CUSTOMER/, 'customers'],
  [/PRODUCT|CATEGORY|BRAND|INVENTORY|BANNER/, 'products'],
];

export function moduleOf(action: string): ActivityModule {
  const key = MODULE_RULES.find(([pattern]) => pattern.test(action))?.[1] ?? 'system';
  return MODULE_BY_KEY.get(key)!;
}

const LABELS: Record<string, string> = {
  // Orders
  ADMIN_CREATED_ORDER: 'Created an order',
  ADMIN_EDITED_ORDER: 'Edited an order',
  UPDATED_ORDER_ITEMS: 'Changed order items',
  DELETED_ORDER: 'Deleted an order',
  APPROVED_ORDER: 'Approved an order',
  REJECTED_ORDER: 'Rejected an order',
  ORDER_PACKED: 'Marked an order packed',
  ORDER_DELIVERED: 'Marked an order delivered',
  ORDER_COMPLETED: 'Completed an order',
  ORDER_DIRECTLY_COMPLETED: 'Completed an order straight away',
  ORDER_COMPLETION_REVERTED: 'Undid an order completion',
  // Payments
  RECORDED_PAYMENT: 'Recorded a payment',
  UPDATED_PAYMENT: 'Edited a payment',
  UPDATED_PAYMENT_CHEQUE_STATUS: 'Changed a customer cheque',
  RETURNED_PAYMENT: 'Deleted a payment',
  UNDID_PAYMENT_CHANGE: 'Undid a payment change',
  USED_WALLET_CREDIT: 'Paid from customer wallet',
  REMOVED_WALLET_CREDIT: 'Took back wallet credit',
  // Serials
  ASSIGNED_SERIALS: 'Assigned serials to an order',
  REGISTERED_SERIALS: 'Registered serials',
  UPDATED_SERIAL_UNIT: 'Edited a serial',
  DELETED_SERIAL_UNIT: 'Deleted a serial',
  DELETED_SERIAL_UNITS: 'Deleted serials',
  SET_SERIAL_CONDITION: 'Changed a serial condition',
  WARRANTY_SWAP: 'Swapped a unit under warranty',
  WARRANTY_EXCHANGE: 'Exchanged a unit for another product',
  REGISTERED_SUPPLIER_REPLACEMENT: 'Registered a supplier replacement',
  // Purchases
  RECORDED_PURCHASE: 'Recorded a purchase',
  UPDATED_PURCHASE: 'Edited a purchase',
  DELETED_PURCHASE: 'Deleted a purchase',
  CANCELLED_PURCHASE: 'Cancelled a purchase',
  REINSTATED_PURCHASE: 'Brought back a purchase',
  // Returns and refunds
  RECORDED_SALES_RETURN: 'Recorded a sales return',
  UPDATED_SALES_RETURN: 'Edited a sales return',
  DELETED_SALES_RETURN: 'Deleted a sales return',
  RECORDED_PURCHASE_RETURN: 'Recorded a purchase return',
  UPDATED_PURCHASE_RETURN: 'Edited a purchase return',
  DELETED_PURCHASE_RETURN: 'Deleted a purchase return',
  LINKED_PURCHASE_RETURN: 'Linked a purchase return',
  UNLINKED_PURCHASE_RETURN: 'Unlinked a purchase return',
  UPDATED_PURCHASE_RETURN_DATE: 'Changed a return date',
  SET_SUPPLIER_RETURN_SETTLEMENT: "Recorded a supplier's answer to a return",
  RECEIVED_SUPPLIER_REPLACEMENT: 'Received supplier replacement goods',
  RECORDED_REPLACEMENT_RECEIPT: 'Received a replacement',
  UPDATED_REFUND: 'Edited a refund',
  UPDATED_REFUND_CHEQUE_STATUS: 'Changed a refund cheque',
  CANCELLED_REFUND: 'Cancelled a refund',
  RESTORED_REFUND: 'Brought back a refund',
  // Suppliers
  CREATED_SUPPLIER: 'Added a supplier',
  UPDATED_SUPPLIER: 'Edited a supplier',
  DELETED_SUPPLIER: 'Deleted a supplier',
  RECORDED_SUPPLIER_SETTLEMENT: 'Paid a supplier',
  DELETED_SUPPLIER_SETTLEMENT: 'Deleted a supplier payment',
  UPDATED_SUPPLIER_SETTLEMENT_CATEGORY: 'Changed what a supplier payment was for',
  UPDATED_CHEQUE_STATUS: 'Changed a supplier cheque',
  // Cheques
  CREATED_CHEQUE_FLOW: 'Added a cheque',
  UPDATED_CHEQUE_FLOW: 'Edited a cheque',
  DELETED_CHEQUE_FLOW: 'Deleted a cheque',
  IMPORTED_CHEQUE_FLOW: 'Imported cheques',
  UNDID_CHEQUE_FLOW_IMPORT: 'Undid a cheque import',
  // Expenses
  RECORDED_EXPENSE: 'Recorded an expense',
  UPDATED_EXPENSE: 'Edited an expense',
  DELETED_EXPENSE: 'Deleted an expense',
  // Investments
  RECORDED_INVESTMENT: 'Recorded an investment',
  RECORDED_WITHDRAWAL: 'Recorded a withdrawal',
  UPDATED_INVESTMENT: 'Edited an investment',
  UPDATED_INVESTMENT_CHEQUE_STATUS: 'Changed an investment cheque',
  DELETED_INVESTMENT: 'Deleted an investment',
  CREATED_INVESTOR: 'Added an investor',
  UPDATED_INVESTOR: 'Edited an investor',
  DELETED_INVESTOR: 'Deleted an investor',
  // Customers
  CREATED_DEALER: 'Added a customer',
  UPDATED_DEALER: 'Edited a customer',
  DELETED_DEALER: 'Deleted a customer',
  DEALER_ACTIVE: 'Turned a customer on',
  DEALER_INACTIVE: 'Turned a customer off',
  RESET_DEALER_PASSWORD: 'Reset a customer password',
  CUSTOMER_CREATED: 'Customer added by a rep',
  CUSTOMER_NOTE_ADDED: 'Customer note added',
  CUSTOMER_STATUS_UPDATED: 'Customer status changed',
  // Products
  CREATED_PRODUCT: 'Added a product',
  UPDATED_PRODUCT: 'Edited a product',
  DELETED_PRODUCT: 'Deleted a product',
  PRODUCT_ACTIVE: 'Turned a product on',
  PRODUCT_INACTIVE: 'Turned a product off',
  ADDED_PRODUCT_IMAGES: 'Added product photos',
  REMOVED_PRODUCT_IMAGE: 'Removed a product photo',
  SET_PRODUCT_AVAILABILITY_OVERRIDE: 'Set product availability',
  REMOVED_PRODUCT_AVAILABILITY_OVERRIDE: 'Removed product availability',
  ADJUSTED_INVENTORY: 'Adjusted stock',
  CREATED_CATEGORY: 'Added a category',
  UPDATED_CATEGORY: 'Edited a category',
  UPDATED_CATEGORY_ICON: 'Changed a category icon',
  UPDATED_CATEGORY_IMAGE: 'Changed a category image',
  DELETED_CATEGORY: 'Deleted a category',
  CREATED_BRAND: 'Added a brand',
  UPDATED_BRAND: 'Edited a brand',
  UPDATED_BRAND_IMAGE: 'Changed a brand image',
  UPDATED_BRAND_LOGO: 'Changed a brand logo',
  DELETED_BRAND: 'Deleted a brand',
  CREATED_BANNER: 'Added a banner',
  UPDATED_BANNER: 'Edited a banner',
  DELETED_BANNER: 'Deleted a banner',
  ASSIGNED_BANNER: 'Assigned a banner',
  REMOVED_BANNER_ASSIGNMENT: 'Unassigned a banner',
  BANNER_ACTIVE: 'Turned a banner on',
  BANNER_INACTIVE: 'Turned a banner off',
  // Representatives
  CREATED_REPRESENTATIVE: 'Added a representative',
  UPDATED_REPRESENTATIVE: 'Edited a representative',
  DELETED_REPRESENTATIVE: 'Deleted a representative',
  REPRESENTATIVE_ACTIVE: 'Turned a representative on',
  REPRESENTATIVE_INACTIVE: 'Turned a representative off',
  RESET_REPRESENTATIVE_PASSWORD: 'Reset a representative password',
  FORCED_REPRESENTATIVE_PASSWORD_CHANGE: 'Asked a representative to change password',
  UNLOCKED_REPRESENTATIVE: 'Unlocked a representative',
  ASSIGNED_PRODUCT_SCOPE: 'Gave a representative a product',
  REMOVED_PRODUCT_SCOPE: 'Took a product from a representative',
  CREATED_COMMISSION_RULE: 'Added a commission rule',
  UPDATED_COMMISSION_RULE: 'Edited a commission rule',
  DELETED_COMMISSION_RULE: 'Deleted a commission rule',
  CREATED_SETTLEMENT: 'Made a commission settlement',
  APPROVED_SETTLEMENT: 'Approved a commission settlement',
  REJECTED_SETTLEMENT: 'Rejected a commission settlement',
  PAID_SETTLEMENT: 'Paid a commission settlement',
  REVERSED_SETTLEMENT_PAYMENT: 'Reversed a commission payment',
  UPDATED_SETTLEMENT_CHEQUE_STATUS: 'Changed a commission cheque',
  COLLECTION_SUBMITTED: 'Collection sent by a rep',
  CONFIRMED_COLLECTION: 'Confirmed a collection',
  REJECTED_COLLECTION: 'Rejected a collection',
  REVERSED_CASH_ADJUSTMENT: 'Reversed a cash adjustment',
  // System
  CLEARED_ACTIVITY_LOG: 'Cleared the activity log',
  CLEARED_REP_ACTIVITY_LOG: 'Cleared a rep activity log',
  RESET_ORDER_COUNTER: 'Reset order numbers',
  RESET_INVOICE_COUNTER: 'Reset invoice numbers',
  RESET_SALES_RETURN_COUNTER: 'Reset return numbers',
  CONFIRMED_EMPTY_DEALER_DATA: 'Wiped customer data',
};

export function actionLabel(action: string) {
  return (
    LABELS[action] ??
    action
      .replaceAll('_', ' ')
      .toLowerCase()
      .replace(/^./, (c) => c.toUpperCase())
  );
}

export type ActionTone = 'add' | 'change' | 'remove' | 'caution';

/** Words that mean something was taken away, undone or cleared. */
export const REMOVAL_WORDS = ['DELETED', 'REMOVED', 'REVERSED', 'CLEARED', 'UNDID'];

export function actionTone(action: string): ActionTone {
  if (REMOVAL_WORDS.some((w) => action.includes(w)) || /REJECTED|INACTIVE|REVERTED/.test(action)) return 'remove';
  if (/WITHDRAWAL|RESET|CANCELLED|CONDITION|FORCED|WIPE|EMPTY/.test(action)) return 'caution';
  if (
    /CREATED|RECORDED|REGISTERED|ADDED|APPROVED|COMPLETED|CONFIRMED|PAID|ASSIGNED|IMPORTED|_ACTIVE$|DELIVERED|PACKED|SUBMITTED|RESTORED|REINSTATED|LINKED|USED/.test(
      action,
    )
  )
    return 'add';
  return 'change';
}

export const TONE_STYLE: Record<ActionTone, { dot: string; text: string; label: string }> = {
  add: { dot: 'bg-success', text: 'text-success', label: 'Added' },
  change: { dot: 'bg-primary', text: 'text-primary', label: 'Changed' },
  remove: { dot: 'bg-destructive', text: 'text-destructive', label: 'Removed' },
  caution: { dot: 'bg-warning', text: 'text-warning-foreground dark:text-warning', label: 'Needs a look' },
};

export const TARGET_KIND_LABEL: Record<ActivityTargetKind, string> = {
  ORDER: 'Order',
  INVOICE: 'Invoice',
  CUSTOMER: 'Customer',
  PRODUCT: 'Product',
  PURCHASE: 'Purchase',
  PAYMENT: 'Payment',
  SUPPLIER: 'Supplier',
  SUPPLIER_PAYMENT: 'Supplier payment',
  EXPENSE: 'Expense',
  INVESTMENT: 'Investment',
  INVESTOR: 'Investor',
  SALES_RETURN: 'Sales return',
  PURCHASE_RETURN: 'Purchase return',
  REPLACEMENT: 'Replacement',
  SERIAL: 'Serial',
  CATEGORY: 'Category',
  BRAND: 'Brand',
  REPRESENTATIVE: 'Representative',
  CHEQUE: 'Cheque',
  CHEQUE_IMPORT: 'Cheque import',
  REFUND: 'Refund',
  CASH_ADJUSTMENT: 'Cash adjustment',
  COMMISSION_SETTLEMENT: 'Commission settlement',
  COMMISSION_RULE: 'Commission rule',
  BANNER: 'Banner',
  ADMIN: 'Admin',
};
