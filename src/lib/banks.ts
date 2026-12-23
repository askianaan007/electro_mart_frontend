/**
 * Sri Lankan banks a cheque can be drawn on, with the colours used to draw
 * their cheque in the cheque view. Bank names are stored as plain text, so
 * `findBank` also recognises the short or misspelt names already in the data
 * ("BOC", "Peoples", "Amana bank", "NDB Bank").
 *
 * Logos: put the file in `public/banks/<id>.png` and set `logo` to its path.
 * Until then the cheque draws the bank's name in its brand colours.
 */
export interface BankTheme {
  id: string;
  /** Full name, as stored on new payments and shown in the dropdown. */
  name: string;
  /** Name printed in the cheque's logo block. */
  mark: string;
  /** Second line under the mark, like a slogan. */
  tagline?: string;
  /** Brand colour for the logo block and labels. */
  primary: string;
  /** Second brand colour, for accents. */
  accent: string;
  /** Cheque paper colour, sampled from the bank's printed cheque. */
  paper: string;
  /** Faint diagonal security pattern over the whole cheque, if it has one. */
  pattern?: string;
  /** Coloured bands across the cheque, top to bottom. */
  bands?: PaperBand[];
  /** Repeated bank name in tiny print, like on HNB and Pan Asia cheques. */
  microtext?: { text: string; colour: string; from: number; to: number; size?: number };
  /** Logo block style: a solid colour box with white text, or coloured text. */
  markStyle: 'box' | 'text';
  logo?: string;
  /** Logo height on the cheque in px, when 52 is too big for its shape. */
  logoHeight?: number;
  /** Lowercase names, letters only, that mean this bank. */
  aliases: string[];
}

/** A band of colour across the cheque, from and to as a percent of its height. */
export interface PaperBand {
  from: number;
  to: number;
  colour: string;
  /** Fine white lines across the band, like the BOC cheque. */
  lines?: boolean;
}

export const OTHER_BANK = 'Other bank';

export const BANKS: BankTheme[] = [
  {
    id: 'amana',
    logo: '/banks/amana.png',
    logoHeight: 38,
    name: 'Amana Bank PLC',
    mark: 'Amana Bank',
    primary: '#0b5d3b',
    accent: '#c9a227',
    paper: '#ffffff',
    markStyle: 'box',
    aliases: ['amana', 'amanabank', 'amanabankplc', 'amanagold'],
  },
  {
    id: 'boc',
    logo: '/banks/boc.png',
    name: 'Bank of Ceylon (BOC)',
    mark: 'BOC',
    tagline: 'Bank of Ceylon',
    primary: '#1f2937',
    accent: '#f5b301',
    paper: '#e9e8e6',
    bands: [{ from: 21, to: 80, colour: '#cce5e2', lines: true }],
    markStyle: 'text',
    aliases: ['boc', 'bankofceylon', 'ceylon'],
  },
  {
    id: 'cargills',
    logo: '/banks/cargills.png',
    name: 'Cargills Bank PLC',
    mark: 'CargillsBank',
    tagline: 'Banking on the Human Spirit',
    primary: '#e2552b',
    accent: '#f6a01a',
    paper: '#fcfcfc',
    markStyle: 'text',
    aliases: ['cargills', 'cargillsbank', 'cargillsbankplc'],
  },
  {
    id: 'commercial',
    logo: '/banks/commercial.png',
    name: 'Commercial Bank of Ceylon PLC',
    mark: 'COMMERCIAL BANK',
    tagline: 'Commercial Bank of Ceylon PLC',
    primary: '#0b5aa6',
    accent: '#35a8e0',
    paper: '#fcfefd',
    bands: [{ from: 22, to: 80, colour: '#e3f9f8', lines: true }],
    markStyle: 'box',
    aliases: ['commercial', 'commercialbank', 'combank', 'cbc', 'commercialbankofceylon'],
  },
  {
    id: 'dfcc',
    logo: '/banks/dfcc.png',
    name: 'DFCC Bank PLC',
    mark: 'DFCC BANK',
    primary: '#5b5b5f',
    accent: '#e3262f',
    paper: '#ffffff',
    markStyle: 'text',
    aliases: ['dfcc', 'dfccbank'],
  },
  {
    id: 'habib',
    logo: '/banks/habib.png',
    name: 'Habib Bank Ltd.',
    mark: 'HBL',
    tagline: 'Habib Bank',
    primary: '#00836b',
    accent: '#5cc2a8',
    paper: '#d5ede5',
    pattern: '#b9e0d3',
    markStyle: 'text',
    aliases: ['habib', 'habibbank', 'hbl', 'habibbankltd'],
  },
  {
    id: 'hnb',
    logo: '/banks/hnb.png',
    name: 'Hatton National Bank (HNB)',
    mark: 'Hatton National Bank',
    tagline: 'PLC',
    primary: '#3f3f46',
    accent: '#f5b400',
    paper: '#ebeae6',
    bands: [{ from: 0, to: 12, colour: '#e3e1dd' }],
    microtext: { text: 'Hatton National Bank', colour: '#e1dfda', from: 76, to: 87, size: 6 },
    markStyle: 'text',
    aliases: ['hnb', 'hatton', 'hattonnational', 'hattonnationalbank'],
  },
  {
    id: 'ndb',
    logo: '/banks/ndb.png',
    name: 'National Development Bank (NDB)',
    mark: 'NDB bank',
    primary: '#d0202e',
    accent: '#7a1f2b',
    paper: '#fdfdfd',
    bands: [{ from: 20, to: 80, colour: '#fbf2f2' }],
    markStyle: 'text',
    aliases: ['ndb', 'ndbbank', 'nationaldevelopment', 'nationaldevelopmentbank'],
  },
  {
    id: 'ntb',
    logo: '/banks/ntb.png',
    name: 'Nations Trust Bank (NTB)',
    mark: 'Nations Trust Bank',
    primary: '#0a4ea2',
    accent: '#3fa9f5',
    paper: '#eff6f7',
    pattern: '#e2eef0',
    bands: [{ from: 82, to: 100, colour: '#f6f9f8' }],
    markStyle: 'text',
    aliases: ['ntb', 'nations', 'nationstrust', 'nationstrustbank'],
  },
  {
    id: 'panasia',
    logo: '/banks/panasia.png',
    name: 'Pan Asia Banking Corporation PLC',
    mark: 'PAN ASIA BANK',
    tagline: 'The Truly Sri Lankan Bank',
    primary: '#d71920',
    accent: '#7d7d7d',
    paper: '#f3eee8',
    bands: [
      { from: 21, to: 50, colour: '#d9e7e5' },
      { from: 50, to: 58, colour: '#e7e7e7' },
      { from: 58, to: 79, colour: '#f2d9df' },
      { from: 79, to: 100, colour: '#f5efee' },
    ],
    microtext: { text: 'PAN ASIA BANK', colour: '#f8e7eb', from: 60, to: 79, size: 10 },
    markStyle: 'text',
    aliases: ['panasia', 'panasiabank', 'pabc', 'panasiabanking'],
  },
  {
    id: 'peoples',
    logo: '/banks/peoples.png',
    name: "People's Bank",
    mark: "PEOPLE'S BANK",
    primary: '#8b1a2b',
    accent: '#f2b705',
    paper: '#fcfcfc',
    bands: [{ from: 20, to: 80, colour: '#f4f0f6' }],
    markStyle: 'text',
    aliases: ['peoples', 'peoplesbank', 'people', 'peoplebank'],
  },
  {
    id: 'sampath',
    logo: '/banks/sampath.png',
    name: 'Sampath Bank PLC',
    mark: 'Sampath Bank',
    primary: '#f26f21',
    accent: '#8a8a8a',
    paper: '#e3e2dc',
    markStyle: 'text',
    aliases: ['sampath', 'sampathbank', 'sampathbankplc'],
  },
  {
    id: 'seylan',
    logo: '/banks/seylan.png',
    name: 'Seylan Bank PLC',
    mark: 'SEYLAN',
    tagline: 'Seylan Bank PLC',
    primary: '#c8102e',
    accent: '#6b6b6b',
    paper: '#fefefe',
    markStyle: 'text',
    aliases: ['seylan', 'seylanbank', 'seylanbankplc'],
  },
  {
    id: 'hsbc',
    logo: '/banks/hsbc.png',
    name: 'HSBC Sri Lanka',
    mark: 'HSBC',
    tagline: 'The Hongkong and Shanghai Banking Corporation Limited',
    primary: '#db0011',
    accent: '#1f1f1f',
    paper: '#f4f4f2',
    pattern: '#ececea',
    bands: [{ from: 80, to: 100, colour: '#f6f6f4' }],
    markStyle: 'text',
    aliases: ['hsbc', 'hsbcsrilanka', 'hongkongandshanghai'],
  },
  {
    id: 'nsb',
    name: 'National Savings Bank (NSB)',
    mark: 'NSB',
    tagline: 'National Savings Bank',
    primary: '#1b3f8b',
    accent: '#fdb913',
    paper: '#f3f6fb',
    markStyle: 'box',
    aliases: ['nsb', 'nationalsavings', 'nationalsavingsbank'],
  },
];

/** Plain look for a bank that is not in the list. */
export function otherBankTheme(name: string): BankTheme {
  return {
    id: 'other',
    name,
    mark: name || 'Bank',
    primary: '#334155',
    accent: '#64748b',
    paper: '#f8fafc',
    markStyle: 'text',
    aliases: [],
  };
}

const letters = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '');

/** The listed bank a stored bank name means, or undefined for another bank. */
export function findBank(name: string | null | undefined): BankTheme | undefined {
  if (!name) return undefined;
  const key = letters(name);
  if (!key) return undefined;
  const exact = BANKS.find((bank) => letters(bank.name) === key || bank.aliases.includes(key));
  if (exact) return exact;
  // Longer aliases first, so "nationaldevelopment" wins over "nations".
  const byLength = BANKS.flatMap((bank) => bank.aliases.map((alias) => ({ bank, alias }))).sort(
    (a, b) => b.alias.length - a.alias.length,
  );
  return byLength.find(({ alias }) => alias.length >= 3 && key.includes(alias))?.bank;
}

/** Theme for any stored bank name: the listed bank, or a plain one with that name. */
export function bankTheme(name: string | null | undefined): BankTheme {
  return findBank(name) ?? otherBankTheme(name?.trim() || 'Unknown bank');
}

/** Typed in place of a bank: "N/A", "-", "none". */
const NO_BANK = new Set(['', 'na', 'none', 'nil', 'unknown', 'nobank']);

/** True for "N/A", "none" and the like, typed when there was no bank. */
export function isNoBank(name: string | null | undefined): boolean {
  return NO_BANK.has(letters(name ?? ''));
}

/**
 * One key for every spelling of the same bank, ignoring case, spaces and
 * punctuation: "Peoples", "PEOPLES BANK" and "People's Bank" share one. Matches
 * bankGroupKey in the backend's src/common/utils/bank-names.ts.
 */
export function bankGroupKey(name: string | null | undefined): string {
  const listed = findBank(name);
  if (listed) return `bank:${letters(listed.name)}`;
  return isNoBank(name) ? 'bank:none' : `name:${letters(name ?? '')}`;
}

/**
 * Names typed before the bank list existed that match no listed bank, one per
 * bank whatever its case or spacing, in the spelling used most. Listed banks
 * and "N/A" are left out, as the list already has them.
 */
export function unlistedBankNames(names: { name: string; count: number }[]): string[] {
  const groups = new Map<string, { name: string; count: number; total: number }>();
  for (const { name, count } of names) {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean || findBank(clean) || isNoBank(clean)) continue;
    const key = bankGroupKey(clean);
    const group = groups.get(key);
    if (!group) groups.set(key, { name: clean, count, total: count });
    else {
      group.total += count;
      if (count > group.count) Object.assign(group, { name: clean, count });
    }
  }
  return [...groups.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)).map((g) => g.name);
}
