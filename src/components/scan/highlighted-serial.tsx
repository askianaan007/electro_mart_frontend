/**
 * A serial with the typed part marked in yellow. Case and spaces do not
 * matter, the same way the search matches. Used by Invoices and Scan.
 */
export function HighlightedSerial({ serial, search }: { serial: string; search: string }) {
  const key = search.replace(/\s+/g, '').toUpperCase();
  // Map each character of the compact, uppercase serial back to its index in the original.
  const positions: number[] = [];
  let compact = '';
  for (let i = 0; i < serial.length; i++) {
    if (/\s/.test(serial[i])) continue;
    compact += serial[i].toUpperCase();
    positions.push(i);
  }
  const at = key ? compact.indexOf(key) : -1;
  if (at < 0) return <>{serial}</>;
  const start = positions[at];
  const end = positions[at + key.length - 1] + 1;
  return (
    <>
      {serial.slice(0, start)}
      <mark className="rounded-sm bg-warning/25 px-0.5 font-semibold text-foreground">{serial.slice(start, end)}</mark>
      {serial.slice(end)}
    </>
  );
}
