import { describe, expect, it } from 'vitest';
import { buildAccentCss, contrastRatio, deriveAccentTokens, mixHex, readableOn } from '../lib/accentTheme';

// Colours a user could plausibly pick, including the awkward extremes.
const ACCENTS = [
  '#7c6af2', '#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899',
  '#ffffff', '#000000', '#ffff00', '#00ffff', '#ff00ff', '#fde68a', '#bbf7d0', '#1e3a8a', '#0b1220', '#808080', '#fafafa', '#111111',
];
const WHITE = '#ffffff';
const DARK_SURFACES = ['#0B1220', '#0F172A', '#1E293B'];

describe('deriveAccentTokens keeps every accent readable and visible', () => {
  for (const accent of ACCENTS) {
    it(accent, () => {
      const { lightFill, darkFill, darkText } = deriveAccentTokens(accent);
      const lightTint = mixHex(lightFill, WHITE, 0.88); // 12% accent on white (chips, selected rows)
      // light mode: white text on the accent, accent text on white and on its own tint
      expect(contrastRatio(lightFill, WHITE)).toBeGreaterThanOrEqual(5);
      expect(contrastRatio(lightFill, lightTint)).toBeGreaterThanOrEqual(4.5);
      // dark mode: white text on the fill, and the fill is a visible shape on dark surfaces
      expect(contrastRatio(darkFill, WHITE)).toBeGreaterThanOrEqual(4.5);
      for (const surface of DARK_SURFACES) {
        expect(contrastRatio(darkFill, surface)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(darkText, surface)).toBeGreaterThanOrEqual(4.5);
      }
      // dark mode: accent text on a tinted chip (18% accent over the dark surface)
      expect(contrastRatio(darkText, mixHex('#0F172A', darkFill, 0.18))).toBeGreaterThanOrEqual(4.5);
    });
  }

  it('falls back to the default accent for invalid input', () => {
    expect(deriveAccentTokens('not-a-colour').lightFill).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('picks readable check-mark colours for swatches', () => {
    expect(readableOn('#ffff00')).toBe('#111827');
    expect(readableOn('#1e3a8a')).toBe('#ffffff');
  });

  it('emits CSS that maps the literal violet classes to the derived tokens', () => {
    const css = buildAccentCss('#ffff00');
    expect(css).toContain('--accent-text');
    expect(css).toContain('[class~="bg-[#7C6AF2]"]');
    expect(css).not.toContain('#ffff00 !important');
  });
});
