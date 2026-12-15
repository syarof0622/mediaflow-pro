import type { Language } from './language';

type Pattern = { re: RegExp; to: string };

export type Dictionary = {
  exact: Map<string, string>;
  patterns: Pattern[];
  /** Indonesian only: month and weekday names inside formatted dates ("Dec 15, 2026" -> "Des 15, 2026"). */
  dateNames?: boolean;
};

const DATE_WORDS: Record<string, string> = {
  Jan: 'Jan', Feb: 'Feb', Mar: 'Mar', Apr: 'Apr', May: 'Mei', Jun: 'Jun', Jul: 'Jul', Aug: 'Agu', Sep: 'Sep', Oct: 'Okt', Nov: 'Nov', Dec: 'Des',
  January: 'Januari', February: 'Februari', March: 'Maret', June: 'Juni', July: 'Juli', August: 'Agustus', September: 'September', October: 'Oktober', November: 'November', December: 'Desember',
  Mon: 'Sen', Tue: 'Sel', Wed: 'Rab', Thu: 'Kam', Fri: 'Jum', Sat: 'Sab', Sun: 'Min',
  Monday: 'Senin', Tuesday: 'Selasa', Wednesday: 'Rabu', Thursday: 'Kamis', Friday: 'Jumat', Saturday: 'Sabtu', Sunday: 'Minggu',
};
const DATE_WORD_RE = new RegExp(`\\b(${Object.keys(DATE_WORDS).sort((a, b) => b.length - a.length).join('|')})\\b`, 'g');

/** Only short texts that contain a number, so ordinary sentences ("May I ...") are left alone. */
function translateDateNames(text: string): string | null {
  if (text.length > 48 || !/\d/.test(text)) return null;
  let changed = false;
  const out = text.replace(DATE_WORD_RE, (w) => {
    changed = true;
    return DATE_WORDS[w];
  });
  return changed && out !== text ? out : null;
}

const idLoaders = import.meta.glob('./dict/id/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;
const enLoaders = import.meta.glob('./dict/en/*.json', { import: 'default' }) as Record<string, () => Promise<Record<string, string>>>;

const ENTITIES: Record<string, string> = {
  '&amp;': '&', '&nbsp;': ' ', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#10;': ' ',
  '&ldquo;': '\u201c', '&rdquo;': '\u201d', '&lsquo;': '\u2018', '&rsquo;': '\u2019',
  '&apos;': "'", '&#39;': "'", '&hellip;': '\u2026', '&mdash;': '\u2014', '&ndash;': '\u2013',
};

function decodeEntities(text: string): string {
  return text.includes('&') ? text.replace(/&(?:#\d+|[a-z]+);/gi, (m) => ENTITIES[m.toLowerCase()] ?? m) : text;
}

export function normalizeKey(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** "Showing {0} of {1}" -> /^Showing (.+?) of (.+?)$/ ; "{0}" in the target is replaced by the captured values. */
function toPattern(from: string, to: string): Pattern | null {
  if (!/\{\d+\}/.test(from)) return null;
  const parts = from.split(/(\{\d+\})/);
  let src = '^';
  for (const part of parts) {
    src += /^\{\d+\}$/.test(part) ? '([\\s\\S]+?)' : escapeRegExp(part);
  }
  src += '$';
  try {
    return { re: new RegExp(src), to };
  } catch {
    return null;
  }
}

export async function loadDictionary(language: Language): Promise<Dictionary> {
  // The text in the code is mostly English: Indonesian needs the EN->ID table, English needs the ID->EN one.
  const loaders = language === 'id' ? idLoaders : enLoaders;
  const tables = await Promise.all(Object.values(loaders).map((load) => load()));
  const exact = new Map<string, string>();
  const patterns: Pattern[] = [];
  for (const table of tables) {
    for (const [from, to] of Object.entries(table)) {
      const key = normalizeKey(decodeEntities(from));
      if (!key || !to) continue;
      const pattern = toPattern(key, normalizeKey(decodeEntities(to)));
      if (pattern) patterns.push(pattern);
      else exact.set(key, normalizeKey(decodeEntities(to)));
    }
  }
  // Longer (more specific) patterns first.
  patterns.sort((a, b) => b.re.source.length - a.re.source.length);
  return { exact, patterns, dateNames: language === 'id' };
}

export function lookup(dict: Dictionary, text: string): string | null {
  const key = normalizeKey(text);
  if (key.length < 2) return null;
  const hit = dict.exact.get(key);
  if (hit !== undefined) return hit;
  if (!/[A-Za-z]/.test(key)) return null;
  for (const p of dict.patterns) {
    const m = p.re.exec(key);
    if (m) return p.to.replace(/\{(\d+)\}/g, (_, i) => {
      const value = m[Number(i) + 1] ?? '';
      return lookup(dict, value) ?? value;
    });
  }
  return dict.dateNames ? translateDateNames(key) : null;
}
