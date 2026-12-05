import { describe, it, expect } from 'vitest';
import { formatCompactNumber, getSafeExternalUrl, PLATFORM_META } from '../components/social/socialMeta';
import { SOCIAL_PLATFORM_GUIDES } from '../services/socialMonitoringService';

describe('socialMonitoring helpers & Built-in Website Tracker metadata', () => {
  it('formats compact numbers cleanly across scales', () => {
    expect(formatCompactNumber(420)).toBe('420');
    expect(formatCompactNumber(15400)).toBe('15.4K');
    expect(formatCompactNumber(2400000)).toBe('2.4M');
  });

  it('allows only http/https URLs and blocks javascript/data schemes', () => {
    expect(getSafeExternalUrl('https://goodnewsfrompesantren.id/artikel')).toBe('https://goodnewsfrompesantren.id/artikel');
    expect(getSafeExternalUrl('http://example.com')).toBe('http://example.com/');
    expect(getSafeExternalUrl('javascript:alert(1)')).toBeNull();
    expect(getSafeExternalUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(getSafeExternalUrl(null)).toBeNull();
  });

  it('replaces Umami with Built-in Website Tracker everywhere in platform metadata and guides', () => {
    expect(Object.keys(PLATFORM_META)).toContain('website');
    expect(Object.keys(PLATFORM_META)).not.toContain('umami');
    expect(PLATFORM_META.website.label).toBe('Website Tracker');

    expect(Object.keys(SOCIAL_PLATFORM_GUIDES)).toContain('website');
    expect(Object.keys(SOCIAL_PLATFORM_GUIDES)).not.toContain('umami');
    expect(SOCIAL_PLATFORM_GUIDES.website.configFields.map((f) => f.key)).toEqual(['site_url']);
    expect(JSON.stringify(SOCIAL_PLATFORM_GUIDES).toLowerCase()).not.toContain('umami');
  });
});
