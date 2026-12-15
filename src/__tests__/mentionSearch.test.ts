import { describe, expect, it } from 'vitest';
import { highlightParts, matchesSearchTerms, parseSearchTerms } from '../lib/mentionSearch';

describe('mention keyword search', () => {
  it('parses words and quoted phrases', () => {
    expect(parseSearchTerms('  Madrasah "uji keterbacaan"  madrasah ')).toEqual(['madrasah', 'uji keterbacaan']);
    expect(parseSearchTerms('')).toEqual([]);
  });

  it('requires every term and looks at comment, author and post title', () => {
    const m = { comment_text: 'Bisakah minta link kembali?', author_handle: '@Nasoha', post_title: 'Sosialisasi Literasi' };
    expect(matchesSearchTerms(m, parseSearchTerms('link'))).toBe(true);
    expect(matchesSearchTerms(m, parseSearchTerms('LINK literasi'))).toBe(true);
    expect(matchesSearchTerms(m, parseSearchTerms('nasoha'))).toBe(true);
    expect(matchesSearchTerms(m, parseSearchTerms('link jadwal'))).toBe(false);
    expect(matchesSearchTerms(m, [])).toBe(true);
  });

  it('highlights matches without changing the text', () => {
    const parts = highlightParts('Minta Link dong, link nya mana', parseSearchTerms('link'));
    expect(parts.map((p) => p.text).join('')).toBe('Minta Link dong, link nya mana');
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(['Link', 'link']);
  });
});
