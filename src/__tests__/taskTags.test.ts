import { describe, expect, it } from 'vitest';
import { normalizeTag, parseTags, serializeTags } from '../lib/taskTags';

describe('task tags', () => {
  it('parses spaces, commas and hashes and removes duplicates', () => {
    expect(parseTags('#Important #review, important  #Q4-Plan')).toEqual(['Important', 'review', 'Q4-Plan']);
    expect(parseTags(null)).toEqual([]);
  });
  it('normalizes input', () => {
    expect(normalizeTag('  #Hello World! ')).toBe('Hello_World');
    expect(normalizeTag('###')).toBe('');
  });
  it('round-trips and returns null when empty', () => {
    expect(serializeTags(['A', 'b c'])).toBe('#A #b_c');
    expect(serializeTags([])).toBeNull();
    expect(parseTags(serializeTags(['Review', 'Q4']))).toEqual(['Review', 'Q4']);
  });
});
