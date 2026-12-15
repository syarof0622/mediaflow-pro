import { describe, expect, it } from 'vitest';
import { analyzeSentiment, summarizeSentiment } from '../lib/sentimentAnalysis';

const label = (t: string) => analyzeSentiment(t).label;

describe('analyzeSentiment', () => {
  it('reads positive Indonesian and English comments', () => {
    expect(label('Mantap banget kontennya, sangat membantu!')).toBe('positive');
    expect(label('Terima kasih infonya kak 🙏')).toBe('positive');
    expect(label('Great post, love it')).toBe('positive');
    expect(label('Baarakallah, bagusss sekali 👏')).toBe('positive');
  });

  it('reads complaints as negative, even when phrased as a question', () => {
    expect(label('Websitenya error terus, parah banget')).toBe('negative');
    expect(label('Kenapa lemot banget sih?')).toBe('negative');
    expect(label('Link brosur tidak bisa dibuka')).toBe('negative');
    expect(label('Pelayanannya mengecewakan')).toBe('negative');
  });

  it('handles negation', () => {
    expect(label('tidak bagus')).toBe('negative');
    expect(label('gak jelek sih, lumayan')).not.toBe('negative');
  });

  it('separates real questions from sentiment', () => {
    expect(label('Kapan pendaftaran gelombang 2 dibuka?')).toBe('question');
    expect(label('Minta link daftar dong')).toBe('question');
  });

  it('keeps neutral comments neutral instead of calling them positive', () => {
    expect(label('Hadir')).toBe('neutral');
    expect(label('oke kak')).toBe('neutral');
    expect(label('')).toBe('neutral');
  });

  it('flags spam and links', () => {
    expect(label('cek bio untuk slot gacor hari ini')).toBe('spam');
    expect(label('promo https://bit.ly/abc123')).toBe('spam');
    expect(label('follow back ya kak f4f')).toBe('spam');
  });

  it('exposes the words that drove the result', () => {
    const r = analyzeSentiment('mantap tapi lemot');
    expect(r.positiveHits).toContain('mantap');
    expect(r.negativeHits).toContain('lemot');
  });
});

describe('summarizeSentiment', () => {
  const rows = [
    { comment_text: 'Mantap sekali', post_title: 'A' },
    { comment_text: 'Keren, terima kasih', post_title: 'A' },
    { comment_text: 'Website error parah', post_title: 'B' },
    { comment_text: 'Kapan dibuka?', post_title: 'B' },
    { comment_text: 'cek bio slot gacor', post_title: 'B' },
    { comment_text: 'Hadir', post_title: 'A' },
  ];

  it('counts labels, excludes spam from the score and ranks posts', () => {
    const s = summarizeSentiment(rows);
    expect(s.counts).toEqual({ positive: 2, neutral: 1, negative: 1, question: 1, spam: 1 });
    expect(s.analyzed).toBe(5);
    expect(s.netScore).toBe(20);
    expect(s.byPost[0].title).toBe('A');
    expect(s.topNegative.map((w) => w.word)).toContain('error');
  });

  it('is safe on empty input', () => {
    const s = summarizeSentiment([]);
    expect(s.total).toBe(0);
    expect(s.netScore).toBe(0);
  });
});

describe('summarizeSentiment trend and per-post breakdown', () => {
  const at = (day: number) => new Date(2026, 0, day, 12).toISOString();

  it('buckets by day for short ranges, fills gaps, and keeps per-post label counts', async () => {
    const { summarizeSentiment } = await import('../lib/sentimentAnalysis');
    const s = summarizeSentiment([
      { comment_text: 'bagus sekali, keren', post_title: 'A', commented_at: at(1) },
      { comment_text: 'jelek parah', post_title: 'A', commented_at: at(3) },
      { comment_text: 'kapan mulai?', post_title: 'B', commented_at: at(3) },
    ]);
    expect(s.trendUnit).toBe('day');
    expect(s.trend.map((b) => b.total)).toEqual([1, 0, 2]);
    expect(s.byPost.find((p) => p.title === 'A')?.counts.positive).toBe(1);
    expect(s.byPost.find((p) => p.title === 'A')?.counts.negative).toBe(1);
  });

  it('buckets by week for long ranges and caps at 12 periods', async () => {
    const { summarizeSentiment } = await import('../lib/sentimentAnalysis');
    const items = Array.from({ length: 30 }, (_, i) => ({ comment_text: 'bagus', commented_at: new Date(2026, 0, 1 + i * 7, 12).toISOString() }));
    const s = summarizeSentiment(items);
    expect(s.trendUnit).toBe('week');
    expect(s.trend).toHaveLength(12);
  });

  it('returns an empty trend when no comment has a valid date', async () => {
    const { summarizeSentiment } = await import('../lib/sentimentAnalysis');
    expect(summarizeSentiment([{ comment_text: 'bagus', commented_at: 'bukan tanggal' }]).trend).toEqual([]);
  });
});

describe('richer vocabulary', () => {
  const cases: Array<[string, string]> = [
    ['Subhanallah, program yang sangat menginspirasi dan bermanfaat', 'positive'],
    ['Matur nuwun, acaranya apik tenan', 'positive'],
    ['Hatur nuhun pisan, semoga berkah', 'positive'],
    ['Kereeen bangeet kontennya 🔥', 'positive'],
    ['Alhamdulilah lancar dan mudah diakses', 'positive'],
    ['Pelayanannya lelet, ribet, dan menyulitkan', 'negative'],
    ['Sayang sekali, informasinya tidak transparan', 'negative'],
    ['Enggak bagus, mengecewakan', 'negative'],
    ['Link mati terus, percuma saja', 'negative'],
    ['Kapan jadwal pendaftarannya dibuka?', 'question'],
    ['Numpang tanya, syaratnya apa saja', 'question'],
    ['Pengumuman hari ini jam 10', 'neutral'],
    ['Terbantu sekali, materinya sangat lengkap dan rapi', 'positive'],
    ['Cucok banget, sesuai kebutuhan sekolah kami', 'positive'],
    ['Selamat bertugas, semoga berkah dan istiqomah 🤲', 'positive'],
    ['Turut bangga, makin maju madrasah kita', 'positive'],
    ['Great content, very helpful, keep going', 'positive'],
    ['Kok lama banget responnya, ngaret terus', 'negative'],
    ['Belum jelas jadwalnya, informasi belum update', 'negative'],
    ['Janji palsu, omong kosong, kecewa berat', 'negative'],
    ['Awas penipuan, jangan percaya akun ini', 'negative'],
    ['Website sering error dan lemot, tolong diperbaiki', 'negative'],
    ['Pelecehan seperti ini tidak boleh dibiarkan, segera ditindak', 'negative'],
    ['Cara mengisi formulir pendaftarannya bagaimana?', 'question'],
    ['Kapan diumumkan hasilnya?', 'question'],
    ['Pengumuman hari Senin pukul 10.00 di aula', 'neutral'],
  ];
  it.each(cases)('%s → %s', async (text, label) => {
    const { analyzeSentiment } = await import('../lib/sentimentAnalysis');
    expect(analyzeSentiment(text).label).toBe(label);
  });
});

describe('imported CSV lexicon', () => {
  const cases: Array<[string, string]> = [
    ['Gemes parah, konten ini green flag banget', 'positive'],
    ['Mantul admin, sukses selalu OMI 2026', 'positive'],
    ['Pelayanannya kapok, ngeselin dan bikin overthinking', 'negative'],
    ['Barangnya kadaluarsa dan berkarat', 'negative'],
    ['Cooked, acaranya ambyar', 'negative'],
    ['Biasa saja sih', 'neutral'],
  ];
  it.each(cases)('%s → %s', async (text, label) => {
    const { analyzeSentiment } = await import('../lib/sentimentAnalysis');
    expect(analyzeSentiment(text).label).toBe(label);
  });

  it('keeps hand-tuned entries on conflict and never lists a word as both positive and negative', async () => {
    const { POSITIVE, NEGATIVE } = await import('../lib/sentimentAnalysis');
    expect(NEGATIVE.garing).toBeGreaterThan(0); // CSV says positive (crispy food); comments mean "unfunny"
    expect(Object.keys(POSITIVE).filter((w) => w in NEGATIVE)).toEqual([]);
    expect(Object.keys(POSITIVE).length + Object.keys(NEGATIVE).length).toBeGreaterThan(1500);
  });

  it('matches phrases only as whole words', async () => {
    const { analyzeSentiment } = await import('../lib/sentimentAnalysis');
    expect(analyzeSentiment('terlebih lagi tidak ada masalah').label).not.toBe('positive');
  });
});
