import type { jsPDF } from 'jspdf';
import { formatStatementDate, loadImageDataUrl } from '@/lib/statement-pdf';
import { businessToday } from '@/lib/utils';

/**
 * Shared look for the admin report PDFs (customer dues, invoices), copied from
 * the E-MAX Statement of Accounts: landscape A4, Helvetica (the PDF twin of
 * Arial), navy header bars with white bold text, thin grey row lines, blue
 * money received, red returns, bold balances, key totals on yellow, and a
 * row of coloured dashboard tiles. Change it here so every report stays the same.
 */

export type Rgb = [number, number, number];

export const MARGIN = 10;
export const NAVY: Rgb = [31, 56, 100];
export const BRAND_RED: Rgb = [228, 30, 38];
export const BLACK: Rgb = [0, 0, 0];
export const WHITE: Rgb = [255, 255, 255];
export const GREY_TEXT: Rgb = [110, 110, 110];
export const GREY_FILL: Rgb = [242, 242, 242];
export const SECTION_FILL: Rgb = [191, 191, 191];
export const LINE: Rgb = [210, 210, 210];
export const YELLOW: Rgb = [255, 255, 0];
/** Money received, quantities and prices, as in the E-MAX statement. */
export const BLUE_TEXT: Rgb = [0, 0, 230];
/** Returns. */
export const RED_TEXT: Rgb = [220, 0, 0];
export const GREEN_TEXT: Rgb = [0, 140, 50];
export const ORANGE_TEXT: Rgb = [214, 110, 20];

/** Dashboard tile colours, left to right as in the E-MAX dashboard. */
export const TILE = {
  sky: [30, 136, 229] as Rgb,
  indigo: [26, 35, 126] as Rgb,
  navy: [21, 49, 140] as Rgb,
  crimson: [198, 40, 70] as Rgb,
  orange: [236, 112, 50] as Rgb,
  green: [46, 160, 67] as Rgb,
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Delivery age in Sri Lanka calendar days, or null when not delivered. */
export function deliveryAge(deliveredAt: string | null | undefined): number | null {
  if (!deliveredAt) return null;
  const delivered = new Date(deliveredAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  return Math.max(0, Math.round((Date.parse(businessToday()) - Date.parse(delivered)) / DAY_MS));
}

/** Text colour for a delivery age: green up to 30 days, orange 31 to 60, red over 60, grey not delivered. */
export function ageColour(days: number | null): Rgb {
  if (days === null) return GREY_TEXT;
  return days <= 30 ? GREEN_TEXT : days <= 60 ? ORANGE_TEXT : RED_TEXT;
}

export const ageLabel = (days: number | null) => (days === null ? 'Not delivered' : `${days} ${days === 1 ? 'day' : 'days'}`);

/** Amount with thousands separators and no currency, as in the statement. */
export const amount = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "Less" amounts are shown in brackets, accounting style, never with a minus sign. */
export const less = (value: number) => (value ? `(${amount(value)})` : 'None');

export const pdfDate = (value: string) => formatStatementDate(value);

/** A phone for print; blank or placeholder values such as "-" read as Not available. */
export const pdfPhone = (phone: string | null | undefined) =>
  phone && /\d{3,}/.test(phone.replace(/\D/g, '')) && !/^0+$/.test(phone.replace(/\D/g, '')) ? phone : 'Not available';
export const pdfFileDate = () => businessToday().replaceAll('-', '_');

export async function loadPdf() {
  const [{ default: JsPdf }, { default: autoTable }, logo] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadImageDataUrl('/logo-full-transparent.png').catch(() => null),
  ]);
  return { doc: new JsPdf({ orientation: 'landscape', unit: 'mm', format: 'a4' }), autoTable, logo };
}

export interface SummaryLine {
  label: string;
  entries?: number | string;
  value: string;
  /** Bold line on grey with the amount on yellow, like NET PURCHASE in the statement. */
  total?: boolean;
  colour?: Rgb;
}

export interface Tile {
  label: string;
  value: string;
  caption: string;
  colour: Rgb;
}

/** Height of the full header on page 1 and the short one on later pages. Content starts below. */
export const FIRST_PAGE_TOP = 58;
export const NEXT_PAGE_TOP = 40;

export function pdfTools(doc: jsPDF, logo: string | null) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const right = pageWidth - MARGIN;
  const width = right - MARGIN;

  function text(
    value: string,
    x: number,
    y: number,
    size: number,
    opts: { bold?: boolean; italic?: boolean; colour?: Rgb; align?: 'left' | 'right' | 'center' } = {},
  ) {
    const style = opts.bold && opts.italic ? 'bolditalic' : opts.bold ? 'bold' : opts.italic ? 'italic' : 'normal';
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(...(opts.colour ?? BLACK));
    doc.text(value, x, y, { align: opts.align ?? 'left' });
  }

  function fillRect(x: number, y: number, w: number, h: number, colour: Rgb) {
    doc.setFillColor(...colour);
    doc.rect(x, y, w, h, 'F');
  }

  function hline(x1: number, x2: number, y: number, weight: number, colour: Rgb = BLACK) {
    doc.setDrawColor(...colour);
    doc.setLineWidth(weight);
    doc.line(x1, y, x2, y);
  }

  /**
   * The statement header: company name in navy and red, tagline, contact lines
   * (page 1 only), logo on the right with the report title and date under it,
   * and label/value lines on the left, e.g. Customer : All customers.
   */
  function header(page: number, title: string, meta: [string, string][]) {
    const first = page === 1;
    const top = MARGIN + 7;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(first ? 17 : 15);
    text('ELECTRO', MARGIN + 3, top + 3, first ? 17 : 15, { bold: true, colour: NAVY });
    const electroWidth = doc.getTextWidth('ELECTRO ');
    text('MART TRADING', MARGIN + 3 + electroWidth, top + 3, first ? 17 : 15, {
      bold: true,
      colour: first ? BRAND_RED : NAVY,
    });
    text('Authorized Distributor of E-MAX TVs', MARGIN + 3, top + 8, 8.5, { italic: true });

    let metaY = top + 14;
    if (first) {
      text('192 Maliga Road, Malaigaikadu, Karaitivu, Kalmunai', MARGIN + 3, top + 14, 9);
      text('075 677 2045  |  076 860 4800', MARGIN + 3, top + 19, 9);
      text('electromarttrade@gmail.com', MARGIN + 3, top + 24, 9);
      metaY = top + 30;
    }
    meta.slice(0, first ? 3 : 2).forEach(([label, value], i) => {
      const y = metaY + i * 4.6;
      text(`${label} :`, MARGIN + 3, y, 8.5, { bold: true });
      text(value, MARGIN + 30, y, 8.5);
    });

    // Logo, then report title and date, centred on the right.
    const logoHeight = first ? 22 : 15;
    const logoWidth = (logoHeight * 908) / 531;
    const centre = right - 38;
    if (logo) doc.addImage(logo, 'PNG', centre - logoWidth / 2, MARGIN + 3, logoWidth, logoHeight);
    const titleY = MARGIN + 3 + logoHeight + 6;
    text(title.toUpperCase(), first ? centre : pageWidth / 2, first ? titleY : NEXT_PAGE_TOP - 3, first ? 14 : 13, {
      bold: true,
      colour: NAVY,
      align: 'center',
    });
    if (first) {
      const dateText = pdfDate(businessToday());
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      const labelWidth = doc.getTextWidth('Statement date: ');
      doc.setFont('helvetica', 'normal');
      const dateWidth = doc.getTextWidth(dateText);
      const start = centre - (labelWidth + dateWidth) / 2;
      text('Statement date:', start, titleY + 6, 9, { bold: true });
      text(dateText, start + labelWidth, titleY + 6, 9, { colour: GREEN_TEXT });
    }
  }

  /** Navy bar with white bold text, the look of every table head in the statement. */
  function navyBar(y: number, h: number, label: string, size = 11) {
    fillRect(MARGIN, y, width, h, NAVY);
    text(label, MARGIN + 2, y + h / 2 + size * 0.13, size, { bold: true, colour: WHITE });
  }

  /** Grey bar with a centred navy title, like POST-DATED CHEQUES PENDING TO CLEAR. */
  function sectionBar(y: number, label: string) {
    fillRect(MARGIN, y, width, 8, SECTION_FILL);
    text(label.toUpperCase(), pageWidth / 2, y + 5.6, 12, { bold: true, colour: NAVY, align: 'center' });
    return y + 8;
  }

  /** The account summary block: navy head, one line per figure, totals bold on grey with yellow amounts. */
  function accountSummary(y: number, title: string, lines: SummaryLine[]) {
    const entriesX = MARGIN + width * 0.72;
    const rowH = 7;
    navyBar(y, 9, title, 11);
    text('No. of entries', entriesX, y + 6, 10.5, { bold: true, colour: WHITE, align: 'center' });
    text('Amount (LKR)', right - 2, y + 6, 10.5, { bold: true, colour: WHITE, align: 'right' });
    y += 9;
    for (const line of lines) {
      if (line.total) {
        fillRect(MARGIN, y, width, rowH, GREY_FILL);
        fillRect(right - 45, y, 45, rowH, YELLOW);
        hline(MARGIN, right, y, 0.5);
        hline(MARGIN, right, y + rowH, 0.5);
      } else {
        hline(MARGIN, right, y + rowH, 0.15, LINE);
      }
      const size = line.total ? 9 : 9.5;
      text(line.label, MARGIN + 2, y + 4.8, size, { bold: line.total });
      if (line.entries !== undefined) {
        text(String(line.entries), entriesX, y + 4.8, size, { bold: line.total, align: 'center' });
      }
      text(line.value, right - 2, y + 4.8, size, { bold: line.total, colour: line.colour, align: 'right' });
      y += rowH;
    }
    return y;
  }

  /** The dashboard: navy title bar, then tiles with a coloured top line, grey label, big coloured value and caption. */
  function dashboard(y: number, title: string, tiles: Tile[]) {
    navyBar(y, 7, title, 11);
    y += 7;
    const tileW = width / tiles.length;
    const tileH = 19;
    tiles.forEach((tile, i) => {
      const x = MARGIN + i * tileW;
      fillRect(x, y, tileW, 0.9, tile.colour);
      doc.setDrawColor(...LINE);
      doc.setLineWidth(0.15);
      if (i > 0) doc.line(x, y + 0.9, x, y + tileH);
      text(tile.label, x + tileW / 2, y + 5.2, 7.5, { colour: GREY_TEXT, align: 'center' });
      text(tile.value, x + tileW / 2, y + 12, 13, { bold: true, colour: tile.colour, align: 'center' });
      text(tile.caption, x + tileW / 2, y + 16.6, 6.5, { colour: GREY_TEXT, align: 'center' });
    });
    hline(MARGIN, right, y + tileH, 0.3);
    return y + tileH;
  }

  /** Shared autoTable options: navy head with white bold text, thin grey row lines, grey bold foot. */
  function tableStyle(startY: number) {
    return {
      startY,
      margin: { top: NEXT_PAGE_TOP + 2, left: MARGIN, right: MARGIN, bottom: 14 },
      theme: 'plain' as const,
      showHead: 'everyPage' as const,
      showFoot: 'lastPage' as const,
      rowPageBreak: 'avoid' as const,
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: { top: 1.6, bottom: 1.6, left: 1.5, right: 1.5 },
        textColor: BLACK,
        valign: 'middle' as const,
      },
      headStyles: {
        fontStyle: 'bold' as const,
        fillColor: NAVY,
        textColor: WHITE,
        fontSize: 8,
        halign: 'center' as const,
        cellPadding: { top: 3, bottom: 3, left: 1.5, right: 1.5 },
      },
      footStyles: { fontStyle: 'bold' as const, fillColor: GREY_FILL, textColor: BLACK },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      didDrawCell: (data: any) => {
        const { x, y, width: w, height: h } = data.cell;
        if (data.section === 'body') hline(x, x + w, y + h, 0.12, LINE);
        if (data.section === 'foot') {
          hline(x, x + w, y, 0.5);
          hline(x, x + w, y + h, 0.5);
        }
      },
    };
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const lastTableY = () => (doc as any).lastAutoTable.finalY as number;

  /** Customer heading row inside a table: bold on light grey. */
  const groupStyle = { fontStyle: 'bold' as const, fillColor: GREY_FILL, fontSize: 8.5, halign: 'left' as const };

  /** The closing line, like TOTAL / CLOSING BALANCE DUE: bold on grey, amount on yellow. */
  function closingLine(y: number, label: string, value: string) {
    if (y > pageHeight - 24) {
      doc.addPage();
      y = NEXT_PAGE_TOP + 4;
    }
    fillRect(MARGIN, y, width, 8, GREY_FILL);
    fillRect(right - 45, y, 45, 8, YELLOW);
    hline(MARGIN, right, y, 0.5);
    hline(MARGIN, right, y + 8, 0.5);
    text(label, right - 48, y + 5.4, 9.5, { bold: true, align: 'right' });
    text(value, right - 2, y + 5.4, 9.5, { bold: true, align: 'right' });
    return y + 8;
  }

  /** Header, page frame, note and page numbers on every page. Call last. */
  function finish(title: string, meta: [string, string][], note: string) {
    const pages = doc.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      header(i, title, meta);
      doc.setDrawColor(...BLACK);
      doc.setLineWidth(0.4);
      doc.rect(MARGIN, MARGIN, width, pageHeight - MARGIN * 2 - 4);
      text(note, MARGIN, pageHeight - 4.5, 7, { colour: GREY_TEXT });
      text(`Page ${i} of ${pages}`, right, pageHeight - 4.5, 7, { colour: GREY_TEXT, align: 'right' });
    }
  }

  return {
    pageWidth,
    pageHeight,
    right,
    width,
    text,
    sectionBar,
    accountSummary,
    dashboard,
    tableStyle,
    lastTableY,
    groupStyle,
    closingLine,
    finish,
  };
}

export { formatStatementDate };
