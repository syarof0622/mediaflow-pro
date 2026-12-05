import type React from 'react';
import { Globe, Instagram, Video, Youtube } from 'lucide-react';
import type { SocialPlatform } from '../../types/socialMonitoring';

export type MonitoringTab = 'overview' | 'attribution' | 'mentions' | 'connections';
export type PlatformFilter = 'all' | 'instagram' | 'tiktok' | 'youtube' | 'website';
export type DateRangeFilter = '7d' | '30d' | '90d' | 'all';

export const PLATFORM_META: Record<
  SocialPlatform,
  {
    label: string;
    short: string;
    badgeBg: string;
    badgeFg: string;
    color: string;
    icon: React.ComponentType<{ size?: number; className?: string }>;
  }
> = {
  instagram: {
    label: 'Instagram',
    short: 'IG',
    badgeBg: 'bg-[#FCE7F3] dark:bg-pink-950/40',
    badgeFg: 'text-[#BE185D] dark:text-pink-300',
    color: '#EC4899',
    icon: Instagram,
  },
  tiktok: {
    label: 'TikTok',
    short: 'TikTok',
    badgeBg: 'bg-[#EEF2FF] dark:bg-indigo-950/40',
    badgeFg: 'text-[#4338CA] dark:text-indigo-300',
    color: '#7C6AF2',
    icon: Video,
  },
  youtube: {
    label: 'YouTube',
    short: 'YouTube',
    badgeBg: 'bg-[#FEE2E2] dark:bg-rose-950/40',
    badgeFg: 'text-[#DC2626] dark:text-rose-300',
    color: '#EF4444',
    icon: Youtube,
  },
  website: {
    label: 'Website Tracker',
    short: 'Web',
    badgeBg: 'bg-[#FFEDD5] dark:bg-amber-950/40',
    badgeFg: 'text-[#EA580C] dark:text-amber-300',
    color: '#F59E0B',
    icon: Globe,
  },
  facebook: {
    label: 'Facebook',
    short: 'FB',
    badgeBg: 'bg-[#DBEAFE] dark:bg-blue-950/40',
    badgeFg: 'text-[#1D4ED8] dark:text-blue-300',
    color: '#3B82F6',
    icon: Globe,
  },
};

export const FORMAT_COLORS = ['#7C6AF2', '#EC4899', '#F59E0B', '#94A3B8', '#10B981'];

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toLocaleString();
}

export function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const base =
      typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://media.jtrends.web.id';
    const parsed = new URL(raw, base);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return null;
  }
  return null;
}

const rtf =
  typeof Intl !== 'undefined' && typeof Intl.RelativeTimeFormat === 'function'
    ? new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
    : null;

export function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Belum sync';
  const ts = new Date(iso).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.round((ts - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return rtf ? rtf.format(diffSec, 'second') : `${abs}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (Math.abs(diffMin) < 60) return rtf ? rtf.format(diffMin, 'minute') : `${Math.abs(diffMin)}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (Math.abs(diffHr) < 24) return rtf ? rtf.format(diffHr, 'hour') : `${Math.abs(diffHr)}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (Math.abs(diffDay) < 30) return rtf ? rtf.format(diffDay, 'day') : `${Math.abs(diffDay)}d ago`;
  const diffMonth = Math.round(diffDay / 30);
  if (Math.abs(diffMonth) < 12) return rtf ? rtf.format(diffMonth, 'month') : `${Math.abs(diffMonth)}mo ago`;
  const diffYear = Math.round(diffMonth / 12);
  return rtf ? rtf.format(diffYear, 'year') : `${Math.abs(diffYear)}y ago`;
}
