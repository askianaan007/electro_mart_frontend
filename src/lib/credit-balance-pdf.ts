import { downloadLedgerStatementPdf } from '@/lib/statement-pdf';
import type { CreditBalanceEntryType, CreditBalanceHistoryEntry, CreditBalanceSummary } from '@/lib/api/types';

const TYPE_LABEL: Record<CreditBalanceEntryType, string> = {
  PURCHASE: 'Purchase',
  TRANSPORT_CHARGE: 'Transport Charge',
  PURCHASE_RETURN: 'Purchase Return',
  REPLACEMENT: 'Replacement',
  SETTLEMENT: 'Settlement',
  REFUND: 'Refund Received',
  WALLET_CREDIT: 'Wallet Credit',
  WALLET_USED: 'Wallet Used',
  WALLET_REFUND: 'Wallet Refund',
  WALLET_ADJUSTMENT: 'Wallet Overdrawn',
};

export interface CreditBalanceStatementMeta {
  filterSummary: string;
  dateFrom?: string;
  dateTo?: string;
  filtered: boolean;
  summary: CreditBalanceSummary;
}

export async function downloadCreditBalanceStatementPdf(
  filename: string,
  rows: CreditBalanceHistoryEntry[],
  meta: CreditBalanceStatementMeta,
) {
  await downloadLedgerStatementPdf({
    filename,
    title: 'CREDIT BALANCE STATEMENT',
    filterSummary: meta.filterSummary,
    dateFrom: meta.dateFrom,
    dateTo: meta.dateTo,
    closingLabel: 'Current Credit Balance (All Activity)',
    // Suppliers + customer wallets: where the history's running balance ends.
    closingValue: meta.summary.totalOwed ?? meta.summary.balance,
    // Replacements / refunds received add back to the payable; shown only when non-zero.
    summaryItems: meta.filtered ? [] : [
      { label: 'Purchases', value: meta.summary.totalPurchases },
      { label: 'Transport Charges', value: -meta.summary.totalTransportCharges },
      { label: 'Purchase Returns', value: -meta.summary.totalReturns },
      ...(meta.summary.totalReplacements
        ? [{ label: 'Replacements', value: meta.summary.totalReplacements }]
        : []),
      { label: 'Settlements Paid', value: -meta.summary.totalSettled },
      ...(meta.summary.totalRefundsReceived
        ? [{ label: 'Refunds Received', value: meta.summary.totalRefundsReceived }]
        : []),
      ...(meta.summary.customerWallets
        ? [{ label: 'Customer Wallets', value: meta.summary.customerWallets }]
        : []),
      { label: 'Pending Cheque Settlements', value: meta.summary.pendingChequeSettlements },
    ],
    rows: rows.map((row) => ({
      date: row.date,
      typeLabel: TYPE_LABEL[row.type],
      status: row.status,
      description: row.description,
      mode: row.mode,
      faceAmount: row.faceAmount,
      balanceImpact: row.amount,
      balanceBefore: row.balanceBefore,
      balanceAfter: row.balanceAfter,
    })),
  });
}
