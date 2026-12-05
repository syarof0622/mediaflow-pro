export type ThemeMode = 'light' | 'dark' | 'system';

const THEME_STORAGE_KEY = 'theme';
const COMPACT_STORAGE_KEY = 'compact_mode';
const ACCENT_STORAGE_KEY = 'themeColor';

export function getStoredThemeMode(): ThemeMode {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'system') return val;
  } catch {
    // ignore
  }
  return 'system';
}

export function resolveIsDark(mode: ThemeMode): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  return false;
}

export function applyThemeMode(mode: ThemeMode, persist = true): boolean {
  if (persist) {
    try {
      if (mode === 'system') {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } else {
        localStorage.setItem(THEME_STORAGE_KEY, mode);
      }
    } catch {
      // ignore
    }
  }

  const isDark = resolveIsDark(mode);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);
    root.dataset.themeMode = mode;

    let meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'color-scheme';
      document.head.appendChild(meta);
    }
    meta.content = mode === 'system' ? 'light dark' : mode;
  }
  return isDark;
}

export function getStoredCompactMode(): boolean {
  try {
    return localStorage.getItem(COMPACT_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function applyCompactMode(enabled: boolean, persist = true): void {
  if (persist) {
    try {
      localStorage.setItem(COMPACT_STORAGE_KEY, enabled ? 'true' : 'false');
    } catch {
      // ignore
    }
  }
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('compact-mode', enabled);
    root.dataset.density = enabled ? 'compact' : 'comfortable';
  }
}

export function getStoredAccentColor(): string {
  try {
    const c = localStorage.getItem(ACCENT_STORAGE_KEY);
    if (c && /^#[0-9A-Fa-f]{6}$/.test(c)) return c;
  } catch {
    // ignore
  }
  return '#7c6af2';
}
