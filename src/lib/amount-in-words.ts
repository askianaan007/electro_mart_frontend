const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const SCALES = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

/** 0 to 999 in words, like "Six Hundred And Seventy Eight". */
function belowThousand(n: number): string {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  const parts: string[] = [];
  if (hundreds) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest) {
    const words = rest < 20 ? ONES[rest] : [TENS[Math.floor(rest / 10)], ONES[rest % 10]].filter(Boolean).join(' ');
    parts.push(hundreds ? `And ${words}` : words);
  }
  return parts.join(' ');
}

/** A whole number in words, like "Twelve Million Three Hundred And Forty Five Thousand". */
export function wholeNumberInWords(value: number): string {
  let n = Math.floor(Math.abs(value));
  if (n === 0) return 'Zero';
  const groups: string[] = [];
  let scale = 0;
  while (n > 0) {
    const group = n % 1000;
    if (group) groups.unshift([belowThousand(group), SCALES[scale]].filter(Boolean).join(' '));
    n = Math.floor(n / 1000);
    scale += 1;
  }
  return groups.join(' ');
}

/**
 * A rupee amount in words as written on a Sri Lankan cheque:
 * "Twelve Thousand Five Hundred Only", "Ten Thousand And Fifty Cents Only".
 */
export function rupeesInWords(amount: number | string): string {
  const value = Math.round(Math.abs(Number(amount) || 0) * 100);
  const rupees = Math.floor(value / 100);
  const cents = value % 100;
  if (!cents) return `${wholeNumberInWords(rupees)} Only`;
  if (!rupees) return `${wholeNumberInWords(cents)} Cents Only`;
  return `${wholeNumberInWords(rupees)} And ${wholeNumberInWords(cents)} Cents Only`;
}
