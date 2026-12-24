/* eslint-disable @next/next/no-img-element -- print layout, a plain img prints reliably */
import { Mail, MapPin, Phone } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StatementEntry, StatementEntryType, SupplierAccountStatement } from '@/lib/api/types';

/**
 * Supplier statement of account, laid out like the business's own spreadsheet
 * statement: A4 landscape pages with an account summary and dashboard, the
 * dated ledger with a running balance due (cleared basis), then the
 * post-dated cheques running that balance down.
 */

const COMPANY = {
  name: ['ELECTRO', 'MART TRADING'],
  tagline: 'Authorized Distributor of E-MAX TVs',
  address: '192 Maliga Road, Malaigaikadu, Karaitivu, Kl',
  phones: '075 677 2045 | 076 860 4800',
  email: 'electromarttrade@gmail.com',
};

const NAVY = '#1f3864';
// One line per cell, cut with an ellipsis, so a row never grows and pages never spill.
const LEDGER_TABLE =
  'w-full table-fixed border-collapse text-[7.5pt] [&_td]:overflow-hidden [&_td]:text-ellipsis [&_td]:whitespace-nowrap [&_th]:overflow-hidden';
const LEDGER_ROWS_PER_PAGE = 31;
const PENDING_ROWS_PER_PAGE = 26;

const TYPE_LABEL: Record<StatementEntryType, string> = {
  INVOICE: 'Invoice',
  TRANSPORT: 'Transport',
  RETURN: 'Return',
  REPLACEMENT: 'Replacement',
  CHEQUE: 'Cheque',
  BOUNCED: 'Cheque returned',
  TRANSFER: 'Transfer',
  CASH: 'Cash',
  REFUND: 'Refund',
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 2026-12-10 → 10-Dec-2026, read from the string so the day never shifts. */
export function statementDate(value: string) {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return `${d}-${MONTHS[m - 1]}-${y}`;
}

function amount(value: number) {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Deductions in brackets, as accountants write them. */
function bracket(value: number) {
  return value === 0 ? '-' : `(${amount(value)})`;
}

/** A balance below zero (the supplier owes you) in brackets. */
function balanceText(value: number) {
  return value < 0 ? `(${amount(-value)})` : amount(value);
}

function chunk<T>(rows: T[], size: number) {
  const pages: T[][] = [];
  for (let i = 0; i < rows.length; i += size) pages.push(rows.slice(i, i + size));
  return pages.length ? pages : [[]];
}

function Page({ children }: { children: React.ReactNode }) {
  return (
    <section
      className="statement-page relative mx-auto flex flex-col bg-white px-[9mm] py-[8mm] text-[8pt] leading-tight text-black shadow-sm print:shadow-none"
      style={{ width: '297mm', height: '210mm' }}
    >
      <div className="flex min-h-0 flex-1 flex-col border border-black">{children}</div>
    </section>
  );
}

function Letterhead({ data, title, full }: { data: SupplierAccountStatement; title: string; full?: boolean }) {
  return (
    <header className="flex items-start justify-between gap-6 px-[4mm] pt-[3mm]">
      <div>
        <p className="text-[16pt] font-bold tracking-tight" style={{ color: NAVY }}>
          {COMPANY.name[0]} <span className="text-[#e11d2a]">{COMPANY.name[1]}</span>
        </p>
        <p className="italic">{COMPANY.tagline}</p>
        {full && (
          <div className="mt-[1.5mm] space-y-[0.6mm] text-[8.5pt]">
            <p className="flex items-center gap-1.5">
              <MapPin className="size-3" /> {COMPANY.address}
            </p>
            <p className="flex items-center gap-1.5">
              <Phone className="size-3" /> {COMPANY.phones}
            </p>
            <p className="flex items-center gap-1.5">
              <Mail className="size-3" /> {COMPANY.email}
            </p>
          </div>
        )}
        <dl className={cn('grid grid-cols-[auto_1fr] gap-x-3 font-bold', full ? 'mt-[4mm]' : 'mt-[1mm]')}>
          <dt>Supplier:</dt>
          <dd className="font-bold">{data.supplier.name}</dd>
          {!full && (
            <>
              <dt>Statement date:</dt>
              <dd className="text-[#1d4ed8]">{statementDate(data.statementDate)}</dd>
            </>
          )}
        </dl>
      </div>
      <div className="flex flex-col items-center text-center">
        <img src="/logo-full-transparent.png" alt="Electro Mart" className={full ? 'h-[24mm]' : 'h-[16mm]'} />
        {full && (
          <>
            <p className="mt-[1mm] text-[13pt] font-bold" style={{ color: NAVY }}>
              {title}
            </p>
            <p className="font-bold">
              Statement date: <span className="font-normal text-[#15803d]">{statementDate(data.statementDate)}</span>
            </p>
            {data.dateFrom && <p className="text-[7.5pt]">From {statementDate(data.dateFrom)}</p>}
          </>
        )}
      </div>
    </header>
  );
}

function SummaryPage({ data }: { data: SupplierAccountStatement }) {
  const s = data.summary;
  const upper = data.supplier.name.toUpperCase();
  const goodsBack = s.returns.amount - s.replacements.amount;
  const rows: { label: string; count?: number | string; value: string; strong?: boolean; highlight?: boolean }[] = [
    ...(data.dateFrom
      ? [{ label: `Opening balance on ${statementDate(data.dateFrom)}`, value: amount(data.openingBalance) }]
      : []),
    { label: 'Total purchases (invoiced)', count: s.invoiced.count, value: amount(s.invoiced.amount) },
    { label: 'Less: Goods returned (credit notes)', count: s.returns.count, value: bracket(s.returns.amount) },
    ...(s.replacements.count
      ? [
          {
            label: 'Add: Replacement goods received',
            count: s.replacements.count,
            value: amount(s.replacements.amount),
          },
        ]
      : []),
    { label: 'NET PURCHASE', value: amount(s.netPurchase), strong: true, highlight: true },
    {
      label: 'Less: Transportation charges (off the bill)',
      count: s.transport.count || '-',
      value: bracket(s.transport.amount),
    },
    { label: 'Less: Cheques issued (presented)', count: s.chequesIssued.count, value: bracket(s.chequesIssued.amount) },
    {
      label: 'Add back: Cheques returned (bounced)',
      count: s.chequesBounced.count || '-',
      value: s.chequesBounced.amount ? amount(s.chequesBounced.amount) : '-',
    },
    {
      label: 'Less: Cash paid and bank transfers',
      count: s.transfers.count || '-',
      value: bracket(s.transfers.amount),
    },
    ...(s.refunds.count
      ? [{ label: 'Add: Refunds received from supplier', count: s.refunds.count, value: amount(s.refunds.amount) }]
      : []),
    {
      label: 'Total payments cleared to date',
      count: s.paymentsCleared.count,
      value: bracket(s.paymentsCleared.amount),
      strong: true,
    },
    {
      label: `BALANCE DUE TO ${upper} (cleared basis)`,
      value: amount(s.balanceCleared),
      strong: true,
      highlight: true,
    },
    {
      label: 'Less: Post-dated cheques pending to clear',
      count: s.pendingCheques.count || '-',
      value: bracket(s.pendingCheques.amount),
    },
    {
      label: 'BALANCE DUE AFTER PENDING CHEQUES CLEAR',
      value: amount(s.balanceAfterPending),
      strong: true,
      highlight: true,
    },
  ];
  const tiles = [
    { label: 'Total invoiced', value: s.invoiced.amount, note: `${s.invoiced.count} invoices`, color: '#1d8cf8' },
    {
      label: 'Goods returned',
      value: -goodsBack,
      note: s.replacements.count ? 'Returns less replacements' : 'Returns',
      color: '#1e2a78',
    },
    {
      label: 'Payments cleared',
      value: s.paymentsCleared.amount,
      note: `${s.paymentsCleared.count} entries`,
      color: '#1e3a8a',
    },
    {
      label: 'Balance due (cleared)',
      value: s.balanceCleared,
      note: `Owed to ${data.supplier.name} today`,
      color: '#c0263a',
    },
    {
      label: 'Post-dated cheques',
      value: s.pendingCheques.amount,
      note: `${s.pendingCheques.count} cheques pending`,
      color: '#ea6a1f',
    },
    {
      label: 'Balance after pending clear',
      value: s.balanceAfterPending,
      note: 'If all cheques clear',
      color: '#16a34a',
    },
  ];

  return (
    <Page>
      <Letterhead data={data} title="ACCOUNT SUMMARY" full />
      <table className="mt-[3mm] w-full border-collapse text-[10pt]">
        <thead>
          <tr className="text-white" style={{ background: NAVY }}>
            <th className="px-[2mm] py-[1.6mm] text-left text-[11pt]">Account summary</th>
            <th className="w-[45mm] py-[1.6mm] text-center text-[11pt]">No. of entries</th>
            <th className="w-[45mm] px-[2mm] py-[1.6mm] text-right text-[11pt]">Amount (LKR)</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.label}
              className={cn('border-b border-gray-300', row.strong && 'border-b-2 border-black bg-gray-100 font-bold')}
            >
              <td className={cn('px-[2mm] py-[1.1mm]', row.strong && 'text-[9pt]')}>{row.label}</td>
              <td className="text-center tabular-nums">{row.count ?? ''}</td>
              <td className={cn('px-[2mm] text-right tabular-nums', row.highlight && 'bg-[#ffff00]')}>{row.value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="px-[3mm] py-[1mm] text-[11pt] font-bold text-white" style={{ background: '#1428a0' }}>
        <span className="block truncate">{data.supplier.name} statement dashboard</span>
      </div>
      <div className="grid grid-cols-6 border-b border-black">
        {tiles.map((tile) => (
          <div key={tile.label} className="border-r border-gray-300 text-center last:border-r-0">
            <div className="h-[0.8mm]" style={{ background: tile.color }} />
            <p className="truncate border-b border-gray-200 px-[1mm] py-[1mm] text-[7.5pt] text-gray-600">
              {tile.label}
            </p>
            <p className="pt-[1mm] text-[13pt] font-bold tabular-nums" style={{ color: tile.color }}>
              {Math.round(tile.value).toLocaleString('en-US')}
            </p>
            <p className="truncate px-[1mm] pb-[1mm] text-[7pt] text-gray-600">{tile.note}</p>
          </div>
        ))}
      </div>
    </Page>
  );
}

function LedgerHead({ creditLabel }: { creditLabel: string }) {
  return (
    <thead>
      <tr className="text-white" style={{ background: NAVY }}>
        <th className="w-[20mm] py-[1.2mm] text-center">Date</th>
        <th className="w-[30mm] px-[1mm] text-left">Reference</th>
        <th className="w-[22mm] text-center">Type</th>
        <th className="px-[1mm] text-left">Description</th>
        <th className="w-[32mm] px-[1mm] text-left">Mode of payment</th>
        <th className="w-[9mm] text-center">Qty</th>
        <th className="w-[20mm] px-[1mm] text-right">Unit price</th>
        <th className="w-[23mm] px-[1mm] text-right leading-[1.1]">Debit (invoices)</th>
        <th className="w-[23mm] px-[1mm] text-right leading-[1.1]">{creditLabel}</th>
        <th className="w-[25mm] px-[1mm] text-right">Balance due</th>
      </tr>
    </thead>
  );
}

function LedgerRow({ e }: { e: StatementEntry }) {
  const back = e.quantity !== null && e.quantity < 0;
  return (
    <tr className="border-b border-gray-200">
      <td className="py-[0.55mm] text-center tabular-nums">{statementDate(e.date)}</td>
      <td className="truncate px-[1mm]">{e.reference}</td>
      <td className="text-center">{TYPE_LABEL[e.type]}</td>
      <td className="truncate px-[1mm]">{e.description}</td>
      <td className="truncate px-[1mm]">{e.mode}</td>
      <td className={cn('text-center tabular-nums', back ? 'text-[#dc2626]' : 'text-[#1d4ed8]')}>
        {e.quantity === null ? '' : back ? `(${-e.quantity})` : e.quantity}
      </td>
      <td className={cn('text-right tabular-nums', back ? 'text-[#dc2626]' : 'text-[#1d4ed8]')}>
        {e.unitPrice === null ? '' : amount(e.unitPrice)}
      </td>
      <td className="px-[1mm] text-right tabular-nums">{e.debit ? amount(e.debit) : ''}</td>
      <td className={cn('px-[1mm] text-right tabular-nums', e.type === 'RETURN' ? 'text-[#dc2626]' : 'text-[#1d4ed8]')}>
        {e.credit ? amount(e.credit) : ''}
      </td>
      <td className="px-[1mm] text-right font-bold tabular-nums">{balanceText(e.balance)}</td>
    </tr>
  );
}

function TitleBar({ children }: { children: React.ReactNode }) {
  return (
    <p className="py-[1mm] text-center text-[12pt] font-bold" style={{ color: NAVY }}>
      {children}
    </p>
  );
}

export function SupplierAccountStatementPrint({ data }: { data: SupplierAccountStatement }) {
  const ledgerPages = chunk(data.entries, LEDGER_ROWS_PER_PAGE);
  const pendingPages = data.pending.length ? chunk(data.pending, PENDING_ROWS_PER_PAGE) : [];

  return (
    <div className="statement-print flex flex-col gap-6 print:block print:gap-0">
      <style>{`
        @media print {
          @page { size: 297mm 210mm; margin: 0; }
          html, body { background: #fff !important; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          .statement-print { margin: 0 !important; }
          .statement-page { break-after: page; break-inside: avoid; margin: 0 !important; height: 209mm !important; }
          .statement-page:last-child { break-after: auto; }
        }
      `}</style>

      <SummaryPage data={data} />

      {ledgerPages.map((rows, index) => {
        const last = index === ledgerPages.length - 1;
        return (
          <Page key={`l${index}`}>
            <Letterhead data={data} title="STATEMENT OF ACCOUNT" />
            <TitleBar>STATEMENT OF ACCOUNT</TitleBar>
            <table className={LEDGER_TABLE}>
              <LedgerHead creditLabel="Credit (paid, returns)" />
              <tbody>
                {index === 0 && (
                  <tr className="border-b border-gray-200 bg-gray-50 font-bold">
                    <td colSpan={3} />
                    <td className="px-[1mm] py-[0.6mm]" colSpan={6}>
                      {data.dateFrom ? `Opening balance on ${statementDate(data.dateFrom)}` : 'Opening balance'}
                    </td>
                    <td className="px-[1mm] text-right tabular-nums">
                      {data.openingBalance ? balanceText(data.openingBalance) : '-'}
                    </td>
                  </tr>
                )}
                {rows.map((e, i) => (
                  <LedgerRow key={`${index}-${i}`} e={e} />
                ))}
                {last && (
                  <tr className="border-y-2 border-double border-black bg-gray-100 font-bold">
                    <td colSpan={7} className="px-[1mm] py-[0.8mm] text-right">
                      TOTAL / CLOSING BALANCE DUE
                    </td>
                    <td className="px-[1mm] text-right tabular-nums">{amount(data.totals.debit)}</td>
                    <td className="px-[1mm] text-right tabular-nums">{amount(data.totals.credit)}</td>
                    <td className="bg-[#ffff00] px-[1mm] text-right tabular-nums">
                      {balanceText(data.totals.closing)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className="p-[4mm] text-center italic text-gray-500">No entries up to this date</p>
            )}
          </Page>
        );
      })}

      {pendingPages.map((rows, index) => {
        const last = index === pendingPages.length - 1;
        return (
          <Page key={`p${index}`}>
            <Letterhead data={data} title="STATEMENT OF ACCOUNT" />
            <TitleBar>STATEMENT OF ACCOUNT</TitleBar>
            <p className="bg-gray-300 py-[0.8mm] text-center text-[11pt] font-bold" style={{ color: NAVY }}>
              POST-DATED CHEQUES PENDING TO CLEAR
            </p>
            <table className={LEDGER_TABLE}>
              <LedgerHead creditLabel="Credit (pending)" />
              <tbody>
                {index === 0 && (
                  <tr className="border-b border-gray-200 font-bold">
                    <td colSpan={3} />
                    <td className="px-[1mm] py-[0.6mm]" colSpan={6}>
                      Balance due on cleared basis (brought down)
                    </td>
                    <td className="px-[1mm] text-right tabular-nums">{balanceText(data.totals.closing)}</td>
                  </tr>
                )}
                {rows.map((p, i) => (
                  <tr key={`${index}-${i}`} className="border-b border-gray-200">
                    <td className="py-[0.55mm] text-center tabular-nums">{statementDate(p.date)}</td>
                    <td className="truncate px-[1mm]">{p.reference}</td>
                    <td className="text-center">Pending cheque</td>
                    <td className="truncate px-[1mm]">{p.description}</td>
                    <td className="truncate px-[1mm]">{p.mode}</td>
                    <td />
                    <td />
                    <td />
                    <td className="px-[1mm] text-right tabular-nums text-[#1d4ed8]">{amount(p.amount)}</td>
                    <td className="px-[1mm] text-right font-bold tabular-nums">{balanceText(p.balance)}</td>
                  </tr>
                ))}
                {last && (
                  <>
                    <tr className="border-t-2 border-black bg-gray-100 font-bold">
                      <td colSpan={8} className="px-[1mm] py-[0.8mm] text-right">
                        TOTAL PENDING CHEQUES
                      </td>
                      <td className="px-[1mm] text-right tabular-nums">{amount(data.summary.pendingCheques.amount)}</td>
                      <td className="bg-[#ffff00] px-[1mm] text-right tabular-nums">
                        {balanceText(data.summary.balanceAfterPending)}
                      </td>
                    </tr>
                    <tr className="border-y-2 border-double border-black bg-gray-100 font-bold">
                      <td colSpan={9} className="px-[1mm] py-[0.8mm] text-center">
                        BALANCE DUE AFTER PENDING CHEQUES CLEAR
                      </td>
                      <td className="bg-[#ffff00] px-[1mm] text-right tabular-nums">
                        {balanceText(data.summary.balanceAfterPending)}
                      </td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </Page>
        );
      })}
    </div>
  );
}
