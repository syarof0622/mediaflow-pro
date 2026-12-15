import { addDays, addMonths, addYears, format, parseISO, startOfDay } from 'date-fns';

export type TaskRecurrence = 'daily' | 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export const RECURRENCE_OPTIONS: Array<{ value: TaskRecurrence; label: string }> = [
  { value: 'daily', label: 'Setiap hari' },
  { value: 'weekly', label: 'Setiap minggu' },
  { value: 'biweekly', label: 'Setiap 2 minggu' },
  { value: 'monthly', label: 'Setiap bulan' },
  { value: 'yearly', label: 'Setiap tahun' },
];

export function recurrenceLabel(rule?: string | null): string {
  return RECURRENCE_OPTIONS.find((o) => o.value === rule)?.label ?? '';
}

function step(base: Date, rule: TaskRecurrence): Date {
  switch (rule) {
    case 'daily': return addDays(base, 1);
    case 'weekly': return addDays(base, 7);
    case 'biweekly': return addDays(base, 14);
    case 'monthly': return addMonths(base, 1);
    case 'yearly': return addYears(base, 1);
  }
}

/**
 * Due date of the next occurrence (yyyy-MM-dd). It always moves forward by whole steps from the current
 * due date and never lands in the past, so completing a long-overdue repeating task does not create another overdue one.
 */
export function nextRecurringDate(dueDate: string | null | undefined, rule: TaskRecurrence, today: Date = new Date()): string {
  const floor = startOfDay(today);
  let next = step(dueDate ? parseISO(dueDate) : floor, rule);
  let guard = 0;
  while (next < floor && guard < 800) {
    next = step(next, rule);
    guard += 1;
  }
  return format(next, 'yyyy-MM-dd');
}

/** "09:30:00" -> "09:30"; empty/invalid -> "". */
export function formatDueTime(value?: string | null): string {
  const m = /^(\d{2}):(\d{2})/.exec(value || '');
  return m ? `${m[1]}:${m[2]}` : '';
}

export function isRecurrence(value: unknown): value is TaskRecurrence {
  return RECURRENCE_OPTIONS.some((o) => o.value === value);
}
