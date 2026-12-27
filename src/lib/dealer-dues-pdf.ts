import { formatCurrency } from '@/lib/utils';
import type { OutstandingInvoice } from '@/lib/api/types';
import { ageLabel, amount, deliveryAge, pdfDate, pdfFileDate, pdfPhone } from '@/lib/pdf-report-kit';
import { businessToday } from '@/lib/utils';
import {
  BRAND,
  drawBrandFooter,
  drawBrandHeader,
  drawSectionHeading,
  loadBrandLogo,
  TONES,
  type Rgb,
  type Tone,
} from '@/lib/pdf-brand';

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
 * Whose customers the PDF covers: everyone, the customers with no
 * representative (looked after by Electro Mart), or one representative's.
 */
export type DuesScope = { kind: 'all' } | { kind: 'electroMart' } | { kind: 'rep'; id: string; name: string };

export const ALL_CUSTOMERS: DuesScope = { kind: 'all' };

/** The invoices of the customers in the scope. */
export function scopeDues(invoices: OutstandingInvoice[], scope: DuesScope) {
  if (scope.kind === 'all') return invoices;
  return invoices.filter((row) => {
    const reps = row.dealer.representatives ?? [];
    return scope.kind === 'electroMart' ? reps.length === 0 : reps.some((rep) => rep.id === scope.id);
  });
}

export function scopeLabel(scope: DuesScope) {
  return scope.kind === 'all' ? 'All customers' : scope.kind === 'electroMart' ? 'Electro Mart' : scope.name;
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

/**
 * Outstanding payments, portrait A4 in the Electro Mart look (see
 * pdf-brand.ts): the header with the logo on the first page, coloured total
 * tiles, then two separate parts, Not paid yet (red) and Partly paid
 * (orange), each listing customers with their invoices in tinted tables.
 * Ages over 60 days are red, 31 to 60 orange. One navy line, date and page
 * number at the foot of every page.
 */
export async function downloadDealerDuesPdf(
  invoices: OutstandingInvoice[],
  minAmount: number,
  scope: DuesScope = ALL_CUSTOMERS,
) {
  const [{ default: JsPdf }, { default: autoTable }, logo] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadBrandLogo(),
  ]);
  const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const M = 15;
  const width = pageWidth - M * 2;

  const { dealerCount, all, pending, partial } = filterDues(scopeDues(invoices, scope), minAmount);
  const over60 = all.filter((r) => (deliveryAge(r.deliveredAt) ?? 0) > 60);
  const today = pdfDate(businessToday());
  const top = 16;
  const bottom = pageHeight - 16;

  let y = drawBrandHeader(doc, logo, 'OUTSTANDING PAYMENTS', M) + 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND.grey);
  const filters = [
    `As of ${today}`,
    scopeLabel(scope),
    `${dealerCount} ${dealerCount === 1 ? 'customer' : 'customers'}`,
    `${all.length} ${all.length === 1 ? 'invoice' : 'invoices'}`,
  ];
  if (minAmount > 0) filters.push(`Owing at least ${formatCurrency(minAmount)}`);
  doc.text(filters.join('   |   '), M, y);
  y += 5;

  const invoiceCount = (n: number) => `${n} ${n === 1 ? 'invoice' : 'invoices'}`;
  // Total tiles: tinted box, coloured edge on the left, label above the figure.
  const tiles: { label: string; value: string; sub: string; tone: Tone }[] = [
    { label: 'To collect', value: amount(totalDue(all)), sub: invoiceCount(all.length), tone: 'navy' },
    { label: 'Not paid yet', value: amount(totalDue(pending)), sub: invoiceCount(pending.length), tone: 'red' },
    { label: 'Partly paid', value: amount(totalDue(partial)), sub: invoiceCount(partial.length), tone: 'orange' },
    {
      label: 'Over 60 days',
      value: over60.length ? amount(totalDue(over60)) : 'None',
      sub: invoiceCount(over60.length),
      tone: 'red',
    },
  ];
  const gap = 3;
  const tileW = (width - gap * (tiles.length - 1)) / tiles.length;
  tiles.forEach((tile, i) => {
    const x = M + (tileW + gap) * i;
    const tone = TONES[tile.tone];
    doc.setFillColor(...tone.head);
    doc.rect(x, y, tileW, 17, 'F');
    doc.setFillColor(...tone.bar);
    doc.rect(x, y, 1.2, 17, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...tone.text);
    doc.text(tile.label.toUpperCase(), x + 4, y + 5);
    doc.setFontSize(13);
    doc.setTextColor(...BRAND.ink);
    doc.text(tile.value, x + 4, y + 11.5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...BRAND.grey);
    doc.text(tile.sub, x + 4, y + 15.3);
  });
  y += 25;

  const ageTone = (days: number | null): Rgb =>
    days === null ? BRAND.grey : days > 60 ? TONES.red.text : days > 30 ? TONES.orange.text : TONES.green.text;

  /** One part (not paid yet, or partly paid): a heading with its total, then a small table per customer. */
  const section = (title: string, rows: OutstandingInvoice[], toneName: Tone, withPaid: boolean) => {
    const tone = TONES[toneName];
    if (y + 30 > bottom) {
      doc.addPage();
      y = top + 4;
    }
    drawSectionHeading(doc, `${title} (${rows.length})`, M, y, toneName);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(...tone.text);
    doc.text(amount(totalDue(rows)), pageWidth - M, y, { align: 'right' });
    y += 3;
    if (rows.length === 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(...BRAND.grey);
      doc.text(withPaid ? 'No invoice is partly paid.' : 'Every invoice has had a payment.', M, y + 5);
      y += 12;
      return;
    }
    const head = withPaid
      ? ['Invoice', 'Delivered', 'Age', 'Amount', 'Paid', 'To collect']
      : ['Invoice', 'Delivered', 'Age', 'Amount', 'To collect'];
    const widths = withPaid ? [38, 30, 24, 30, 28, width - 150] : [44, 34, 28, 36, width - 142];
    const last = head.length - 1;
    const columnStyles = Object.fromEntries(
      widths.map((w, i) => [i, { cellWidth: w, halign: i >= 3 ? ('right' as const) : ('left' as const) }]),
    );

    groupByDealer(rows).forEach((list) => {
      const { businessName, phone } = list[0].dealer;
      const shownPhone = pdfPhone(phone);
      const needed = 14 + list.length * 6.5;
      if (y + needed > bottom && needed < bottom - top - 10) {
        doc.addPage();
        y = top;
      }
      const days = list.map((r) => deliveryAge(r.deliveredAt));
      autoTable(doc, {
        startY: y + 2,
        head: [
          [
            {
              content: shownPhone !== 'Not available' ? `${businessName}   ·   ${shownPhone}` : businessName,
              colSpan: last,
              styles: { halign: 'left', fontSize: 10, textColor: BRAND.navy, fillColor: TONES.navy.head },
            },
            {
              content: amount(totalDue(list)),
              styles: { halign: 'right', fontSize: 10, textColor: BRAND.navy, fillColor: TONES.navy.head },
            },
          ],
          head.map((text, i) => ({
            content: text,
            styles: {
              halign: i >= 3 ? ('right' as const) : ('left' as const),
              fillColor: tone.head,
              textColor: tone.text,
              fontSize: 8.5,
            },
          })),
        ],
        body: list.map((r, i) => {
          const cells: (string | { content: string; styles: Record<string, unknown> })[] = [
            r.invoiceNumber,
            r.deliveredAt ? pdfDate(r.deliveredAt) : 'Not delivered',
            {
              content: ageLabel(days[i]),
              styles: { textColor: ageTone(days[i]), fontStyle: (days[i] ?? 0) > 60 ? 'bold' : 'normal' },
            },
            amount(r.amount),
          ];
          if (withPaid) cells.push({ content: amount(r.paid), styles: { textColor: TONES.green.text } });
          cells.push({ content: amount(r.due), styles: { fontStyle: 'bold', textColor: BRAND.ink } });
          return cells;
        }),
        theme: 'grid',
        margin: { left: M, right: M, top, bottom: pageHeight - bottom },
        showHead: 'everyPage',
        rowPageBreak: 'avoid',
        styles: {
          font: 'helvetica',
          fontSize: 9.5,
          textColor: BRAND.ink,
          lineColor: BRAND.grid,
          lineWidth: 0.15,
          cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 },
          overflow: 'linebreak',
        },
        headStyles: { fontStyle: 'bold' },
        alternateRowStyles: { fillColor: BRAND.zebra },
        columnStyles,
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 2;
    });
    y += 5;
  };

  if (all.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(12);
    doc.setTextColor(...BRAND.grey);
    doc.text('No customer owes money for this filter.', M, y + 4);
  } else {
    section('Not paid yet', pending, 'red', false);
    section('Partly paid', partial, 'orange', true);

    // Grand total on a navy bar, then the note on what Paid includes.
    if (y + 20 > bottom) {
      doc.addPage();
      y = top;
    }
    doc.setFillColor(...BRAND.navy);
    doc.rect(M, y, width, 9, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...BRAND.white);
    doc.text('Total to collect', M + 3, y + 6.2);
    doc.text(amount(totalDue(all)), pageWidth - M - 3, y + 6.2, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...BRAND.grey);
    doc.text('Amounts in LKR. Paid includes cheques not yet cleared and wallet credit.', M, y + 14);
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    drawBrandFooter(doc, M, `Electro Mart Trading · Outstanding payments, ${today}`, `Page ${page} of ${pages}`);
  }
  const slug =
    scope.kind === 'all'
      ? ''
      : `_${scopeLabel(scope)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_|_$/g, '')}`;
  doc.save(`outstanding_payments${slug}_${pdfFileDate()}.pdf`);
}
