export type Language = 'en' | 'id';

export const LANGUAGES: Array<{ id: Language; label: string; native: string }> = [
  { id: 'en', label: 'English', native: 'English' },
  { id: 'id', label: 'Indonesian', native: 'Bahasa Indonesia' },
];

const STORAGE_KEY = 'mfp_language';

function detect(): Language {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'en' || stored === 'id') return stored;
  } catch {
    /* storage unavailable */
  }
  const nav = (typeof navigator !== 'undefined' ? navigator.language : '') || '';
  return nav.toLowerCase().startsWith('id') ? 'id' : 'en';
}

let current: Language = detect();

export function getLanguage(): Language {
  return current;
}

/** Locale tag used for dates and numbers. */
export function getLocaleTag(): string {
  return current === 'id' ? 'id-ID' : 'en-US';
}

/**
 * Saves the choice and reloads: every screen, formatted date and cached string then follows the new language
 * without each component having to react to it.
 */
export function setLanguage(next: Language): void {
  if (next === current) return;
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* storage unavailable */
  }
  current = next;
  window.location.reload();
}

/** Pick a text by language for code that renders outside the DOM (alerts, files). */
export function tr(en: string, id: string): string {
  return current === 'id' ? id : en;
}
