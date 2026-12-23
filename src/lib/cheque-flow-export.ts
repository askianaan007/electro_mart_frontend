import type { ChequeFlowEntry, ChequeFlowSummary } from '@/lib/api/types';
import { bySide, groupByMonth, monthLabel, SIDE_META, sideTotals, STATUS_META } from '@/lib/cheque-flow';
import { businessToday } from '@/lib/utils';
import {
  amount,
  FIRST_PAGE_TOP,
  GREEN_TEXT,
  GREY_TEXT,
  loadPdf,
  NEXT_PAGE_TOP,
  ORANGE_TEXT,
  pdfDate,
  pdfTools,
  RED_TEXT,
  TILE,
  YELLOW,
  type Rgb,
  type Tile,
} from '@/lib/pdf-report-kit';

export interface ChequeFlowExportOptions {
  /** e.g. "October 2026" or "All months". */
  periodLabel: string;
  /** Human description of active filters, or '' when none. */
  filterLabel: string;
  entries: ChequeFlowEntry[];
  summary: ChequeFlowSummary;
  fileBase: string;
  /** Cash in hand now, when Money needed uses it. */
  cash?: number;
}

const GREEN_HEX = '#079455';
const ORANGE_HEX = '#DC6803';

/** Remarks plus where a linked cheque was recorded, e.g. "From Payments". */
function remarksText(e: ChequeFlowEntry) {
  const from = e.source === 'MANUAL' ? '' : (e.kindLabel ?? `From ${e.sourceLabel}`);
  return [from, e.remarks].filter(Boolean).join(' · ');
}

function statusText(e: ChequeFlowEntry) {
  return STATUS_META[e.status].label;
}

/** Customer and supplier rows paired by position: the sheet's side-by-side layout, not a match. */
function pairRows(entries: ChequeFlowEntry[]) {
  const customers = bySide(entries, 'RECEIVABLE');
  const suppliers = bySide(entries, 'PAYABLE');
  return Array.from({ length: Math.max(customers.length, suppliers.length) }, (_, i) => [
    customers[i] ?? null,
    suppliers[i] ?? null,
  ]) as [ChequeFlowEntry | null, ChequeFlowEntry | null][];
}

function summaryLines(summary: ChequeFlowSummary) {
  const net = summary.netPending;
  return [
    ['Total customer cheques', summary.receivable.total],
    ['Pending customer cheques (to receive)', summary.receivable.pending],
    ['Cleared customer receipts', summary.receivable.cleared],
    ['Bounced customer cheques', summary.receivable.bounced],
    ['Cancelled customer cheques', summary.receivable.cancelled],
    ['Total supplier cheques', summary.payable.total],
    ['Pending supplier cheques (to pay)', summary.payable.pending],
    ['Cleared supplier payments', summary.payable.cleared],
    ['Bounced supplier cheques', summary.payable.bounced],
    ['Cancelled supplier cheques', summary.payable.cancelled],
    [net < 0 ? 'Net pending cheque flow: additional funds required' : 'Net pending cheque flow', net],
  ] as [string, number][];
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

/** Excel workbook in the same side-by-side layout as the cheque sheet, plus a Summary sheet. */
export async function downloadChequeFlowExcel(options: ChequeFlowExportOptions) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  type Cell = Record<string, unknown> | null;

  const SIDE_COLS = [
    'Cheque No',
    'Bank',
    'Cheque Date',
    'Name',
    'Invoice Ref',
    'Status',
    'Cleared Date',
    'Amount',
    'Remarks',
  ];
  const width = SIDE_COLS.length * 2 + 1;
  const blank = (): Cell[] => Array.from({ length: width }, () => null);
  const head = (value: string, color: string): Record<string, unknown> => ({
    value,
    fontWeight: 'bold',
    textColor: '#FFFFFF',
    backgroundColor: color,
    borderStyle: 'thin',
    borderColor: '#CBD5E1',
  });
  const sideCells = (e: ChequeFlowEntry | null): Cell[] =>
    e
      ? [
          // Text type keeps leading zeros.
          { value: e.chequeNumber ?? '', type: String },
          { value: e.bankName, type: String },
          { value: new Date(`${e.chequeDate}T00:00:00.000Z`), type: Date, format: 'dd mmm yyyy' },
          { value: e.partyName, type: String },
          { value: e.invoiceRef ?? '', type: String },
          {
            value: statusText(e),
            type: String,
            textColor:
              e.status === 'CLEARED'
                ? GREEN_HEX
                : e.status === 'BOUNCED'
                  ? '#D92D20'
                  : e.status === 'PENDING'
                    ? ORANGE_HEX
                    : '#64748B',
          },
          e.clearedDate
            ? { value: new Date(`${e.clearedDate}T00:00:00.000Z`), type: Date, format: 'dd mmm yyyy' }
            : null,
          { value: e.amount, type: Number, format: '#,##0.00' },
          { value: remarksText(e), type: String },
        ]
      : SIDE_COLS.map(() => null);
  const totalCells = (label: string, value: number, color?: string): Cell[] => [
    ...Array.from({ length: SIDE_COLS.length - 2 }, () => null),
    { value: label, fontWeight: 'bold', align: 'right', textColor: color },
    { value, type: Number, format: '#,##0.00', fontWeight: 'bold', textColor: color, topBorderStyle: 'thin' },
    null,
  ];

  const data: Cell[][] = [];
  data.push([
    {
      value: `CHEQUE FLOW: ${options.periodLabel.toUpperCase()}`,
      fontWeight: 'bold',
      fontSize: 14,
      columnSpan: width,
    },
    ...Array.from({ length: width - 1 }, () => null),
  ]);
  data.push([
    {
      value: options.filterLabel
        ? `Filtered: ${options.filterLabel}, totals cover the filtered cheques only`
        : 'All cheques',
      fontStyle: 'italic',
      textColor: options.filterLabel ? ORANGE_HEX : '#64748B',
      columnSpan: width,
    },
    ...Array.from({ length: width - 1 }, () => null),
  ]);
  data.push(blank());
  data.push([
    { ...head('CUSTOMER CHEQUES (to receive)', GREEN_HEX), columnSpan: SIDE_COLS.length },
    ...Array.from({ length: SIDE_COLS.length - 1 }, () => null),
    null,
    { ...head('SUPPLIER CHEQUES (to pay)', ORANGE_HEX), columnSpan: SIDE_COLS.length },
    ...Array.from({ length: SIDE_COLS.length - 1 }, () => null),
  ]);
  data.push([...SIDE_COLS.map((c) => head(c, '#0F172A')), null, ...SIDE_COLS.map((c) => head(c, '#0F172A'))]);

  for (const { month, entries } of groupByMonth(options.entries)) {
    data.push([
      { value: monthLabel(month), fontWeight: 'bold', backgroundColor: '#F1F5F9', columnSpan: width },
      ...Array.from({ length: width - 1 }, () => null),
    ]);
    for (const [c, s] of pairRows(entries)) data.push([...sideCells(c), null, ...sideCells(s)]);
    const ct = sideTotals(bySide(entries, 'RECEIVABLE'));
    const st = sideTotals(bySide(entries, 'PAYABLE'));
    data.push([
      ...totalCells('Pending', ct.pending, ORANGE_HEX),
      null,
      ...totalCells('Pending', st.pending, ORANGE_HEX),
    ]);
    data.push([...totalCells('Cleared', ct.cleared, GREEN_HEX), null, ...totalCells('Cleared', st.cleared, GREEN_HEX)]);
    data.push([...totalCells('Month total', ct.total), null, ...totalCells('Month total', st.total)]);
    if (ct.bounced || ct.cancelled || st.bounced || st.cancelled) {
      data.push([
        ...totalCells('Bounced + cancelled (not in totals)', ct.bounced + ct.cancelled, '#D92D20'),
        null,
        ...totalCells('Bounced + cancelled (not in totals)', st.bounced + st.cancelled, '#D92D20'),
      ]);
    }
    data.push(blank());
  }

  const summaryData: Cell[][] = [
    [{ value: `SUMMARY: ${options.periodLabel.toUpperCase()}`, fontWeight: 'bold', fontSize: 14 }, null],
    [{ value: options.filterLabel ? `Filtered: ${options.filterLabel}` : 'All cheques', fontStyle: 'italic' }, null],
    [null, null],
    ...summaryLines(options.summary).map(([label, value], i, all): Cell[] => [
      { value: label, fontWeight: i === all.length - 1 ? 'bold' : undefined },
      {
        value,
        type: Number,
        format: '#,##0.00',
        fontWeight: i === all.length - 1 ? 'bold' : undefined,
        textColor: i === all.length - 1 ? (value < 0 ? '#D92D20' : GREEN_HEX) : undefined,
      },
    ]),
    [null, null],
    [
      {
        value: 'Net pending compares pending cheques only; it does not include the bank balance.',
        fontStyle: 'italic',
        textColor: '#64748B',
      },
      null,
    ],
  ];

  const sideWidths = [12, 14, 13, 24, 18, 11, 13, 14, 20].map((w) => ({ width: w }));
  await writeXlsxFile([
    {
      sheet: 'Cheque Flow',
      data: data as never,
      columns: [...sideWidths, { width: 3 }, ...sideWidths],
      orientation: 'landscape',
      stickyRowsCount: 5,
    },
    { sheet: 'Summary', data: summaryData as never, columns: [{ width: 52 }, { width: 18 }] },
  ] as never).toFile(`${options.fileBase}.xlsx`);
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

/**
 * The cheque flow PDF in the same style as the Invoices report: company header,
 * one row of totals, then Customer cheques and Supplier cheques as two plain
 * tables (grouped by month when all months are shown), each closing with its
 * pending, cleared and total lines.
 */
export async function downloadChequeFlowPdf(options: ChequeFlowExportOptions) {
  const { doc, autoTable, logo } = await loadPdf();
  const kit = pdfTools(doc, logo);
  const s = options.summary;
  const today = businessToday();
  const cheques = (n: number) => `${n} ${n === 1 ? 'cheque' : 'cheques'}`;

  // One row of tiles, nothing else, on page 1.
  const chequeShort = Math.max(0, -s.netPending);
  const cash = options.cash === undefined ? undefined : Math.max(0, options.cash);
  const needed = Math.max(0, chequeShort - (cash ?? 0));
  const tiles: Tile[] = [
    {
      label: 'To receive',
      value: amount(s.receivable.pending),
      caption: `${cheques(s.receivable.pendingCount)} pending`,
      colour: TILE.green,
    },
    {
      label: 'To pay',
      value: amount(s.payable.pending),
      caption: `${cheques(s.payable.pendingCount)} pending`,
      colour: TILE.orange,
    },
    {
      label: 'Received',
      value: amount(s.receivable.cleared),
      caption: `${cheques(s.receivable.clearedCount)} cleared`,
      colour: TILE.sky,
    },
    {
      label: 'Paid out',
      value: amount(s.payable.cleared),
      caption: `${cheques(s.payable.clearedCount)} cleared`,
      colour: TILE.indigo,
    },
  ];
  if (needed > 0) {
    tiles.push({
      label: 'Money needed',
      value: amount(needed),
      caption: cash === undefined ? 'More to pay than to receive' : `After ${amount(cash)} cash in hand`,
      colour: TILE.crimson,
    });
  } else if (chequeShort > 0) {
    tiles.push({
      label: 'Covered by cash',
      value: amount((cash ?? 0) - chequeShort),
      caption: 'Cash left after pending cheques',
      colour: TILE.green,
    });
  } else {
    tiles.push({
      label: 'After pending cheques',
      value: amount(s.netPending),
      caption: s.netPending > 0 ? 'More to receive than to pay' : 'In and out are even',
      colour: TILE.green,
    });
  }
  let y = kit.dashboard(FIRST_PAGE_TOP, 'Cheque summary', tiles) + 5;

  const coloured = (content: string, colour: Rgb, bold = false) => ({
    content,
    styles: { textColor: colour, ...(bold && { fontStyle: 'bold' as const }) },
  });
  const statusCell = (e: ChequeFlowEntry) => {
    const colour =
      e.status === 'CLEARED'
        ? GREEN_TEXT
        : e.status === 'BOUNCED'
          ? RED_TEXT
          : e.status === 'PENDING'
            ? ORANGE_TEXT
            : GREY_TEXT;
    const label =
      e.status === 'CLEARED' && e.clearedDate ? `Cleared\n${pdfDate(e.clearedDate)}` : STATUS_META[e.status].label;
    return coloured(label, colour, true);
  };
  /** How far the cheque date is from today, for pending cheques only. */
  const whenCell = (e: ChequeFlowEntry) => {
    if (e.status !== 'PENDING') return coloured('N/A', GREY_TEXT);
    const days = Math.round((Date.parse(e.chequeDate) - Date.parse(today)) / 86_400_000);
    if (days < 0) return coloured(`${-days} ${days === -1 ? 'day' : 'days'} late`, RED_TEXT, true);
    if (days === 0) return coloured('Today', ORANGE_TEXT, true);
    return coloured(`In ${days} ${days === 1 ? 'day' : 'days'}`, days <= 7 ? ORANGE_TEXT : GREEN_TEXT, true);
  };
  const notCounted = (e: ChequeFlowEntry) => e.status === 'BOUNCED' || e.status === 'CANCELLED';
  const showMonths = groupByMonth(options.entries).length > 1;

  for (const direction of ['RECEIVABLE', 'PAYABLE'] as const) {
    const meta = SIDE_META[direction];
    const entries = bySide(options.entries, direction);
    const totals = sideTotals(entries);
    const amountColour = direction === 'RECEIVABLE' ? GREEN_TEXT : ORANGE_TEXT;

    // Room for the bar, the head and a row; otherwise start on a new page.
    if (y > kit.pageHeight - 38) {
      doc.addPage();
      y = NEXT_PAGE_TOP + 2;
    }
    y = kit.sectionBar(y, meta.title);

    const row = (e: ChequeFlowEntry) => [
      pdfDate(e.chequeDate),
      whenCell(e),
      e.chequeNumber || 'No number',
      e.bankName || 'Unknown bank',
      [e.partyName, e.source === 'MANUAL' ? '' : (e.kindLabel ?? `From ${e.sourceLabel}`)].filter(Boolean).join('\n'),
      [e.invoiceRef, e.remarks].filter(Boolean).join('\n') || 'None',
      statusCell(e),
      notCounted(e) ? coloured(amount(e.amount), GREY_TEXT) : coloured(amount(e.amount), amountColour, true),
    ];
    const body =
      entries.length === 0
        ? [
            [
              {
                content: `No ${meta.short.toLowerCase()} cheques`,
                colSpan: 8,
                styles: { halign: 'center' as const, textColor: GREY_TEXT },
              },
            ],
          ]
        : showMonths
          ? groupByMonth(entries).flatMap(({ month, entries: list }) => [
              [
                { content: monthLabel(month), colSpan: 7, styles: kit.groupStyle },
                { content: amount(sideTotals(list).total), styles: { ...kit.groupStyle, halign: 'right' as const } },
              ],
              ...list.map(row),
            ])
          : entries.map(row);

    const foot: object[][] = [
      [
        {
          content: `Pending, ${cheques(totals.pendingCount)}`,
          colSpan: 7,
          styles: { halign: 'right' as const, fontStyle: 'normal' as const },
        },
        { content: amount(totals.pending), styles: { halign: 'right' as const, fontStyle: 'normal' as const } },
      ],
      [
        {
          content: `Cleared, ${cheques(totals.clearedCount)}`,
          colSpan: 7,
          styles: { halign: 'right' as const, fontStyle: 'normal' as const },
        },
        { content: amount(totals.cleared), styles: { halign: 'right' as const, fontStyle: 'normal' as const } },
      ],
      [
        {
          content: `TOTAL ${direction === 'RECEIVABLE' ? 'TO RECEIVE AND RECEIVED' : 'TO PAY AND PAID'}`,
          colSpan: 7,
          styles: { halign: 'right' as const },
        },
        { content: amount(totals.total), styles: { halign: 'right' as const, fillColor: YELLOW } },
      ],
    ];
    if (totals.bounced || totals.cancelled) {
      const parts = [
        totals.bounced && `${amount(totals.bounced)} bounced`,
        totals.cancelled && `${amount(totals.cancelled)} cancelled`,
      ].filter(Boolean);
      foot.push([
        {
          content: `Not counted: ${parts.join(', ')}`,
          colSpan: 8,
          styles: { halign: 'right' as const, fontStyle: 'normal' as const, textColor: GREY_TEXT, fontSize: 7.5 },
        },
      ]);
    }

    autoTable(doc, {
      ...kit.tableStyle(y),
      head: [['Cheque Date', 'When', 'Cheque Number', 'Bank', meta.party, 'Invoice or Note', 'Status', 'Amount']],
      body,
      foot,
      columnStyles: {
        0: { cellWidth: 26, halign: 'center' },
        1: { cellWidth: 24, halign: 'center' },
        2: { cellWidth: 30, halign: 'center' },
        3: { cellWidth: 40 },
        5: { cellWidth: 46 },
        6: { cellWidth: 26, halign: 'center' },
        7: { cellWidth: 32, halign: 'right' },
      },
    });
    y = kit.lastTableY() + 8;
  }

  const metaLines: [string, string][] = [
    ['Period', options.periodLabel],
    ['Showing', options.filterLabel ? options.filterLabel.replace(/^Filtered: /, '') : 'All cheques'],
  ];
  if (cash !== undefined) metaLines.push(['Cash in hand', amount(cash)]);
  kit.finish(
    'Cheque Flow Report',
    metaLines,
    'Amounts in LKR. Bounced and cancelled cheques are not counted in totals.',
  );

  doc.save(`${options.fileBase}.pdf`);
}
