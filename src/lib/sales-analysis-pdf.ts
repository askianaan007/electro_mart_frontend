import { formatCurrency, formatDate } from '@/lib/utils';
import { loadImageDataUrl } from '@/lib/statement-pdf';
import type { SalesAnalysisRow, SalesAnalysisSummary } from '@/lib/api/types';

export async function downloadSalesAnalysisPdf(
  filename: string,
  rows: SalesAnalysisRow[],
  summary: SalesAnalysisSummary,
  filterLabel: string,
) {
  const [{ default: jsPDF }, { default: autoTable }, letterhead] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadImageDataUrl('/invoice-header_landscape.png'),
  ]);
  const doc = new jsPDF({ orientation: 'landscape' });
  const margin = 14;
  const width = doc.internal.pageSize.getWidth() - margin * 2;
  doc.addImage(letterhead, 'PNG', margin, 8, width, width * 160 / 2000);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Sales Analysis', margin, 37);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const filterLines = doc.splitTextToSize(`Filters: ${filterLabel}`, width) as string[];
  doc.text(filterLines, margin, 44);
  const totalsY = 48 + filterLines.length * 4;
  const totals = [
    `Sales: ${formatCurrency(summary.totalSales)}`,
    `Cost of goods: ${formatCurrency(summary.totalBuying)}`,
    `Gross profit: ${formatCurrency(summary.totalProfit)}`,
    ...(summary.expensesIncluded === false
      ? ['Operating expenses excluded for customer and search filters']
      : [`Expenses: ${formatCurrency(summary.totalExpenses)}`, `Net profit: ${formatCurrency(summary.netProfit)}`]),
  ];
  doc.text(totals.join('  |  '), margin, totalsY);
  doc.text('Currency: LKR', margin, totalsY + 5);

  autoTable(doc, {
    startY: totalsY + 10,
    margin: { left: margin, right: margin, bottom: 14 },
    head: [['Order', 'Invoice', 'Customer', 'Completed on', 'Sales', 'Cost of goods', 'Gross profit']],
    body: rows.map((row) => [
      row.orderNumber,
      row.invoiceNumber ?? '-',
      row.dealerName,
      row.date ? formatDate(row.date) : '-',
      formatCurrency(row.sellingPrice),
      formatCurrency(row.buyingPrice),
      formatCurrency(row.profit),
    ]),
    styles: { fontSize: 8, overflow: 'linebreak' },
    headStyles: { fillColor: [15, 23, 42] },
    columnStyles: { 4: { halign: 'right' }, 5: { halign: 'right' }, 6: { halign: 'right' } },
  });
  doc.save(filename);
}
