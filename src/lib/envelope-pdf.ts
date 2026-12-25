/**
 * Electro Mart envelope, ported from the Brother DCP-T230 script
 * (envelope/print-envelope.py): the same sizes, layout, fonts and rotation, so
 * a PDF made here prints the same as the script's on that printer.
 *
 * The layout is drawn in landscape points (W = long side, H = short side,
 * origin bottom-left, as in PDF). The PDF page is the portrait envelope the
 * driver expects, with the design turned 90 or 270 degrees.
 */

export const SENDER = {
  name: 'ELECTRO MART TRADING',
  tagline: 'Authorized Distributor of E-MAX TVs',
  address: '192 Maliga Road, Malaigaikadu, Karaitivu, Kalmunai',
  phones: ['0756772045', '0768604800', '0775521360'],
  email: 'electromarttrade@gmail.com',
};

export type EnvelopeSize = 'DL' | 'C5' | 'COM10' | 'MONARCH';

/** Long side x short side in points (1 pt = 1/72 in). */
export const ENVELOPES: Record<EnvelopeSize, { w: number; h: number; label: string; note: string }> = {
  DL: { w: 624, h: 312, label: 'DL 220 x 110 mm', note: 'Most common; fits A4 folded in 3' },
  C5: { w: 649, h: 459, label: 'C5 229 x 162 mm', note: 'Holds A5, or A4 folded once' },
  COM10: { w: 684, h: 297, label: '#10 241 x 105 mm', note: 'US business envelope' },
  MONARCH: { w: 540, h: 279, label: 'Monarch 190 x 98 mm', note: 'Small envelope' },
};

export interface Receiver {
  name: string;
  /** One entry per line; long lines wrap. */
  address: string[];
  phone?: string;
}

type Font = 'F1' | 'F2' | 'F3'; // Helvetica, Helvetica-Bold, Helvetica-Oblique

export type EnvelopeItem =
  | { kind: 'text'; x: number; y: number; font: Font; size: number; text: string }
  | { kind: 'logo'; x: number; y: number; w: number; h: number }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; width: number };

export function formatPhone(p: string) {
  const d = p.replace(/\D/g, '');
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (d.length === 11 && d.startsWith('94')) return `+94 ${d.slice(2, 4)} ${d.slice(4, 7)} ${d.slice(7)}`;
  return p.trim();
}

// Helvetica / Helvetica-Bold advance widths (1/1000 em), ASCII 32..126.
const HELV = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556,
  556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334,
  260, 334, 584,
];
const HELVB = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556,
  556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833,
  722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611,
  556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389,
  280, 389, 584,
];

function textWidth(s: string, font: Font, size: number) {
  const table = font === 'F2' ? HELVB : HELV;
  let w = 0;
  for (const ch of s) {
    const o = ch.codePointAt(0) ?? 0;
    w += o >= 32 && o <= 126 ? table[o - 32] : 556;
  }
  return (w * size) / 1000;
}

function wrap(s: string, font: Font, size: number, maxw: number) {
  const lines: string[] = [];
  let cur = '';
  for (const word of s.split(/\s+/).filter(Boolean)) {
    const trial = `${cur} ${word}`.trim();
    if (textWidth(trial, font, size) <= maxw || !cur) cur = trial;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [''];
}

/** Sender top-left, receiver anchored bottom-right; shrinks a long receiver to fit. */
export function layoutEnvelope(
  size: EnvelopeSize,
  receiver: Receiver,
  logo: { w: number; h: number },
): { items: EnvelopeItem[]; clipped: boolean } {
  const { w: W, h: H } = ENVELOPES[size];
  const items: EnvelopeItem[] = [];
  const M = 24; // the printer can't print the outer ~6 mm
  const text = (x: number, y: number, font: Font, sz: number, t: string) =>
    items.push({ kind: 'text', x, y, font, size: sz, text: t });

  // Sender: colour logo and black text.
  const LH = 60;
  const LW = (LH * logo.w) / logo.h;
  items.push({ kind: 'logo', x: M, y: H - M - LH, w: LW, h: LH });
  const tx = M + LW + 10;
  let y = H - M - 12;
  text(tx, y, 'F2', 14, SENDER.name);
  y -= 11;
  text(tx, y, 'F3', 8.5, SENDER.tagline);
  y -= 11.5;
  text(tx, y, 'F1', 8.5, SENDER.address);
  y -= 10.5;
  text(tx, y, 'F1', 8.5, 'Tel: ' + SENDER.phones.map(formatPhone).join('   \u2022   '));
  y -= 10.5;
  text(tx, y, 'F1', 8.5, SENDER.email);
  const senderBottom = Math.min(y - 4, H - M - LH);
  items.push({ kind: 'line', x1: M, y1: senderBottom - 6, x2: M + 250, y2: senderBottom - 6, width: 0.4 });

  // Receiver: last line RCV_BOTTOM above the bottom edge, longest line ending
  // RCV_RIGHT from the right edge, never left of 45% of the width, never into
  // the gap under the sender.
  const RCV_RIGHT = M + 14;
  const RCV_BOTTOM = M + 12;
  const RCV_MIN_X = 0.45;
  const RCV_GAP = 40;
  const maxw = W - RCV_RIGHT - W * RCV_MIN_X;
  const topLimit = senderBottom - 6 - RCV_GAP;

  type Line = { font: Font; size: number; text: string; lead: number };
  let lines: Line[] = [];
  let total = 0;
  let clipped = true;
  for (const scale of [1, 0.92, 0.85, 0.78, 0.7, 0.62, 0.55]) {
    const [sLab, sName, sAddr, sTel] = [9 * scale, 16 * scale, 12.5 * scale, 12.5 * scale];
    lines = [{ font: 'F2', size: sLab, text: 'TO,', lead: 2.1 }];
    for (const ln of wrap(receiver.name, 'F2', sName, maxw))
      lines.push({ font: 'F2', size: sName, text: ln, lead: 1.25 });
    for (const part of receiver.address)
      for (const ln of wrap(part, 'F1', sAddr, maxw)) lines.push({ font: 'F1', size: sAddr, text: ln, lead: 1.3 });
    if (receiver.phone?.trim())
      lines.push({ font: 'F2', size: sTel, text: 'Tel: ' + formatPhone(receiver.phone), lead: 1.3 });
    total = lines[0].size + lines.slice(0, -1).reduce((sum, l) => sum + l.size * l.lead, 0);
    if (total <= topLimit - RCV_BOTTOM) {
      clipped = false;
      break;
    }
  }
  const blockW = Math.max(...lines.map((l) => textWidth(l.text, l.font, l.size)));
  const x0 = Math.max(W * RCV_MIN_X, W - RCV_RIGHT - blockW);
  y = RCV_BOTTOM + total - lines[0].size;
  for (const l of lines) {
    text(x0, y, l.font, l.size, l.text);
    y -= l.size * l.lead;
  }
  return { items, clipped };
}

/** WinAnsi bytes: the bullet maps to 0x95, anything the font can't show becomes "?". */
function winAnsi(s: string) {
  let out = '';
  for (const ch of s) {
    const o = ch.codePointAt(0) ?? 63;
    out += ch === '\u2022' ? '\x95' : o <= 255 ? ch : '?';
  }
  return out;
}

function pdfString(s: string) {
  return '(' + winAnsi(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)') + ')';
}

function ops(items: EnvelopeItem[]) {
  const out: string[] = [];
  for (const it of items) {
    if (it.kind === 'logo')
      out.push(`q ${it.w.toFixed(2)} 0 0 ${it.h.toFixed(2)} ${it.x.toFixed(2)} ${it.y.toFixed(2)} cm /Logo Do Q`);
    else if (it.kind === 'line')
      out.push(
        `0 g ${it.width} w ${it.x1.toFixed(2)} ${it.y1.toFixed(2)} m ${it.x2.toFixed(2)} ${it.y2.toFixed(2)} l S`,
      );
    else
      out.push(
        `0 g BT /${it.font} ${it.size.toFixed(2)} Tf ${it.x.toFixed(2)} ${it.y.toFixed(2)} Td ${pdfString(it.text)} Tj ET`,
      );
  }
  return out;
}

/** The logo as a JPEG on white, with the off-white paper background cleaned to pure white (as the script does). */
export async function loadEnvelopeLogo(url = '/logo-icon.png') {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = data.data;
  for (let i = 0; i < px.length; i += 4) {
    if (px[i] > 228 && px[i + 1] > 228 && px[i + 2] > 228) px[i] = px[i + 1] = px[i + 2] = 255;
  }
  ctx.putImageData(data, 0, 0);
  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not read the logo'))), 'image/jpeg', 0.92),
  );
  return {
    jpeg: new Uint8Array(await blob.arrayBuffer()),
    w: canvas.width,
    h: canvas.height,
    dataUrl: canvas.toDataURL('image/jpeg', 0.92),
  };
}

export type EnvelopeLogo = Awaited<ReturnType<typeof loadEnvelopeLogo>>;

/**
 * One page per copy. `test` lays the envelope outline on landscape A4 to check
 * the layout on plain paper; otherwise the page is the portrait envelope with
 * the design turned (`rotate` 270 if it comes out upside down).
 */
export function buildEnvelopePdf(
  size: EnvelopeSize,
  receiver: Receiver,
  logo: EnvelopeLogo,
  { copies = 1, rotate = 90, test = false }: { copies?: number; rotate?: 90 | 270; test?: boolean } = {},
) {
  const { w: W, h: H, label } = ENVELOPES[size];
  const { items } = layoutEnvelope(size, receiver, logo);
  const design = ops(items);
  const [pageW, pageH] = test ? [841.89, 595.28] : [H, W];
  let body: string[];
  if (test) {
    const ox = (pageW - W) / 2;
    const oy = (pageH - H) / 2;
    body = [
      `0.5 g 0.5 w ${ox.toFixed(2)} ${oy.toFixed(2)} ${W.toFixed(2)} ${H.toFixed(2)} re S 0 g`,
      `BT /F1 9 Tf ${ox.toFixed(2)} ${(oy - 14).toFixed(2)} Td ${pdfString(`Layout test, envelope outline ${label}`)} Tj ET`,
      `q 1 0 0 1 ${ox.toFixed(2)} ${oy.toFixed(2)} cm`,
      ...design,
      'Q',
    ];
  } else {
    body = [rotate === 90 ? `0 1 -1 0 ${pageW.toFixed(2)} 0 cm` : `0 -1 1 0 0 ${pageH.toFixed(2)} cm`, ...design];
  }
  const stream = body.join('\n');

  // Objects as byte chunks; the logo stream is binary JPEG.
  const enc = (s: string) => {
    const b = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 255;
    return b;
  };
  const objs: Record<number, Uint8Array[]> = {};
  objs[1] = [enc('<< /Type /Catalog /Pages 2 0 R >>')];
  objs[3] = [
    enc(
      `<< /Type /XObject /Subtype /Image /Width ${logo.w} /Height ${logo.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${logo.jpeg.length} >>\nstream\n`,
    ),
    logo.jpeg,
    enc('\nendstream'),
  ];
  objs[4] = [enc('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')];
  objs[5] = [enc('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')];
  objs[6] = [enc('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>')];
  const res = '<< /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> /XObject << /Logo 3 0 R >> >>';
  objs[7] = [enc(`<< /Length ${stream.length} >>\nstream\n`), enc(stream), enc('\nendstream')];
  const kids: number[] = [];
  const pages = Math.max(1, Math.min(50, Math.floor(copies)));
  for (let i = 0; i < pages; i++) {
    const n = 8 + i;
    // Every copy shares the one content stream.
    objs[n] = [
      enc(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources ${res} /Contents 7 0 R >>`,
      ),
    ];
    kids.push(n);
  }
  objs[2] = [enc(`<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] >>`)];

  const chunks: Uint8Array[] = [enc('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')];
  let length = chunks[0].length;
  const offsets: Record<number, number> = {};
  const ids = Object.keys(objs)
    .map(Number)
    .sort((a, b) => a - b);
  for (const id of ids) {
    offsets[id] = length;
    for (const part of [enc(`${id} 0 obj\n`), ...objs[id], enc('\nendobj\n')]) {
      chunks.push(part);
      length += part.length;
    }
  }
  const size_ = ids[ids.length - 1] + 1;
  let xref = `xref\n0 ${size_}\n0000000000 65535 f \n`;
  for (let i = 1; i < size_; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${size_} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`;
  chunks.push(enc(xref));
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' });
}
