import type { jsPDF } from 'jspdf';
import { loadImageDataUrl } from '@/lib/statement-pdf';

/**
 * The Electro Mart look shared by the portrait PDFs (return note, outstanding
 * payments): one drawn header with the logo, a navy title bar, light section
 * colours, tinted table heads with zebra rows and thin grey lines, and one
 * navy line at the foot. Change it here so they stay the same.
 */

export type Rgb = [number, number, number];

export const BRAND = {
  navy: [0, 32, 96] as Rgb,
  red: [230, 30, 37] as Rgb,
  black: [0, 0, 0] as Rgb,
  ink: [25, 25, 25] as Rgb,
  grey: [110, 110, 110] as Rgb,
  white: [255, 255, 255] as Rgb,
  grid: [170, 178, 192] as Rgb,
  zebra: [248, 249, 252] as Rgb,
};

/** Light colour per part: navy for people and totals, red for what is late or came back, green for what went out or was paid. */
export const TONES = {
  navy: { bar: BRAND.navy, head: [222, 229, 243] as Rgb, text: BRAND.navy },
  red: { bar: [196, 40, 46] as Rgb, head: [251, 228, 228] as Rgb, text: [170, 30, 36] as Rgb },
  green: { bar: [30, 130, 70] as Rgb, head: [224, 243, 231] as Rgb, text: [22, 110, 58] as Rgb },
  orange: { bar: [214, 110, 20] as Rgb, head: [253, 238, 222] as Rgb, text: [180, 85, 10] as Rgb },
};
export type Tone = keyof typeof TONES;

export const COMPANY = {
  address: '192 Maliga Road, Malaigaikadu, Karaitivu, Kalmunai',
  phones: '076 860 4800 | 075 677 2045 | 075 435 3543',
  email: 'electromarttrade@gmail.com',
  tagline: 'Authorized Distributor of E-MAX TVs',
};

export const loadBrandLogo = () => loadImageDataUrl('/logo-full-transparent.png').catch(() => null);

const LOGO_RATIO = 531 / 908;

/**
 * Header on the first page: ELECTRO (navy) MART TRADING (red), tagline,
 * address and contacts, logo on the right, a red-then-navy rule, and the
 * navy title bar. Returns the y just under the bar.
 */
export function drawBrandHeader(doc: jsPDF, logo: string | null, title: string, margin: number) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const width = pageWidth - margin * 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(21);
  doc.setTextColor(...BRAND.navy);
  doc.text('ELECTRO', margin, 19);
  const after = margin + doc.getTextWidth('ELECTRO ');
  doc.setTextColor(...BRAND.red);
  doc.text('MART TRADING', after, 19);
  doc.setFontSize(8.5);
  doc.setTextColor(...BRAND.grey);
  doc.text(COMPANY.tagline, margin, 23.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...BRAND.black);
  doc.text(COMPANY.address, margin, 28.5);
  doc.text(`${COMPANY.phones}   |   ${COMPANY.email}`, margin, 32.5);
  if (logo) {
    const lw = 30;
    // Compressed, or the logo alone makes the file about 2 MB.
    doc.addImage(logo, 'PNG', pageWidth - margin - lw, 10, lw, lw * LOGO_RATIO, 'brand-logo', 'FAST');
  }
  doc.setLineWidth(0.6);
  doc.setDrawColor(...BRAND.red);
  doc.line(margin, 37, margin + 28, 37);
  doc.setDrawColor(...BRAND.navy);
  doc.line(margin + 28, 37, margin + width, 37);

  doc.setFillColor(...BRAND.navy);
  doc.rect(margin, 40, width, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...BRAND.white);
  doc.text(title, pageWidth / 2, 44.8, { align: 'center' });
  return 47;
}

/** One navy line at the foot of the current page, grey text left and right under it. */
export function drawBrandFooter(doc: jsPDF, margin: number, left: string, right: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  doc.setDrawColor(...BRAND.navy);
  doc.setLineWidth(0.4);
  doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...BRAND.grey);
  doc.text(left, margin, pageHeight - 7.5);
  doc.text(right, pageWidth - margin, pageHeight - 7.5, { align: 'right' });
}

/** Section title with a short coloured bar in front. */
export function drawSectionHeading(doc: jsPDF, text: string, x: number, y: number, tone: Tone = 'navy') {
  doc.setFillColor(...TONES[tone].bar);
  doc.rect(x, y - 3.4, 1.2, 4.2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...TONES[tone].text);
  doc.text(text, x + 2.8, y);
}
