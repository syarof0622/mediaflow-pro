// Rule-based sentiment analysis for social comments (Indonesian + English). Runs in the browser on the stored
// comment text, so it applies to every comment already synced and needs no extra API or key.
// It is a lexicon model with negation, intensifiers, emoji and spam detection: good for tracking trends and
// finding complaints, but it cannot read sarcasm. The UI says so.

export type SentimentLabel = 'positive' | 'neutral' | 'negative' | 'question' | 'spam';

export interface SentimentResult {
  label: SentimentLabel;
  /** -1 (very negative) … +1 (very positive). */
  score: number;
  /** Lexicon words that drove the score, used for the "topics" chips. */
  positiveHits: string[];
  negativeHits: string[];
}

const POSITIVE: Record<string, number> = {
  bagus: 1, keren: 1, mantap: 1, mantab: 1, makasih: 1, terimakasih: 1, suka: 1, hebat: 1, sukses: 1, semangat: 1,
  top: 1, jos: 1, juara: 1, inspiratif: 1, bermanfaat: 1, membantu: 1, informatif: 1, lengkap: 1, jelas: 1, rapi: 1,
  baik: 1, alhamdulillah: 1, barakallah: 1, barokallah: 1, masyaallah: 1, mashaallah: 1, aamiin: 1, amin: 1,
  selamat: 1, congrats: 1, love: 1, great: 1, good: 1, nice: 1, wow: 1, salut: 1, berkah: 1, favorit: 1,
  recommended: 1, ramah: 1, profesional: 1, cepat: 1, mudah: 1, helpful: 1, thanks: 1, thank: 1, thx: 1,
  senang: 1, bangga: 1, positif: 1, istimewa: 1, memuaskan: 1, puas: 1, solutif: 1, kece: 1, oke: 0.5, ok: 0.5,
  luarbiasa: 2, terbaik: 2, sempurna: 2, amazing: 2, awesome: 2, excellent: 2, best: 2, perfect: 2, fantastis: 2,
  outstanding: 2, bravo: 2,
};

const NEGATIVE: Record<string, number> = {
  jelek: 1, buruk: 1, kecewa: 1, lambat: 1, lemot: 1, ribet: 1, susah: 1, sulit: 1, rusak: 1, error: 1,
  eror: 1, gagal: 1, bug: 1, mahal: 1, zonk: 1, payah: 1, bosan: 1, bosen: 1, keluhan: 1, komplain: 1, protes: 1,
  marah: 1, kesal: 1, sebel: 1, bad: 1, slow: 1, broken: 1, fake: 1, useless: 1, hilang: 1, bingung: 1, ngawur: 1,
  mengecewakan: 1, disappointing: 1, disappointed: 1, problem: 1, masalah: 1, telat: 1, macet: 1,
  salah: 1, kurang: 1, miris: 1, prihatin: 1, tidakjelas: 1, ruwet: 1, berbelit: 1, pungli: 2, korupsi: 2,
  parah: 2, sampah: 2, bodoh: 2, goblok: 2, tolol: 2, benci: 2, hoax: 2, hoaks: 2, bohong: 2, tipu: 2, menipu: 2,
  nipu: 2, penipuan: 2, penipu: 2, scam: 2, worst: 2, terrible: 2, awful: 2, hate: 2, diskriminasi: 2, bangsat: 2,
  anjing: 2, brengsek: 2, najis: 2, memalukan: 2, mengerikan: 2,
};

// Multi-word phrases are checked on the raw text first and removed so single words are not counted twice.
const NEGATIVE_PHRASES = [
  'tidak bisa', 'tak bisa', 'gak bisa', 'ga bisa', 'nggak bisa', 'ngga bisa', 'gabisa', 'belum bisa',
  'tidak dapat', 'tidak jelas', 'gak jelas', 'ga jelas', 'nggak jelas', 'ngga jelas', 'tidak puas', 'gak puas',
  'tidak sesuai', 'gak sesuai', 'ga sesuai', 'tidak ada respon', 'tidak dibalas', 'gak dibalas', 'ga dibalas',
  'tidak ada kabar', 'kapan beres', 'tidak responsif', 'tidak profesional', 'tidak ramah', 'pelayanan buruk',
  'not working', 'does not work', "doesn't work", 'not good', 'no response',
];
const POSITIVE_PHRASES = ['luar biasa', 'mantap jiwa', 'terima kasih', 'thank you', 'good job', 'well done', 'barakallah fiik', 'sangat membantu'];

const NEGATORS = new Set(['tidak', 'tak', 'bukan', 'nggak', 'ngga', 'gak', 'ga', 'belum', 'jangan', 'no', 'not', 'never', 'tanpa',]);
const INTENSIFIERS = new Set(['banget', 'bgt', 'sekali', 'sangat', 'amat', 'very', 'so', 'really', 'super', 'terlalu']);

const POSITIVE_EMOJI = ['😍', '❤', '👍', '👏', '🔥', '🙏', '😊', '🥰', '💯', '✨', '🤩', '😘', '💪', '🙌', '😁', '😄', '💖', '🤲', '🌟'];
const NEGATIVE_EMOJI = ['😡', '😠', '👎', '🤬', '😤', '😞', '😒', '🤮', '💩', '😢'];

const QUESTION_START =
  /^(kapan|dimana|di mana|berapa|gimana|bagaimana|apakah|apa|siapa|kenapa|mengapa|kok|bisa|boleh|ada|where|when|how|what|why|who|can|is|are|do|does)\b/i;
const QUESTION_ANY =
  /\b(minta link|minta info|info(?:rmasi)? (?:dong|lebih|lanjut)|cara (?:daftar|mendaftar|ikut)|link (?:daftar|pendaftaran)|pendaftaran|syarat|jadwal|harga|biaya|kontak|nomor)\b/i;

const SPAM_PATTERNS = [
  /https?:\/\//i, /\bwww\./i, /\b(?:wa\.me|t\.me|bit\.ly|linktr\.ee)\b/i, /\b(?:cek|check|lihat|visit) (?:bio|profil|profile)\b/i,
  /\b(?:follow ?back|fb ?back|f4f|l4l|sfs|followers? murah|jasa followers?|beli followers?)\b/i,
  /\b(?:slot|gacor|judi|togel|maxwin|deposit|pinjol|pinjaman cepat|investasi cepat|trading profit|jackpot|casino)\b/i,
  /\b(?:dm|chat) (?:me|aku|saya|kami) (?:for|untuk|buat)\b/i, /\b(?:whatsapp|wa) ?:? ?\+?\d{8,}/i, /\+?\d{11,}/,
];

function collapseRepeats(s: string): string {
  return s.replace(/([a-z])\1{2,}/g, '$1');
}

function normalize(text: string): string {
  return collapseRepeats(text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, ''));
}

function countEmoji(text: string, list: string[]): number {
  let n = 0;
  for (const e of list) {
    let idx = text.indexOf(e);
    while (idx !== -1) {
      n += 1;
      idx = text.indexOf(e, idx + e.length);
    }
  }
  return n;
}

export function analyzeSentiment(rawText: string): SentimentResult {
  const text = (rawText || '').trim();
  if (!text) return { label: 'neutral', score: 0, positiveHits: [], negativeHits: [] };

  for (const re of SPAM_PATTERNS) {
    if (re.test(text)) return { label: 'spam', score: 0, positiveHits: [], negativeHits: [] };
  }

  let work = normalize(text);
  const positiveHits: string[] = [];
  const negativeHits: string[] = [];
  let sum = 0;

  for (const phrase of NEGATIVE_PHRASES) {
    while (work.includes(phrase)) {
      sum -= 2;
      negativeHits.push(phrase);
      work = work.replace(phrase, ' ');
    }
  }
  for (const phrase of POSITIVE_PHRASES) {
    while (work.includes(phrase)) {
      sum += 2;
      positiveHits.push(phrase);
      work = work.replace(phrase, ' ');
    }
  }

  const tokens = work.split(/[^a-z0-9']+/).filter(Boolean);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    let weight = POSITIVE[t] ? POSITIVE[t] : NEGATIVE[t] ? -NEGATIVE[t] : 0;
    if (weight === 0) continue;
    const negated = (i > 0 && NEGATORS.has(tokens[i - 1])) || (i > 1 && NEGATORS.has(tokens[i - 2]));
    const boosted = (i + 1 < tokens.length && INTENSIFIERS.has(tokens[i + 1])) || (i > 0 && INTENSIFIERS.has(tokens[i - 1]));
    if (boosted) weight *= 1.5;
    if (negated) weight = weight > 0 ? -weight : -weight * 0.6; // "tidak bagus" is a full complaint, "tidak jelek" only mildly good
    sum += weight;
    if (weight > 0) positiveHits.push(t);
    else negativeHits.push(t);
  }

  sum += countEmoji(text, POSITIVE_EMOJI) * 0.75;
  sum -= countEmoji(text, NEGATIVE_EMOJI) * 0.75;

  const score = Math.max(-1, Math.min(1, sum / 3));
  const isQuestion = text.includes('?') || QUESTION_START.test(text.trim()) || QUESTION_ANY.test(text);

  let label: SentimentLabel;
  if (sum <= -1) label = 'negative'; // a complaint stays a complaint even when phrased as a question
  else if (isQuestion) label = 'question';
  else if (sum >= 1) label = 'positive';
  else label = 'neutral';

  return { label, score, positiveHits, negativeHits };
}

export const SENTIMENT_LABELS: Record<SentimentLabel, string> = {
  positive: 'Positif',
  neutral: 'Netral',
  negative: 'Negatif',
  question: 'Pertanyaan',
  spam: 'Spam',
};

export interface SentimentSummary {
  total: number;
  analyzed: number;
  counts: Record<SentimentLabel, number>;
  /** Net sentiment: (positive − negative) / analyzed × 100, range −100 … +100. */
  netScore: number;
  topPositive: Array<{ word: string; count: number }>;
  topNegative: Array<{ word: string; count: number }>;
  byPost: Array<{ title: string; total: number; positive: number; negative: number; net: number }>;
}

export function netScoreLabel(net: number, analyzed: number): string {
  if (analyzed === 0) return 'Belum ada data';
  if (net >= 40) return 'Sangat positif';
  if (net >= 15) return 'Positif';
  if (net > -15) return 'Campuran / netral';
  if (net > -40) return 'Cenderung negatif';
  return 'Negatif';
}

function topWords(map: Map<string, number>, limit: number): Array<{ word: string; count: number }> {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word, count]) => ({ word, count }));
}

export function summarizeSentiment(
  items: Array<{ comment_text: string; post_title?: string | null }>,
): SentimentSummary {
  const counts: Record<SentimentLabel, number> = { positive: 0, neutral: 0, negative: 0, question: 0, spam: 0 };
  const pos = new Map<string, number>();
  const neg = new Map<string, number>();
  const posts = new Map<string, { total: number; positive: number; negative: number }>();

  for (const item of items) {
    const r = analyzeSentiment(item.comment_text);
    counts[r.label] += 1;
    if (r.label === 'spam') continue;
    r.positiveHits.forEach((w) => pos.set(w, (pos.get(w) || 0) + 1));
    r.negativeHits.forEach((w) => neg.set(w, (neg.get(w) || 0) + 1));
    const key = (item.post_title || 'Tanpa judul').trim() || 'Tanpa judul';
    const p = posts.get(key) || { total: 0, positive: 0, negative: 0 };
    p.total += 1;
    if (r.label === 'positive') p.positive += 1;
    if (r.label === 'negative') p.negative += 1;
    posts.set(key, p);
  }

  const analyzed = items.length - counts.spam;
  const netScore = analyzed > 0 ? Math.round(((counts.positive - counts.negative) / analyzed) * 100) : 0;
  const byPost = [...posts.entries()]
    .map(([title, p]) => ({ title, ...p, net: p.total > 0 ? Math.round(((p.positive - p.negative) / p.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 6);

  return {
    total: items.length,
    analyzed,
    counts,
    netScore,
    topPositive: topWords(pos, 6),
    topNegative: topWords(neg, 6),
    byPost,
  };
}
