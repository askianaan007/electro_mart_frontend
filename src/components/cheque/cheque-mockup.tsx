'use client';

import { useLayoutEffect, useRef, useState } from 'react';
import { rupeesInWords } from '@/lib/amount-in-words';
import { bankTheme, type BankTheme } from '@/lib/banks';
import { cn } from '@/lib/utils';
/** Where a cheque stands. Cheque flow entries can also be cancelled. */
export type ChequeViewStatus = 'PENDING' | 'CLEARED' | 'RETURNED' | 'CANCELLED';

/** What a cheque says, whoever wrote it. */
export interface ChequeInfo {
  bankName: string | null;
  chequeNumber: string | null;
  amount: number | string;
  /** Date written on the cheque, the day it can be deposited. */
  date: string | null;
  /** Who the cheque is made out to. */
  payee: string;
  /** Account holder who signed it, printed above the signature line. */
  drawer?: string | null;
  /** Crossed with two lines and A/C Payee Only. */
  crossed?: boolean;
  status?: ChequeViewStatus | null;
}

/** Design size in px; the cheque scales to the width it is given. */
const WIDTH = 760;
const HEIGHT = 340;

/** Draws a Sri Lankan bank cheque from its details, in the bank's colours. */
export function ChequeMockup({ cheque, className }: { cheque: ChequeInfo; className?: string }) {
  const outerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    if (!outer) return;
    const update = () => setScale(Math.min(1.25, (outer.clientWidth - 1) / WIDTH));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(outer);
    return () => observer.disconnect();
  }, []);

  const bank = bankTheme(cheque.bankName);

  return (
    // The cheque is drawn at full size, taken out of the layout and scaled to the
    // box, so only its scaled size takes up room.
    <div
      ref={outerRef}
      className={cn('relative w-full min-w-0 overflow-hidden', className)}
      style={{ height: HEIGHT * scale }}
    >
      <div
        role="img"
        aria-label={chequeLabel(cheque, bank)}
        className="absolute left-0 top-0 origin-top-left overflow-hidden rounded-md border border-black/15 font-sans text-[#1f2937] shadow-md"
        style={{
          width: WIDTH,
          height: HEIGHT,
          transform: `scale(${scale})`,
          backgroundColor: bank.paper,
        }}
      >
        <Paper bank={bank} />
        <ChequeFace cheque={cheque} bank={bank} />
      </div>
    </div>
  );
}

/** The printed paper: bands of colour, security pattern and tiny repeated bank name. */
function Paper({ bank }: { bank: BankTheme }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
      {bank.bands?.map((band, i) => (
        <div
          key={i}
          className="absolute inset-x-0"
          style={{
            top: `${band.from}%`,
            height: `${band.to - band.from}%`,
            backgroundColor: band.colour,
            backgroundImage: band.lines
              ? 'repeating-linear-gradient(0deg, rgba(255,255,255,0.45) 0 1px, transparent 1px 4px)'
              : undefined,
          }}
        />
      ))}
      {bank.pattern && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `repeating-linear-gradient(135deg, ${bank.pattern} 0 1px, transparent 1px 9px), repeating-linear-gradient(45deg, ${bank.pattern} 0 1px, transparent 1px 9px)`,
          }}
        />
      )}
      {bank.microtext && (
        <div
          className="absolute inset-x-0 overflow-hidden font-bold uppercase"
          style={{
            top: `${bank.microtext.from}%`,
            height: `${bank.microtext.to - bank.microtext.from}%`,
            color: bank.microtext.colour,
            fontSize: bank.microtext.size ?? 7,
            lineHeight: `${(bank.microtext.size ?? 7) * 1.5}px`,
            letterSpacing: (bank.microtext.size ?? 7) / 6,
          }}
        >
          {Array.from({ length: 10 }, (_, row) => (
            <div key={row} className="whitespace-pre" style={{ marginLeft: row % 2 ? -40 : 0 }}>
              {Array(14).fill(bank.microtext!.text).join('     ')}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function chequeLabel(cheque: ChequeInfo, bank: BankTheme) {
  return [
    `${bank.name} cheque`,
    cheque.chequeNumber && `number ${cheque.chequeNumber}`,
    `for Rs ${formatAmount(cheque.amount)}`,
    cheque.date && `dated ${cheque.date.slice(0, 10)}`,
    `to ${cheque.payee}`,
    cheque.crossed && 'crossed, A/C Payee Only',
  ]
    .filter(Boolean)
    .join(', ');
}

function formatAmount(amount: number | string) {
  return Number(amount || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** DDMMYYYY digits of a date such as 2026-12-25, or blanks. */
function dateDigits(date: string | null) {
  const match = date?.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return Array<string>(8).fill('');
  const [, year, month, day] = match;
  return `${day}${month}${year}`.split('');
}

/** Splits the amount in words over the cheque's two lines. */
function wordLines(words: string): [string, string] {
  const text = `**${words}**`;
  if (text.length <= 46) return [text, ''];
  const cut = text.lastIndexOf(' ', 46);
  return [text.slice(0, cut), text.slice(cut + 1)];
}

const HAND = { fontFamily: 'Arial, Helvetica, sans-serif' } as const;
const TINY = 'text-[8px] leading-[10px] text-[#4b5563]';

function ChequeFace({ cheque, bank }: { cheque: ChequeInfo; bank: BankTheme }) {
  const [line1, line2] = wordLines(rupeesInWords(cheque.amount));
  const digits = dateDigits(cheque.date);

  return (
    <>
      <BankMark bank={bank} />

      {/* Date boxes */}
      <div className="absolute right-[22px] top-[20px] flex items-start gap-2">
        <div className={cn(TINY, 'pt-1 text-right')}>
          <div>දිනය</div>
          <div className="font-semibold">Date</div>
          <div>திகதி</div>
        </div>
        <div>
          <div className="flex">
            {digits.map((digit, i) => (
              <span
                key={i}
                className="flex h-[30px] w-[25px] items-center justify-center border border-[#6b7280]/70 bg-white/25 text-[21px]"
                style={{ ...HAND, marginLeft: i === 0 ? 0 : -1 }}
              >
                {digit}
              </span>
            ))}
          </div>
          <div className={cn(TINY, 'mt-0.5 flex text-center')}>
            {'DDMMYYYY'.split('').map((letter, i) => (
              <span key={i} className="w-[24px]">
                {letter}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Pay line */}
      <div className="absolute left-[22px] right-[22px] top-[100px] flex items-end gap-2 border-b border-[#6b7280]/60 pb-0.5">
        <span className="text-[11px] font-semibold italic text-[#4b5563]">Pay</span>
        <span className="truncate text-[20px]" style={HAND}>
          **{cheque.payee}**
        </span>
      </div>
      <div className="absolute right-[22px] top-[124px] text-right">
        <div className={cn(TINY, 'relative inline-block')}>
          <span>හෝ රැගෙන එන්නාට Or Bearer அல்லது வருபவரிடம்</span>
          {cheque.crossed && (
            <span
              className="absolute inset-x-[72px] top-[-3px] text-center text-[13px] font-bold tracking-[-1px] text-[#111827]"
              style={HAND}
            >
              XXXXXX
            </span>
          )}
        </div>
      </div>

      {/* Amount in words */}
      <div className={cn(TINY, 'absolute left-[22px] top-[146px]')}>
        <div>රුපියල්</div>
        <div className="font-semibold">Rupees</div>
        <div>ரூபாய்</div>
      </div>
      <div
        className="absolute left-[64px] top-[142px] w-[400px] border-b border-[#6b7280]/60 pb-0.5 text-[16px]"
        style={HAND}
      >
        {line1}
      </div>
      <div
        className="absolute left-[22px] top-[178px] w-[442px] border-b border-[#6b7280]/60 pb-0.5 text-[16px]"
        style={HAND}
      >
        {line2 || '\u00a0'}
      </div>
      <div className="absolute left-[22px] top-[214px] w-[442px] border-b border-[#6b7280]/60">&nbsp;</div>

      {/* Amount in figures */}
      <div className={cn(TINY, 'absolute left-[476px] top-[150px] text-right')}>
        <div>රු.</div>
        <div className="font-semibold">Rs.</div>
        <div>ரூ.</div>
      </div>
      <div
        className="absolute left-[504px] right-[22px] top-[144px] flex h-[52px] items-center justify-center rounded-sm border border-[#6b7280]/70 bg-white/30 text-[22px]"
        style={HAND}
      >
        **{formatAmount(cheque.amount)}**
      </div>

      {/* Signature */}
      <div className="absolute right-[22px] top-[226px] w-[230px] text-center">
        {cheque.drawer && (
          <div className="truncate text-[11px] font-bold uppercase tracking-wide text-[#111827]">{cheque.drawer}</div>
        )}
        <div className="mt-6 border-t border-dotted border-[#374151]" />
        <div className={cn(TINY, 'mt-0.5')}>Signature අත්සන கையொப்பம்</div>
      </div>

      {/* Do not write below */}
      <div className="absolute inset-x-0 top-[290px] border-t border-[#9ca3af]/70">
        <div className={cn(TINY, 'pt-0.5 text-center text-[7px] tracking-wide')}>
          PLEASE DO NOT WRITE BELOW THIS LINE
        </div>
      </div>
      <div
        className="absolute bottom-[8px] left-[150px] text-[17px] tracking-[3px] text-[#111827]"
        style={{ fontFamily: '"OCR A Std", "Courier New", monospace' }}
      >
        {cheque.chequeNumber ? `⑈${cheque.chequeNumber}⑈` : ''}
        <span className="ml-8 text-[#6b7280]">⑆0000⑆000⑉</span>
      </div>

      {cheque.crossed && <Crossing />}
      {cheque.status && cheque.status !== 'PENDING' && <StatusStamp status={cheque.status} />}
    </>
  );
}

/** The bank's logo, or its name drawn in brand colours until a logo file is added. */
function BankMark({ bank }: { bank: BankTheme }) {
  if (bank.logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={bank.logo}
        alt={bank.name}
        className="absolute left-[24px] top-[12px] w-auto max-w-[330px] object-contain object-left mix-blend-multiply"
        style={{ height: bank.logoHeight ?? 52 }}
      />
    );
  }
  return (
    <div className="absolute left-[24px] top-[14px] max-w-[420px]">
      {bank.markStyle === 'box' ? (
        <div
          className="inline-flex items-center gap-2 rounded-[3px] px-3 py-1.5 text-[22px] font-bold leading-none text-white"
          style={{
            backgroundColor: bank.primary,
            fontFamily: 'Georgia, "Times New Roman", serif',
          }}
        >
          {bank.mark}
          <span className="inline-block size-[18px] rounded-full border-[3px]" style={{ borderColor: bank.accent }} />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span
            className="inline-flex size-[34px] items-center justify-center rounded-full text-[15px] font-black text-white"
            style={{
              background: `linear-gradient(135deg, ${bank.primary}, ${bank.accent})`,
            }}
          >
            {bank.mark.replace(/[^A-Za-z]/g, '').charAt(0)}
          </span>
          <span
            className="truncate text-[25px] font-extrabold leading-none tracking-tight"
            style={{ color: bank.primary }}
          >
            {bank.mark}
          </span>
        </div>
      )}
      <div className="mt-1 truncate text-[9px] font-semibold uppercase tracking-wide" style={{ color: bank.accent }}>
        {bank.tagline ?? bank.name}
      </div>
    </div>
  );
}

/** Two diagonal lines across the top left corner with A/C PAYEE ONLY between them. */
function Crossing() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute left-[-46px] top-[34px] flex h-[17px] w-[200px] -rotate-[38deg] items-center justify-center border-y-[1.5px] border-[#111827]"
    >
      <span className="pl-6 text-[10px] font-bold tracking-[1px] text-[#111827]" style={HAND}>
        A/C PAYEE ONLY
      </span>
    </div>
  );
}

const STAMP: Record<Exclude<ChequeViewStatus, 'PENDING'>, { word: string; top: string; colour: string }> = {
  CLEARED: { word: 'CLEARED', top: 'FUNDS RECEIVED', colour: '#0f8a4a' },
  RETURNED: { word: 'RETURNED', top: 'REFER TO DRAWER', colour: '#d42a2a' },
  CANCELLED: { word: 'CANCELLED', top: 'NOT VALID', colour: '#475569' },
};

/**
 * Round rubber stamp over the right of the cheque once the bank has cleared or
 * returned it: two rings, words around the ring, the status on a ribbon across
 * the middle, and uneven ink like a real stamp.
 */
function StatusStamp({ status }: { status: Exclude<ChequeViewStatus, 'PENDING'> }) {
  const stamp = STAMP[status];
  const id = `stamp-${status.toLowerCase()}`;
  const wordSize = stamp.word.length > 8 ? 22 : stamp.word.length > 7 ? 25 : 29;
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 200 200"
      className="pointer-events-none absolute right-[118px] top-[92px] size-[206px] -rotate-[14deg] mix-blend-multiply"
    >
      <defs>
        {/* Patchy ink: noise thins the colour in places, as a hand stamp does. */}
        <filter id={`${id}-ink`} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="7" result="noise" />
          <feColorMatrix
            in="noise"
            type="matrix"
            values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.45"
            result="holes"
          />
          <feComposite in="SourceGraphic" in2="holes" operator="in" result="inked" />
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="1" seed="3" result="warp" />
          <feDisplacementMap in="inked" in2="warp" scale="1.5" />
        </filter>
        <path id={`${id}-top`} d="M 32 100 A 68 68 0 0 1 168 100" />
        <path id={`${id}-bottom`} d="M 26 100 A 74 74 0 0 0 174 100" />
      </defs>
      <g filter={`url(#${id}-ink)`} fill={stamp.colour} stroke={stamp.colour} opacity="0.9">
        <circle cx="100" cy="100" r="94" fill="none" strokeWidth="5" />
        <circle cx="100" cy="100" r="82" fill="none" strokeWidth="1.6" />
        <circle cx="100" cy="100" r="54" fill="none" strokeWidth="1.6" />
        <text
          fontSize={stamp.top.length > 12 ? 10.5 : 12}
          fontWeight="800"
          letterSpacing="1.2"
          stroke="none"
          textAnchor="middle"
          style={HAND}
        >
          <textPath href={`#${id}-top`} startOffset="50%">
            {stamp.top}
          </textPath>
        </text>
        <text fontSize="13" fontWeight="800" letterSpacing="3" stroke="none" textAnchor="middle" style={HAND}>
          <textPath href={`#${id}-bottom`} startOffset="50%">
            ★ ELECTRO MART ★
          </textPath>
        </text>
        {/* Ribbon across the middle with the status word knocked out in paper colour. */}
        <path d="M 4 82 L 196 82 L 186 100 L 196 118 L 4 118 L 14 100 Z" stroke="none" />
        <text
          x="100"
          y="100"
          dy="0.36em"
          fontSize={wordSize}
          fontWeight="900"
          letterSpacing="2"
          textAnchor="middle"
          fill="#fff"
          stroke="none"
          style={HAND}
        >
          {stamp.word}
        </text>
      </g>
    </svg>
  );
}
