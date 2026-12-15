import { postEngagementRate } from './engagementRate';
import type { ChatProfileSummary } from './chatDisplayHelpers';
import { analyzeSentiment, summarizeSentiment, type SentimentResult, type SentimentSummary } from './sentimentAnalysis';
import { extractNameFromProfile } from './chatDisplayHelpers';
import type { Project, Task } from '../types';
import type {
  SocialConnection,
  SocialMention,
  SocialMonitoringOverview,
  SocialPlatform,
  SocialPostMetric,
} from '../types/socialMonitoring';

export type ReportPeriodMode = 'all' | 'monthly' | 'today' | '7days' | '30days' | 'custom';
export type ReportUserScopeMode = 'any' | 'assignee';
export type ReportExportFormat = 'pdf' | 'xlsx' | 'json';

export interface ReportIncludeSections {
  overviewCharts: boolean;
  socialEngagement: boolean;
  campaigns: boolean;
  teamWorkload: boolean;
  tasksDetail: boolean;
  audienceMentions: boolean;
}

export interface MediaReportQueryOptions {
  periodMode: ReportPeriodMode;
  month?: string; // YYYY-MM
  customStart?: string; // YYYY-MM-DD
  customEnd?: string; // YYYY-MM-DD
  userIds: string[]; // empty => all users
  userMatchMode?: ReportUserScopeMode;
  campaignId: string; // 'all' | campaign id
  channel: string; // 'all' | channel name
  status: string; // 'all' | workflow status
  approvalStatus?: string; // 'all' | approval status
  priority?: string; // 'all' | priority
  reportTitle?: string;
  includeSections?: Partial<ReportIncludeSections>;
}

export interface ReportDirectoryPerson {
  id: string;
  name: string;
  email: string | null;
  role: string | null;
}

export interface ReportPlatformEngagementRow {
  platform: SocialPlatform;
  label: string;
  accountName: string;
  handle: string;
  status: string;
  followers: number;
  postsCount: number;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  totalInteractions: number;
  clicks: number;
  weightedErPct: number;
}

export interface ReportSocialPostRow {
  id: string;
  title: string;
  platform: SocialPlatform;
  platformLabel: string;
  format: string;
  publishedAt: string | null;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  totalInteractions: number;
  clicks: number;
  engagementRatePct: number;
  source: string;
  postUrl: string | null;
  campaignName: string | null;
}

export interface ReportTeamMemberRow {
  personId: string | null;
  personName: string;
  personEmail: string | null;
  personRole: string | null;
  totalTasks: number;
  publishedTasks: number;
  inProgressTasks: number;
  pendingReviewTasks: number;
  overdueTasks: number;
  completionRatePct: number;
}

export interface ReportCampaignRow {
  id: string;
  name: string;
  campaignType: string;
  status: string;
  health: string;
  progress: number;
  startDate: string | null;
  dueDate: string | null;
  deliverablesCount: number;
  publishedCount: number;
  pendingReviewCount: number;
  overdueCount: number;
}

export interface ReportTaskRow {
  taskId: string;
  taskName: string;
  campaignName: string;
  workOwner: string;
  createdBy: string;
  reviewedBy: string;
  channel: string;
  status: string;
  approvalStatus: string;
  priority: string;
  dueDate: string | null;
  createdAt: string | null;
}

export interface ComprehensiveMediaReportPackage {
  generatedAt: string;
  reportTitle: string;
  workspace: {
    id: string;
    name: string;
  };
  generatedBy: {
    name: string;
    email: string | null;
  };
  periodLabel: string;
  selectedUsersLabel: string;
  appliedFiltersSummary: string;
  includeSections: ReportIncludeSections;
  workflowSummary: {
    totalTasks: number;
    publishedTasks: number;
    inProgressTasks: number;
    pendingReviewTasks: number;
    overdueTasks: number;
    onTimeRatePct: number;
    completionRatePct: number;
    activeCampaignsCount: number;
    byStatus: Array<{ label: string; count: number }>;
    byChannel: Array<{ label: string; count: number }>;
    byPriority: Array<{ label: string; count: number }>;
    weeklyVelocity: Array<{ label: string; published: number; total: number }>;
  };
  engagementSummary: {
    totalReach: number;
    totalViews: number;
    totalInteractions: number;
    totalLikes: number;
    totalComments: number;
    totalShares: number;
    totalSaves: number;
    totalClicks: number;
    weightedErPct: number;
    unweightedAvgErPct: number;
    totalAudience: number;
    postsCount: number;
    platformRows: ReportPlatformEngagementRow[];
    websiteLive: {
      url: string | null;
      status: string;
      activeVisitors: number;
      uniqueVisitors: number;
      totalPageviews: number;
      latencyMs: number | null;
    } | null;
    sentimentSummary: {
      total: number;
      positive: number;
      question: number;
      needsAction: number;
      neutral: number;
      spam: number;
    };
  };
  campaigns: ReportCampaignRow[];
  teamWorkload: ReportTeamMemberRow[];
  tasks: ReportTaskRow[];
  socialPosts: ReportSocialPostRow[];
  mentions: SocialMention[];
  /** Same analysis as the Audience & Mentions panel: distribution, net score, keywords, per post, trend. */
  sentimentAnalysis: SentimentSummary;
  /** Per mention, same order as `mentions`: label, score and the words that drove it. */
  mentionAnalysis: SentimentResult[];
  /** How much of each connected account is stored (posts, comments) and whether a sync is still catching up. */
  syncCoverage: ReportSyncCoverageRow[];
}

export interface ReportSyncCoverageRow {
  platform: SocialPlatform;
  label: string;
  /** Posts stored in MediaFlow (all time, not only this period). */
  postsStored: number;
  /** Posts the account reports having, when the platform tells us. */
  postsOnAccount: number | null;
  /** Comments and replies stored (all time). */
  commentsStored: number;
  /** Posts whose comments are still being read in the background. */
  commentsPending: number;
  complete: boolean;
  lastSyncedAt: string | null;
}

export const DEFAULT_REPORT_SECTIONS: ReportIncludeSections = {
  overviewCharts: true,
  socialEngagement: true,
  campaigns: true,
  teamWorkload: true,
  tasksDetail: true,
  audienceMentions: true,
};

const PLATFORM_LABELS: Record<SocialPlatform, string> = {
  instagram: 'Instagram',
  tiktok: 'TikTok',
  youtube: 'YouTube',
  facebook: 'Facebook',
  website: 'Website Tracker',
};

const IN_PROGRESS_STATUSES = new Set([
  'Idea',
  'Draft',
  'In Progress',
  'In Design',
  'Editing',
  'In Review',
  'Needs Revision',
  'Approved',
  'Scheduled',
]);

export function getDefaultReportMonth(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getDateWindow(options: MediaReportQueryOptions): { startMs: number | null; endMs: number | null } {
  const now = new Date();
  switch (options.periodMode) {
    case 'today': {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999).getTime();
      return { startMs: start, endMs: end };
    }
    case '7days': {
      const start = new Date(now);
      start.setDate(start.getDate() - 7);
      start.setHours(0, 0, 0, 0);
      return { startMs: start.getTime(), endMs: null };
    }
    case '30days': {
      const start = new Date(now);
      start.setDate(start.getDate() - 30);
      start.setHours(0, 0, 0, 0);
      return { startMs: start.getTime(), endMs: null };
    }
    case 'monthly': {
      const target = options.month || getDefaultReportMonth();
      const [yStr, mStr] = target.split('-');
      const year = Number(yStr);
      const month = Number(mStr);
      if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
        return { startMs: null, endMs: null };
      }
      const start = new Date(year, month - 1, 1, 0, 0, 0, 0).getTime();
      const end = new Date(year, month, 0, 23, 59, 59, 999).getTime();
      return { startMs: start, endMs: end };
    }
    case 'custom': {
      const startMs = options.customStart ? new Date(`${options.customStart}T00:00:00`).getTime() : null;
      const endMs = options.customEnd ? new Date(`${options.customEnd}T23:59:59.999`).getTime() : null;
      return {
        startMs: startMs && Number.isFinite(startMs) ? startMs : null,
        endMs: endMs && Number.isFinite(endMs) ? endMs : null,
      };
    }
    default:
      return { startMs: null, endMs: null };
  }
}

function isDateWithinWindow(isoOrDate: string | null | undefined, startMs: number | null, endMs: number | null): boolean {
  if (startMs === null && endMs === null) return true;
  if (!isoOrDate) return false;
  const ts = new Date(isoOrDate).getTime();
  if (!Number.isFinite(ts)) return false;
  if (startMs !== null && ts < startMs) return false;
  if (endMs !== null && ts > endMs) return false;
  return true;
}

export function formatPeriodLabel(options: MediaReportQueryOptions): string {
  switch (options.periodMode) {
    case 'today':
      return 'Hari Ini';
    case '7days':
      return '7 Hari Terakhir';
    case '30days':
      return '30 Hari Terakhir';
    case 'monthly': {
      const monthVal = options.month || getDefaultReportMonth();
      const [y, m] = monthVal.split('-').map(Number);
      if (y && m >= 1 && m <= 12) {
        return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
      }
      return `Bulanan (${monthVal})`;
    }
    case 'custom':
      return `${options.customStart || '...'} s/d ${options.customEnd || '...'}`;
    default:
      return 'Semua Periode (All Time)';
  }
}

export function buildDirectoryMap(
  directoryProfiles: ChatProfileSummary[],
  fallbackMembers: ReportDirectoryPerson[] = []
): Map<string, ReportDirectoryPerson> {
  const map = new Map<string, ReportDirectoryPerson>();
  for (const m of fallbackMembers) {
    if (m.id) map.set(m.id, m);
  }
  for (const p of directoryProfiles) {
    if (!p?.id) continue;
    const existing = map.get(p.id);
    const name = extractNameFromProfile(p) || existing?.name || 'Teammate';
    map.set(p.id, {
      id: p.id,
      name,
      email: p.email || existing?.email || null,
      role: (p as any).role || existing?.role || null,
    });
  }
  return map;
}

export function filterTasksByReportOptions(
  tasks: Task[],
  options: MediaReportQueryOptions
): Task[] {
  const { startMs, endMs } = getDateWindow(options);
  const selectedUsers = new Set((options.userIds || []).filter(Boolean));
  const userMode = options.userMatchMode || 'any';

  return tasks.filter((task) => {
    if (
      options.campaignId &&
      options.campaignId !== 'all' &&
      task.project_id !== options.campaignId &&
      (task as any).campaign_id !== options.campaignId
    ) {
      return false;
    }

    if (options.channel && options.channel !== 'all') {
      const tChan = (task.channel || '').toLowerCase();
      if (tChan !== options.channel.toLowerCase()) return false;
    }

    if (options.status && options.status !== 'all') {
      if ((task.status || '') !== options.status) return false;
    }

    if (options.approvalStatus && options.approvalStatus !== 'all') {
      if ((task.approval_status || '') !== options.approvalStatus) return false;
    }

    if (options.priority && options.priority !== 'all') {
      if ((task.priority || '') !== options.priority) return false;
    }

    if (selectedUsers.size > 0) {
      const assigneeMatch = task.assignee_id ? selectedUsers.has(task.assignee_id) : false;
      const creatorMatch = task.creator_id ? selectedUsers.has(task.creator_id) : false;
      const reviewerMatch = task.reviewer_id ? selectedUsers.has(task.reviewer_id) : false;
      if (userMode === 'assignee') {
        if (!assigneeMatch) return false;
      } else if (!assigneeMatch && !creatorMatch && !reviewerMatch) {
        return false;
      }
    }

    if (startMs !== null || endMs !== null) {
      const effectiveDate = task.due_date || task.created_at || task.updated_at;
      if (!isDateWithinWindow(effectiveDate, startMs, endMs)) {
        return false;
      }
    }

    return true;
  });
}

function channelMatchesPlatform(channelFilter: string, platform: SocialPlatform): boolean {
  if (!channelFilter || channelFilter === 'all') return true;
  const f = channelFilter.toLowerCase();
  if (f.includes('instagram') || f === 'ig') return platform === 'instagram';
  if (f.includes('tiktok')) return platform === 'tiktok';
  if (f.includes('youtube') || f === 'yt') return platform === 'youtube';
  if (f.includes('facebook') || f === 'fb') return platform === 'facebook';
  if (f.includes('web') || f.includes('blog') || f.includes('seo')) return platform === 'website';
  return f === platform;
}

export function buildComprehensiveMediaReport(params: {
  workspaceId: string;
  workspaceName: string;
  generatedBy: { name: string; email?: string | null };
  tasks: Task[];
  campaigns: Project[];
  peopleDirectory: Map<string, ReportDirectoryPerson>;
  socialOverview?: SocialMonitoringOverview | null;
  options: MediaReportQueryOptions;
}): ComprehensiveMediaReportPackage {
  const {
    workspaceId,
    workspaceName,
    generatedBy,
    tasks,
    campaigns,
    peopleDirectory,
    socialOverview,
    options,
  } = params;

  const includeSections: ReportIncludeSections = {
    ...DEFAULT_REPORT_SECTIONS,
    ...(options.includeSections || {}),
  };

  const { startMs, endMs } = getDateWindow(options);
  const filteredTasks = filterTasksByReportOptions(tasks, options);
  const campaignMap = new Map(campaigns.map((c) => [c.id, c]));
  const now = new Date();

  const resolvePersonName = (userId?: string | null, fallback = 'Unassigned') => {
    if (!userId) return fallback;
    return peopleDirectory.get(userId)?.name || fallback;
  };

  // 1. Task rows & status/channel/priority breakdowns
  const statusMap = new Map<string, number>();
  const channelMap = new Map<string, number>();
  const priorityMap = new Map<string, number>();

  let publishedTasks = 0;
  let inProgressTasks = 0;
  let pendingReviewTasks = 0;
  let overdueTasks = 0;

  const taskRows: ReportTaskRow[] = [...filteredTasks]
    .sort((a, b) => {
      const dueA = a.due_date ? new Date(a.due_date).getTime() : Number.MAX_SAFE_INTEGER;
      const dueB = b.due_date ? new Date(b.due_date).getTime() : Number.MAX_SAFE_INTEGER;
      if (dueA !== dueB) return dueA - dueB;
      return (a.title || '').localeCompare(b.title || '', 'id', { sensitivity: 'base' });
    })
    .map((t) => {
      const status = t.status || 'Idea';
      const approval = t.approval_status || 'Not Set';
      const channel = t.channel || 'General';
      const priority = t.priority || 'Medium';

      statusMap.set(status, (statusMap.get(status) || 0) + 1);
      channelMap.set(channel, (channelMap.get(channel) || 0) + 1);
      priorityMap.set(priority, (priorityMap.get(priority) || 0) + 1);

      const isPublished = status === 'Published';
      const isPending = approval === 'Review Requested' || status === 'In Review';
      const isOverdue =
        Boolean(t.due_date) &&
        new Date(t.due_date!).getTime() < now.getTime() &&
        status !== 'Published' &&
        status !== 'Scheduled';

      if (isPublished) publishedTasks += 1;
      if (IN_PROGRESS_STATUSES.has(status)) inProgressTasks += 1;
      if (isPending) pendingReviewTasks += 1;
      if (isOverdue) overdueTasks += 1;

      return {
        taskId: t.id,
        taskName: t.title || 'Untitled Task',
        campaignName: campaignMap.get(t.project_id || '')?.name || 'Unlinked Campaign',
        workOwner: resolvePersonName(t.assignee_id, 'Unassigned'),
        createdBy: resolvePersonName(t.creator_id, 'System'),
        reviewedBy: resolvePersonName(t.reviewer_id, 'Not Assigned'),
        channel,
        status,
        approvalStatus: approval,
        priority,
        dueDate: t.due_date || null,
        createdAt: t.created_at || null,
      };
    });

  const totalTasks = taskRows.length;
  const onTimeRatePct = totalTasks > 0 ? Math.round(((totalTasks - overdueTasks) / totalTasks) * 100) : 100;
  const completionRatePct = totalTasks > 0 ? Math.round((publishedTasks / totalTasks) * 100) : 0;

  // Weekly velocity Mon..Sun
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayBuckets = dayNames.map((label) => ({ label, published: 0, total: 0 }));
  for (const t of filteredTasks) {
    const dt = t.due_date || t.created_at;
    if (!dt) continue;
    const d = new Date(dt);
    if (Number.isNaN(d.getTime())) continue;
    const idx = d.getDay();
    dayBuckets[idx].total += 1;
    if (t.status === 'Published') dayBuckets[idx].published += 1;
  }
  const weeklyVelocity = [...dayBuckets.slice(1), dayBuckets[0]];

  // 2. Team / PIC Workload breakdown
  const teamMap = new Map<string, ReportTeamMemberRow>();
  const ensureTeamMember = (userId: string | null, fallbackName: string) => {
    const key = userId || '__unassigned__';
    if (!teamMap.has(key)) {
      const dir = userId ? peopleDirectory.get(userId) : undefined;
      teamMap.set(key, {
        personId: userId,
        personName: dir?.name || fallbackName,
        personEmail: dir?.email || null,
        personRole: dir?.role || null,
        totalTasks: 0,
        publishedTasks: 0,
        inProgressTasks: 0,
        pendingReviewTasks: 0,
        overdueTasks: 0,
        completionRatePct: 0,
      });
    }
    return teamMap.get(key)!;
  };

  for (const t of filteredTasks) {
    const row = ensureTeamMember(t.assignee_id || null, t.assignee_id ? 'Teammate' : 'Unassigned');
    row.totalTasks += 1;
    if (t.status === 'Published') row.publishedTasks += 1;
    if (IN_PROGRESS_STATUSES.has(t.status || 'Idea')) row.inProgressTasks += 1;
    if (t.approval_status === 'Review Requested' || t.status === 'In Review') row.pendingReviewTasks += 1;
    if (t.due_date && new Date(t.due_date).getTime() < now.getTime() && t.status !== 'Published' && t.status !== 'Scheduled') {
      row.overdueTasks += 1;
    }
  }

  const teamWorkload = Array.from(teamMap.values())
    .map((m) => ({
      ...m,
      completionRatePct: m.totalTasks > 0 ? Math.round((m.publishedTasks / m.totalTasks) * 100) : 0,
    }))
    .sort((a, b) => b.totalTasks - a.totalTasks || a.personName.localeCompare(b.personName, 'id'));

  // 3. Campaign Breakdown
  const scopedCampaigns = campaigns.filter(
    (c) => !options.campaignId || options.campaignId === 'all' || c.id === options.campaignId
  );
  const campaignRows: ReportCampaignRow[] = scopedCampaigns.map((camp) => {
    const campTasks = filteredTasks.filter((t) => t.project_id === camp.id);
    const campPublished = campTasks.filter((t) => t.status === 'Published' || t.status === 'Approved').length;
    const campPending = campTasks.filter((t) => t.approval_status === 'Review Requested' || t.status === 'In Review').length;
    const campOverdue = campTasks.filter(
      (t) => t.due_date && new Date(t.due_date).getTime() < now.getTime() && t.status !== 'Published' && t.status !== 'Scheduled'
    ).length;

    return {
      id: camp.id,
      name: camp.name,
      campaignType: (camp as any).campaign_type || (camp as any).objective || 'Campaign',
      status: camp.status || 'Planning',
      health: camp.health || 'On track',
      progress: Number(camp.progress || 0),
      startDate: camp.start_date || null,
      dueDate: camp.due_date || null,
      deliverablesCount: campTasks.length,
      publishedCount: campPublished,
      pendingReviewCount: campPending,
      overdueCount: campOverdue,
    };
  });

  const activeCampaignsCount = scopedCampaigns.filter((c) => c.status !== 'Completed' && !c.archived).length;

  // 4. Social Media & Website Engagement Aggregation
  const rawMetrics: SocialPostMetric[] = socialOverview?.metrics || [];
  const rawConnections: SocialConnection[] = socialOverview?.connections || [];
  const rawMentions: SocialMention[] = socialOverview?.mentions || [];

  const filteredTaskIds = new Set(filteredTasks.map((t) => t.id));
  const hasUserFilter = (options.userIds || []).length > 0;

  const filteredMetrics = rawMetrics.filter((m) => {
    if (options.campaignId && options.campaignId !== 'all' && m.campaign_id && m.campaign_id !== options.campaignId) {
      return false;
    }
    if (!channelMatchesPlatform(options.channel, m.platform)) return false;
    if (!isDateWithinWindow(m.published_at || m.synced_at, startMs, endMs)) return false;
    if (hasUserFilter && m.task_id && !filteredTaskIds.has(m.task_id)) return false;
    return true;
  });

  const filteredMentions = rawMentions.filter((m) => {
    if (!channelMatchesPlatform(options.channel, m.platform)) return false;
    if (!isDateWithinWindow(m.commented_at, startMs, endMs)) return false;
    return true;
  });
  const mentionAnalysis = filteredMentions.map((m) => analyzeSentiment(m.comment_text));
  const sentimentLabels = mentionAnalysis.map((r) => r.label);
  const sentimentAnalysis = summarizeSentiment(filteredMentions);
  const syncCoverage: ReportSyncCoverageRow[] = rawConnections
    .filter((c) => channelMatchesPlatform(options.channel, c.platform))
    .map((c) => {
      const onAccount = Number(c.config?.media_count);
      const pending = Number(c.config?.comments_pending) || 0;
      const stored = rawMetrics.filter((m) => m.platform === c.platform).length;
      return {
        platform: c.platform,
        label: PLATFORM_LABELS[c.platform] || c.platform,
        postsStored: stored,
        postsOnAccount: Number.isFinite(onAccount) && onAccount > 0 ? onAccount : null,
        commentsStored: rawMentions.filter((m) => m.platform === c.platform).length,
        commentsPending: pending,
        complete: pending === 0 && c.config?.media_complete !== false,
        lastSyncedAt: c.last_synced_at || null,
      };
    });

  let totalReach = 0;
  let totalViews = 0;
  let totalLikes = 0;
  let totalComments = 0;
  let totalShares = 0;
  let totalSaves = 0;
  let totalClicks = 0;
  let unweightedErSum = 0;

  const platformAggMap = new Map<
    SocialPlatform,
    { posts: number; views: number; reach: number; likes: number; comments: number; shares: number; saves: number; clicks: number }
  >();

  const socialPosts: ReportSocialPostRow[] = filteredMetrics
    .map((m) => {
      const views = Math.max(0, Number(m.views || 0));
      const reach = Math.max(0, Number(m.reach || m.views || 0));
      const likes = Math.max(0, Number(m.likes || 0));
      const comments = Math.max(0, Number(m.comments || 0));
      const shares = Math.max(0, Number(m.shares || 0));
      const saves = Math.max(0, Number(m.saves || 0));
      const clicks = Math.max(0, Number(m.clicks || 0));
      const interactions = likes + comments + shares + saves;
      const erPct = postEngagementRate(m);

      totalReach += reach;
      totalViews += views;
      totalLikes += likes;
      totalComments += comments;
      totalShares += shares;
      totalSaves += saves;
      totalClicks += clicks;
      unweightedErSum += erPct;

      const agg = platformAggMap.get(m.platform) || {
        posts: 0,
        views: 0,
        reach: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        clicks: 0,
      };
      agg.posts += 1;
      agg.views += views;
      agg.reach += reach;
      agg.likes += likes;
      agg.comments += comments;
      agg.shares += shares;
      agg.saves += saves;
      agg.clicks += clicks;
      platformAggMap.set(m.platform, agg);

      return {
        id: m.id,
        title: m.title || 'Untitled Content',
        platform: m.platform,
        platformLabel: PLATFORM_LABELS[m.platform] || m.platform,
        format: m.format || 'Post',
        publishedAt: m.published_at || null,
        views,
        reach,
        likes,
        comments,
        shares,
        saves,
        totalInteractions: interactions,
        clicks,
        engagementRatePct: Number(erPct.toFixed(2)),
        source: m.source || 'api',
        postUrl: m.post_url || null,
        campaignName: m.campaign_id ? campaignMap.get(m.campaign_id)?.name || null : null,
      };
    })
    .sort((a, b) => b.reach - a.reach || b.totalInteractions - a.totalInteractions);

  const totalInteractions = totalLikes + totalComments + totalShares + totalSaves;
  const weightedErPct = totalReach > 0 ? Number(((totalInteractions / totalReach) * 100).toFixed(2)) : 0;
  const unweightedAvgErPct =
    socialPosts.length > 0 ? Number((unweightedErSum / socialPosts.length).toFixed(2)) : 0;

  const platformOrder: SocialPlatform[] = ['instagram', 'tiktok', 'youtube', 'facebook', 'website'];
  const platformRows: ReportPlatformEngagementRow[] = platformOrder
    .filter((plat) => channelMatchesPlatform(options.channel, plat))
    .map((plat) => {
      const conn = rawConnections.find((c) => c.platform === plat);
      const agg = platformAggMap.get(plat) || {
        posts: 0,
        views: 0,
        reach: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        saves: 0,
        clicks: 0,
      };
      const inter = agg.likes + agg.comments + agg.shares + agg.saves;
      const wEr = agg.reach > 0 ? Number(((inter / agg.reach) * 100).toFixed(2)) : 0;
      return {
        platform: plat,
        label: PLATFORM_LABELS[plat],
        accountName: conn?.display_name || PLATFORM_LABELS[plat],
        handle: conn?.handle || '-',
        status: conn?.status || 'disconnected',
        followers: Number(conn?.followers_count || 0),
        postsCount: agg.posts,
        views: agg.views,
        reach: agg.reach,
        likes: agg.likes,
        comments: agg.comments,
        shares: agg.shares,
        saves: agg.saves,
        totalInteractions: inter,
        clicks: agg.clicks,
        weightedErPct: wEr,
      };
    })
    .filter((row) => row.postsCount > 0 || row.status !== 'disconnected' || row.followers > 0);

  const totalAudience = rawConnections
    .filter((c) => channelMatchesPlatform(options.channel, c.platform))
    .reduce((sum, c) => sum + Number(c.followers_count || 0), 0);

  const websiteConn = rawConnections.find((c) => c.platform === 'website');
  const websiteLive = websiteConn
    ? {
        url: websiteConn.handle || websiteConn.config?.site_url || null,
        status: websiteConn.status,
        activeVisitors: Number(websiteConn.web_stats?.active_visitors || 0),
        uniqueVisitors: Number(websiteConn.web_stats?.unique_visitors || 0),
        totalPageviews: Number(websiteConn.web_stats?.total_pageviews || 0),
        latencyMs:
          typeof websiteConn.config?.probe?.latency_ms === 'number'
            ? websiteConn.config.probe.latency_ms
            : null,
      }
    : null;

  const selectedUsersLabel =
    options.userIds && options.userIds.length > 0
      ? options.userIds.map((uid) => resolvePersonName(uid, uid)).join(', ')
      : 'Semua Anggota Tim';

  const filterTokens = [
    `Periode: ${formatPeriodLabel(options)}`,
    `User: ${selectedUsersLabel}`,
    `Campaign: ${options.campaignId === 'all' ? 'Semua' : campaignMap.get(options.campaignId)?.name || options.campaignId}`,
    `Channel: ${options.channel === 'all' ? 'Semua' : options.channel}`,
    `Status: ${options.status === 'all' ? 'Semua' : options.status}`,
  ];
  if (options.approvalStatus && options.approvalStatus !== 'all') {
    filterTokens.push(`Approval: ${options.approvalStatus}`);
  }
  if (options.priority && options.priority !== 'all') {
    filterTokens.push(`Priority: ${options.priority}`);
  }

  return {
    generatedAt: new Date().toISOString(),
    reportTitle: options.reportTitle?.trim() || 'Media Performance & Operations Report',
    workspace: {
      id: workspaceId,
      name: workspaceName || 'Workspace',
    },
    generatedBy: {
      name: generatedBy.name || 'Workspace User',
      email: generatedBy.email || null,
    },
    periodLabel: formatPeriodLabel(options),
    selectedUsersLabel,
    appliedFiltersSummary: filterTokens.join('  •  '),
    includeSections,
    workflowSummary: {
      totalTasks,
      publishedTasks,
      inProgressTasks,
      pendingReviewTasks,
      overdueTasks,
      onTimeRatePct,
      completionRatePct,
      activeCampaignsCount,
      byStatus: Array.from(statusMap.entries()).map(([label, count]) => ({ label, count })),
      byChannel: Array.from(channelMap.entries()).map(([label, count]) => ({ label, count })),
      byPriority: Array.from(priorityMap.entries()).map(([label, count]) => ({ label, count })),
      weeklyVelocity,
    },
    engagementSummary: {
      totalReach,
      totalViews,
      totalInteractions,
      totalLikes,
      totalComments,
      totalShares,
      totalSaves,
      totalClicks,
      weightedErPct,
      unweightedAvgErPct,
      totalAudience,
      postsCount: socialPosts.length,
      platformRows,
      websiteLive,
      sentimentSummary: {
        total: filteredMentions.length,
        // needsAction = negative comments (complaints), classified from the comment text.
        positive: sentimentLabels.filter((l) => l === 'positive').length,
        question: sentimentLabels.filter((l) => l === 'question').length,
        needsAction: sentimentLabels.filter((l) => l === 'negative').length,
        neutral: sentimentLabels.filter((l) => l === 'neutral').length,
        spam: sentimentLabels.filter((l) => l === 'spam').length,
      },
    },
    campaigns: campaignRows,
    teamWorkload,
    tasks: taskRows,
    socialPosts,
    mentions: filteredMentions,
    sentimentAnalysis,
    mentionAnalysis,
    syncCoverage,
  };
}
