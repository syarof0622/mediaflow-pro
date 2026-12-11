import { differenceInSeconds, format, formatDistanceToNow, parseISO } from 'date-fns';

export function safeFormat(
  dateStr: string | Date | number | null | undefined,
  formatStr: string,
  fallback = 'No date'
): string {
  if (!dateStr) return fallback;
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : new Date(dateStr);
    if (isNaN(d.getTime())) return fallback;
    return format(d, formatStr);
  } catch {
    return fallback;
  }
}

export function safeFormatDistanceToNow(
  dateStr: string | Date | number | null | undefined,
  fallback = 'some time ago'
): string {
  if (!dateStr) return fallback;
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : new Date(dateStr);
    if (isNaN(d.getTime())) return fallback;
    return formatDistanceToNow(d, { addSuffix: true });
  } catch {
    return fallback;
  }
}

export function safeDifferenceInSeconds(
  dateStr: string | Date | number | null | undefined,
  fallback = 999999
): number {
  if (!dateStr) return fallback;
  try {
    const d = typeof dateStr === 'string' ? parseISO(dateStr) : new Date(dateStr);
    if (isNaN(d.getTime())) return fallback;
    return differenceInSeconds(new Date(), d);
  } catch {
    return fallback;
  }
}
