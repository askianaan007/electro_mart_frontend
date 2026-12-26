import { useEffect } from 'react';
import { cn, formatCurrency } from '@/lib/utils';
import type { Invoice } from '@/lib/api/types';
import { invoiceMoney } from '@/lib/invoice-money';

const PAGE_HEIGHT_MM = 297;
const HEADER_HEIGHT_MM = (210 * 263) / 1541;
const FOOTER_HEIGHT_MM = (210 * 457) / 1544;

const CAPACITY_SINGLE_PAGE = 15; // Page 1 with Bill To AND Summary totals
const CAPACITY_FIRST_PAGE = 18; // Page 1 with Bill To, NO Summary totals
const CAPACITY_MIDDLE_PAGE = 24; // Middle page with NO Bill To, NO Summary totals
const CAPACITY_LAST_PAGE = 15; // Last page with NO Bill To, WITH Summary totals
const CAPACITY_REPLACEMENT_PAGE = 22; // Warranty replacement rows per plain page (two lines each)
const CAPACITY_SERIAL_PAGE = 38; // Serial-number rows per plain page (no letterhead)
// Serials on the front page: one to a row, every row as tall as a product row,
// so they fit when the last page's empty product rows can hold them plus the
// heading and header row. Otherwise they go on their own page at the back.
const FRONT_SERIAL_OVERHEAD_ROWS = 4; // gap, title, table header, with room to spare
const MIN_PRODUCT_ROWS_WITH_SERIALS = 6; // the products table keeps at least this many rows (filled and empty)

const BILL_TO_RED = '#ED1C24';
const INFO_BLUE = '#DCEEFB';
const TABLE_HEAD_NAVY = '#13245C';

type InvoiceItem = NonNullable<Invoice['order']>['items'][number];

interface PageChunk {
  pageNumber: number;
  totalPages: number;
  items: InvoiceItem[];
  startIndex: number;
  isFirstPage: boolean;
  isLastPage: boolean;
  targetRowCount: number;
  fillerRowsCount: number;
}

function partitionInvoiceItems(items: InvoiceItem[]): PageChunk[] {
  const totalItems = items.length;

  if (totalItems <= CAPACITY_SINGLE_PAGE) {
    return [
      {
        pageNumber: 1,
        totalPages: 1,
        items,
        startIndex: 0,
        isFirstPage: true,
        isLastPage: true,
        targetRowCount: CAPACITY_SINGLE_PAGE,
        fillerRowsCount: Math.max(0, CAPACITY_SINGLE_PAGE - totalItems),
      },
    ];
  }

  const chunks: { items: InvoiceItem[]; startIndex: number }[] = [];
  let currentIndex = 0;
  let remaining = totalItems;
  let isFirst = true;

  while (remaining > 0 || isFirst) {
    if (isFirst) {
      let take = Math.min(remaining, CAPACITY_FIRST_PAGE);
      if (remaining > CAPACITY_SINGLE_PAGE && remaining <= CAPACITY_FIRST_PAGE) {
        take = Math.ceil(remaining / 2);
      }
      chunks.push({
        items: items.slice(currentIndex, currentIndex + take),
        startIndex: currentIndex,
      });
      currentIndex += take;
      remaining -= take;
      isFirst = false;
    } else {
      if (remaining <= CAPACITY_LAST_PAGE) {
        chunks.push({
          items: items.slice(currentIndex, currentIndex + remaining),
          startIndex: currentIndex,
        });
        currentIndex += remaining;
        remaining = 0;
      } else {
        let take = Math.min(remaining, CAPACITY_MIDDLE_PAGE);
        if (remaining > CAPACITY_LAST_PAGE && remaining <= CAPACITY_MIDDLE_PAGE) {
          take = Math.ceil(remaining / 2);
        }
        chunks.push({
          items: items.slice(currentIndex, currentIndex + take),
          startIndex: currentIndex,
        });
        currentIndex += take;
        remaining -= take;
      }
    }
  }

  const totalPages = chunks.length;
  return chunks.map((chunk, index) => {
    const pageNumber = index + 1;
    const isFirstPage = pageNumber === 1;
    const isLastPage = pageNumber === totalPages;
    const targetRowCount = isFirstPage
      ? isLastPage
        ? CAPACITY_SINGLE_PAGE
        : CAPACITY_FIRST_PAGE
      : isLastPage
        ? CAPACITY_LAST_PAGE
        : CAPACITY_MIDDLE_PAGE;

    return {
      pageNumber,
      totalPages,
      items: chunk.items,
      startIndex: chunk.startIndex,
      isFirstPage,
      isLastPage,
      targetRowCount,
      fillerRowsCount: Math.max(0, targetRowCount - chunk.items.length),
    };
  });
}

function formatInvoiceDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (isNaN(date.getTime())) return null;
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getFullYear()}`;
}

export function InvoicePrintLayout({ invoice }: { invoice: Invoice }) {
  useEffect(() => {
    if (invoice?.invoiceNumber) {
      const prevTitle = document.title;
      document.title = invoice.invoiceNumber;
      return () => {
        document.title = prevTitle;
      };
    }
  }, [invoice?.invoiceNumber]);

  const items = invoice.order?.items ?? [];
  const subtotal = Number(invoice.subtotal);
  const discountTotal = Number(invoice.discountTotal);
  const grandTotal = Number(invoice.grandTotal);
  // Settlement lines appear once anything is paid, returned or taken from the wallet.
  const money = invoiceMoney(invoice);
  const returnedAmount = Number(invoice.returnedAmount ?? 0);
  const showSettlement = money.paid > 0 || money.credit > 0 || returnedAmount > 0;

  const pages = partitionInvoiceItems(items);
  // Serial-number annex (Bar_code_plan.md §7.4): one row per unit, after the invoice pages.
  const productCodeById = new Map(items.map((item) => [item.productId, item.product.productCode]));
  const serialGroups = invoice.serialAnnex ?? [];
  const serialRows = serialGroups.flatMap((group, groupIndex) =>
    group.serials.map((serial) => ({ group, groupIndex, serial })),
  );
  // A serial with a warranty replacement note takes two lines.
  const frontRowCost =
    serialRows.length === 0
      ? 0
      : FRONT_SERIAL_OVERHEAD_ROWS + serialRows.reduce((n, row) => n + (row.serial.replacesSerial ? 2 : 1), 0);
  const lastPage = pages[pages.length - 1];
  // The products table must keep at least 6 rows; if the serials would squeeze it below that, they go to the back.
  const spareRows = lastPage.fillerRowsCount - Math.max(0, MIN_PRODUCT_ROWS_WITH_SERIALS - lastPage.items.length);
  const serialsOnFront = serialRows.length > 0 && frontRowCost <= spareRows;
  if (serialsOnFront) lastPage.fillerRowsCount -= frontRowCost;
  const serialPages: (typeof serialRows)[] = [];
  if (!serialsOnFront) {
    for (let i = 0; i < serialRows.length; i += CAPACITY_SERIAL_PAGE) {
      serialPages.push(serialRows.slice(i, i + CAPACITY_SERIAL_PAGE));
    }
  }
  // Rows of one product on a page share merged product cells (rowSpan).
  const groupSpan = (rows: typeof serialRows, rowIndex: number) => {
    const row = rows[rowIndex];
    if (rowIndex > 0 && rows[rowIndex - 1].groupIndex === row.groupIndex) return 0;
    let span = 1;
    while (rows[rowIndex + span]?.groupIndex === row.groupIndex) span += 1;
    return span;
  };
  // Warranty replacements page: old unit taken back, new unit given, oldest first.
  const replacements = [...(invoice.warrantyReplacements ?? [])].reverse();
  const replacementPages: (typeof replacements)[] = [];
  for (let i = 0; i < replacements.length; i += CAPACITY_REPLACEMENT_PAGE) {
    replacementPages.push(replacements.slice(i, i + CAPACITY_REPLACEMENT_PAGE));
  }
  const issueDateFormatted = formatInvoiceDate(invoice.createdAt);
  const deliveryDateFormatted = formatInvoiceDate(invoice.order?.deliveredAt);

  // Signature and totals, shown on the last page.
  const summaryBlock = (
    <div className="flex items-end">
      {/* Same widths as the items table: everything left of the Discount columns. */}
      <div className="w-[63%] text-center">
        <div className="w-[60mm] border-t border-black" />
        <p className="mt-1 w-[60mm]">For, Customer Signature</p>
      </div>

      {/* Labels span the Discount (% + Amount) columns, values the Total Amount column,
                      so the divider sits on the items table's Discount | Total line. */}
      <table className="w-[37%] table-fixed border-collapse text-[9px]" style={{ background: INFO_BLUE }}>
        <colgroup>
          <col style={{ width: `${(21 / 37) * 100}%` }} />
          <col style={{ width: `${(16 / 37) * 100}%` }} />
        </colgroup>
        <tbody>
          <tr>
            <td className="border border-black px-1.5 py-1 font-semibold leading-tight">TOTAL GROSS AMOUNT</td>
            <td className="border border-black px-1.5 py-1 text-right">{formatCurrency(subtotal)}</td>
          </tr>
          <tr>
            <td className="border border-black px-1.5 py-1 font-semibold leading-tight">TOTAL DISCOUNT AMOUNT</td>
            <td className="border border-black px-1.5 py-1 text-right text-red-600">
              {discountTotal > 0 ? formatCurrency(discountTotal) : 'None'}
            </td>
          </tr>
          <tr>
            <td className="border border-black px-1.5 py-1 font-semibold leading-tight">TOTAL DELIVERY COST</td>
            <td className="border border-black px-1.5 py-1 text-right">None</td>
          </tr>
          <tr>
            <td className="border border-black px-1.5 py-1 font-bold leading-tight">TOTAL NET AMOUNT DUE</td>
            <td className="border border-black px-1.5 py-1 text-right font-bold">{formatCurrency(grandTotal)}</td>
          </tr>
          {showSettlement && (
            <>
              {returnedAmount > 0 && (
                <tr>
                  <td className="border border-black px-1.5 py-1 font-semibold leading-tight">LESS RETURNS</td>
                  <td className="border border-black px-1.5 py-1 text-right text-red-600">
                    {formatCurrency(returnedAmount)}
                  </td>
                </tr>
              )}
              <tr>
                <td className="border border-black px-1.5 py-1 font-semibold leading-tight">AMOUNT PAID</td>
                <td className="border border-black px-1.5 py-1 text-right">
                  {money.paid > 0 ? formatCurrency(money.paid) : 'None'}
                </td>
              </tr>
              {money.credit > 0 && (
                <tr>
                  <td className="border border-black px-1.5 py-1 font-semibold leading-tight">PAID FROM WALLET</td>
                  <td className="border border-black px-1.5 py-1 text-right">{formatCurrency(money.credit)}</td>
                </tr>
              )}
              <tr>
                <td className="border border-black px-1.5 py-1 font-bold leading-tight">BALANCE DUE</td>
                <td className="border border-black px-1.5 py-1 text-right font-bold">{formatCurrency(money.due)}</td>
              </tr>
              {money.excess > 0 && (
                <tr>
                  <td className="border border-black px-1.5 py-1 font-semibold leading-tight">
                    EXCESS ADDED TO WALLET
                  </td>
                  <td className="border border-black px-1.5 py-1 text-right font-semibold">
                    {formatCurrency(money.excess)}
                  </td>
                </tr>
              )}
            </>
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="invoice-print-wrapper flex flex-col gap-8 print:block print:gap-0">
      <style jsx global>{`
        @media print {
          @page {
            size: 210mm 297mm;
            margin: 0;
          }
          html,
          body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .invoice-print-wrapper {
            margin: 0 !important;
            padding: 0 !important;
            display: block !important;
          }
          .invoice-page {
            width: 210mm !important;
            height: 296.5mm !important;
            min-height: 296.5mm !important;
            max-height: 296.5mm !important;
            page-break-after: always !important;
            break-after: page !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
            margin: 0 !important;
            padding-bottom: 0 !important;
            box-shadow: none !important;
            overflow: hidden !important;
            box-sizing: border-box !important;
          }
          .invoice-page:last-child,
          .invoice-page:last-of-type {
            page-break-after: avoid !important;
            break-after: avoid !important;
            page-break-after: auto !important;
            break-after: auto !important;
          }
        }
      `}</style>

      {pages.map((page) => (
        <div
          key={`page-${page.pageNumber}`}
          className="invoice-page relative mx-auto flex flex-col justify-between overflow-hidden bg-white text-black shadow-lg pb-4 print:m-0 print:pb-0 print:shadow-none"
          style={{ width: '210mm', height: `${PAGE_HEIGHT_MM}mm`, boxSizing: 'border-box' }}
        >
          {/* Header Image */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/invoice-header.png"
            alt=""
            className="block w-full flex-shrink-0"
            style={{ height: `${HEADER_HEIGHT_MM}mm` }}
          />

          {/* Main Content Area */}
          <div
            className="flex flex-1 flex-col justify-between min-h-0 overflow-hidden text-[10px]"
            style={{ padding: '16px' }}
          >
            <div className="flex flex-1 flex-col">
              {/* Bill To Section (First Page Only) */}
              {page.isFirstPage && (
                <>
                  <div className="py-1 pl-2 font-bold uppercase text-white" style={{ background: BILL_TO_RED }}>
                    Bill To :
                  </div>

                  <div className="flex justify-between gap-6 px-2 py-2 leading-[1.6]" style={{ background: INFO_BLUE }}>
                    <div>
                      {invoice.dealer?.businessName && (
                        <p>
                          <span className="font-bold">Customer Name:</span> {invoice.dealer.businessName}
                        </p>
                      )}
                      {invoice.dealer?.address && (
                        <p>
                          <span className="font-bold">Address:</span> {invoice.dealer.address}
                        </p>
                      )}
                      {invoice.dealer?.phone && (
                        <p>
                          <span className="font-bold">Phone:</span> {invoice.dealer.phone}
                        </p>
                      )}
                      {invoice.dealer?.email && (
                        <p>
                          <span className="font-bold">Email:</span> {invoice.dealer.email}
                        </p>
                      )}
                    </div>
                    <div className="text-right">
                      {issueDateFormatted && (
                        <p>
                          <span className="font-bold">Issue Date:</span> {issueDateFormatted}
                        </p>
                      )}
                      {deliveryDateFormatted && (
                        <p>
                          <span className="font-bold">Delivery Date:</span> {deliveryDateFormatted}
                        </p>
                      )}
                      {invoice.invoiceNumber && (
                        <p>
                          <span className="font-bold">Invoice Ref:</span> #{invoice.invoiceNumber}
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Items Table */}
              <div className="mt-2 flex flex-1 flex-col">
                <table className="w-full border-collapse table-fixed text-[9px]">
                  <thead>
                    <tr className="text-white" style={{ background: TABLE_HEAD_NAVY }}>
                      <th rowSpan={2} className="w-[6%] border border-black px-1.5 py-1 align-middle">
                        S.No
                      </th>
                      <th
                        rowSpan={2}
                        className="w-[38%] border border-black px-1.5 py-1 text-left align-middle truncate"
                      >
                        Item / Description
                      </th>
                      <th rowSpan={2} className="w-[6%] border border-black px-1.5 py-1 align-middle">
                        Qty
                      </th>
                      <th rowSpan={2} className="w-[13%] border border-black px-1.5 py-1 align-middle">
                        Unit Price
                      </th>
                      <th colSpan={2} className="border border-black px-1.5 py-0.5">
                        Discount
                      </th>
                      <th rowSpan={2} className="w-[16%] border border-black px-1.5 py-1 align-middle">
                        Total Amount
                      </th>
                    </tr>
                    <tr className="text-white" style={{ background: TABLE_HEAD_NAVY }}>
                      <th className="w-[8%] border border-black px-1.5 py-0.5">%</th>
                      <th className="w-[13%] border border-black px-1.5 py-0.5">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.items.map((item, itemIdx) => {
                      const globalIndex = page.startIndex + itemIdx + 1;
                      const lineTotal = Number(item.lineTotal);
                      const allocatedDiscount = Number(item.allocatedDiscount);
                      const discountPct = lineTotal > 0 ? (allocatedDiscount / lineTotal) * 100 : 0;
                      return (
                        <tr key={item.id ?? `item-${globalIndex}`} className="break-inside-avoid">
                          <td className="border border-black px-1.5 py-1 text-center">{globalIndex}</td>
                          <td className="border border-black px-1.5 py-1 truncate" title={item.product.name}>
                            {item.product.name}
                          </td>
                          <td className="border border-black px-1.5 py-1 text-center">{item.quantity}</td>
                          <td className="border border-black px-1.5 py-1 text-right">
                            {formatCurrency(item.unitPrice)}
                          </td>
                          <td className="border border-black px-1.5 py-1 text-center">
                            {allocatedDiscount > 0 ? `${discountPct.toFixed(1)}%` : 'None'}
                          </td>
                          <td className="border border-black px-1.5 py-1 text-right">
                            {allocatedDiscount > 0 ? formatCurrency(allocatedDiscount) : 'None'}
                          </td>
                          <td className="border border-black px-1.5 py-1 text-right">
                            {formatCurrency(item.netLineTotal)}
                          </td>
                        </tr>
                      );
                    })}
                    {Array.from({ length: page.fillerRowsCount }, (_, i) => (
                      <tr key={`filler-${page.pageNumber}-${i}`} className="break-inside-avoid">
                        <td className="border border-black px-1.5 py-1 text-center">
                          {page.startIndex + page.items.length + i + 1}
                        </td>
                        <td className="border border-black px-1.5 py-1">&nbsp;</td>
                        <td className="border border-black px-1.5 py-1">&nbsp;</td>
                        <td className="border border-black px-1.5 py-1">&nbsp;</td>
                        <td className="border border-black px-1.5 py-1">&nbsp;</td>
                        <td className="border border-black px-1.5 py-1">&nbsp;</td>
                        <td className="border border-black px-1.5 py-1">&nbsp;</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Serials on the front: summary and serials sit together at the bottom, the space goes under the products. */}
                {page.isLastPage && serialsOnFront && <div className="mt-auto pt-3">{summaryBlock}</div>}

                {page.isLastPage && serialsOnFront && (
                  <div className="pt-5">
                    <div className="flex items-end justify-between pb-1.5">
                      <p className="text-[10px] font-bold uppercase">Serial Numbers</p>
                      <p className="text-[9px] text-gray-600">Keep this invoice for warranty claims</p>
                    </div>
                    <table className="w-full border-collapse table-fixed text-[9px]">
                      <thead>
                        <tr>
                          <th className="w-[6%] border border-black px-1.5 py-1">S.No</th>
                          <th className="w-[40%] border border-black px-1.5 py-1 text-left">Item / Description</th>
                          <th className="w-[38%] border border-black px-1.5 py-1 text-left">Serial Number</th>
                          <th className="w-[16%] border border-black px-1.5 py-1">Warranty Until</th>
                        </tr>
                      </thead>
                      <tbody>
                        {serialRows.map(({ group, serial }, rowIndex) => {
                          const span = groupSpan(serialRows, rowIndex);
                          return (
                            <tr key={serial.id} className="break-inside-avoid">
                              <td className="border border-black px-1.5 py-1 text-center">{rowIndex + 1}</td>
                              {span > 0 && (
                                <td rowSpan={span} className="border border-black px-1.5 py-1 align-top">
                                  <p className="truncate" title={group.productName}>
                                    {group.productName}
                                  </p>
                                </td>
                              )}
                              <td className="border border-black px-1.5 py-1 font-mono break-all">
                                {serial.serialNumber}
                                {serial.replacesSerial && (
                                  <span className="block font-sans">
                                    Warranty replacement for {serial.replacesSerial}
                                  </span>
                                )}
                              </td>
                              {/* Left blank on purpose, as on the back page: no warranty date is printed. */}
                              <td className="border border-black px-1.5 py-1">&nbsp;</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Footer Details */}
            <div className="mt-3 pb-2 flex flex-shrink-0 flex-col justify-end gap-1">
              {page.isLastPage ? (
                serialsOnFront ? null : (
                  summaryBlock
                )
              ) : (
                <div className="flex items-center justify-between border-t border-gray-200 pt-1 text-[9px] italic text-gray-500">
                  <span>Continued on next page...</span>
                  <span>
                    Page {page.pageNumber} of {page.totalPages}
                  </span>
                </div>
              )}
              {page.isLastPage && page.totalPages > 1 && (
                <div className="text-right text-[9px] text-gray-500">
                  Page {page.pageNumber} of {page.totalPages}
                </div>
              )}
            </div>
          </div>

          {/* Footer Image */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/invoice-footer.png"
            alt=""
            className="block w-full flex-shrink-0"
            style={{ height: `${FOOTER_HEIGHT_MM}mm` }}
          />
        </div>
      ))}

      {serialPages.map((rows, pageIndex) => (
        <div
          key={`serial-page-${pageIndex}`}
          className="invoice-page relative mx-auto flex flex-col justify-between overflow-hidden bg-white text-black shadow-lg pb-4 print:m-0 print:pb-0 print:shadow-none"
          style={{ width: '210mm', height: `${PAGE_HEIGHT_MM}mm`, boxSizing: 'border-box' }}
        >
          {/* Plain black-and-white page: no letterhead or colours, just the serial table. */}
          <div className="flex flex-1 flex-col min-h-0 overflow-hidden text-[10px]" style={{ padding: '12mm' }}>
            <div className="flex items-end justify-between gap-6 border-b border-black pb-2">
              <div>
                <p className="text-[13px] font-bold uppercase">Serial Numbers</p>
                <p>
                  <span className="font-bold">Customer:</span> {invoice.dealer?.businessName ?? ''}
                </p>
              </div>
              <div className="text-right">
                <p>
                  <span className="font-bold">Invoice Ref:</span> #{invoice.invoiceNumber}
                </p>
                {issueDateFormatted && (
                  <p>
                    <span className="font-bold">Issue Date:</span> {issueDateFormatted}
                  </p>
                )}
              </div>
            </div>
            <table className="mt-3 w-full border-collapse table-fixed text-[9px]">
              <thead>
                <tr>
                  <th className="w-[6%] border border-black px-1.5 py-1">S.No</th>
                  <th className="w-[14%] border border-black px-1.5 py-1 text-left">Product Code</th>
                  <th className="w-[34%] border border-black px-1.5 py-1 text-left">Item / Description</th>
                  <th className="w-[32%] border border-black px-1.5 py-1 text-left">Serial Number</th>
                  <th className="w-[14%] border border-black px-1.5 py-1">Warranty Until</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ group, serial }, rowIndex) => {
                  const span = groupSpan(rows, rowIndex);
                  return (
                    <tr key={serial.id} className="break-inside-avoid">
                      <td className="border border-black px-1.5 py-1 text-center">
                        {pageIndex * CAPACITY_SERIAL_PAGE + rowIndex + 1}
                      </td>
                      {span > 0 && (
                        <>
                          <td rowSpan={span} className="border border-black px-1.5 py-1 align-top">
                            {productCodeById.get(group.productId) ?? 'N/A'}
                          </td>
                          <td rowSpan={span} className="border border-black px-1.5 py-1 align-top">
                            {/* One line when the product has a single row here, so rows keep their height. */}
                            <p className={cn(span === 1 && 'truncate')} title={group.productName}>
                              {group.productName}
                            </p>
                            {span > 1 && <p>Qty: {group.serials.length}</p>}
                          </td>
                        </>
                      )}
                      <td className="border border-black px-1.5 py-1 font-mono">
                        {serial.serialNumber}
                        {serial.replacesSerial && (
                          <span className="block font-sans">Warranty replacement for {serial.replacesSerial}</span>
                        )}
                      </td>
                      {/* Left blank on purpose: no warranty date is printed. */}
                      <td className="border border-black px-1.5 py-1">&nbsp;</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-auto flex items-center justify-between pt-2 text-[9px]">
              <span>Keep this page for warranty claims.</span>
              <span>
                Page {pageIndex + 1} of {serialPages.length}
              </span>
            </div>
          </div>
        </div>
      ))}

      {replacementPages.map((rows, pageIndex) => (
        <div
          key={`replacement-page-${pageIndex}`}
          className="invoice-page relative mx-auto flex flex-col justify-between overflow-hidden bg-white text-black shadow-lg pb-4 print:m-0 print:pb-0 print:shadow-none"
          style={{ width: '210mm', height: `${PAGE_HEIGHT_MM}mm`, boxSizing: 'border-box' }}
        >
          <div className="flex flex-1 flex-col min-h-0 overflow-hidden text-[10px]" style={{ padding: '12mm' }}>
            <div className="flex items-end justify-between gap-6 border-b border-black pb-2">
              <div>
                <p className="text-[13px] font-bold uppercase">Warranty Replacements</p>
                <p>
                  <span className="font-bold">Customer:</span> {invoice.dealer?.businessName ?? ''}
                </p>
              </div>
              <div className="text-right">
                <p>
                  <span className="font-bold">Invoice Ref:</span> #{invoice.invoiceNumber}
                </p>
                <p>
                  <span className="font-bold">Order Ref:</span> #{invoice.order?.orderNumber ?? ''}
                </p>
              </div>
            </div>
            <p className="mt-2 text-[9px]">
              Defective units taken back under warranty and the units given in their place. The new unit keeps the
              warranty of the unit it replaces. No charge.
            </p>
            <table className="mt-2 w-full border-collapse table-fixed text-[9px]">
              <thead>
                <tr>
                  <th className="w-[6%] border border-black px-1.5 py-1">S.No</th>
                  <th className="w-[12%] border border-black px-1.5 py-1">Date</th>
                  <th className="w-[24%] border border-black px-1.5 py-1 text-left">Item</th>
                  <th className="w-[22%] border border-black px-1.5 py-1 text-left">Defective Serial (Taken Back)</th>
                  <th className="w-[22%] border border-black px-1.5 py-1 text-left">Replacement Serial (Given)</th>
                  <th className="w-[14%] border border-black px-1.5 py-1 text-left">Fault</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, rowIndex) => (
                  <tr key={r.id} className="break-inside-avoid align-top">
                    <td className="border border-black px-1.5 py-1 text-center">
                      {pageIndex * CAPACITY_REPLACEMENT_PAGE + rowIndex + 1}
                    </td>
                    <td className="border border-black px-1.5 py-1 text-center">{formatInvoiceDate(r.date)}</td>
                    <td className="border border-black px-1.5 py-1">
                      <p>{r.product.productCode}</p>
                      <p className="truncate" title={r.product.name}>
                        {r.product.name}
                      </p>
                    </td>
                    <td className="border border-black px-1.5 py-1 font-mono break-all">{r.defective.serialNumber}</td>
                    <td className="border border-black px-1.5 py-1 font-mono font-bold break-all">
                      {r.replacement?.serialNumber ?? ''}
                    </td>
                    <td className="border border-black px-1.5 py-1 break-words">{r.faultNote ?? r.reason ?? ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-auto flex items-center justify-between pt-2 text-[9px]">
              <span>Keep this page with the serial numbers for warranty claims.</span>
              <span>
                Page {pageIndex + 1} of {replacementPages.length}
              </span>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
