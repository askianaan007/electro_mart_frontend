export function toCsvValue(value: string | number) {
  const str = String(value);
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  downloadCsvLines(filename, [header, ...rows]);
}

/** Like downloadCsv, but each line can hold its own number of cells - e.g. a statement's
 * leading title/meta rows or trailing closing-balance row, ahead of the column header row. */
export function downloadCsvLines(filename: string, lines: (string | number)[][]) {
  const text = lines.map((line) => line.map(toCsvValue).join(',')).join('\n');
  const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
