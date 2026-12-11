import { describe, expect, it } from 'vitest';
import {
  safeDifferenceInSeconds,
  safeFormat,
  safeFormatDistanceToNow,
} from '../components/chat/chatDateHelpers';

describe('chatDateHelpers', () => {
  it('formats valid ISO dates and falls back cleanly on invalid input', () => {
    expect(safeFormat('2026-12-05T14:30:00Z', 'yyyy-MM-dd')).toBe('2026-12-05');
    expect(safeFormat(null, 'HH:mm', '--:--')).toBe('--:--');
    expect(safeFormat('not-a-date', 'HH:mm', '--:--')).toBe('--:--');
  });

  it('handles distance and seconds difference safely', () => {
    expect(safeFormatDistanceToNow(undefined, 'unknown')).toBe('unknown');
    expect(safeDifferenceInSeconds(null, -1)).toBe(-1);
    const recent = new Date(Date.now() - 5000).toISOString();
    expect(safeDifferenceInSeconds(recent)).toBeGreaterThanOrEqual(4);
    expect(safeDifferenceInSeconds(recent)).toBeLessThan(30);
  });
});
