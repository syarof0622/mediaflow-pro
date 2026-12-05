try {
  var theme = localStorage.getItem('theme') || 'system';
  var meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.content = (theme === 'light' || theme === 'dark') ? theme : 'light dark';
  }
  var isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', isDark);
  document.documentElement.dataset.themeMode = theme;

  var isCompact = localStorage.getItem('compact_mode') === 'true';
  document.documentElement.classList.toggle('compact-mode', isCompact);
  document.documentElement.dataset.density = isCompact ? 'compact' : 'comfortable';

  var accent = localStorage.getItem('themeColor');
  if (accent && /^#[0-9A-Fa-f]{6}$/.test(accent)) {
    document.documentElement.style.setProperty('--accent-violet', accent);
    document.documentElement.style.setProperty('--color-primary', accent);
  }
} catch (_) {}
