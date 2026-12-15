import { describe, expect, it } from 'vitest';
import { formatDueTime, isRecurrence, nextRecurringDate } from '../lib/taskRecurrence';

const today = new Date(2026, 11, 15); // 15 Dec 2026

describe('nextRecurringDate', () => {
  it('moves one step ahead of a future due date', () => {
    expect(nextRecurringDate('2026-12-20', 'daily', today)).toBe('2026-12-21');
    expect(nextRecurringDate('2026-12-20', 'weekly', today)).toBe('2026-12-27');
    expect(nextRecurringDate('2026-12-20', 'biweekly', today)).toBe('2027-01-03');
    expect(nextRecurringDate('2026-12-20', 'monthly', today)).toBe('2027-01-20');
    expect(nextRecurringDate('2026-12-20', 'yearly', today)).toBe('2027-12-20');
  });

  it('never lands in the past when the task was long overdue', () => {
    expect(nextRecurringDate('2026-12-01', 'weekly', today)).toBe('2026-12-15');
    expect(nextRecurringDate('2026-10-01', 'monthly', today)).toBe('2027-01-01');
    expect(nextRecurringDate('2026-12-10', 'daily', today)).toBe('2026-12-15');
  });

  it('starts from today when there is no due date', () => {
    expect(nextRecurringDate(null, 'weekly', today)).toBe('2026-12-22');
  });

  it('clamps month ends', () => {
    expect(nextRecurringDate('2027-01-31', 'monthly', new Date(2027, 0, 1))).toBe('2027-02-28');
  });
});

describe('helpers', () => {
  it('formats time and validates rules', () => {
    expect(formatDueTime('09:30:00')).toBe('09:30');
    expect(formatDueTime(null)).toBe('');
    expect(isRecurrence('weekly')).toBe(true);
    expect(isRecurrence('hourly')).toBe(false);
  });
});
