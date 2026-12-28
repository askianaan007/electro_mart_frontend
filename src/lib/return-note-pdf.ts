import type { jsPDF } from 'jspdf';
import type { Dealer, Order, PurchaseReturn, WarrantyReplacement } from '@/lib/api/types';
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

export interface NoteParty {
  name: string;
  address: string;
  phone: string;
}

export type ReasonKey = 'TRANSIT' | 'DEFECT' | 'NOT_WORKING' | 'WRONG' | 'EXCESS';
export type ActionKey = 'REPLACEMENT' | 'REPAIR' | 'CREDIT_NOTE' | 'REFUND';

export interface ReturnNoteData {
  /** CUSTOMER: a customer returning to Electro Mart; SUPPLIER: Electro Mart returning to a supplier. */
  kind: 'CUSTOMER' | 'SUPPLIER';
  noteNo: string;
  /** Supplier return: the return's own number, shown beside its value. */
  returnNumber?: string;
  date: string;
  returnedBy: NoteParty;
  returnedTo: NoteParty;
  /** Optional: a supplier return need not name a bill. */
  invoiceNumber: string;
  invoiceDate: string;
  /** Supplier return: what the goods are worth, credited by the supplier. */
  returnValue: number | null;
  /** Heading of the fourth column of Items Returned and its value per row ('' = by hand). */
  returnedExtraHead: string;
  /** One row per unit; price is its unit price (null = unknown, left blank). */
  returned: { description: string; serial: string; extra: string; price: number | null }[];
  reasons: ReasonKey[];
  faultNote: string | null;
  otherReason: string | null;
  replacementDate: string;
  replacementExtraHead: string;
  replacements: { description: string; serial: string; price: number | null }[];
  /** Customer exchange: the invoice change. null = left for the hand (no box ticked). */
  priceDifference: number | null;
  actions: ActionKey[];
  acknowledgement: { returnedBy: string; receivedBy: string; returnedDate: string; receivedDate: string };
  footerNote: string;
}

/** dd.mm.yyyy in Sri Lanka time, as on the paper form. */
export function noteDate(value: string | Date) {
  const [y, m, d] = new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' }).split('-');
  return `${d}.${m}.${y}`;
}

/** A unit price for a table cell; blank when unknown or for an empty row. */
const priceText = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? '' : money(value);

const money = (value: number) =>
  Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ELECTRO_MART: NoteParty = { name: 'Electro Mart Trading', address: COMPANY.address, phone: '076 860 4800' };

/** Builds the note for one warranty replacement on an order. */
export function returnNoteFor(order: Order, replacement: WarrantyReplacement, index: number): ReturnNoteData {
  const dealer: Dealer = order.dealer;
  const newProduct = replacement.replacement?.product?.name ?? replacement.product.name;
  const reason = replacement.reason?.trim() ?? '';
  const date = noteDate(replacement.date);
  // Unit prices from the order lines (net of discount). After an exchange for
  // another product the old line may be gone: then the new price less the invoice change.
  const netOf = (productId: string | undefined) => {
    const line = productId ? order.items.find((i) => i.productId === productId) : undefined;
    return line ? Number(line.netUnitPrice) : null;
  };
  const change = replacement.invoiceChange != null ? Number(replacement.invoiceChange) : 0;
  const newPrice = netOf(replacement.replacement?.product?.id ?? replacement.product.id);
  const oldPrice = netOf(replacement.product.id) ?? (newPrice !== null ? newPrice - change : null);
  return {
    kind: 'CUSTOMER',
    noteNo: `${order.orderNumber.replace(/^ORD-/, '')}-${index}`,
    date,
    returnedBy: { name: dealer.businessName, address: dealer.address ?? '', phone: dealer.phone ?? '' },
    returnedTo: ELECTRO_MART,
    invoiceNumber: order.invoice?.invoiceNumber ?? '',
    invoiceDate: order.invoice ? noteDate(order.invoice.createdAt) : '',
    returnValue: null,
    // The customer's own sale date is written by hand from their bill.
    returnedExtraHead: 'Sold by Customer On',
    returned: [
      { description: replacement.product.name, serial: replacement.defective.serialNumber, extra: '', price: oldPrice },
    ],
    reasons: ['DEFECT'],
    faultNote: replacement.faultNote?.trim() || null,
    otherReason: reason && !/^warranty claim$/i.test(reason) ? reason : null,
    replacementDate: date,
    // Written by hand; the warranty is then started on the website from the customer's sale date.
    replacementExtraHead: 'Warranty Remaining',
    replacements: replacement.replacement
      ? [{ description: newProduct, serial: replacement.replacement.serialNumber, price: newPrice }]
      : [],
    priceDifference: replacement.invoiceChange != null ? Number(replacement.invoiceChange) : 0,
    actions: ['REPLACEMENT'],
    acknowledgement: {
      returnedBy: dealer.businessName,
      receivedBy: ELECTRO_MART.name,
      returnedDate: date,
      receivedDate: date,
    },
    footerNote: 'Sold by Customer On and Warranty Remaining are filled in by hand. Keep this note with the invoice.',
  };
}

/** The reason boxes a free-text return reason ticks; anything else goes on the Other line. */
/** "display issue" -> "Display issue"; text already in capitals stays as typed. */
function capitalise(text: string | null | undefined) {
  const t = text?.trim() ?? '';
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}

/**
 * The unit's fault: the note of a warranty claim, or the reason written when
 * it was marked defective. Marked good since then means no fault to show.
 */
function unitFault(event: { faultNote: string | null; reason?: string | null; type?: string } | undefined) {
  if (!event) return null;
  if (event.faultNote?.trim()) return event.faultNote;
  return event.type === 'MARKED_DEFECTIVE' ? (event.reason ?? null) : null;
}

function reasonsFrom(text: string): { reasons: ReasonKey[]; other: string | null } {
  const t = text.toLowerCase();
  const reasons: ReasonKey[] = [];
  if (/transit|damag|broken|crack/.test(t)) reasons.push('TRANSIT');
  if (/defect|fault|warranty/.test(t)) reasons.push('DEFECT');
  if (/not working|dead|no power|no display/.test(t)) reasons.push('NOT_WORKING');
  if (/wrong/.test(t)) reasons.push('WRONG');
  if (/excess|extra|over ?stock/.test(t)) reasons.push('EXCESS');
  return { reasons, other: reasons.length === 0 && text.trim() ? text.trim() : null };
}

/**
 * Builds the note sent with goods going back to a supplier: Electro Mart
 * returning, every serial on its own row with its condition, the bill only
 * when the return is tied to one, the credit value, and the replacement
 * part left blank for the supplier.
 */
export function returnNoteForSupplierReturn(ret: PurchaseReturn): ReturnNoteData {
  const date = noteDate(ret.returnDate);
  const supplier = ret.supplier;
  const units = ret.units ?? [];
  const returned: ReturnNoteData['returned'] = [];
  for (const item of ret.items) {
    const name = item.product?.name ?? 'Product';
    const own = units
      .filter((u) => u.productId === item.productId)
      .sort((a, b) => a.serialNumber.localeCompare(b.serialNumber));
    for (const unit of own) {
      returned.push({
        description: name,
        serial: unit.serialNumber,
        // The fault noted on the unit (at a warranty claim, or the note written
        // when it was marked defective), else its condition.
        extra: capitalise(unitFault(unit.events?.[0])) || (unit.condition === 'DEFECTIVE' ? 'Defective' : 'Good'),
        price: Number(item.unitCost),
      });
    }
    const rest = Number(item.quantity) - own.length;
    // One row per unit, as serials are returned one by one; units with no serial kept say so.
    for (let k = 0; k < rest; k++)
      returned.push({ description: name, serial: 'Not recorded', extra: '', price: Number(item.unitCost) });
  }
  const { reasons, other } = reasonsFrom(ret.reason);
  const received = ret.replacements ?? [];
  return {
    kind: 'SUPPLIER',
    noteNo: ret.returnNumber.replace(/^PRTN-/, ''),
    returnNumber: ret.returnNumber,
    date,
    returnedBy: ELECTRO_MART,
    returnedTo: { name: supplier?.name ?? '', address: supplier?.address ?? '', phone: supplier?.phone ?? '' },
    invoiceNumber: ret.purchase?.invoiceNumber ?? '',
    invoiceDate: ret.purchase?.purchaseDate ? noteDate(ret.purchase.purchaseDate) : '',
    returnValue: Number(ret.totalAmount),
    returnedExtraHead: 'Condition',
    returned,
    reasons: reasons.length ? reasons : [],
    faultNote: null,
    otherReason: other,
    // Filled from what the supplier sent so far; blank rows stay for the hand.
    replacementDate: received.length ? noteDate(received[received.length - 1].receivedDate) : '',
    replacementExtraHead: 'Remarks',
    replacements: received.flatMap((rep) => {
      const rows: ReturnNoteData['replacements'] = [];
      for (const item of rep.items) {
        const serials = rep.units.filter((u) => u.productId === item.productId).map((u) => u.serialNumber);
        const price = Number(item.unitCost);
        serials.forEach((serial) => rows.push({ description: item.product.name, serial, price }));
        for (let k = 0; k < item.quantity - serials.length; k++)
          rows.push({ description: item.product.name, serial: 'Not recorded', price });
      }
      return rows;
    }),
    priceDifference: received.length
      ? Math.round((received.reduce((s, r) => s + Number(r.totalAmount), 0) - Number(ret.totalAmount)) * 100) / 100
      : null,
    // Left blank while the supplier has not decided, for them to tick.
    actions:
      ret.settlement === 'REPLACEMENT' || received.length
        ? ['REPLACEMENT']
        : ret.settlement === 'CREDIT'
          ? ['CREDIT_NOTE']
          : [],
    acknowledgement: {
      returnedBy: ELECTRO_MART.name,
      receivedBy: supplier?.name ?? '',
      returnedDate: date,
      receivedDate: '',
    },
    footerNote: 'Please send this note back signed with the replacement or credit note.',
  };
}

export async function downloadReturnNotePdf(note: ReturnNoteData) {
  const [{ default: JsPdf }, logo] = await Promise.all([import('jspdf'), loadBrandLogo()]);
  const doc = new JsPdf({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  drawReturnNote(doc, note, logo);
  const who = note.kind === 'SUPPLIER' ? note.returnedTo.name : note.returnedBy.name;
  doc.save(`Electro Mart Return Note ${note.noteNo} ${who} ${note.date}.pdf`.replace(/[\\/:*?"<>|]+/g, ' '));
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

  const supplier = note.kind === 'SUPPLIER';
  const prefix = supplier ? 'RN/SUP/' : 'RN/CUS/';
  // Footer line sits at 285 mm.
  const BOTTOM = 283;
  // A long return carries on over more pages: the header only on the first.
  const need = (height: number) => {
    if (y + height <= BOTTOM) return;
    doc.addPage();
    font('bold', 8.5, GREY);
    doc.text(`Return note ${prefix}${note.noteNo}, continued`, M, 14);
    y = 22;
  };
  /** A table whose rows run over pages, the head repeated on each. */
  const longTable = (widths: number[], head: string[], rows: string[][], opts: Parameters<typeof table>[4] = {}) => {
    let rest = rows;
    while (rest.length) {
      need(5.3 * 3);
      const fit = Math.max(1, Math.floor((BOTTOM - y - 5.3) / 5.3));
      y = table(y, widths, head, rest.slice(0, fit), opts);
      rest = rest.slice(fit);
      if (rest.length) {
        doc.addPage();
        font('bold', 8.5, GREY);
        doc.text(`Return note ${prefix}${note.noteNo}, continued`, M, 14);
        y = 22;
      }
    }
  };
  const padRows = (count: number, min: number) => Array.from({ length: Math.max(count, min) }, (_, i) => i);

  // One Electro Mart header with the logo and the title bar
  let y = drawBrandHeader(doc, logo, 'RETURN & REPLACEMENT ISSUE NOTE', M);

  y = 53;
  field(`Return Note No: ${prefix}`, note.noteNo, M, y, M + 97);
  field('Date:', note.date, M + 136, y, M + W);
  y += 7;
  font('normal', 9.5);
  doc.text('Return Type:', M, y);
  let x = box('Customer Returning to Electro Mart', M + doc.getTextWidth('Return Type:') + 2.5, y, !supplier);
  box('Electro Mart Returning to Supplier', x, y, supplier);

  // 1. Parties
  y += 8;
  heading('1. Parties', y);
  y = table(
    y + 2.5,
    [45, 67.5, 67.5],
    ['', 'Returned By', 'Returned To'],
    [
      [supplier ? 'Name' : 'Customer Details', note.returnedBy.name, note.returnedTo.name],
      ['Address', note.returnedBy.address, note.returnedTo.address],
      ['Contact No.', note.returnedBy.phone, note.returnedTo.phone],
    ],
    { labelCol: true },
  );
  y += 6;
  field(supplier ? 'Invoice Ref. (if any):' : 'Invoice Ref.:', note.invoiceNumber, M, y, M + 90);
  field('Invoice Date:', note.invoiceDate, M + 136, y, M + W);
  if (note.returnValue !== null) {
    y += 7;
    field('Return Value (LKR):', money(note.returnValue), M, y, M + 90);
    font('normal', 8.5, GREY);
    doc.text(`${note.returnNumber ? `${note.returnNumber} · ` : ''}${note.returned.length} units in total`, M + W, y, {
      align: 'right',
    });
  }

  // 2. Items Returned
  y += 8;
  need(30);
  heading('2. Items Returned', y, 'red');
  y += 2.5;
  longTable(
    [12, 62, 44, 38, 24],
    ['No.', 'Item / Description', 'Serial No.', note.returnedExtraHead, 'Unit Price'],
    padRows(note.returned.length, 5).map((i) => {
      const r = note.returned[i];
      return [String(i + 1), r?.description ?? '', r?.serial ?? '', r?.extra ?? '', priceText(r?.price)];
    }),
    { tone: 'red', centerCols: [3, 4], boldCols: [2] },
  );
  y += 6.5;
  need(30);
  heading('Reason for Return', y, 'red');
  y += 5.5;
  const has = (k: ReasonKey) => note.reasons.includes(k);
  x = M;
  x = box('Damaged in Transit', x, y, has('TRANSIT'), 'red');
  x = box('Product Defect', x, y, has('DEFECT'), 'red');
  x = box('Not Working', x, y, has('NOT_WORKING'), 'red');
  x = box('Wrong Item', x, y, has('WRONG'), 'red');
  x = box('Excess Stock', x, y, has('EXCESS'), 'red');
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

  // 3. Replacement Issued (for a supplier return, left for the supplier to fill in)
  y += 6;
  need(50);
  heading('3. Replacement Issued', y, 'green');
  y += 5.5;
  field('Replacement Issue Date:', note.replacementDate, M, y, M + 70, false);
  y += 2.5;
  longTable(
    [12, 62, 44, 38, 24],
    ['No.', 'Item / Description', 'New Serial No.', note.replacementExtraHead, 'Unit Price'],
    padRows(note.replacements.length, supplier ? (note.returned.length > 8 ? 1 : 3) : 5).map((i) => {
      const r = note.replacements[i];
      return [String(i + 1), r?.description ?? '', r?.serial ?? '', '', priceText(r?.price)];
    }),
    { tone: 'green', centerCols: [4], boldCols: [2] },
  );
  y += 6.5;
  need(20);
  const diff = note.priceDifference;
  field('Price Difference (if any):', diff ? money(diff) : '', M, y, M + 79, false);
  x = box(supplier ? 'Paid by Electro Mart' : 'Paid by Customer', M + 93, y, diff !== null && diff > 0, 'green');
  x = box('Refunded', x + 3, y, diff !== null && diff < 0, 'green');
  box('None', x + 3, y, diff === 0, 'green');
  y += 6.5;
  heading('Action Required', y, 'green');
  y += 5.5;
  const act = (k: ActionKey) => note.actions.includes(k);
  x = box('Replacement', M, y, act('REPLACEMENT'), 'green');
  x = box('Repair', x, y, act('REPAIR'), 'green');
  x = box('Credit Note', x, y, act('CREDIT_NOTE'), 'green');
  box('Refund', x, y, act('REFUND'), 'green');

  // 4. Acknowledgement: heading, table head and three signing rows
  y += 6;
  // Ends at most 2.5 mm above the footer line (285 mm).
  need(2.5 + 5.3 + 3 * 6.2);
  heading('4. Acknowledgement', y);
  table(
    y + 2.5,
    [45, 67.5, 67.5],
    ['', 'Returned By', 'Received By'],
    [
      ['Name', note.acknowledgement.returnedBy, note.acknowledgement.receivedBy],
      ['Signature', '', ''],
      ['Date', note.acknowledgement.returnedDate, note.acknowledgement.receivedDate],
    ],
    { labelCol: true, rowH: 6.2 },
  );

  // Bottom of every page: one simple line, a short note and the page
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    drawBrandFooter(
      doc,
      M,
      note.footerNote,
      pages > 1 ? `${prefix}${note.noteNo} · page ${page} of ${pages}` : `${prefix}${note.noteNo}`,
    );
  }
}
