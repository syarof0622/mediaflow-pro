import { engagementDenominator } from '../lib/engagementRate';
import { matchesSearchTerms, parseSearchTerms } from '../lib/mentionSearch';
import { analyzeSentiment, summarizeSentiment, type SentimentLabel } from '../lib/sentimentAnalysis';
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Radio,
  RefreshCw,
  Plus,
  Upload,
  Eye,
  Heart,
  Users,
  TrendingUp,
  MessageSquare,
  Database,
  Copy,
  Calendar,
} from 'lucide-react';
import { useAuthStore } from '../store/authStore';
import { useDemoStore } from '../store/demoStore';
import { useAppStore } from '../store/appStore';
import { isSupabaseConfigured } from '../lib/supabase';
import { PageHeader } from '../components/layout/PageShell';
import { SocialMonitoringSkeleton } from '../components/layout/LoadingSkeleton';
import { CustomSelect } from '../components/ui/CustomSelect';
import { PageSizeOption, slicePaginated } from '../components/ui/PaginationBar';
import { socialMonitoringService } from '../services/socialMonitoringService';
import { campaignService } from '../services/campaignService';
import { goalService } from '../services/goalService';
import { workspaceService } from '../services/workspaceService';
import { MentionTaskDialog, type CreatedMentionTask, type MentionTaskForm, type MentionTaskMember } from '../components/social/MentionTaskDialog';
import { useNavigate } from 'react-router-dom';
import { taskService } from '../services/taskService';
import { KpiSparkCard, PlatformBarChart, SparkBarItem } from '../components/social/SocialMonitoringCharts';
import { PostMetricsTable } from '../components/social/PostMetricsTable';
import {
  DateRangeFilter,
  formatCompactNumber,
  formatRelativeTime,
  MonitoringTab,
  PLATFORM_META,
  PlatformFilter,
} from '../components/social/socialMeta';
import type {
  SocialConnection,
  SocialMention,
  SocialMonitoringOverview,
  SocialPlatform,
  SocialPostMetric,
} from '../types/socialMonitoring';
import type { Project, PublicationGoal } from '../types';
import { showToast } from '../lib/toast';

const SocialConnectorModal = React.lazy(() =>
  import('../components/social/SocialConnectorModal').then((m) => ({ default: m.SocialConnectorModal })),
);
const SocialCsvImportModal = React.lazy(() =>
  import('../components/social/SocialCsvImportModal').then((m) => ({ default: m.SocialCsvImportModal })),
);
const SocialAttributionTab = React.lazy(() =>
  import('../components/social/SocialAttributionTab').then((m) => ({ default: m.SocialAttributionTab })),
);
const SocialMentionsTab = React.lazy(() =>
  import('../components/social/SocialMentionsTab').then((m) => ({ default: m.SocialMentionsTab })),
);
const SocialConnectionsTab = React.lazy(() =>
  import('../components/social/SocialConnectionsTab').then((m) => ({ default: m.SocialConnectionsTab })),
);

/** Days of history a period option needs from the server (0 = everything). */
function rangeToDays(range: DateRangeFilter): number {
  return range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 90 : 0;
}
/** Whether data loaded for `loadedDays` already contains everything `wantedDays` needs. */
function periodCovered(loadedDays: number | undefined, wantedDays: number): boolean {
  const loaded = loadedDays ?? 0;
  return loaded === 0 || (wantedDays !== 0 && loaded >= wantedDays);
}

const EMPTY_OVERVIEW: SocialMonitoringOverview = {
  db_ready: true,
  can_edit: true,
  connections: [],
  metrics: [],
  mentions: [],
  logs: [],
};

export function SocialMonitoringPage() {
  const { workspace: authWorkspace, profile } = useAuthStore();
  const { currentWorkspace: mockWorkspace } = useDemoStore();
  const { setSelectedTask } = useAppStore();
  const activeWorkspace = isSupabaseConfigured ? authWorkspace : mockWorkspace;

  const [activeTab, setActiveTab] = useState<MonitoringTab>('overview');
  const [platformFilter, setPlatformFilter] = useState<PlatformFilter>('all');
  // First view is the last 30 days, not all time.
  const [dateRange, setDateRange] = useState<DateRangeFilter>('30d');
  const [formatFilter, setFormatFilter] = useState<string>('all');
  const [sentimentFilter, setSentimentFilter] = useState<string>('all');
  const [mentionQuery, setMentionQuery] = useState('');
  const [postSearch, setPostSearch] = useState<string>('');
  const [matrixFilter, setMatrixFilter] = useState<'all' | 'stars' | 'awareness' | 'gems' | 'optimize'>('all');
  const [postPage, setPostPage] = useState<number>(1);
  const [postPageSize, setPostPageSize] = useState<PageSizeOption>(10);
  const [mentionsPage, setMentionsPage] = useState<number>(1);
  const [mentionsPageSize, setMentionsPageSize] = useState<PageSizeOption>(10);
  const [logsPage, setLogsPage] = useState<number>(1);
  const [logsPageSize, setLogsPageSize] = useState<PageSizeOption>(8);

  const neededDays = rangeToDays(dateRange);
  const neededDaysRef = useRef(neededDays);
  neededDaysRef.current = neededDays;

  const initialCached = activeWorkspace?.id
    ? socialMonitoringService.getCachedOverview(activeWorkspace.id, neededDays)
    : null;

  const [overview, setOverview] = useState<SocialMonitoringOverview>(initialCached || EMPTY_OVERVIEW);
  const [campaigns, setCampaigns] = useState<Project[]>([]);
  const navigate = useNavigate();
  const [taskDialog, setTaskDialog] = useState<{ mention: SocialMention; created: CreatedMentionTask | null } | null>(null);
  const [taskMembers, setTaskMembers] = useState<MentionTaskMember[]>([]);
  const [goals, setGoals] = useState<PublicationGoal[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(!initialCached);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isRangeLoading, setIsRangeLoading] = useState(false);
  const [creatingTaskId, setCreatingTaskId] = useState<string | null>(null);

  const [connectorModal, setConnectorModal] = useState<{
    open: boolean;
    platform: 'youtube' | 'instagram' | 'tiktok' | 'website';
  }>({ open: false, platform: 'youtube' });
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [csvDefaultPlatform, setCsvDefaultPlatform] = useState<SocialPlatform>('tiktok');

  const loadAll = useCallback(
    async (force = false) => {
      const wsId = activeWorkspace?.id;
      if (!wsId) {
        setIsLoading(false);
        return;
      }

      const periodDays = neededDaysRef.current;
      const cached = !force ? socialMonitoringService.getCachedOverview(wsId, periodDays) : null;
      if (cached) {
        setOverview(cached);
        setIsLoading(false);
      } else {
        setIsLoading(true);
      }

      // Launch secondary metadata fetches independently so they never delay main dashboard hydration
      campaignService.listCampaigns(wsId).then(setCampaigns).catch(() => {});
      goalService.listGoals(wsId).then(setGoals).catch(() => {});

      try {
        const ov = await socialMonitoringService.getOverview(wsId, { force, periodDays });
        setOverview(ov);
      } catch (err: any) {
        console.error('Social monitoring load failed:', err);
        showToast.error(err?.message || 'Gagal memuat data social media monitoring');
      } finally {
        setIsLoading(false);
      }
    },
    [activeWorkspace?.id],
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  // The server only sends the period on screen. Choosing a longer period fetches the missing history once
  // (a shorter one is served from what is already loaded).
  const loadedPeriodDays = overview.period_days;
  useEffect(() => {
    const wsId = activeWorkspace?.id;
    if (!wsId || isLoading || periodCovered(loadedPeriodDays, neededDays)) return;
    let cancelled = false;
    setIsRangeLoading(true);
    socialMonitoringService
      .getOverview(wsId, { periodDays: neededDays })
      .then((ov) => {
        if (!cancelled) setOverview(ov);
      })
      .catch((err: any) => {
        if (!cancelled) showToast.error(err?.message || 'Gagal memuat data periode ini');
      })
      .finally(() => {
        if (!cancelled) setIsRangeLoading(false);
      });
    return () => {
      cancelled = true;
      setIsRangeLoading(false);
    };
  }, [activeWorkspace?.id, neededDays, loadedPeriodDays, isLoading]);

  const hasWebsiteTracker = useMemo(
    () =>
      overview.connections.some(
        (c) => c.platform === 'website' && Boolean(c.config?.site_url) && c.status !== 'disconnected',
      ),
    [overview.connections],
  );

  // Zero-egress 30s live status poll: reads server NVMe cache only (0 Supabase table queries)
  useEffect(() => {
    const wsId = activeWorkspace?.id;
    if (!wsId || !hasWebsiteTracker) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      socialMonitoringService
        .getLiveWebsiteStatus(wsId)
        .then((live) => {
          if (!live?.web_stats) return;
          setOverview((prev) => {
            const web = prev.connections.find((c) => c.platform === 'website');
            const probe = live.probe ?? web?.config?.probe;
            const same =
              !web ||
              (JSON.stringify(web.web_stats ?? null) === JSON.stringify(live.web_stats) &&
                JSON.stringify(web.config?.probe ?? null) === JSON.stringify(probe ?? null));
            if (same) return prev; // nothing changed: no re-render of the whole page
            return {
            ...prev,
            connections: prev.connections.map((conn) => {
              if (conn.platform !== 'website') return conn;
              const nextProbe = live.probe ?? conn.config?.probe;
              return {
                ...conn,
                status: nextProbe ? (nextProbe.online ? 'connected' : 'error') : conn.status,
                followers_count: Math.max(conn.followers_count || 0, live.web_stats.unique_visitors || 0),
                last_synced_at: nextProbe?.checked_at || conn.last_synced_at,
                web_stats: live.web_stats,
                config: {
                  ...conn.config,
                  ...(nextProbe ? { probe: nextProbe } : {}),
                },
              };
            }),
            };
          });
        })
        .catch(() => {});
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [activeWorkspace?.id, hasWebsiteTracker]);

  const campaignMap = useMemo(() => {
    const map = new Map<string, Project>();
    campaigns.forEach((c) => map.set(c.id, c));
    return map;
  }, [campaigns]);

  const filteredMetrics = useMemo(() => {
    const cutoff =
      dateRange === '7d'
        ? Date.now() - 7 * 86400 * 1000
        : dateRange === '30d'
          ? Date.now() - 30 * 86400 * 1000
          : dateRange === '90d'
            ? Date.now() - 90 * 86400 * 1000
            : 0;

    return overview.metrics.filter((m) => {
      if (platformFilter !== 'all' && m.platform !== platformFilter) return false;
      if (formatFilter !== 'all' && m.format.toLowerCase() !== formatFilter.toLowerCase()) return false;
      if (cutoff > 0 && m.published_at) {
        const ts = new Date(m.published_at).getTime();
        if (Number.isFinite(ts) && ts < cutoff) return false;
      }
      return true;
    });
  }, [overview.metrics, platformFilter, formatFilter, dateRange]);

  const stats = useMemo(() => {
    let totalReach = 0;
    let totalViews = 0;
    let totalInteractions = 0;
    let totalLikes = 0;
    let totalComments = 0;
    let totalSharesSaves = 0;
    let totalClicks = 0;
    // Website pages only have visits (no likes/comments), so they stay out of every engagement-rate figure.
    let unweightedErSum = 0;
    let erPostCount = 0;
    let erReach = 0;
    let erInteractions = 0;
    const erValues: number[] = [];

    type PlatformAgg = {
      reach: number;
      views: number;
      engagements: number;
      likes: number;
      comments: number;
      sharesSaves: number;
      clicks: number;
      count: number;
      erSum: number;
      erInter: number;
      erBase: number;
    };
    const byPlatform = new Map<SocialPlatform, PlatformAgg>();
    const formatTotals = new Map<string, number>();

    const postCount = filteredMetrics.length;
    const postReaches = new Array<number>(postCount);
    const postInteractions = new Array<number>(postCount);
    const postErs = new Array<number>(postCount);
    const postTimestamps = new Array<number>(postCount);

    for (let i = 0; i < postCount; i++) {
      const m = filteredMetrics[i];
      const reachVal = Math.max(0, Number(m.reach || m.views || 0));
      const viewVal = Math.max(0, Number(m.views || 0));
      const likesVal = Math.max(0, Number(m.likes || 0));
      const commentsVal = Math.max(0, Number(m.comments || 0));
      const ssVal = Math.max(0, Number(m.shares || 0)) + Math.max(0, Number(m.saves || 0));
      const clicksVal = Math.max(0, Number(m.clicks || 0));
      const interVal = likesVal + commentsVal + ssVal;
      // Credible denominator only (see engagementDenominator); posts without one keep the stored rate but stay out of the averages.
      const erBase = m.platform === 'website' ? 0 : engagementDenominator(interVal, Number(m.reach || 0), viewVal);
      const postEr = erBase > 0 ? (interVal / erBase) * 100 : reachVal > 0 && m.platform === 'website' ? (interVal / reachVal) * 100 : Number(m.engagement_rate || 0);

      postReaches[i] = reachVal;
      postInteractions[i] = interVal;
      postErs[i] = postEr;
      postTimestamps[i] = m.published_at ? new Date(m.published_at).getTime() || 0 : 0;

      totalReach += reachVal;
      totalViews += viewVal;
      totalInteractions += interVal;
      totalLikes += likesVal;
      totalComments += commentsVal;
      totalSharesSaves += ssVal;
      totalClicks += clicksVal;
      if (m.platform !== 'website' && erBase > 0) {
        unweightedErSum += postEr;
        erPostCount += 1;
        erReach += erBase;
        erInteractions += interVal;
        erValues.push(postEr);
      }

      const curr = byPlatform.get(m.platform) || {
        reach: 0,
        views: 0,
        engagements: 0,
        likes: 0,
        comments: 0,
        sharesSaves: 0,
        clicks: 0,
        count: 0,
        erSum: 0,
        erInter: 0,
        erBase: 0,
      };
      curr.reach += reachVal;
      curr.views += viewVal;
      curr.engagements += interVal;
      curr.likes += likesVal;
      curr.comments += commentsVal;
      curr.sharesSaves += ssVal;
      curr.clicks += clicksVal;
      curr.count += 1;
      curr.erSum += postEr;
      if (erBase > 0) {
        curr.erInter += interVal;
        curr.erBase += erBase;
      }
      byPlatform.set(m.platform, curr);

      const fmt = m.format || 'Post';
      formatTotals.set(fmt, (formatTotals.get(fmt) || 0) + reachVal);
    }

    const scopedConnections =
      platformFilter === 'all'
        ? overview.connections
        : overview.connections.filter((c) => c.platform === platformFilter);

    const unweightedAvgEr = erPostCount > 0 ? unweightedErSum / erPostCount : 0;
    const weightedEr = erReach > 0 ? (erInteractions / erReach) * 100 : unweightedAvgEr;
    const totalFollowers = scopedConnections.reduce((sum, c) => sum + (c.followers_count || 0), 0);
    const avgReachPerPost = postCount > 0 ? Math.round(totalReach / postCount) : 0;

    const medianOf = (arr: number[]): number => {
      if (arr.length === 0) return 0;
      const sorted = [...arr].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    };
    const reachThreshold = medianOf(postReaches);
    const erThreshold = Math.max(medianOf(erValues), 0.1);

    const quadrants = {
      stars: { key: 'stars' as const, label: 'Stars (High Reach • High ER)', desc: 'Konten viral dengan interaksi kuat', count: 0, reach: 0, topTitle: '' },
      awareness: { key: 'awareness' as const, label: 'Awareness Drivers', desc: 'Reach tinggi, tingkatkan CTA komentar', count: 0, reach: 0, topTitle: '' },
      gems: { key: 'gems' as const, label: 'Hidden Gems (Low Reach • High ER)', desc: 'Interaksi kuat — layak di-boost/repurpose', count: 0, reach: 0, topTitle: '' },
      optimize: { key: 'optimize' as const, label: 'Needs Optimization', desc: 'Evaluasi hook, judul & thumbnail', count: 0, reach: 0, topTitle: '' },
    };

    const quadrantByPostId = new Map<string, 'stars' | 'awareness' | 'gems' | 'optimize'>();
    for (let i = 0; i < postCount; i++) {
      const m = filteredMetrics[i];
      const r = postReaches[i];
      const inter = postInteractions[i];
      const er = postErs[i];
      const highReach = r >= reachThreshold && r > 0;
      const highEr = er >= erThreshold && inter > 0;
      const bucket = highReach && highEr ? 'stars' : highReach ? 'awareness' : highEr ? 'gems' : 'optimize';
      quadrantByPostId.set(m.id, bucket);
      const qObj = quadrants[bucket];
      qObj.count += 1;
      qObj.reach += r;
      if (!qObj.topTitle) qObj.topTitle = m.title;
    }

    let topPlatform: SocialPlatform | null = null;
    let topPlatformEr = 0;
    byPlatform.forEach((v, k) => {
      if (k === 'website' || (v.reach <= 0 && v.engagements <= 0)) return;
      const wEr = v.erBase > 0 ? (v.erInter / v.erBase) * 100 : v.count > 0 ? v.erSum / v.count : 0;
      if (topPlatform === null || wEr >= topPlatformEr) {
        topPlatformEr = wEr;
        topPlatform = k;
      }
    });

    const matrixPlatforms: SocialPlatform[] =
      platformFilter === 'all'
        ? ['youtube', 'instagram', 'tiktok', 'facebook', 'website']
        : [platformFilter];

    const channelMatrix = matrixPlatforms
      .map((plat) => {
        const entry = byPlatform.get(plat) || {
          reach: 0,
          views: 0,
          engagements: 0,
          likes: 0,
          comments: 0,
          sharesSaves: 0,
          clicks: 0,
          count: 0,
          erSum: 0,
          erInter: 0,
          erBase: 0,
        };
        const conn = scopedConnections.find((c) => c.platform === plat);
        // Without reach (insights unavailable) fall back to the average per-post ER instead of a misleading 0%.
        const wEr = entry.erBase > 0 ? (entry.erInter / entry.erBase) * 100 : entry.count > 0 ? entry.erSum / entry.count : 0;
        const sharePct = totalReach > 0 ? (entry.reach / totalReach) * 100 : 0;
        const avgViews = entry.count > 0 ? Math.round(entry.reach / entry.count) : 0;
        return {
          platform: plat,
          label: PLATFORM_META[plat].label,
          connected: Boolean(conn && conn.status !== 'disconnected'),
          followers: conn?.followers_count || 0,
          ...entry,
          weightedEr: wEr,
          sharePct,
          avgViews,
        };
      })
      .filter((row) => row.count > 0 || row.connected);

    const chartPlatforms: SocialPlatform[] =
      platformFilter === 'all'
        ? ['instagram', 'tiktok', 'youtube', 'facebook', 'website']
        : [platformFilter];

    const chartData = chartPlatforms.map((plat) => {
      const entry = byPlatform.get(plat) || { reach: 0, engagements: 0 };
      return {
        name: PLATFORM_META[plat].label,
        platform: plat,
        Reach: entry.reach,
        Engagements: entry.engagements,
      };
    });

    // Sort index array once chronologically using precomputed timestamps
    const indices = Array.from({ length: postCount }, (_, i) => i).sort(
      (a, b) => postTimestamps[a] - postTimestamps[b],
    );
    const fmtShortDate = (iso?: string | null) => {
      if (!iso) return 'Post';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return 'Post';
      return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
    };

    const buildTimelineSparks = (mode: 'reach' | 'er'): SparkBarItem[] => {
      if (postCount === 0) {
        return Array.from({ length: 12 }, (_, idx) => ({
          pct: 16,
          title: `Slot #${idx + 1}`,
          valueText: 'Belum ada data',
        }));
      }

      const bucketCount = Math.min(12, postCount);
      const groups: number[][] = Array.from({ length: bucketCount }, () => []);
      indices.forEach((origIdx, pos) => {
        const bIdx = Math.min(bucketCount - 1, Math.floor((pos / postCount) * bucketCount));
        groups[bIdx].push(origIdx);
      });

      const rawVals = groups.map((g) => {
        let rSum = 0;
        let iSum = 0;
        let erR = 0;
        for (const idx of g) {
          rSum += postReaches[idx];
          iSum += postInteractions[idx];
          if (filteredMetrics[idx].platform !== 'website') erR += postReaches[idx];
        }
        const erVal = erR > 0 ? (iSum / erR) * 100 : 0;
        const first = filteredMetrics[g[0]];
        const last = filteredMetrics[g[g.length - 1]];
        const label =
          g.length === 1
            ? `${fmtShortDate(first.published_at)} • ${first.title.slice(0, 26)}${first.title.length > 26 ? '…' : ''}`
            : `${fmtShortDate(first.published_at)}–${fmtShortDate(last.published_at)} (${g.length} konten)`;
        return {
          metric: mode === 'reach' ? rSum : erVal,
          title: label,
          valueText:
            mode === 'reach'
              ? `${formatCompactNumber(rSum)} reach`
              : `${erVal.toFixed(2)}% ER (${formatCompactNumber(iSum)})`,
          searchHint: g.length === 1 ? first.title : undefined,
        };
      });

      const maxMetric = Math.max(...rawVals.map((v) => v.metric), 0.0001);
      return rawVals.map((v) => ({
        pct: v.metric <= 0 ? 16 : Math.max(22, Math.round(Math.sqrt(v.metric / maxMetric) * 100)),
        title: v.title,
        valueText: v.valueText,
        searchHint: v.searchHint,
      }));
    };

    const reachBars = buildTimelineSparks('reach');
    const erBars = buildTimelineSparks('er');

    const followerPlatformOrder: SocialPlatform[] =
      platformFilter === 'all' ? ['youtube', 'instagram', 'tiktok', 'website'] : [platformFilter];

    const followerSources = followerPlatformOrder.map((p) => {
      const conn = scopedConnections.find((c) => c.platform === p);
      return { platform: p, label: PLATFORM_META[p].label, count: conn?.followers_count || 0 };
    });
    const maxFollowerBar = Math.max(...followerSources.map((s) => s.count), 1);
    const followerBars: SparkBarItem[] = followerSources.map((s) => {
      const share = totalFollowers > 0 ? ((s.count / totalFollowers) * 100).toFixed(0) : '0';
      const filterPlatform: PlatformFilter | undefined =
        s.platform === 'youtube' || s.platform === 'instagram' || s.platform === 'tiktok' ? s.platform : undefined;
      return {
        pct: s.count <= 0 ? 18 : Math.max(26, Math.round(Math.sqrt(s.count / maxFollowerBar) * 100)),
        title: s.label,
        valueText: `${formatCompactNumber(s.count)} (${share}%)`,
        platform: filterPlatform,
      };
    });

    const topChannelIndices = Array.from({ length: postCount }, (_, i) => i)
      .filter((i) => !topPlatform || filteredMetrics[i].platform === topPlatform)
      .sort((a, b) => {
        return postErs[b] - postErs[a] || postReaches[b] - postReaches[a];
      })
      .slice(0, 12)
      .reverse();

    const maxTopEr = Math.max(
      ...topChannelIndices.map((i) => postErs[i]),
      0.01,
    );
    const topChannelBars: SparkBarItem[] =
      topChannelIndices.length === 0
        ? Array.from({ length: 6 }, (_, i) => ({
            pct: 16,
            title: `Top #${i + 1}`,
            valueText: 'Belum ada data',
          }))
        : topChannelIndices.map((i) => {
            const m = filteredMetrics[i];
            const erVal = postErs[i];
            return {
              pct: erVal <= 0 ? 18 : Math.max(24, Math.round(Math.sqrt(erVal / maxTopEr) * 100)),
              title: m.title.slice(0, 28) + (m.title.length > 28 ? '…' : ''),
              valueText: `${erVal.toFixed(2)}% ER • ${formatCompactNumber(postReaches[i])}`,
              searchHint: m.title,
            };
          });

    const formatPie = Array.from(formatTotals.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);

    // A reach goal is measured in reach; any other goal (e.g. "Content Output") is measured in published posts,
    // never by comparing reach against a post-count target.
    const reachGoal = goals.find((g) => g.goal_type === 'Engagement Target') || null;
    const engagementGoal = reachGoal || goals[0] || null;
    const goalIsReach = !engagementGoal || Boolean(reachGoal);
    const goalTarget = engagementGoal?.target_value || (goalIsReach ? 500000 : 1);
    const goalCurrent = goalIsReach ? totalReach : postCount;
    const goalUnit = goalIsReach ? 'target reach' : (engagementGoal?.unit || 'konten terpublikasi');
    const goalProgressPct = Math.min(100, Math.round((goalCurrent / Math.max(goalTarget, 1)) * 100));

    return {
      totalReach,
      totalViews,
      totalInteractions,
      totalLikes,
      totalComments,
      totalSharesSaves,
      totalClicks,
      avgEr: weightedEr,
      unweightedAvgEr,
      avgReachPerPost,
      totalFollowers,
      scopedConnectionsCount: scopedConnections.length,
      scopedActiveCount: scopedConnections.filter((c) => c.status === 'connected').length,
      topPlatform,
      topPlatformEr,
      channelMatrix,
      quadrants: [quadrants.stars, quadrants.awareness, quadrants.gems, quadrants.optimize],
      quadrantByPostId,
      reachThreshold,
      erThreshold,
      postCount,
      reachMissing: totalReach === 0 && totalInteractions > 0,
      reachBars,
      erBars,
      followerBars,
      topChannelBars,
      chartData,
      formatPie,
      engagementGoal,
      goalTarget,
      goalCurrent,
      goalUnit,
      goalProgressPct,
    };
  }, [filteredMetrics, overview.connections, goals, platformFilter]);

  // Comments follow the same period selector as the posts (by the date of the comment).
  const mentionsOfPlatform = useMemo(
    () => overview.mentions.filter((m) => platformFilter === 'all' || m.platform === platformFilter),
    [overview.mentions, platformFilter],
  );
  const platformMentions = useMemo(() => {
    const days = dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : dateRange === '90d' ? 90 : 0;
    if (!days) return mentionsOfPlatform;
    const cutoff = Date.now() - days * 86400 * 1000;
    return mentionsOfPlatform.filter((m) => {
      const ts = new Date(m.commented_at).getTime();
      return !Number.isFinite(ts) || ts >= cutoff;
    });
  }, [mentionsOfPlatform, dateRange]);
  // Older comments may be left on the server (see period_days): the stored total comes from its counters.
  const storedMentionsCount = (() => {
    const t = overview.totals;
    if (!t) return mentionsOfPlatform.length;
    const n = platformFilter === 'all' ? t.mentions : (t.mentions_by_platform?.[platformFilter] ?? 0);
    return Math.max(n, mentionsOfPlatform.length);
  })();
  const mentionRangeLabel =
    dateRange === '7d' ? '7 hari terakhir' : dateRange === '30d' ? '30 hari terakhir' : dateRange === '90d' ? '90 hari terakhir' : 'semua waktu';
  const mentionTerms = useMemo(() => parseSearchTerms(mentionQuery), [mentionQuery]);
  // Keyword search narrows the data first, so the sentiment diagram and the filter counts describe the search result.
  const searchedMentions = useMemo(
    () => (mentionTerms.length === 0 ? platformMentions : platformMentions.filter((m) => matchesSearchTerms(m, mentionTerms))),
    [platformMentions, mentionTerms],
  );
  // Reading every comment for sentiment is the heaviest step on this page: do it only while the comments tab is open.
  const mentionsTabOpen = activeTab === 'mentions';
  const mentionLabels = useMemo(() => {
    const map = new Map<string, SentimentLabel>();
    if (mentionsTabOpen) searchedMentions.forEach((m) => map.set(m.id, analyzeSentiment(m.comment_text).label));
    return map;
  }, [searchedMentions, mentionsTabOpen]);
  const sentimentSummary = useMemo(
    () => summarizeSentiment(mentionsTabOpen ? searchedMentions : []),
    [searchedMentions, mentionsTabOpen],
  );
  const filteredMentions = useMemo(
    () => searchedMentions.filter((m) => sentimentFilter === 'all' || mentionLabels.get(m.id) === sentimentFilter),
    [searchedMentions, mentionLabels, sentimentFilter],
  );

  const uniqueFormats = useMemo(() => {
    const set = new Set<string>();
    overview.metrics.forEach((m) => set.add(m.format || 'Post'));
    return Array.from(set);
  }, [overview.metrics]);

  const attributionMetrics = useMemo(() => {
    const q = postSearch.trim().toLowerCase();
    return filteredMetrics.filter((m) => {
      if (matrixFilter !== 'all' && stats.quadrantByPostId.get(m.id) !== matrixFilter) {
        return false;
      }
      if (!q) return true;
      const campName = m.campaign_id ? campaignMap.get(m.campaign_id)?.name || '' : '';
      return (
        m.title.toLowerCase().includes(q) ||
        campName.toLowerCase().includes(q) ||
        (m.format || '').toLowerCase().includes(q)
      );
    });
  }, [filteredMetrics, postSearch, campaignMap, matrixFilter, stats.quadrantByPostId]);

  const displayedAttributionMetrics = useMemo(
    () => slicePaginated(attributionMetrics, postPage, postPageSize),
    [attributionMetrics, postPage, postPageSize],
  );

  // Content Attribution table: only the page the user opened is fetched (search, format, platform and date
  // filters run in the database). Nothing is requested while another tab is open, with the quadrant filter
  // (computed in the browser) or with "Semua" (served from the data the overview already has).
  const [serverPosts, setServerPosts] = useState<{ rows: SocialPostMetric[]; total: number } | null>(null);
  const [isPostsLoading, setIsPostsLoading] = useState(false);
  const postsRequestId = useRef(0);
  // Campaigns whose name matches the search; a string so the page is not fetched again when the list reloads unchanged.
  const campaignIdsKey = useMemo(() => {
    const q = postSearch.trim().toLowerCase();
    return q
      ? campaigns.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 25).map((c) => c.id).join(',')
      : '';
  }, [postSearch, campaigns]);
  const useServerPaging =
    Boolean(activeWorkspace?.id) && activeTab === 'attribution' && matrixFilter === 'all' && postPageSize !== 'all';

  const prevPostsFilterKeyRef = useRef('');

  useEffect(() => {
    const wsId = activeWorkspace?.id;
    if (!wsId || !useServerPaging) {
      postsRequestId.current += 1; // drop any answer still on its way
      setServerPosts(null);
      setIsPostsLoading(false);
      return;
    }
    const filterKey = `${wsId}|${platformFilter}|${formatFilter}|${dateRange}|${postSearch}|${campaignIdsKey}`;
    if (prevPostsFilterKeyRef.current !== filterKey) {
      prevPostsFilterKeyRef.current = filterKey;
      if (postPage !== 1) {
        setPostPage(1);
        return; // Avoid firing a stale-page request right before page resets to 1
      }
    }
    const requestId = ++postsRequestId.current;
    const days = dateRange === '7d' ? 7 : dateRange === '30d' ? 30 : dateRange === '90d' ? 90 : 0;
    const q = postSearch.trim();
    const campaignIds = campaignIdsKey ? campaignIdsKey.split(',') : [];
    const timer = window.setTimeout(
      () => {
        setIsPostsLoading(true);
        socialMonitoringService
          .listPosts(wsId, {
            page: postPage,
            pageSize: postPageSize as number,
            platform: platformFilter,
            format: formatFilter,
            since: days ? new Date(Date.now() - days * 86400 * 1000).toISOString() : '',
            q,
            campaignIds,
          })
          .then((res) => {
            if (requestId === postsRequestId.current) setServerPosts(res);
          })
          .catch((err) => {
            console.error('Social posts page failed:', err);
            if (requestId === postsRequestId.current) setServerPosts(null);
          })
          .finally(() => {
            if (requestId === postsRequestId.current) setIsPostsLoading(false);
          });
      },
      q ? 300 : 0, // typing in the search box waits for a pause
    );
    return () => window.clearTimeout(timer);
  }, [
    activeWorkspace?.id,
    useServerPaging,
    postPage,
    postPageSize,
    platformFilter,
    formatFilter,
    dateRange,
    postSearch,
    campaignIdsKey,
    overview.metrics,
  ]);

  const pagedFromServer = useServerPaging && serverPosts !== null;
  const tableMetrics = pagedFromServer ? serverPosts.rows : displayedAttributionMetrics;
  const tableTotal = pagedFromServer ? serverPosts.total : attributionMetrics.length;

  const displayedMentions = useMemo(
    () => slicePaginated(filteredMentions, mentionsPage, mentionsPageSize),
    [filteredMentions, mentionsPage, mentionsPageSize],
  );

  const displayedLogs = useMemo(
    () => slicePaginated(overview.logs, logsPage, logsPageSize),
    [overview.logs, logsPage, logsPageSize],
  );

  const linkedPostsCount = useMemo(
    () => filteredMetrics.filter((m) => m.task_id).length,
    [filteredMetrics],
  );

  const topFiveMetrics = useMemo(() => filteredMetrics.slice(0, 5), [filteredMetrics]);

  useEffect(() => {
    setPostPage(1);
  }, [platformFilter, dateRange, formatFilter, postSearch, matrixFilter]);

  useEffect(() => {
    setMentionsPage(1);
  }, [platformFilter, sentimentFilter, mentionQuery]);

  const handleSyncAll = useCallback(
    async (platform?: 'youtube' | 'instagram' | 'tiktok' | 'website') => {
      if (!activeWorkspace?.id) return;
      setIsSyncing(true);
      try {
        const updated = await socialMonitoringService.syncPlatform(activeWorkspace.id, platform, neededDaysRef.current);
        setOverview(updated);
        showToast.success(platform ? `${PLATFORM_META[platform].label} berhasil disinkronkan.` : 'Semua channel tersinkron.');
      } catch (err: any) {
        showToast.error(err?.message || 'Gagal sinkronisasi channel');
      } finally {
        setIsSyncing(false);
      }
    },
    [activeWorkspace?.id],
  );

  // "Create task" first opens a dialog that says where the task will land (campaign, board column, PIC);
  // nothing is created until the user confirms.
  const handleCreateTaskFromMention = useCallback(
    (mention: SocialMention) => {
      if (!activeWorkspace?.id || !profile?.id) return;
      setTaskDialog({ mention, created: null });
      workspaceService
        .getWorkspaceMembers(activeWorkspace.id)
        .then((rows: any[]) => {
          const list = (rows || [])
            .map((r) => ({ id: String(r?.profiles?.id || r?.user_id || ''), name: String(r?.profiles?.full_name || r?.profiles?.email || '') }))
            .filter((m) => m.id && m.name);
          if (!list.some((m) => m.id === profile.id)) list.unshift({ id: profile.id, name: profile.full_name || profile.email || 'Saya' });
          setTaskMembers(list);
        })
        .catch(() => setTaskMembers([{ id: profile.id, name: profile.full_name || profile.email || 'Saya' }]));
    },
    [activeWorkspace?.id, profile?.id, profile?.full_name, profile?.email],
  );

  const handleSubmitMentionTask = useCallback(
    async (form: MentionTaskForm) => {
      if (!taskDialog || !activeWorkspace?.id || !profile?.id) return;
      const mention = taskDialog.mention;
      const campaign = campaigns.find((c) => c.id === form.campaignId);
      if (!campaign) {
        showToast.error('Pilih campaign untuk menyimpan task.');
        return;
      }
      setCreatingTaskId(mention.id);
      try {
        const created = await taskService.createTask({
          workspace_id: activeWorkspace.id,
          project_id: campaign.id,
          creator_id: profile.id,
          assignee_id: form.assigneeId || undefined,
          title: form.title,
          description: form.description,
          status: 'Idea',
          priority: form.priority,
          channel: PLATFORM_META[mention.platform].label,
          approval_status: 'Draft',
        });
        await socialMonitoringService.linkMentionTask(activeWorkspace.id, mention.id, created.id);
        setOverview((prev) => ({
          ...prev,
          mentions: prev.mentions.map((m) => (m.id === mention.id ? { ...m, linked_task_id: created.id } : m)),
        }));
        const assignee = taskMembers.find((m) => m.id === form.assigneeId);
        setTaskDialog({
          mention,
          created: {
            id: created.id,
            title: form.title,
            campaignId: campaign.id,
            campaignName: campaign.name,
            assigneeName: assignee ? (assignee.id === profile.id ? 'Anda' : assignee.name) : 'Belum ditentukan',
          },
        });
      } catch (err: any) {
        showToast.error(err?.message || 'Gagal membuat task dari komentar');
      } finally {
        setCreatingTaskId(null);
      }
    },
    [taskDialog, activeWorkspace?.id, profile?.id, campaigns, taskMembers],
  );

  const handleCopySqlNotice = useCallback(async () => {
    try {
      await navigator.clipboard.writeText('supabase/migrations/057_social_media_monitoring.sql');
      showToast.success('Path migrasi 057 disalin! Jalankan file tersebut di Supabase SQL Editor.');
    } catch {
      showToast.info('Jalankan supabase/migrations/057_social_media_monitoring.sql di Supabase SQL Editor.');
    }
  }, []);

  const openConnector = useCallback((platform: 'youtube' | 'instagram' | 'tiktok' | 'website') => {
    setConnectorModal({ open: true, platform });
  }, []);

  const openCsvImport = useCallback((platform: SocialPlatform = 'tiktok') => {
    setCsvDefaultPlatform(platform);
    setIsCsvModalOpen(true);
  }, []);

  const handleOpenTask = useCallback((id: string) => setSelectedTask(id), [setSelectedTask]);

  const handleSelectSparkBar = useCallback((bar: SparkBarItem) => {
    if (bar.platform) {
      setPlatformFilter(bar.platform);
    } else {
      setMatrixFilter('all');
      if (bar.searchHint) setPostSearch(bar.searchHint);
      setActiveTab('attribution');
    }
  }, []);

  const getConnFor = useCallback(
    (plat: SocialPlatform): SocialConnection | undefined =>
      overview.connections.find((c) => c.platform === plat),
    [overview.connections],
  );

  const handleModalSaved = useCallback(() => loadAll(true), [loadAll]);
  const handleClearMatrixFilter = useCallback(() => setMatrixFilter('all'), []);

  const activeChannelsCount = useMemo(
    () => stats.channelMatrix.filter((c) => c.connected).length,
    [stats.channelMatrix],
  );

  return (
    <div className="mobile-page-canvas flex-1 flex flex-col h-full bg-[#F8F9FB] sm:bg-white dark:bg-slate-950 overflow-hidden">
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-7 pt-4 sm:pt-5 pb-28 sm:pb-10 space-y-3.5">
        <PageHeader
          title="Social Media Monitoring"
          breakpoint="xl"
          actions={
            <div className="mobile-filter-strip flex flex-wrap items-center gap-2 max-sm:-mx-4 max-sm:px-4 max-sm:w-[calc(100%+2rem)]">
              {(['all', 'instagram', 'tiktok', 'youtube'] as PlatformFilter[]).map((p) => {
                const active = platformFilter === p;
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlatformFilter(p)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#18181B] dark:bg-[#7C6AF2] text-white'
                        : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:text-[#14151A]'
                    }`}
                  >
                    {p === 'all' ? 'All Channels' : PLATFORM_META[p].label}
                  </button>
                );
              })}

              <div className="relative inline-flex items-center">
                <Calendar size={13} className="text-[#666D7C] absolute left-2.5 pointer-events-none z-10" />
                <CustomSelect
                  value={dateRange}
                  onChange={(e) => setDateRange(e.target.value as DateRangeFilter)}
                  className="h-8 pl-7 pr-3 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#14151A] dark:text-white"
                >
                  <option value="7d">Last 7 days</option>
                  <option value="30d">Last 30 days</option>
                  <option value="90d">Last 90 days</option>
                  <option value="all">All time</option>
                </CustomSelect>
              </div>
              {isRangeLoading && (
                <span role="status" className="text-[11px] font-medium text-[#666D7C] dark:text-slate-400 animate-pulse">
                  Memuat periode…
                </span>
              )}
            </div>
          }
        />

        {!overview.db_ready && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-start sm:items-center gap-2 text-amber-800 dark:text-amber-200">
              <Database size={15} className="shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Mode cache server aktif. Untuk sinkronisasi permanen ke PostgreSQL, jalankan migrasi{' '}
                <code className="font-mono font-semibold">supabase/migrations/057_social_media_monitoring.sql</code> di Supabase SQL Editor.
              </span>
            </div>
            <button
              type="button"
              onClick={handleCopySqlNotice}
              className="shrink-0 h-7 px-2.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-[11px] font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-1 cursor-pointer"
            >
              <Copy size={11} /> Salin path SQL
            </button>
          </div>
        )}

        {/* Navigation Tabs & Quick Actions */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="mobile-filter-strip inline-flex flex-wrap items-center gap-1 bg-[#F4F5F7] dark:bg-slate-900 p-[3px] rounded-[10px] border border-[#EAECEF]/70 dark:border-slate-800 w-fit max-w-full">
            {(
              [
                { id: 'overview', label: 'Overview' },
                { id: 'attribution', label: 'Content Attribution' },
                { id: 'mentions', label: 'Audience & Mentions' },
                { id: 'connections', label: 'Connections & Sync' },
              ] as { id: MonitoringTab; label: string }[]
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-[30px] px-3 rounded-lg text-[12.5px] transition-all cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-800 font-semibold text-[#14151A] dark:text-white border border-[#EAECEF] dark:border-slate-700 shadow-2xs'
                      : 'font-medium text-[#666D7C] dark:text-slate-400 hover:text-[#14151A]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="page-header-actions flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-[#666D7C] dark:text-slate-400 mr-1 max-sm:hidden">
              <span
                className={`w-[7px] h-[7px] rounded-full ${
                  stats.scopedActiveCount > 0 ? 'bg-[#16A34A]' : 'bg-[#F59E0B]'
                }`}
              />
              <span>
                {stats.scopedActiveCount > 0
                  ? `${stats.scopedActiveCount} ${platformFilter === 'all' ? (stats.scopedActiveCount === 1 ? 'channel' : 'channels') : PLATFORM_META[platformFilter].label} active`
                  : platformFilter === 'all'
                    ? 'Ready to connect'
                    : `${PLATFORM_META[platformFilter].label} belum terhubung`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => openCsvImport(platformFilter === 'instagram' || platformFilter === 'tiktok' ? platformFilter : 'tiktok')}
              className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
            >
              <Upload size={12} />
              Import CSV
            </button>
            <button
              type="button"
              onClick={() => handleSyncAll()}
              disabled={isSyncing || overview.connections.length === 0}
              className="h-8 px-2.5 rounded-lg border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw size={12} className={isSyncing ? 'animate-spin' : ''} />
              Sync now
            </button>
            <button
              type="button"
              onClick={() => openConnector(platformFilter !== 'all' ? platformFilter : 'youtube')}
              className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={12} />
              {platformFilter !== 'all' ? `Connect ${PLATFORM_META[platformFilter].label}` : (<>Connect<span className="max-sm:hidden"> channel</span></>)}
            </button>
          </div>
        </div>

        {isLoading ? (
          <SocialMonitoringSkeleton activeTab={activeTab} />
        ) : activeTab === 'overview' ? (
          <div className="space-y-3.5">
            {/* 4 Isolated Memoized Bento KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
              <KpiSparkCard
                title="Reach & Views"
                icon={Eye}
                val={formatCompactNumber(stats.totalReach)}
                pill={filteredMetrics.length > 0 ? `${filteredMetrics.length} posts` : '0 posts'}
                pillCls="bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300"
                sub={`Avg ${formatCompactNumber(stats.avgReachPerPost)} / konten • ${formatCompactNumber(stats.totalViews)} views`}
                barColor="#7C6AF2"
                bars={stats.reachBars}
                onSelectBar={handleSelectSparkBar}
              />
              <KpiSparkCard
                title="Engagement Rate"
                icon={Heart}
                val={`${stats.avgEr.toFixed(2)}%`}
                pill={`${formatCompactNumber(stats.totalInteractions)} inter.`}
                pillCls="bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300"
                sub={`Weighted ER • Rata-rata/post ${stats.unweightedAvgEr.toFixed(2)}%`}
                barColor="#16A34A"
                bars={stats.erBars}
                onSelectBar={handleSelectSparkBar}
              />
              <KpiSparkCard
                title="Total Audience"
                icon={Users}
                val={formatCompactNumber(stats.totalFollowers)}
                pill={`${stats.scopedConnectionsCount} ${stats.scopedConnectionsCount === 1 ? 'channel' : 'channels'}`}
                pillCls="bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300"
                sub={
                  activeChannelsCount > 0
                    ? `${activeChannelsCount} channel terhubung aktif`
                    : platformFilter === 'all'
                      ? 'Belum ada channel terhubung'
                      : `${PLATFORM_META[platformFilter].label} belum terhubung`
                }
                barColor="#F59E0B"
                bars={stats.followerBars}
                onSelectBar={handleSelectSparkBar}
              />
              <KpiSparkCard
                title="Top Channel"
                icon={TrendingUp}
                val={stats.topPlatform ? PLATFORM_META[stats.topPlatform].label : '—'}
                pill={stats.topPlatform ? `${stats.topPlatformEr.toFixed(2)}% ER` : 'Ready'}
                pillCls="bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/50 dark:text-indigo-300"
                sub="Engagement rate tertinggi periode ini"
                barColor="#EC4899"
                bars={stats.topChannelBars}
                onSelectBar={handleSelectSparkBar}
              />
            </div>

            {/* Chart + Connected Channels Split */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              <div className="lg:col-span-8 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[18px] flex flex-col justify-between gap-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">
                      Channel Reach vs. Engagement Comparison
                    </h2>
                  </div>
                  <div className="flex items-center gap-3.5 text-[11.5px] font-medium text-[#666D7C]">
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-[3px] bg-[#7C6AF2]" /> Reach / Views
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-[3px] bg-[#F59E0B]" /> Engagements
                    </span>
                  </div>
                </div>

                <div className={`w-full relative ${stats.reachMissing ? 'min-h-[245px]' : 'h-[245px]'}`}>
                  {stats.totalReach === 0 && stats.totalInteractions > 0 ? (
                    <div className="min-h-[245px] rounded-xl bg-[#F8F9FB] dark:bg-slate-800/40 border border-dashed border-[#D5D9E2] dark:border-slate-700 flex flex-col items-center justify-center gap-2 p-6 text-center">
                      <Radio size={24} className="text-[#B45309] dark:text-amber-300" />
                      <p className="text-sm font-semibold text-[#14151A] dark:text-white">
                        Postingan sudah masuk, tetapi reach &amp; views belum dikirim
                      </p>
                      <p className="text-xs text-[#666D7C] dark:text-slate-300 max-w-md">
                        {formatCompactNumber(stats.totalInteractions)} interaksi dari {filteredMetrics.length} postingan sudah terbaca
                        ({formatCompactNumber(stats.totalLikes)} likes, {formatCompactNumber(stats.totalComments)} komentar). Reach per postingan
                        butuh izin insights pada token Anda.
                      </p>
                      {overview.connections.find((c) => c.platform === 'instagram')?.config?.insights_error && (
                        <p className="text-[11px] text-[#B45309] dark:text-amber-300 max-w-md break-words">
                          Alasan dari Meta: {String(overview.connections.find((c) => c.platform === 'instagram')?.config?.insights_error)}
                        </p>
                      )}
                      {/permission|\(#10\)|\(#200\)|insights/i.test(String(overview.connections.find((c) => c.platform === 'instagram')?.config?.insights_error || '')) && (
                        <ol className="text-[11px] text-left text-[#666D7C] dark:text-slate-300 max-w-md list-decimal pl-4 space-y-0.5">
                          <li>Business Settings → Pengguna sistem → pilih pengguna sistem → <strong>Buat token baru</strong> → pilih aplikasi, lalu <strong>centang <code>instagram_manage_insights</code></strong> (izin dipilih manual di sini) → Buat token.</li>
                          <li>Jika masih ditolak: Use cases → Instagram API → &quot;API setup with Instagram login&quot; → Add account → login sebagai akun Instagram Anda (harus sudah menjadi Instagram Tester) → Generate token (<code>IGAA…</code>, izin <code>instagram_business_manage_insights</code>, tanpa Halaman Facebook).</li>
                          <li>Tempel token baru lewat &quot;Atur koneksi&quot; lalu Simpan &amp; Sync. Daftar izin token tampil di atas sebagai &quot;izin token: …&quot;.</li>
                        </ol>
                      )}
                      <div className="flex flex-wrap justify-center gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => handleSyncAll('instagram')}
                          className="h-8 px-3 rounded-lg bg-[#18181B] dark:bg-[#7C6AF2] text-white text-xs font-semibold cursor-pointer"
                        >
                          Sync ulang
                        </button>
                        <button
                          type="button"
                          onClick={() => openConnector('instagram')}
                          className="h-8 px-3 rounded-lg border border-[#D5D9E2] dark:border-slate-600 bg-white dark:bg-slate-800 text-[#14151A] dark:text-white text-xs font-semibold cursor-pointer"
                        >
                          Atur koneksi
                        </button>
                      </div>
                    </div>
                  ) : stats.totalReach === 0 ? (
                    <div className="h-full rounded-xl bg-[#F8F9FB] dark:bg-slate-800/40 border border-dashed border-[#D5D9E2] dark:border-slate-700 flex flex-col items-center justify-center gap-2 p-6 text-center">
                      <Radio size={24} className="text-[#7C6AF2]" />
                      <p className="text-sm font-semibold text-[#14151A] dark:text-white">
                        {platformFilter !== 'all'
                          ? `Belum ada data metrik ${PLATFORM_META[platformFilter].label}`
                          : 'Belum ada data metrik sosial'}
                      </p>
                      <p className="text-xs text-[#666D7C] max-w-md">
                        {platformFilter === 'instagram'
                          ? 'Hubungkan akun Instagram (Meta OAuth / Business Discovery @username) atau import CSV dari Meta Business Suite.'
                          : platformFilter === 'tiktok'
                            ? 'Hubungkan akun TikTok atau import CSV analytics dari TikTok Studio untuk melihat grafik.'
                            : platformFilter === 'youtube'
                              ? 'Hubungkan channel YouTube dengan Data API v3 atau RSS Feed untuk mulai mengambil metrik video.'
                              : 'Hubungkan YouTube Data API v3 / Meta Graph API atau import CSV dari TikTok Studio & Meta Business Suite untuk melihat grafik.'}
                      </p>
                      <div className="flex flex-wrap gap-2 mt-1">
                        <button
                          type="button"
                          onClick={() => openConnector(platformFilter !== 'all' ? platformFilter : 'youtube')}
                          className="h-8 px-3 rounded-lg bg-[#18181B] dark:bg-[#7C6AF2] text-white text-xs font-semibold cursor-pointer"
                        >
                          {platformFilter !== 'all'
                            ? `Hubungkan ${PLATFORM_META[platformFilter].label}`
                            : 'Hubungkan YouTube'}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openCsvImport(
                              platformFilter === 'instagram' || platformFilter === 'tiktok' ? platformFilter : 'tiktok'
                            )
                          }
                          className="h-8 px-3 rounded-lg border border-[#D5D9E2] bg-white text-[#14151A] text-xs font-semibold cursor-pointer"
                        >
                          Import CSV
                        </button>
                      </div>
                    </div>
                  ) : (
                    <PlatformBarChart data={stats.chartData} emptyLabel={dateRange === 'all' ? 'belum ada data' : 'tidak ada posting'} />
                  )}
                </div>
              </div>

              {/* Connected Channels Card */}
              <div className="lg:col-span-4 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-[15px] flex flex-col gap-2">
                <div className="flex items-center justify-between mb-0.5">
                  <h2 className="text-[15px] font-bold text-[#14151A] dark:text-white">Connected Channels</h2>
                  <div className="flex items-center gap-2.5">
                    {platformFilter !== 'all' && (
                      <button
                        type="button"
                        onClick={() => setPlatformFilter('all')}
                        className="text-xs font-semibold text-[#666D7C] hover:text-[#14151A] dark:text-slate-400 cursor-pointer"
                      >
                        Show all
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveTab('connections')}
                      className="text-xs font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                    >
                      Manage
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {(['instagram', 'tiktok', 'youtube', 'website'] as const)
                    .filter((plat) => platformFilter === 'all' || plat === platformFilter)
                    .map((plat) => {
                    const meta = PLATFORM_META[plat];
                    const Icon = meta.icon;
                    const conn = getConnFor(plat);
                    const isConn = conn?.status === 'connected';
                    const isCsv = conn?.status === 'csv_only';
                    const isErr = conn?.status === 'error';
                    const webProbe = plat === 'website' ? conn?.config?.probe : undefined;
                    const webStats = plat === 'website' ? conn?.web_stats : undefined;
                    const badgeLabel =
                      plat === 'website' && conn
                        ? isConn
                          ? `Online${typeof webProbe?.latency_ms === 'number' ? ` ${webProbe.latency_ms}ms` : ''}`
                          : isErr
                            ? 'Down'
                            : 'Check'
                        : isConn
                          ? plat === 'instagram'
                            ? 'Graph API'
                            : plat === 'youtube'
                              ? 'Data API v3'
                              : 'Connected'
                          : isCsv
                            ? 'CSV Sync'
                            : 'Setup';
                    return (
                      <button
                        key={plat}
                        type="button"
                        onClick={() => openConnector(plat)}
                        className="w-full text-left rounded-[10px] bg-[#F8F9FB] dark:bg-slate-800/60 border border-[#EAECEF] dark:border-slate-700 hover:border-[#7C6AF2]/50 px-[11px] py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-700 text-[#14151A] dark:text-white flex items-center justify-center shrink-0">
                            <Icon size={15} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-semibold text-[#14151A] dark:text-white truncate">
                              {conn?.display_name || meta.label}
                            </div>
                            <div className="text-[11px] text-[#666D7C] dark:text-slate-400 truncate">
                              {plat === 'website' && conn
                                ? `${conn.handle || meta.label} • ${webStats?.active_visitors ?? 0} active now`
                                : conn
                                  ? `${conn.handle || meta.label} • ${formatCompactNumber(conn.followers_count)}`
                                  : 'Klik untuk hubungkan'}
                            </div>
                            {plat === 'instagram' && Number(conn?.config?.media_count) > 0 && (() => {
                              const stored = overview.totals?.metrics_by_platform?.instagram ?? overview.metrics.filter((m) => m.platform === 'instagram').length;
                              const real = Number(conn?.config?.media_count);
                              return (
                                <div
                                  className={`text-[10.5px] truncate ${stored >= real ? 'text-[#15803D] dark:text-emerald-300' : 'text-[#666D7C] dark:text-slate-400'}`}
                                  title={`Akun Instagram punya ${real} postingan; ${stored} tersimpan di MediaFlow (sync membaca semua postingan, komentar, dan balasan). Postingan yang sudah dihapus di Instagram dibuang saat sync.`}
                                >
                                  {stored >= real ? `Sinkron: ${stored} postingan` : `Tersimpan ${stored} dari ${real} postingan di akun`}
                                </div>
                              );
                            })()}
                            {(plat === 'instagram' || plat === 'youtube') && Number(conn?.config?.comments_pending) > 0 && (
                              <div className="text-[10.5px] text-[#666D7C] dark:text-slate-400 truncate" title="Komentar dibaca bertahap agar tidak membebani server; sisanya dilanjutkan otomatis di sinkronisasi berikutnya.">
                                Komentar {Number(conn?.config?.comments_pending)} {plat === 'youtube' ? 'video' : 'postingan'} masih diproses
                              </div>
                            )}
                            {plat === 'instagram' && conn?.config?.insights_error && (
                              <div className="text-[10.5px] text-[#B45309] dark:text-amber-300 truncate" title={String(conn.config.insights_error)}>
                                Insights belum tersedia
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                              isConn
                                ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-emerald-950/50 dark:text-emerald-300'
                                : isCsv
                                  ? 'bg-[#FFEDD5] text-[#C2410C] dark:bg-amber-950/50 dark:text-amber-300'
                                  : isErr
                                    ? 'bg-[#FEE2E2] text-[#B91C1C] dark:bg-rose-950/50 dark:text-rose-300'
                                    : 'bg-[#F4F5F7] dark:bg-slate-700 text-[#666D7C] dark:text-slate-300'
                            }`}
                          >
                            {badgeLabel}
                          </span>
                          <span className="text-[10.5px] text-[#667085]">{conn ? formatRelativeTime(conn.last_synced_at) : 'Belum terhubung'}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Channel Performance Matrix & 2x2 Quadrant Matrix */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
              <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">
                      Channel Performance Matrix
                    </h2>
                  </div>
                  <span className="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold bg-[#F4F1FE] text-[#7C6AF2]">
                    {stats.channelMatrix.length} active
                  </span>
                </div>

                {stats.channelMatrix.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#667085]">
                    Belum ada channel aktif untuk ditampilkan dalam matriks.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs min-w-[540px]">
                      <thead>
                        <tr className="bg-[#F4F5F7] dark:bg-slate-800 text-[10.5px] font-semibold text-[#666D7C] dark:text-slate-300 uppercase tracking-wider">
                          <th className="py-2 px-2.5 rounded-l-lg">Channel</th>
                          <th className="py-2 px-2.5 text-right">Konten</th>
                          <th className="py-2 px-2.5 text-right">Reach / Share</th>
                          <th className="py-2 px-2.5 text-right">Avg / Post</th>
                          <th className="py-2 px-2.5 text-right">Interaksi</th>
                          <th className="py-2 px-2.5 text-right">Weighted ER</th>
                          <th className="py-2 px-2.5 text-right rounded-r-lg">Followers</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EAECEF] dark:divide-slate-800">
                        {stats.channelMatrix.map((row) => {
                          const meta = PLATFORM_META[row.platform] || PLATFORM_META.youtube;
                          return (
                            <tr key={row.platform} className="hover:bg-[#F8F9FB] dark:hover:bg-slate-800/40">
                              <td className="py-2.5 px-2.5 whitespace-nowrap">
                                <span className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${meta.badgeBg} ${meta.badgeFg}`}>
                                  {row.label}
                                </span>
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-semibold text-[#14151A] dark:text-white tabular-nums">
                                {row.count}
                              </td>
                              <td className="py-2.5 px-2.5 text-right tabular-nums">
                                <div className="font-bold text-[#14151A] dark:text-white">
                                  {formatCompactNumber(row.reach)}
                                </div>
                                <div className="text-[10px] text-[#667085]">{row.sharePct.toFixed(1)}% share</div>
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-medium text-[#666D7C] dark:text-slate-300 tabular-nums">
                                {formatCompactNumber(row.avgViews)}
                              </td>
                              <td className="py-2.5 px-2.5 text-right tabular-nums">
                                <div className="font-semibold text-[#14151A] dark:text-white">
                                  {formatCompactNumber(row.engagements)}
                                </div>
                                <div className="inline-flex items-center justify-end gap-2 text-[10px] text-[#667085]">
                                  <span className="inline-flex items-center gap-0.5" title="Likes">
                                    <Heart size={10} className="shrink-0" />
                                    {formatCompactNumber(row.likes)}
                                  </span>
                                  <span className="inline-flex items-center gap-0.5" title="Comments">
                                    <MessageSquare size={10} className="shrink-0" />
                                    {formatCompactNumber(row.comments)}
                                  </span>
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-bold text-[#15803D] tabular-nums">
                                {row.weightedEr.toFixed(2)}%
                              </td>
                              <td className="py-2.5 px-2.5 text-right font-semibold text-[#666D7C] dark:text-slate-300 tabular-nums">
                                {formatCompactNumber(row.followers)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">
                      Reach × Engagement Matrix
                    </h2>
                    <p className="text-[11.5px] text-[#666D7C] dark:text-slate-400">
                      {stats.reachMissing
                        ? 'Butuh data reach'
                        : `Median ${formatCompactNumber(stats.reachThreshold)} reach • ${stats.erThreshold.toFixed(2)}% ER`}
                    </p>
                  </div>
                </div>

                {stats.reachMissing ? (
                  <div className="rounded-xl border border-[#EA580C]/25 bg-[#FFEDD5]/50 dark:bg-amber-950/20 p-3 space-y-2">
                    <p className="text-[12px] font-semibold text-[#14151A] dark:text-white">
                      Kuadran belum bisa dihitung
                    </p>
                    <p className="text-[11.5px] text-[#666D7C] dark:text-slate-300 leading-snug">
                      Reach {stats.postCount} postingan masih 0.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMatrixFilter('all');
                        setActiveTab('attribution');
                      }}
                      className="text-xs font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                    >
                      Lihat {stats.postCount} postingan →
                    </button>
                  </div>
                ) : (
                <div className="grid grid-cols-[18px_1fr_1fr] grid-rows-[auto_1fr_1fr] gap-2">
                  <span />
                  <span className="text-center text-[10.5px] font-semibold text-[#667085]">Reach rendah</span>
                  <span className="text-center text-[10.5px] font-semibold text-[#667085]">Reach tinggi</span>
                  {(
                    [
                      { axis: 'ER tinggi', keys: ['gems', 'stars'] },
                      { axis: 'ER rendah', keys: ['optimize', 'awareness'] },
                    ] as const
                  ).map((row) => (
                    <React.Fragment key={row.axis}>
                      <span className="flex items-center justify-center text-[10.5px] font-semibold text-[#667085] [writing-mode:vertical-rl] rotate-180">
                        {row.axis}
                      </span>
                      {row.keys.map((key) => {
                        const q = stats.quadrants.find((x) => x.key === key)!;
                        const palette =
                          key === 'stars'
                            ? { box: 'bg-[#F0FDF4] dark:bg-emerald-950/20 border-[#BBF7D0]', badge: 'bg-[#DCFCE7] text-[#15803D]', bar: '#16A34A' }
                            : key === 'awareness'
                              ? { box: 'bg-[#F7F5FF] dark:bg-indigo-950/20 border-[#E4DEFC]', badge: 'bg-[#EDE9FE] text-[#5B49D6]', bar: '#7C6AF2' }
                              : key === 'gems'
                                ? { box: 'bg-[#FFF7ED] dark:bg-amber-950/20 border-[#FED7AA]', badge: 'bg-[#FFEDD5] text-[#C2410C]', bar: '#F59E0B' }
                                : { box: 'bg-[#F8F9FB] dark:bg-slate-800/50 border-[#EAECEF] dark:border-slate-700', badge: 'bg-[#F4F5F7] dark:bg-slate-700 text-[#666D7C] dark:text-slate-300', bar: '#98A2B3' };
                        const reachShare = stats.totalReach > 0 ? Math.round((q.reach / stats.totalReach) * 100) : 0;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setMatrixFilter(key);
                              setActiveTab('attribution');
                            }}
                            className={`text-left rounded-xl border p-3 min-h-[96px] transition-shadow hover:shadow-sm cursor-pointer flex flex-col justify-between gap-2 ${palette.box}`}
                          >
                            <span className={`self-start whitespace-nowrap px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${palette.badge}`}>
                              {q.label.split(' (')[0]}
                            </span>
                            <div>
                              <div className="flex items-baseline gap-1">
                                <span className="text-[22px] leading-none font-bold text-[#14151A] dark:text-white tabular-nums">{q.count}</span>
                                <span className="text-[11px] text-[#667085]">posting</span>
                              </div>
                              <div className="mt-1.5 h-1 rounded-full bg-black/5 overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${reachShare}%`, background: palette.bar }} />
                              </div>
                              <div className="mt-1 text-[10.5px] text-[#667085] tabular-nums">
                                {formatCompactNumber(q.reach)} reach • {reachShare}%
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
                )}
              </div>
            </div>

            {/* Top Performing Content (task-linked posts are tagged in the table) */}
            <div className="bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-[14px] px-[18px] py-[14px] space-y-2">
              <div className="flex items-center justify-between">
                <h2 className="text-[14.5px] font-bold text-[#14151A] dark:text-white">
                  Top Performing Content
                  <span className="ml-2 text-[11px] font-medium text-[#667085]">
                    {linkedPostsCount} dari {filteredMetrics.length} terhubung ke task
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setMatrixFilter('all');
                    setActiveTab('attribution');
                  }}
                  className="text-xs font-semibold text-[#7C6AF2] hover:underline cursor-pointer"
                >
                  View all {filteredMetrics.length} posts →
                </button>
              </div>
              <PostMetricsTable rows={topFiveMetrics} campaignMap={campaignMap} onOpenTask={handleOpenTask} />
            </div>
          </div>
        ) : (
          <Suspense fallback={<SocialMonitoringSkeleton activeTab={activeTab} />}>
            {activeTab === 'attribution' ? (
              <SocialAttributionTab
                filteredCount={filteredMetrics.length}
                linkedCount={linkedPostsCount}
                attributionCount={tableTotal}
                displayedMetrics={tableMetrics}
                isPageLoading={isPostsLoading}
                campaignMap={campaignMap}
                uniqueFormats={uniqueFormats}
                formatFilter={formatFilter}
                onChangeFormat={setFormatFilter}
                postSearch={postSearch}
                onChangePostSearch={setPostSearch}
                matrixFilter={matrixFilter}
                onClearMatrixFilter={handleClearMatrixFilter}
                postPage={postPage}
                postPageSize={postPageSize}
                onPageChange={setPostPage}
                onPageSizeChange={setPostPageSize}
                formatPie={stats.formatPie}
                totalReach={stats.totalReach}
                engagementGoal={stats.engagementGoal}
                goalTarget={stats.goalTarget}
                goalCurrent={stats.goalCurrent}
                goalUnit={stats.goalUnit}
                goalProgressPct={stats.goalProgressPct}
                onOpenTask={handleOpenTask}
                onOpenCsvModal={() => openCsvImport('tiktok')}
              />
            ) : activeTab === 'mentions' ? (
              <SocialMentionsTab
                sentimentFilter={sentimentFilter}
                onChangeSentiment={setSentimentFilter}
                searchQuery={mentionQuery}
                onSearchChange={setMentionQuery}
                searchTerms={mentionTerms}
                totalMentionsCount={platformMentions.length}
                rangeLabel={mentionRangeLabel}
                outsideRangeCount={Math.max(0, storedMentionsCount - platformMentions.length)}
                onShowAllTime={() => setDateRange('all')}
                sentimentSummary={sentimentSummary}
                mentionLabels={mentionLabels}
                filteredMentionsCount={filteredMentions.length}
                displayedMentions={displayedMentions}
                creatingTaskId={creatingTaskId}
                onCreateTaskFromMention={handleCreateTaskFromMention}
                onOpenTask={handleOpenTask}
                mentionsPage={mentionsPage}
                mentionsPageSize={mentionsPageSize}
                onPageChange={setMentionsPage}
                onPageSizeChange={setMentionsPageSize}
              />
            ) : (
              <SocialConnectionsTab
                connections={overview.connections}
                logsCount={overview.logs.length}
                displayedLogs={displayedLogs}
                isSyncing={isSyncing}
                onSyncAll={handleSyncAll}
                onOpenConnector={openConnector}
                onOpenCsvImport={openCsvImport}
                getConnFor={getConnFor}
                logsPage={logsPage}
                logsPageSize={logsPageSize}
                onLogsPageChange={setLogsPage}
                onLogsPageSizeChange={setLogsPageSize}
              />
            )}
          </Suspense>
        )}
      </div>

      {activeWorkspace?.id && (connectorModal.open || isCsvModalOpen) && (
        <Suspense fallback={null}>
          {connectorModal.open && (
            <SocialConnectorModal
              isOpen={connectorModal.open}
              platform={connectorModal.platform}
              workspaceId={activeWorkspace.id}
              existing={getConnFor(connectorModal.platform) || null}
              hasServerDefaultKey={Boolean(
                (connectorModal.platform === 'youtube' && overview.server_defaults?.youtube_api_key) ||
                (connectorModal.platform === 'instagram' && overview.server_defaults?.instagram_discovery),
              )}
              serverDefaults={overview.server_defaults}
              onClose={() => setConnectorModal((prev) => ({ ...prev, open: false }))}
              onSaved={handleModalSaved}
            />
          )}
          {isCsvModalOpen && (
            <SocialCsvImportModal
              isOpen={isCsvModalOpen}
              workspaceId={activeWorkspace.id}
              campaigns={campaigns}
              defaultPlatform={csvDefaultPlatform}
              onClose={() => setIsCsvModalOpen(false)}
              onImported={handleModalSaved}
            />
          )}
        </Suspense>
      )}
      {taskDialog && profile?.id && (
        <MentionTaskDialog
          mention={taskDialog.mention}
          campaigns={campaigns}
          members={taskMembers}
          currentUserId={profile.id}
          isSaving={creatingTaskId === taskDialog.mention.id}
          created={taskDialog.created}
          onSubmit={handleSubmitMentionTask}
          onClose={() => setTaskDialog(null)}
          onOpenTask={(id) => {
            setTaskDialog(null);
            handleOpenTask(id);
          }}
          onOpenCampaign={(id) => {
            setTaskDialog(null);
            navigate(`/projects/${id}`);
          }}
          onOpenMyTasks={() => {
            setTaskDialog(null);
            navigate('/my-tasks');
          }}
        />
      )}
    </div>
  );
}
