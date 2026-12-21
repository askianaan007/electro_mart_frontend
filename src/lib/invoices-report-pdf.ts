import { displayPaymentStatus, invoiceMoney, pendingChequeAmount, pendingCheques, paymentCounts } from '@/lib/invoice-money';
import { businessToday } from '@/lib/utils';
import type { Invoice, InvoiceStatusFilter } from '@/lib/api/types';
import {
  ageColour,
  ageLabel,
  amount,
  BLUE_TEXT,
  deliveryAge,
  FIRST_PAGE_TOP,
  NEXT_PAGE_TOP,
  GREEN_TEXT,
  GREY_TEXT,
  less,
  loadPdf,
  pdfPhone,
  ORANGE_TEXT,
  pdfDate,
  pdfFileDate,
  pdfTools,
  RED_TEXT,
  TILE,
  BLACK as BLACK_TEXT,
  YELLOW,
  type Rgb,
} from '@/lib/pdf-report-kit';

/** Same labels as the status badges on screen, as coloured bold text. */
export const STATUS_TEXT: Record<InvoiceStatusFilter, { label: string; colour: Rgb }> = {
  PENDING: { label: 'Pending', colour: GREY_TEXT },
  PARTIAL: { label: 'Partial', colour: ORANGE_TEXT },
  CHEQUE_PENDING: { label: 'Cheque Pending', colour: BLUE_TEXT },
  PAID: { label: 'Paid', colour: GREEN_TEXT },
  OVERDUE: { label: 'Overdue', colour: RED_TEXT },
};

interface Row {
  invoice: Invoice;
  days: number | null;
  total: number;
  cleared: number;
  credit: number;
  pending: number;
  excess: number;
  due: number;
}

function toRow(invoice: Invoice): Row {
  const money = invoiceMoney(invoice);
  const pending = pendingChequeAmount(invoice);
  return {
    invoice,
    days: deliveryAge(invoice.deliveredAt),
    total: money.net,
    cleared: money.paid - pending,
    credit: money.credit,
    pending,
    excess: money.excess,
    due: money.due,
  };
}

type Key = 'total' | 'cleared' | 'credit' | 'pending' | 'excess' | 'due';

// Summed in cents so long lists don't pick up rounding noise.
const sum = (rows: Row[], key: Key) => rows.reduce((total, row) => total + Math.round(row[key] * 100), 0) / 100;

const isPendingCheque = (p: { mode: string; chequeStatus: string | null }) =>
  p.mode === 'CHEQUE' && p.chequeStatus === 'PENDING';

// A large finite number, so two undelivered invoices compare as equal.
const deliveredTime = (row: Row) =>
  row.invoice.deliveredAt ? Date.parse(row.invoice.deliveredAt) : Number.MAX_SAFE_INTEGER;

/** Grouped by customer like the dues PDF: oldest delivery first, not delivered last. */
function groupByCustomer(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = row.invoice.dealerId ?? 'unknown';
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return [...groups.values()]
    .map((list) => list.sort((a, b) => deliveredTime(a) - deliveredTime(b)))
    .sort((a, b) => deliveredTime(a[0]) - deliveredTime(b[0]) || sum(b, 'due') - sum(a, 'due'));
}

/**
 * Every invoice matching the list filters, as a statement in the E-MAX style.
 * `meta` lines describe the filters, e.g. ['Customer', 'All customers'].
 */
export async function downloadInvoicesReportPdf(invoices: Invoice[], meta: [string, string][]) {
  const { doc, autoTable, logo } = await loadPdf();
  const kit = pdfTools(doc, logo);
  const rows = invoices.map(toRow);
  const groups = groupByCustomer(rows);

  const payments = invoices.flatMap((invoice) => invoice.payments ?? []);
  const clearedPayments = payments.filter((p) => paymentCounts(p) && !isPendingCheque(p)).length;
  const pendingChequeCount = payments.filter(isPendingCheque).length;
  const creditUses = invoices.reduce((n, invoice) => n + (invoice.creditUses?.length ?? 0), 0);
  const extraPaid = rows.filter((row) => row.excess > 0);
  // Owed today, counting only money that has cleared: total, less cleared
  // payments and wallet credit, plus any extra that went to a wallet.
  const owedToday = sum(rows, 'due') + sum(rows, 'pending');

  const y = kit.accountSummary(FIRST_PAGE_TOP, 'Account summary', [
    { label: 'Total invoiced, after returns', entries: rows.length, value: amount(sum(rows, 'total')) },
    { label: 'Less: Payments cleared', entries: clearedPayments, value: less(sum(rows, 'cleared')), colour: BLUE_TEXT },
    { label: 'Less: Wallet credit used', entries: creditUses, value: less(sum(rows, 'credit')), colour: BLUE_TEXT },
    ...(extraPaid.length
      ? [
          {
            label: 'Add back: Extra paid, moved to customer wallet',
            entries: extraPaid.length,
            value: amount(sum(extraPaid, 'excess')),
          },
        ]
      : []),
    { label: 'BALANCE DUE (cleared basis)', value: amount(owedToday), total: true },
    { label: 'Less: Cheques pending to clear', entries: pendingChequeCount, value: less(sum(rows, 'pending')) },
    { label: 'LEFT TO PAY AFTER PENDING CHEQUES CLEAR', value: amount(sum(rows, 'due')), total: true },
  ]);

  const tableTop = kit.dashboard(y + 4, 'Invoices dashboard', [
    { label: 'Total invoiced', value: amount(sum(rows, 'total')), caption: `${rows.length} invoices`, colour: TILE.sky },
    {
      label: 'Payments cleared',
      value: amount(sum(rows, 'cleared')),
      caption: `${clearedPayments} payments`,
      colour: TILE.indigo,
    },
    { label: 'Wallet credit', value: amount(sum(rows, 'credit')), caption: `${creditUses} uses`, colour: TILE.navy },
    { label: 'Balance due (cleared)', value: amount(owedToday), caption: 'Owed to you today', colour: TILE.crimson },
    {
      label: 'Cheques pending',
      value: amount(sum(rows, 'pending')),
      caption: `${pendingChequeCount} cheques pending`,
      colour: TILE.orange,
    },
    { label: 'Left to pay', value: amount(sum(rows, 'due')), caption: 'If all cheques clear', colour: TILE.green },
  ]);

  const today = businessToday();
  const coloured = (content: string, colour: Rgb, bold = false) => ({
    content,
    styles: { textColor: colour, ...(bold && { fontStyle: 'bold' as const }) },
  });
  /** Pending cheque amount with its deposit date under it, red once the date has passed. */
  const pendingCell = (invoice: Invoice) => {
    const cheques = pendingCheques(invoice);
    if (cheques.length === 0) return coloured('None', ORANGE_TEXT);
    const next = cheques[0].depositDate;
    const overdue = !!next && next.slice(0, 10) < today;
    const dateLine = next ? `${overdue ? 'Was due' : 'Deposit'} ${pdfDate(next)}` : 'No deposit date';
    const more = cheques.length > 1 ? ` and ${cheques.length - 1} more` : '';
    return coloured(`${amount(sum([toRow(invoice)], 'pending'))}\n${dateLine}${more}`, overdue ? RED_TEXT : ORANGE_TEXT);
  };

  const body = groups.flatMap((list) => {
    const dealer = list[0].invoice.dealer;
    const name = dealer?.businessName ?? 'Unknown customer';
    return [
      [
        { content: `${name}     Phone: ${pdfPhone(dealer?.phone)}`, colSpan: 8, styles: kit.groupStyle },
        { content: amount(sum(list, 'due')), styles: { ...kit.groupStyle, halign: 'right' as const } },
        { content: '', styles: kit.groupStyle },
      ],
      ...list.map((row) => {
        const status = STATUS_TEXT[displayPaymentStatus(row.invoice)];
        return [
          pdfDate(row.invoice.createdAt),
          row.invoice.invoiceNumber,
          row.invoice.deliveredAt ? pdfDate(row.invoice.deliveredAt) : 'Not delivered',
          coloured(ageLabel(row.days), ageColour(row.days), true),
          amount(row.total),
          coloured(row.cleared ? amount(row.cleared) : 'None', BLUE_TEXT),
          coloured(row.credit ? amount(row.credit) : 'None', BLUE_TEXT),
          pendingCell(row.invoice),
          { content: amount(row.due), styles: { fontStyle: 'bold' as const } },
          coloured(status.label, status.colour, true),
        ];
      }),
    ];
  });

  autoTable(doc, {
    // Starts under the dashboard on page 1, then under the short header on later pages.
    ...kit.tableStyle(tableTop + 6),
    head: [
      [
        'Issued Date',
        'Invoice Number',
        'Delivered Date',
        'Age',
        'Total',
        'Paid (cleared)',
        'Wallet Credit',
        'Cheques Pending',
        'Left to Pay',
        'Status',
      ],
    ],
    body,
    foot: [
      [
        { content: 'TOTAL', colSpan: 4, styles: { halign: 'right' as const } },
        amount(sum(rows, 'total')),
        amount(sum(rows, 'cleared')),
        amount(sum(rows, 'credit')),
        amount(sum(rows, 'pending')),
        { content: amount(sum(rows, 'due')), styles: { fillColor: YELLOW } },
        '',
      ],
    ],
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 32 },
      2: { cellWidth: 26, halign: 'center' },
      3: { cellWidth: 22, halign: 'center' },
      9: { cellWidth: 26, halign: 'center' },
    },
    didParseCell: (data) => {
      // Amount columns line up right; labels spanning columns keep their own alignment.
      if (data.section !== 'head' && data.cell.colSpan === 1 && data.column.index >= 4 && data.column.index <= 8) {
        data.cell.styles.halign = 'right';
      }
    },
  });

  let y2 = kit.closingLine(kit.lastTableY() + 1, 'TOTAL LEFT TO PAY', amount(sum(rows, 'due')));

  // Every cheque still waiting for the bank, by deposit date, like the
  // statement's POST-DATED CHEQUES PENDING TO CLEAR page.
  const cheques = invoices
    .flatMap((invoice) => pendingCheques(invoice).map((cheque) => ({ cheque, invoice })))
    .sort(
      (a, b) =>
        (a.cheque.depositDate ? Date.parse(a.cheque.depositDate) : Number.MAX_SAFE_INTEGER) -
        (b.cheque.depositDate ? Date.parse(b.cheque.depositDate) : Number.MAX_SAFE_INTEGER),
    );
  if (cheques.length > 0) {
    if (y2 > kit.pageHeight - 60) {
      doc.addPage();
      y2 = NEXT_PAGE_TOP + 2;
    } else {
      y2 += 8;
    }
    y2 = kit.sectionBar(y2, 'Post-dated cheques pending to clear');
    const banks = new Map(
      invoices.flatMap((invoice) => (invoice.payments ?? []).map((p) => [p.id, p.bankName] as const)),
    );
    autoTable(doc, {
      ...kit.tableStyle(y2),
      head: [['Deposit Date', 'Days', 'Cheque Number', 'Bank', 'Customer', 'Invoice Number', 'Amount']],
      body: cheques.map(({ cheque, invoice }) => {
        const date = cheque.depositDate?.slice(0, 10) ?? null;
        const days = date ? Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000) : null;
        const overdue = days !== null && days < 0;
        return [
          coloured(cheque.depositDate ? pdfDate(cheque.depositDate) : 'No date', overdue ? RED_TEXT : BLACK_TEXT, overdue),
          coloured(
            days === null ? 'Unknown' : days === 0 ? 'Today' : overdue ? `${-days} days late` : `In ${days} days`,
            overdue ? RED_TEXT : days !== null && days <= 7 ? ORANGE_TEXT : GREEN_TEXT,
            true,
          ),
          cheque.chequeNumber || 'Not recorded',
          banks.get(cheque.id) || 'Not recorded',
          invoice.dealer?.businessName ?? 'Unknown customer',
          invoice.invoiceNumber,
          coloured(amount(cheque.amount), BLUE_TEXT),
        ];
      }),
      foot: [
        [
          { content: 'TOTAL PENDING CHEQUES', colSpan: 6, styles: { halign: 'right' as const } },
          { content: amount(sum(rows, 'pending')), styles: { fillColor: YELLOW } },
        ],
      ],
      columnStyles: {
        0: { cellWidth: 28, halign: 'center' },
        1: { cellWidth: 28, halign: 'center' },
        2: { cellWidth: 32 },
        3: { cellWidth: 40 },
        5: { cellWidth: 34 },
        6: { cellWidth: 36, halign: 'right' },
      },
      didParseCell: (data) => {
        if (data.section === 'foot' && data.column.index === 6) data.cell.styles.halign = 'right';
      },
    });
  }
  kit.finish('Invoices Report', meta, 'Amounts in LKR. Paid (cleared) leaves out cheques still waiting for the bank.');

  doc.save(`invoices_report_${pdfFileDate()}.pdf`);
}
