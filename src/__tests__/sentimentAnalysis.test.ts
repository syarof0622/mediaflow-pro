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
