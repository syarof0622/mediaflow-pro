/**
 * Denominator of an engagement rate. Reach is only trusted when it can hold the interactions of the people it reached
 * (Meta returns a tiny reach for some older posts: 6 accounts "reached" with 96 likes would give 1600%).
 * Otherwise views are used; 0 means nothing credible is left, so the post is left out of the averages.
 * Mirrors mfp_social_er_denominator() in api/_social-sync-engine.php.
 */
export function engagementDenominator(interactions: number, reach: number, views: number): number {
  if (reach > 0 && reach >= interactions) return reach;
  if (views > 0 && views >= interactions) return views;
  return 0;
}

type RateInput = {
  platform?: string;
  views?: number | null;
  reach?: number | null;
  likes?: number | null;
  comments?: number | null;
  shares?: number | null;
  saves?: number | null;
  engagement_rate?: number | string | null;
};

/** Engagement rate of one post in %: recomputed on a credible denominator, the stored value only when none exists. */
export function postEngagementRate(m: RateInput): number {
  const stored = Number(m.engagement_rate || 0);
  if (m.platform === 'website') return stored;
  const inter = Math.max(0, Number(m.likes || 0)) + Math.max(0, Number(m.comments || 0)) + Math.max(0, Number(m.shares || 0)) + Math.max(0, Number(m.saves || 0));
  const base = engagementDenominator(inter, Math.max(0, Number(m.reach || 0)), Math.max(0, Number(m.views || 0)));
  // No credible denominator: a stored rate above 100% came from an unusable reach, so it is not shown.
  return base > 0 ? (inter / base) * 100 : stored > 100 ? 0 : stored;
}
