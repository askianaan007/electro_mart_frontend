import { formatCurrency } from '@/lib/utils';
import type { OutstandingInvoice } from '@/lib/api/types';
import {
  ageColour,
  ageLabel,
  amount,
  BLUE_TEXT,
  deliveryAge,
  FIRST_PAGE_TOP,
  less,
  loadPdf,
  NEXT_PAGE_TOP,
  pdfDate,
  pdfFileDate,
  pdfPhone,
  pdfTools,
  TILE,
  YELLOW,
} from '@/lib/pdf-report-kit';

// Summed in cents so long lists don't pick up rounding noise.
const sum = (rows: OutstandingInvoice[], key: 'amount' | 'paid' | 'due') =>
  rows.reduce((total, row) => total + Math.round(row[key] * 100), 0) / 100;

export const totalDue = (rows: OutstandingInvoice[]) => sum(rows, 'due');

// A large finite number, so two undelivered invoices compare as equal.
const deliveredTime = (row: OutstandingInvoice) =>
  row.deliveredAt ? Date.parse(row.deliveredAt) : Number.MAX_SAFE_INTEGER;

function groupByDealer(rows: OutstandingInvoice[]) {
  const groups = new Map<string, OutstandingInvoice[]>();
  for (const row of rows) {
    const list = groups.get(row.dealer.id);
    if (list) list.push(row);
    else groups.set(row.dealer.id, [row]);
  }
  // Oldest delivery first, both for the invoices of a dealer and for the dealers
  // themselves (by their oldest one). Not delivered goes last.
  return [...groups.values()]
    .map((list) => list.sort((a, b) => deliveredTime(a) - deliveredTime(b)))
    .sort((a, b) => deliveredTime(a[0]) - deliveredTime(b[0]) || totalDue(b) - totalDue(a));
}

/**
 * Keeps dealers whose total outstanding balance is at least `minAmount`, then
 * splits their invoices: pending (nothing collected yet) and partly paid.
 */
export function filterDues(invoices: OutstandingInvoice[], minAmount: number) {
  const included = groupByDealer(invoices).filter((list) => totalDue(list) >= minAmount);
  const rows = included.flat();
  return {
    dealerCount: included.length,
    all: rows,
    pending: rows.filter((r) => r.paid === 0),
    partial: rows.filter((r) => r.paid > 0),
  };
}

export async function downloadDealerDuesPdf(invoices: OutstandingInvoice[], minAmount: number) {
  const { doc, autoTable, logo } = await loadPdf();
  const kit = pdfTools(doc, logo);
  const { dealerCount, all, pending, partial } = filterDues(invoices, minAmount);
  const over60 = all.filter((r) => {
    const days = deliveryAge(r.deliveredAt);
    return days !== null && days > 60;
  });

  let y = kit.accountSummary(FIRST_PAGE_TOP, 'Account summary', [
    { label: 'Pending invoices, nothing collected yet', entries: pending.length, value: amount(sum(pending, 'amount')) },
    { label: 'Partly paid invoices', entries: partial.length, value: amount(sum(partial, 'amount')) },
    { label: 'Less: Already paid on partly paid invoices', value: less(sum(partial, 'paid')), colour: BLUE_TEXT },
    { label: 'TOTAL TO COLLECT', entries: all.length, value: amount(totalDue(all)), total: true },
  ]);

  y = kit.dashboard(y + 4, 'Outstanding dashboard', [
    { label: 'Customers', value: String(dealerCount), caption: 'Owing money', colour: TILE.sky },
    { label: 'Invoices', value: String(all.length), caption: 'Not fully paid', colour: TILE.indigo },
    { label: 'Pending', value: amount(totalDue(pending)), caption: `${pending.length} invoices`, colour: TILE.navy },
    { label: 'Partly paid', value: amount(totalDue(partial)), caption: `${partial.length} invoices`, colour: TILE.orange },
    { label: 'Over 60 days', value: amount(totalDue(over60)), caption: `${over60.length} invoices`, colour: TILE.crimson },
    { label: 'Total to collect', value: amount(totalDue(all)), caption: 'Owed to you today', colour: TILE.green },
  ]);

  y += 6;

  // Both sections use the same columns so they line up, as in the E-MAX statement.
  function section(title: string, rows: OutstandingInvoice[]) {
    // Keep a heading together with the first rows of its table.
    if (y > kit.pageHeight - 50) {
      doc.addPage();
      y = NEXT_PAGE_TOP + 2;
    }
    y = kit.sectionBar(y, title);
    if (rows.length === 0) {
      kit.text('No invoices.', kit.pageWidth / 2, y + 7, 9, { align: 'center' });
      y += 16;
      return;
    }

    const columns = ['Invoice Number', 'Delivered Date', 'Age', 'Invoice Amount', 'Paid', 'To Collect'];
    const last = columns.length - 1;

    const body = groupByDealer(rows).flatMap((list) => {
      const { businessName, phone } = list[0].dealer;
      return [
        [
          { content: `${businessName}     Phone: ${pdfPhone(phone)}`, colSpan: last, styles: kit.groupStyle },
          { content: amount(totalDue(list)), styles: { ...kit.groupStyle, halign: 'right' as const } },
        ],
        ...list.map((r) => {
          const days = deliveryAge(r.deliveredAt);
          return [
            r.invoiceNumber,
            r.deliveredAt ? pdfDate(r.deliveredAt) : 'Not delivered',
            { content: ageLabel(days), styles: { textColor: ageColour(days), fontStyle: 'bold' as const } },
            amount(r.amount),
            { content: r.paid ? amount(r.paid) : 'None', styles: { textColor: BLUE_TEXT } },
            { content: amount(r.due), styles: { fontStyle: 'bold' as const } },
          ];
        }),
      ];
    });

    autoTable(doc, {
      ...kit.tableStyle(y),
      head: [columns],
      body,
      foot: [
        [
          { content: `TOTAL ${title.toUpperCase()}`, colSpan: 3, styles: { halign: 'right' as const } },
          amount(sum(rows, 'amount')),
          amount(sum(rows, 'paid')),
          { content: amount(totalDue(rows)), styles: { fillColor: YELLOW } },
        ],
      ],
      columnStyles: {
        0: { cellWidth: 55 },
        1: { cellWidth: 45, halign: 'center' },
        2: { cellWidth: 40, halign: 'center' },
      },
      didParseCell: (data) => {
        // Number columns line up right; labels spanning columns keep their own alignment.
        if (data.cell.colSpan === 1 && data.column.index >= 3) data.cell.styles.halign = 'right';
      },
    });
    y = kit.lastTableY() + 8;
  }

  section('Pending Invoices', pending);
  section('Partly Paid Invoices', partial);

  kit.closingLine(y, 'TOTAL TO COLLECT', amount(totalDue(all)));
  kit.finish(
    'Outstanding Payments',
    [
      ['Customers', String(dealerCount)],
      ...(minAmount > 0 ? ([['Owing at least', formatCurrency(minAmount)]] as [string, string][]) : []),
    ],
    'Amounts in LKR. Paid includes cheques not yet cleared and wallet credit.',
  );

  doc.save(`outstanding_payments_${pdfFileDate()}.pdf`);
}
