/**
 * Accessible accent colour. The user may pick ANY colour; what the UI actually uses is derived from it so that
 * text stays readable and controls stay visible in light and dark mode:
 *
 *  light mode  fill/text  luminance <= 0.145 -> white text on the accent >= 5.3:1, accent text on white/tints >= 4.5:1
 *  dark mode   fill       luminance ~= 0.176 -> white text on it >= 4.5:1 AND it stays >= 3:1 against dark surfaces
 *  dark mode   text       luminance >= 0.45  -> accent text on dark surfaces and tinted chips >= 4.5:1
 */

export const DEFAULT_ACCENT = '#7c6af2';

type Rgb = [number, number, number];

export function hexToRgb(hex: string): Rgb {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex([r, g, b]: Rgb): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

export function luminance(hex: string): number {
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export function contrastRatio(a: string, b: string): number {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** Mix `hex` with `target` by `t` (0 = hex, 1 = target) in sRGB. */
export function mixHex(hex: string, target: string, t: number): string {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  return rgbToHex([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
}

/** Move the colour toward black/white until its luminance reaches `target` (keeps the hue as much as possible). */
export function withLuminance(hex: string, target: number): string {
  const current = luminance(hex);
  if (Math.abs(current - target) < 0.002) return hex;
  const toward = current > target ? '#000000' : '#ffffff';
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const l = luminance(mixHex(hex, toward, mid));
    if ((current > target && l > target) || (current < target && l < target)) lo = mid;
    else hi = mid;
  }
  return mixHex(hex, toward, hi);
}

export const MAX_LIGHT_ACCENT_LUMINANCE = 0.145;
export const DARK_ACCENT_FILL_LUMINANCE = 0.176;
export const MIN_DARK_ACCENT_TEXT_LUMINANCE = 0.45;

export interface AccentTokens {
  /** Light mode: button/badge fill AND accent text colour. */
  lightFill: string;
  /** Dark mode: button/badge fill (white text on it) that is still visible on dark surfaces. */
  darkFill: string;
  /** Dark mode: accent colour for text/icons on dark surfaces. */
  darkText: string;
}

export function isValidHex(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9A-Fa-f]{6}$/.test(value);
}

export function deriveAccentTokens(hex: string): AccentTokens {
  const base = isValidHex(hex) ? hex.toLowerCase() : DEFAULT_ACCENT;
  const l = luminance(base);

  // Light mode: dark enough for white text, and still >= 4.6:1 on its own 12% tint (saturated hues make that tint darker).
  let lightFill = l > MAX_LIGHT_ACCENT_LUMINANCE ? withLuminance(base, MAX_LIGHT_ACCENT_LUMINANCE) : base;
  for (let i = 0; i < 40 && contrastRatio(lightFill, mixHex(lightFill, '#ffffff', 0.88)) < 4.6; i++) {
    lightFill = mixHex(lightFill, '#000000', 0.03);
  }

  // Dark mode: fill with white text that is still a visible shape on dark surfaces.
  const darkFill = withLuminance(base, DARK_ACCENT_FILL_LUMINANCE);

  // Dark mode: text colour readable on the dark surface and on the 18% tint over it.
  let darkText = l < MIN_DARK_ACCENT_TEXT_LUMINANCE ? withLuminance(base, MIN_DARK_ACCENT_TEXT_LUMINANCE) : base;
  for (let i = 0; i < 40 && contrastRatio(darkText, mixHex('#0F172A', darkFill, 0.18)) < 4.6; i++) {
    darkText = mixHex(darkText, '#ffffff', 0.04);
  }
  return { lightFill, darkFill, darkText };
}

/** Black or white, whichever reads better on `hex` (for check marks on colour swatches, etc.). */
export function readableOn(hex: string): '#ffffff' | '#111827' {
  return contrastRatio(hex, '#ffffff') >= contrastRatio(hex, '#111827') ? '#ffffff' : '#111827';
}

/** Stylesheet that re-maps the app's accent tokens and the literal violet utility classes to the derived colours. */
export function buildAccentCss(hex: string): string {
  const { lightFill: L, darkFill: D, darkText: T } = deriveAccentTokens(hex);
  const mix = (c: string, pct: number, other: string) => `color-mix(in srgb, ${c} ${pct}%, ${other})`;
  return `
:root {
  --accent-fill: ${L};
  --accent-text: ${L};
  --accent-on-dark: ${T};
  --accent-violet: ${L};
  --color-indigo-50: ${mix(L, 10, 'white')};
  --color-indigo-100: ${mix(L, 20, 'white')};
  --color-indigo-200: ${mix(L, 30, 'white')};
  --color-indigo-300: ${mix(L, 50, 'white')};
  --color-indigo-400: ${mix(L, 75, 'white')};
  --color-indigo-500: ${mix(L, 90, 'black')};
  --color-indigo-600: ${L};
  --color-indigo-700: ${mix(L, 80, 'black')};
  --color-indigo-800: ${mix(L, 60, 'black')};
  --color-indigo-900: ${mix(L, 40, 'black')};
  --color-indigo-950: ${mix(L, 25, 'black')};
  --color-primary: ${L};
  --color-primary-focus: ${mix(L, 82, 'black')};
  --color-status-progress: ${L};
}
.dark {
  --accent-fill: ${D};
  --accent-text: ${T};
  --accent-on-dark: ${T};
  --accent-violet: ${D};
  --color-indigo-50: ${mix(D, 12, '#0F172A')};
  --color-indigo-100: ${mix(D, 20, '#0F172A')};
  --color-indigo-200: ${mix(T, 35, '#0F172A')};
  --color-indigo-300: ${mix(T, 60, 'white')};
  --color-indigo-400: ${T};
  --color-indigo-500: ${D};
  --color-indigo-600: ${D};
  --color-indigo-700: ${mix(D, 85, 'black')};
  --color-indigo-800: ${mix(D, 65, 'black')};
  --color-indigo-900: ${mix(D, 45, 'black')};
  --color-indigo-950: ${mix(D, 30, 'black')};
  --color-primary: ${D};
  --color-primary-focus: ${mix(D, 85, 'black')};
  --color-status-progress: ${D};
}
/* Dark mode: text utilities that name an indigo shade but carry no dark variant use the readable accent text colour. */
.dark [class~="text-indigo-500"]:not([class*="dark:text-"]),
.dark [class~="text-indigo-600"]:not([class*="dark:text-"]),
.dark [class~="text-indigo-700"]:not([class*="dark:text-"]) { color: var(--accent-text); }

/* Accent text on surfaces that are dark in BOTH modes (landing page dark sections). */
[class~="text-[#A99CFF]"] { color: var(--accent-on-dark) !important; }
[class~="text-[#7C6AF2]"]:not(.theme-preview-swatch),
.dark [class~="dark:text-[#7C6AF2]"]:not(.theme-preview-swatch) { color: var(--accent-text) !important; }
[class~="bg-[#7C6AF2]"]:not(.theme-preview-swatch),
.dark [class~="dark:bg-[#7C6AF2]"]:not(.theme-preview-swatch) { background-color: var(--accent-fill) !important; }
[class~="border-[#7C6AF2]"]:not(.theme-preview-swatch),
.dark [class~="dark:border-[#7C6AF2]"]:not(.theme-preview-swatch) { border-color: var(--accent-fill) !important; }
[class~="bg-[#F4F1FE]"]:not(.theme-preview-swatch) { background-color: color-mix(in srgb, var(--accent-fill) 12%, white) !important; }
.dark [class~="bg-[#F4F1FE]"]:not(.theme-preview-swatch) { background-color: color-mix(in srgb, var(--accent-fill) 18%, #0F172A) !important; }
[class~="hover:text-[#7C6AF2]"]:hover { color: var(--accent-text) !important; }
[class~="hover:border-[#7C6AF2]"]:hover { border-color: var(--accent-fill) !important; }
[class~="focus:border-[#7C6AF2]"]:focus { border-color: var(--accent-fill) !important; }
`;
}
