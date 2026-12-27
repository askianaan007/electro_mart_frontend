import type { jsPDF } from 'jspdf';
import type { Dealer, Order, WarrantyReplacement } from '@/lib/api/types';
import {
  BRAND,
  COMPANY,
  drawBrandFooter,
  drawBrandHeader,
  drawSectionHeading,
  loadBrandLogo,
  TONES,
  type Rgb,
  type Tone,
} from '@/lib/pdf-brand';

/**
 * Electro Mart "Return & Replacement Issue Note", copied from the paper form
 * (Electro Mart Return Note 05.12.2026): A4 portrait, the same header, navy
 * title bar, light blue table heads, tick boxes and acknowledgement block.
 * Filled for a warranty replacement given to a customer, with the new
 * serial; the customer's sale date and the warranty remaining are left
 * blank to write by hand, and the warranty is then started on the website.
 */

const { navy: NAVY, black: BLACK, grey: GREY, grid: GRID, zebra: ZEBRA } = BRAND;
const PAGE_W = 210;
const M = 15;
const W = PAGE_W - M * 2;

export interface ReturnNoteData {
  noteNo: string;
  date: string;
  customer: { name: string; address: string; phone: string };
  invoiceNumber: string;
  invoiceDate: string;
  returned: { description: string; serial: string; qty: number }[];
  faultNote: string | null;
  otherReason: string | null;
  replacementDate: string;
  replacements: { description: string; serial: string; qty: number }[];
  /** Invoice change of an exchange for another product; null or 0 = none. */
  priceDifference: number | null;
}

/** dd.mm.yyyy in Sri Lanka time, as on the paper form. */
export function noteDate(value: string | Date) {
  const [y, m, d] = new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' }).split('-');
  return `${d}.${m}.${y}`;
}

const money = (value: number) =>
  Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Builds the note for one warranty replacement on an order. */
export function returnNoteFor(order: Order, replacement: WarrantyReplacement, index: number): ReturnNoteData {
  const dealer: Dealer = order.dealer;
  const newProduct = replacement.replacement?.product?.name ?? replacement.product.name;
  const reason = replacement.reason?.trim() ?? '';
  return {
    noteNo: `${order.orderNumber.replace(/^ORD-/, '')}-${index}`,
    date: noteDate(replacement.date),
    customer: {
      name: dealer.businessName,
      address: dealer.address ?? '',
      phone: dealer.phone ?? '',
    },
    invoiceNumber: order.invoice?.invoiceNumber ?? '',
    invoiceDate: order.invoice ? noteDate(order.invoice.createdAt) : '',
    returned: [{ description: replacement.product.name, serial: replacement.defective.serialNumber, qty: 1 }],
    faultNote: replacement.faultNote?.trim() || null,
    otherReason: reason && !/^warranty claim$/i.test(reason) ? reason : null,
    replacementDate: noteDate(replacement.date),
    replacements: replacement.replacement
      ? [
          {
            description: newProduct,
            serial: replacement.replacement.serialNumber,
            qty: 1,
          },
        ]
      : [],
    priceDifference: replacement.invoiceChange != null ? Number(replacement.invoiceChange) : null,
  };
}

export async function downloadReturnNotePdf(note: ReturnNoteData) {
  const [{ default: JsPdf }, logo] = await Promise.all([import('jspdf'), loadBrandLogo()]);
  const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  drawReturnNote(doc, note, logo);
  doc.save(`Electro Mart Return Note ${note.noteNo} ${note.date}.pdf`);
}

export function drawReturnNote(doc: jsPDF, note: ReturnNoteData, logo: string | null) {
  const font = (style: 'normal' | 'bold', size: number, colour: Rgb = BLACK) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(...colour);
  };
  const fit = (text: string, width: number) => {
    if (doc.getTextWidth(text) <= width) return text;
    let t = text;
    while (t.length > 1 && doc.getTextWidth(`${t}…`) > width) t = t.slice(0, -1);
    return `${t}…`;
  };
  /** Label then the value on a dotted-free underline. */
  const field = (label: string, value: string, x: number, y: number, lineEnd: number, bold = true) => {
    font(bold ? 'bold' : 'normal', 9.5);
    doc.text(label, x, y);
    const vx = x + doc.getTextWidth(label) + 1.5;
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.2);
    doc.line(vx, y + 0.9, lineEnd, y + 0.9);
    font('normal', 9.5);
    if (value) doc.text(fit(value, lineEnd - vx - 1), vx + 0.8, y);
  };
  /** Tick box with its label; returns where the next one starts. */
  const box = (label: string, x: number, y: number, checked: boolean, tone: Tone = 'navy') => {
    const s = 3.2;
    const c = TONES[tone];
    if (checked) {
      doc.setFillColor(...c.head);
      doc.rect(x, y - s + 0.4, s, s, 'F');
    }
    doc.setDrawColor(...(checked ? c.bar : GRID));
    doc.setLineWidth(0.25);
    doc.rect(x, y - s + 0.4, s, s);
    if (checked) {
      doc.setLineWidth(0.55);
      doc.line(x + 0.6, y - 1.2, x + 1.35, y - 0.3);
      doc.line(x + 1.35, y - 0.3, x + 2.7, y - 2.5);
    }
    font(checked ? 'bold' : 'normal', 9.5, checked ? c.text : BLACK);
    doc.text(label, x + s + 1.3, y);
    return x + s + 1.3 + doc.getTextWidth(label) + 4;
  };
  const heading = (text: string, y: number, tone: Tone = 'navy') => drawSectionHeading(doc, text, M, y, tone);
  /** Grid with a tinted head, light zebra rows, grey inner lines and a darker outline. */
  const table = (
    y: number,
    widths: number[],
    head: string[],
    rows: string[][],
    opts: { tone?: Tone; rowH?: number; labelCol?: boolean; centerCols?: number[]; boldCols?: number[] } = {},
  ) => {
    const tone = TONES[opts.tone ?? 'navy'];
    const rowH = opts.rowH ?? 5.3;
    const xs = widths.reduce<number[]>((acc, w, i) => [...acc, acc[i] + w], [M]);
    const centre = (i: number) => i === 0 || opts.centerCols?.includes(i);
    const lineH = 3.7;
    const heights = rows.map((row) => {
      font('normal', 9);
      const n = Math.max(
        ...row.map((t, i) => Math.min(2, (doc.splitTextToSize(t || ' ', widths[i] - 3) as string[]).length)),
      );
      return n > 1 ? rowH + lineH : rowH;
    });
    const total = rowH + heights.reduce((a, b) => a + b, 0);

    // Head
    doc.setFillColor(...tone.head);
    doc.rect(M, y, W, rowH, 'F');
    head.forEach((text, i) => {
      if (!text) return;
      font('bold', 9, tone.text);
      doc.text(
        text,
        centre(i) && !opts.labelCol ? xs[i] + widths[i] / 2 : i === 0 ? xs[i] + 2 : xs[i] + widths[i] / 2,
        y + rowH / 2 + 1.2,
        {
          align: centre(i) && !opts.labelCol ? 'center' : i === 0 ? 'left' : 'center',
        },
      );
    });
    // Rows
    let top = y + rowH;
    rows.forEach((row, r) => {
      const h = heights[r];
      if (r % 2 === 1) {
        doc.setFillColor(...ZEBRA);
        doc.rect(M, top, W, h, 'F');
      }
      if (opts.labelCol) {
        doc.setFillColor(...ZEBRA);
        doc.rect(M, top, widths[0], h, 'F');
      }
      row.forEach((text, i) => {
        if (!text) return;
        const isLabel = opts.labelCol && i === 0;
        const bold = isLabel || opts.boldCols?.includes(i);
        font(bold ? 'bold' : 'normal', 9, isLabel ? NAVY : !opts.labelCol && i === 0 ? GREY : BLACK);
        const lines = (doc.splitTextToSize(text, widths[i] - 3) as string[]).slice(0, 2);
        const startY = top + h / 2 - ((lines.length - 1) * lineH) / 2 + 1.2;
        const mid = centre(i) && !isLabel;
        lines.forEach((l, k) =>
          doc.text(l, mid ? xs[i] + widths[i] / 2 : xs[i] + 2, startY + k * lineH, { align: mid ? 'center' : 'left' }),
        );
      });
      top += h;
    });
    // Lines: inner rows and columns light, head rule and outline in the section colour
    doc.setDrawColor(...GRID);
    doc.setLineWidth(0.15);
    let ry = y + rowH;
    heights.slice(0, -1).forEach((h) => {
      ry += h;
      doc.line(M, ry, M + W, ry);
    });
    xs.slice(1, -1).forEach((x) => doc.line(x, y, x, y + total));
    doc.setDrawColor(...tone.bar);
    doc.setLineWidth(0.35);
    doc.line(M, y + rowH, M + W, y + rowH);
    doc.rect(M, y, W, total);
    return y + total;
  };

  // One Electro Mart header with the logo and the title bar
  let y = drawBrandHeader(doc, logo, 'RETURN & REPLACEMENT ISSUE NOTE', M);

  y = 53;
  field('Return Note No: RN/CUS/', note.noteNo, M, y, M + 97);
  field('Date:', note.date, M + 136, y, M + W);
  y += 7;
  font('normal', 9.5);
  doc.text('Return Type:', M, y);
  let x = box('Customer Returning to Electro Mart', M + doc.getTextWidth('Return Type:') + 2.5, y, true);
  box('Electro Mart Returning to Supplier', x, y, false);

  // 1. Parties
  y += 8;
  heading('1. Parties', y);
  y = table(
    y + 2.5,
    [45, 67.5, 67.5],
    ['', 'Returned By', 'Returned To'],
    [
      ['Customer Details', note.customer.name, 'Electro Mart Trading'],
      ['Address', note.customer.address, COMPANY.address],
      ['Contact No.', note.customer.phone, '076 860 4800'],
    ],
    { labelCol: true },
  );
  y += 6;
  field('Invoice Ref.:', note.invoiceNumber, M, y, M + 90);
  field('Invoice Date:', note.invoiceDate, M + 136, y, M + W);

  // 2. Items Returned
  y += 8;
  heading('2. Items Returned', y, 'red');
  y = table(
    y + 2.5,
    [12, 68, 46, 42, 12],
    ['No.', 'Item / Description', 'Serial No.', 'Sold by Customer On', 'Qty'],
    // The customer's own sale date is written by hand from their bill.
    [1, 2, 3, 4, 5].map((n, i) => {
      const r = note.returned[i];
      return [String(n), r?.description ?? '', r?.serial ?? '', '', r ? String(r.qty) : ''];
    }),
    { tone: 'red', centerCols: [4], boldCols: [2] },
  );
  y += 6.5;
  heading('Reason for Return', y, 'red');
  y += 5.5;
  x = M;
  x = box('Damaged in Transit', x, y, false, 'red');
  x = box('Product Defect', x, y, true, 'red');
  x = box('Not Working', x, y, false, 'red');
  x = box('Wrong Item', x, y, false, 'red');
  x = box('Excess Stock', x, y, false, 'red');
  x = box('Other:', x, y, !!note.otherReason, 'red');
  doc.setDrawColor(...GRID);
  doc.setLineWidth(0.2);
  doc.line(x - 3, y + 0.9, M + W, y + 0.9);
  if (note.otherReason) {
    font('normal', 9);
    doc.text(fit(note.otherReason, M + W - x), x - 2.2, y);
  }
  if (note.faultNote) {
    y += 5;
    font('bold', 9);
    doc.text('Fault found:', M, y);
    font('normal', 9);
    doc.text(fit(note.faultNote, W - 24), M + doc.getTextWidth('Fault found: ') + 1.5, y);
  }
  y += 6.5;
  heading('Condition and Accessories', y);
  y += 5.5;
  x = box('Original Box', M, y, false);
  x = box('Accessories', x, y, false);
  box('Warranty Card', x, y, false);

  // 3. Replacement Issued
  y += 7;
  heading('3. Replacement Issued', y, 'green');
  y += 5.5;
  field('Replacement Issue Date:', note.replacementDate, M, y, M + 70, false);
  y = table(
    y + 2.5,
    [12, 68, 46, 42, 12],
    ['No.', 'Item / Description', 'New Serial No.', 'Warranty Remaining', 'Qty'],
    // Warranty remaining is written by hand; it is then started on the website from the customer's sale date.
    [1, 2, 3, 4, 5].map((n, i) => {
      const r = note.replacements[i];
      return [String(n), r?.description ?? '', r?.serial ?? '', '', r ? String(r.qty) : ''];
    }),
    { tone: 'green', centerCols: [4], boldCols: [2] },
  );
  y += 6.5;
  const diff = note.priceDifference ?? 0;
  field('Price Difference (if any):', diff ? money(diff) : '', M, y, M + 79, false);
  x = box('Paid by Customer', M + 93, y, diff > 0, 'green');
  x = box('Refunded', x + 3, y, diff < 0, 'green');
  box('None', x + 3, y, diff === 0, 'green');
  y += 6.5;
  heading('Action Required', y, 'green');
  y += 5.5;
  x = box('Replacement', M, y, true, 'green');
  x = box('Repair', x, y, false, 'green');
  x = box('Credit Note', x, y, false, 'green');
  box('Refund', x, y, false, 'green');

  // 4. Acknowledgement
  y += 7;
  heading('4. Acknowledgement', y);
  table(
    y + 2.5,
    [45, 67.5, 67.5],
    ['', 'Returned By', 'Received By'],
    [
      ['Name', note.customer.name, 'Electro Mart Trading'],
      ['Signature', '', ''],
      ['Date', note.date, note.date],
    ],
    { labelCol: true, rowH: 7 },
  );

  // Bottom: one simple line and a short note
  drawBrandFooter(
    doc,
    M,
    'Sold by Customer On and Warranty Remaining are filled in by hand. Keep this note with the invoice.',
    `RN/CUS/${note.noteNo}`,
  );
}
