import { describe, expect, it } from 'vitest';
import { engagementDenominator, postEngagementRate } from '../lib/engagementRate';

describe('engagement rate', () => {
  it('trusts reach only when it can hold the interactions', () => {
    expect(engagementDenominator(100, 1000, 5000)).toBe(1000);
    expect(engagementDenominator(117, 40, 10165)).toBe(10165); // reach 40 < 117 interactions: use views
    expect(engagementDenominator(500, 40, 300)).toBe(0); // nothing credible
    expect(engagementDenominator(10, 0, 0)).toBe(0);
  });

  it('recomputes the rate and falls back to the stored one only when no denominator is credible', () => {
    expect(postEngagementRate({ platform: 'instagram', reach: 40, views: 10165, likes: 100, comments: 10, shares: 0, saves: 7, engagement_rate: 9999.99 })).toBeCloseTo(1.15, 2);
    expect(postEngagementRate({ platform: 'instagram', reach: 0, views: 0, likes: 5, engagement_rate: 0.8 })).toBe(0.8);
    expect(postEngagementRate({ platform: 'instagram', reach: 1, views: 1, likes: 33, saves: 4, engagement_rate: 3700 })).toBe(0);
    expect(postEngagementRate({ platform: 'website', reach: 10, views: 10, likes: 0, engagement_rate: 42 })).toBe(42);
  });
});
