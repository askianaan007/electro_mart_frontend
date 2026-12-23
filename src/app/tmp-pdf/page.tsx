'use client';
import { useEffect, useState } from 'react';
import { downloadChequeFlowPdf } from '@/lib/cheque-flow-export';
import type { ChequeFlowEntry } from '@/lib/api/types';
const base = { sourceId: 'x', sourceLabel: 'Payments', kindLabel: null, link: null, allowedStatuses: [], duplicateOf: null, invoiceRef: null, remarks: null, importBatchId: null, createdAt: '', updatedAt: '', clearedDate: null, daysOverdue: 0, dueState: null } as const;
const e = (id: string, o: Partial<ChequeFlowEntry>) => ({ ...base, id, source: 'PAYMENT', direction: 'RECEIVABLE', chequeNumber: '100245', bankName: 'Hatton National Bank', chequeDate: '2026-12-20', partyName: 'PCE MAHAL', amount: 4000, status: 'PENDING', ...o }) as ChequeFlowEntry;
const entries = [
  e('1', { invoiceRef: 'INV-2026-0123' }),
  e('2', { partyName: 'Asian Electricals', chequeNumber: '000881', bankName: "People's Bank", amount: 12500, status: 'CLEARED', clearedDate: '2026-12-18', chequeDate: '2026-12-15' }),
  e('3', { partyName: 'I Gen', chequeNumber: null, bankName: '', amount: 2200, status: 'BOUNCED', source: 'MANUAL', remarks: 'Signature mismatch' }),
  e('5', { partyName: 'Star Electronics', chequeNumber: '443210', amount: 18000, chequeDate: '2026-12-29', bankName: 'Sampath Bank' }),
  e('4', { direction: 'PAYABLE', partyName: 'E-MAX Lanka', source: 'SETTLEMENT', sourceLabel: 'Credits', amount: 30000, chequeDate: '2026-12-28', bankName: 'Commercial Bank' }),
];
const side = (t: number, p: number, c: number, pc: number, cc: number, b: number) => ({ total: t, pending: p, cleared: c, bounced: b, cancelled: 0, count: 3, pendingCount: pc, clearedCount: cc, bouncedCount: 0, cancelledCount: 0 });
export default function P() {
  const [b64, setB64] = useState('');
  useEffect(() => {
    import('jspdf').then(({ default: J }) => {
      (J as unknown as { API: { save: (this: { output: (t: string) => string }) => void } }).API.save = function () { setB64(this.output('datauristring')); };
      downloadChequeFlowPdf({ periodLabel: 'December 2026', filterLabel: '', fileBase: 'x', cash: 20000, entries, summary: { receivable: side(34500, 22000, 12500, 2, 1, 2200), payable: side(30000, 30000, 0, 1, 0, 0), netPending: -8000 } as never });
    });
  }, []);
  return <pre id="out">{b64}</pre>;
}
