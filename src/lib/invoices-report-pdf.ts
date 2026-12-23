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
  type SummaryLine,
  type Tile,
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
export async function downloadInvoicesReportPdf(
  invoices: Invoice[],
  meta: [string, string][],
  opts: { status?: InvoiceStatusFilter | 'all' } = {},
) {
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

  const totals = {
    total: sum(rows, 'total'),
    cleared: sum(rows, 'cleared'),
    credit: sum(rows, 'credit'),
    pending: sum(rows, 'pending'),
    excess: sum(extraPaid, 'excess'),
    due: sum(rows, 'due'),
  };
  const today = businessToday();
  const nextDeposit = payments
    .filter(isPendingCheque)
    .map((p) => p.chequeDate)
    .filter((d): d is string => !!d)
    .sort()[0];

  // Only the lines that say something for this filter: empty lines are left
  // out, and the cleared basis lines appear only when cheques are pending.
  const summary: SummaryLine[] = [
    { label: 'Total invoiced, after returns', entries: rows.length, value: amount(totals.total) },
  ];
  if (totals.cleared) {
    summary.push({
      label: 'Less: Payments cleared',
      entries: clearedPayments,
      value: less(totals.cleared),
      colour: BLUE_TEXT,
    });
  }
  if (totals.credit) {
    summary.push({ label: 'Less: Wallet credit used', entries: creditUses, value: less(totals.credit), colour: BLUE_TEXT });
  }
  if (totals.excess) {
    summary.push({
      label: 'Add back: Extra paid, moved to customer wallet',
      entries: extraPaid.length,
      value: amount(totals.excess),
    });
  }
  if (totals.pending && !totals.due) {
    // Everything still owed is in cheques waiting for the bank: one closing line, no 0.00 line.
    summary.push({
      label: 'BALANCE DUE, ALL IN CHEQUES PENDING TO CLEAR',
      entries: pendingChequeCount,
      value: amount(owedToday),
      total: true,
    });
  } else if (totals.pending) {
    summary.push(
      { label: 'BALANCE DUE (cleared basis)', value: amount(owedToday), total: true },
      { label: 'Less: Cheques pending to clear', entries: pendingChequeCount, value: less(totals.pending) },
      { label: 'LEFT TO PAY AFTER PENDING CHEQUES CLEAR', value: amount(totals.due), total: true },
    );
  } else {
    summary.push({ label: 'LEFT TO PAY', value: amount(totals.due), total: true });
  }
  const y = kit.accountSummary(FIRST_PAGE_TOP, 'Account summary', summary);

  const tiles: Tile[] = [
    { label: 'Total invoiced', value: amount(totals.total), caption: `${rows.length} invoices`, colour: TILE.sky },
  ];
  if (totals.cleared) {
    tiles.push({
      label: 'Payments cleared',
      value: amount(totals.cleared),
      caption: `${clearedPayments} payments`,
      colour: TILE.indigo,
    });
  }
  if (totals.credit) {
    tiles.push({ label: 'Wallet credit', value: amount(totals.credit), caption: `${creditUses} uses`, colour: TILE.navy });
  }
  if (totals.pending) {
    // When all that is owed sits in cheques, the cheques tile already says it.
    if (totals.due) {
      tiles.push({ label: 'Balance due (cleared)', value: amount(owedToday), caption: 'Owed to you today', colour: TILE.crimson });
    }
    tiles.push(
      {
        label: 'Cheques pending',
        value: amount(totals.pending),
        caption: nextDeposit
          ? `${pendingChequeCount} cheques, next deposit ${pdfDate(nextDeposit)}`
          : `${pendingChequeCount} cheques pending`,
        colour: TILE.orange,
      },
    );
  }
  const showDue = totals.due > 0 || !totals.pending;
  if (showDue) {
    tiles.push({
      label: 'Left to pay',
      value: amount(totals.due),
      caption: totals.pending ? 'If all cheques clear' : 'Owed to you today',
      colour: TILE.green,
    });
  }
  const tableTop = kit.dashboard(y + 4, 'Invoices dashboard', tiles);

  const coloured = (content: string, colour: Rgb, bold = false) => ({
    content,
    styles: { textColor: colour, ...(bold && { fontStyle: 'bold' as const }) },
  });
  /** Pending cheque amount with its deposit date under it, red once the date has passed. */
  const pendingCell = (row: Row) => {
    const cheques = pendingCheques(row.invoice);
    if (cheques.length === 0) return coloured('None', ORANGE_TEXT);
    const next = cheques[0].depositDate;
    const overdue = !!next && next.slice(0, 10) < today;
    const dateLine = next ? `${overdue ? 'Was due' : 'Deposit'} ${pdfDate(next)}` : 'No deposit date';
    const more = cheques.length > 1 ? ` and ${cheques.length - 1} more` : '';
    return coloured(`${amount(row.pending)}\n${dateLine}${more}`, overdue ? RED_TEXT : ORANGE_TEXT);
  };

  // Columns that have nothing for this filter are left out. Status is left
  // out when one status is chosen, since every row would say the same.
  type Cell = string | { content: string; styles: object };
  interface Column {
    head: string;
    width?: number;
    align: 'left' | 'center' | 'right';
    cell: (row: Row) => Cell;
    money?: Key;
  }
  const columns: Column[] = [
    { head: 'Issued Date', width: 24, align: 'center', cell: (r) => pdfDate(r.invoice.createdAt) },
    { head: 'Invoice Number', width: 32, align: 'left', cell: (r) => r.invoice.invoiceNumber },
    {
      head: 'Delivered Date',
      width: 26,
      align: 'center',
      cell: (r) => (r.invoice.deliveredAt ? pdfDate(r.invoice.deliveredAt) : 'Not delivered'),
    },
    { head: 'Age', width: 22, align: 'center', cell: (r) => coloured(ageLabel(r.days), ageColour(r.days), true) },
    { head: 'Total', align: 'right', cell: (r) => amount(r.total), money: 'total' },
  ];
  if (totals.cleared) {
    columns.push({
      head: 'Paid (cleared)',
      align: 'right',
      cell: (r) => coloured(r.cleared ? amount(r.cleared) : 'None', BLUE_TEXT),
      money: 'cleared',
    });
  }
  if (totals.credit) {
    columns.push({
      head: 'Wallet Credit',
      align: 'right',
      cell: (r) => coloured(r.credit ? amount(r.credit) : 'None', BLUE_TEXT),
      money: 'credit',
    });
  }
  if (totals.pending) {
    columns.push({ head: 'Cheques Pending', width: 44, align: 'right', cell: pendingCell, money: 'pending' });
  }
  if (showDue) {
    columns.push({
      head: 'Left to Pay',
      align: 'right',
      cell: (r) => ({ content: amount(r.due), styles: { fontStyle: 'bold' } }),
      money: 'due',
    });
  }
  if (!opts.status || opts.status === 'all') {
    columns.push({
      head: 'Status',
      width: 26,
      align: 'center',
      cell: (r) => {
        const status = STATUS_TEXT[displayPaymentStatus(r.invoice)];
        return coloured(status.label, status.colour, true);
      },
    });
  }
  // The customer line shows the customer's total in the last money column.
  const groupKey: Key = showDue ? 'due' : 'pending';
  const groupAt = columns.findIndex((c) => c.money === groupKey);
  const firstMoney = columns.findIndex((c) => c.money);
  const lastMoney = columns.reduce((last, c, i) => (c.money ? i : last), firstMoney);

  const body = groups.flatMap((list) => {
    const dealer = list[0].invoice.dealer;
    const name = dealer?.businessName ?? 'Unknown customer';
    return [
      [
        { content: `${name}     Phone: ${pdfPhone(dealer?.phone)}`, colSpan: groupAt, styles: kit.groupStyle },
        { content: amount(sum(list, groupKey)), styles: { ...kit.groupStyle, halign: 'right' as const } },
        ...columns.slice(groupAt + 1).map(() => ({ content: '', styles: kit.groupStyle })),
      ],
      ...list.map((row) => columns.map((c) => c.cell(row))),
    ];
  });

  autoTable(doc, {
    // Starts under the dashboard on page 1, then under the short header on later pages.
    ...kit.tableStyle(tableTop + 6),
    head: [columns.map((c) => c.head)],
    body,
    foot: [
      [
        { content: 'TOTAL', colSpan: firstMoney, styles: { halign: 'right' as const } },
        ...columns.slice(firstMoney).map((c, i) =>
          c.money
            ? {
                content: amount(totals[c.money as keyof typeof totals]),
                styles: firstMoney + i === lastMoney ? { fillColor: YELLOW } : {},
              }
            : '',
        ),
      ],
    ],
    columnStyles: Object.fromEntries(
      columns.map((c, i) => [i, { ...(c.width && { cellWidth: c.width }), halign: c.align }]),
    ),
    didParseCell: (data) => {
      // Headings stay centred; money in the foot lines up right.
      if (data.section === 'head') data.cell.styles.halign = 'center';
      if (data.section === 'foot' && data.cell.colSpan === 1) data.cell.styles.halign = 'right';
    },
  });

  let y2 = kit.lastTableY() + 1;
  if (showDue) y2 = kit.closingLine(y2, 'TOTAL LEFT TO PAY', amount(totals.due));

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
          { content: amount(totals.pending), styles: { fillColor: YELLOW } },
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
  kit.finish(
    'Invoices Report',
    meta,
    totals.pending && totals.cleared
      ? 'Amounts in LKR. Paid (cleared) leaves out cheques still waiting for the bank.'
      : 'Amounts in LKR.',
  );

  doc.save(`invoices_report_${pdfFileDate()}.pdf`);
}
