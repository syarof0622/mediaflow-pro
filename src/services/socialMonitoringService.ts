import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  CsvImportRow,
  SocialConnection,
  SocialMention,
  SocialMonitoringOverview,
  SocialPlatform,
  SocialPostMetric,
  SocialSyncLog,
} from '../types/socialMonitoring';

const ENDPOINT = '/api/social-sync.php';

export interface PlatformGuide {
  platform: SocialPlatform;
  title: string;
  subtitle: string;
  costLabel: string;
  docsUrl?: string;
  steps: string[];
  configFields: { key: string; label: string; placeholder: string; required?: boolean; defaultValue?: string }[];
  secretFields: { key: string; label: string; placeholder: string; hint?: string }[];
}

export const SOCIAL_PLATFORM_GUIDES: Record<'youtube' | 'instagram' | 'tiktok' | 'website', PlatformGuide> = {
  youtube: {
    platform: 'youtube',
    title: 'YouTube Data API v3',
    subtitle: 'Pantau statistik video, jumlah tayangan, dan komentar channel YouTube.',
    costLabel: 'Built-in Server',
    docsUrl: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
    steps: [
      'Akses YouTube Data API v3 sudah terpasang default di aplikasi — cukup isi data channel.',
      'Masukkan @handle (contoh: @Pendidikan_Madrasah) atau Channel ID (UC...) channel YouTube Anda.',
      'Klik Test Koneksi lalu Simpan & Sync untuk menarik video & komentar otomatis.',
    ],
    configFields: [
      { key: 'channel_id', label: 'Channel ID (opsional jika pakai @handle)', placeholder: 'UCxxxxxxxxxxxxxxxxxxxxxx' },
    ],
    secretFields: [
      { key: 'api_key', label: 'YouTube Data API v3 Key (Opsional Override)', placeholder: 'Kosongkan untuk memakai akses bawaan server', hint: 'Opsional — akses default server sudah aktif dan disimpan aman di server.' },
    ],
  },
  instagram: {
    platform: 'instagram',
    title: 'Instagram Insights',
    subtitle: 'Tempel satu token — ID akun, postingan, reach, likes, komentar, saves & shares terisi otomatis.',
    costLabel: 'Cukup 1 Token',
    docsUrl: 'https://developers.facebook.com/apps/',
    steps: [
      'Buka Meta App Dashboard → aplikasi Anda → Use cases → Instagram API → "API setup with Instagram login".',
      'Di bagian "Generate access tokens", tambahkan akun Instagram Anda lalu klik "Generate token" (tanpa Facebook Login, tanpa Graph API Explorer).',
      'Salin token (awalan IGAA, EAAR, atau EAAG) dan tempel di bawah — ID akun & @username terdeteksi otomatis, lalu klik Simpan & Sync.',
    ],
    configFields: [
      { key: 'ig_user_id', label: 'ID Akun Instagram (opsional — hanya bila deteksi otomatis gagal)', placeholder: 'Contoh: 17841405942643766 (ada di samping @username di App Dashboard)', required: false },
    ],
    secretFields: [
      { key: 'access_token', label: 'Token Instagram / Meta', placeholder: 'Tempel token dari "Buat token" (IGAA… / EAAR… / EAAG…)', hint: 'Semua jenis token dari tombol "Buat token" didukung. Izin: instagram_business_basic & instagram_business_manage_insights. ID akun tidak perlu diisi.' },
    ],
  },
  tiktok: {
    platform: 'tiktok',
    title: 'TikTok Display API / Studio CSV',
    subtitle: 'Hubungkan TikTok API atau impor laporan performa langsung dari CSV TikTok Studio.',
    costLabel: 'API & CSV Ready',
    docsUrl: 'https://developers.tiktok.com/',
    steps: [
      'Jika sudah punya TikTok Developer App (scope user.info.basic & video.list), masukkan Access Token.',
      'Jika menggunakan laporan manual, kosongkan token lalu gunakan tombol Import CSV dari TikTok Studio.',
    ],
    configFields: [],
    secretFields: [
      { key: 'access_token', label: 'TikTok Access Token (Opsional)', placeholder: 'act.xxxxxx', hint: 'Opsional — bila kosong otomatis menggunakan mode TikTok Studio CSV.' },
    ],
  },
  website: {
    platform: 'website',
    title: 'Website Tracker',
    subtitle: 'Monitor uptime, kecepatan respon server, & pengunjung real-time langsung dari aplikasi ini.',
    costLabel: 'Built-in Real-Time',
    steps: [
      'Masukkan URL website yang ingin dimonitor (contoh: https://namadomain.com).',
      'Klik Test Koneksi atau Simpan & Sync — sistem langsung memeriksa status Online, SSL, & latensi server.',
      'Opsional: tempel 1 baris script pelacak ke <head> website untuk menghitung Active Visitors, Pageviews, & UTM real-time.',
    ],
    configFields: [
      { key: 'site_url', label: 'Website URL', placeholder: 'https://namadomain.com', required: true },
    ],
    secretFields: [],
  },
};

const DEMO_OVERVIEW: SocialMonitoringOverview = {
  db_ready: true,
  can_edit: true,
  connections: [
    {
      platform: 'instagram',
      display_name: 'Instagram Business',
      handle: '@jtrends.media',
      status: 'connected',
      followers_count: 64200,
      config: { ig_user_id: '178414059210' },
      has_credentials: true,
      last_synced_at: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    },
    {
      platform: 'tiktok',
      display_name: 'TikTok Creator',
      handle: '@jtrends.official',
      status: 'csv_only',
      followers_count: 52800,
      config: {},
      has_credentials: false,
      last_synced_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
    {
      platform: 'youtube',
      display_name: 'YouTube Channel',
      handle: '@JTrendsOfficial',
      status: 'connected',
      followers_count: 24600,
      config: { channel_id: 'UCdemoJTrends01' },
      has_credentials: true,
      last_synced_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    },
    {
      platform: 'website',
      display_name: 'Website Utama',
      handle: 'media.jtrends.web.id',
      status: 'connected',
      followers_count: 11400,
      config: {
        site_url: 'https://media.jtrends.web.id',
        probe: { online: true, http_status: 200, latency_ms: 84, ssl: true, script_detected: true },
      },
      web_stats: { active_visitors: 6, unique_visitors: 11400, total_pageviews: 28450 },
      has_credentials: true,
      last_synced_at: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    },
  ],
  metrics: [
    {
      id: 'm1',
      platform: 'instagram',
      external_post_id: 'ig_1',
      post_url: 'https://instagram.com/p/demo1',
      title: 'Instagram Carousel: Enrollment Info',
      format: 'Carousel',
      published_at: new Date(Date.now() - 2 * 86400 * 1000).toISOString(),
      views: 64200,
      reach: 64200,
      likes: 3938,
      comments: 142,
      shares: 210,
      saves: 812,
      clicks: 490,
      engagement_rate: 7.4,
      source: 'api',
    },
    {
      id: 'm2',
      platform: 'tiktok',
      external_post_id: 'tt_1',
      post_url: 'https://tiktok.com/@jtrends/video/1',
      title: 'TikTok: A Day in the Life of a Student',
      format: 'Short Video',
      published_at: new Date(Date.now() - 4 * 86400 * 1000).toISOString(),
      views: 112800,
      reach: 112800,
      likes: 7100,
      comments: 150,
      shares: 640,
      saves: 310,
      clicks: 240,
      engagement_rate: 6.99,
      source: 'csv',
    },
    {
      id: 'm3',
      platform: 'youtube',
      external_post_id: 'yt_1',
      post_url: 'https://youtube.com/watch?v=demo1',
      title: 'Shoot Interview with Principal (Full Recap)',
      format: 'Long Video',
      published_at: new Date(Date.now() - 6 * 86400 * 1000).toISOString(),
      views: 28400,
      reach: 28400,
      likes: 1420,
      comments: 195,
      shares: 84,
      saves: 0,
      clicks: 180,
      engagement_rate: 5.69,
      source: 'api',
    },
    {
      id: 'm4',
      platform: 'instagram',
      external_post_id: 'ig_2',
      post_url: 'https://instagram.com/p/demo2',
      title: 'Highlight National Science Olympiad Winner',
      format: 'Feed Post',
      published_at: new Date(Date.now() - 8 * 86400 * 1000).toISOString(),
      views: 41500,
      reach: 41500,
      likes: 2300,
      comments: 86,
      shares: 94,
      saves: 310,
      clicks: 120,
      engagement_rate: 6.28,
      source: 'api',
    },
  ],
  mentions: [
    {
      id: 'cm1',
      platform: 'instagram',
      external_comment_id: 'c_1',
      author_handle: '@nadia_putri',
      post_title: 'Instagram Carousel: Enrollment Info',
      comment_text: 'Kak untuk jadwal gelombang 2 PPDB apakah masih buka minggu depan?',
      sentiment: 'question',
      commented_at: new Date(Date.now() - 14 * 60 * 1000).toISOString(),
    },
    {
      id: 'cm2',
      platform: 'youtube',
      external_comment_id: 'c_2',
      author_handle: '@rafi_media',
      post_title: 'Shoot Interview with Principal',
      comment_text: 'Link brosur PDF di deskripsi video wawancara belum bisa dibuka ya?',
      sentiment: 'needs_action',
      commented_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'cm3',
      platform: 'tiktok',
      external_comment_id: 'c_3',
      author_handle: '@budi.santoso99',
      post_title: 'TikTok: A Day in the Life of a Student',
      comment_text: 'Videonya rapi banget editingnya, spill jadwal open house dong min!',
      sentiment: 'positive',
      commented_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
  ],
  logs: [
    {
      id: 'l1',
      platform: 'instagram',
      status: 'success',
      summary: 'Synced 18 Instagram posts (@jtrends.media)',
      items_synced: 18,
      created_at: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    },
    {
      id: 'l2',
      platform: 'youtube',
      status: 'success',
      summary: 'Synced 12 YouTube videos (24,600 subscribers)',
      items_synced: 12,
      created_at: new Date(Date.now() - 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'l3',
      platform: 'tiktok',
      status: 'warning',
      summary: 'Imported 14 TikTok rows from Studio CSV',
      items_synced: 14,
      created_at: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    },
  ],
};

async function callSocialEndpoint(payload: Record<string, unknown>, endpoint = ENDPOINT): Promise<any> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase belum dikonfigurasi');
  }

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Sesi login tidak ditemukan, silakan sign in ulang.');
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`Server mengembalikan respons tidak valid (${res.status})`);
  }

  if (!res.ok || parsed?.error) {
    throw new Error(parsed?.error || `Request gagal (${res.status})`);
  }
  return parsed;
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function toSafeNumber(raw: string | undefined): number {
  if (!raw) return 0;
  const cleaned = raw.replace(/[,%\s]/g, '').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? Math.round(num) : 0;
}

/**
 * Parses CSV exports from Meta Business Suite, TikTok Studio, YouTube Studio, or custom sheets.
 */
export function parseSocialAnalyticsCsv(csvText: string): CsvImportRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const first = lines[0];
  const delimiter = first.includes(';') && !first.includes(',') ? ';' : ',';
  const headers = parseCsvLine(first, delimiter).map((h) => h.toLowerCase().replace(/[^a-z0-9_]/g, '_'));

  const findCol = (patterns: string[]) =>
    headers.findIndex((h) => patterns.some((p) => h === p || h.includes(p)));

  const titleIdx = findCol(['title', 'caption', 'description', 'post_title', 'video_title', 'content_name', 'name']);
  const urlIdx = findCol(['url', 'permalink', 'link', 'post_url', 'video_link']);
  const formatIdx = findCol(['format', 'type', 'media_type', 'post_type']);
  const dateIdx = findCol(['published', 'publish_time', 'date', 'created', 'timestamp']);
  const viewsIdx = findCol(['views', 'video_views', 'impressions', 'plays', 'total_views']);
  const reachIdx = findCol(['reach', 'accounts_reached', 'unique_viewers', 'reached']);
  const likesIdx = findCol(['likes', 'reactions', 'like_count']);
  const commentsIdx = findCol(['comments', 'comment_count']);
  const sharesIdx = findCol(['shares', 'share_count']);
  const savesIdx = findCol(['saves', 'bookmarks', 'saved']);
  const clicksIdx = findCol(['clicks', 'link_clicks']);

  const parsed: CsvImportRow[] = [];
  for (let i = 1; i < Math.min(lines.length, 201); i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    if (cols.every((c) => !c)) continue;
    const views = viewsIdx >= 0 ? toSafeNumber(cols[viewsIdx]) : 0;
    const reach = reachIdx >= 0 ? toSafeNumber(cols[reachIdx]) : views;
    const likes = likesIdx >= 0 ? toSafeNumber(cols[likesIdx]) : 0;
    const comments = commentsIdx >= 0 ? toSafeNumber(cols[commentsIdx]) : 0;
    const shares = sharesIdx >= 0 ? toSafeNumber(cols[sharesIdx]) : 0;
    const saves = savesIdx >= 0 ? toSafeNumber(cols[savesIdx]) : 0;
    const clicks = clicksIdx >= 0 ? toSafeNumber(cols[clicksIdx]) : 0;
    const title = (titleIdx >= 0 ? cols[titleIdx] : '') || (urlIdx >= 0 ? cols[urlIdx] : '') || `Imported Post #${i}`;

    parsed.push({
      title: title.slice(0, 180),
      post_url: urlIdx >= 0 ? cols[urlIdx] : undefined,
      format: formatIdx >= 0 && cols[formatIdx] ? cols[formatIdx] : 'Post',
      published_at: dateIdx >= 0 && cols[dateIdx] ? cols[dateIdx] : undefined,
      views: Math.max(views, reach),
      reach: Math.max(reach, views),
      likes,
      comments,
      shares,
      saves,
      clicks,
    });
  }
  return parsed;
}

const OVERVIEW_CACHE_TTL_MS = 45_000;
const overviewCache = new Map<string, { data: SocialMonitoringOverview; ts: number }>();

/** 0 = everything. A cached answer for a longer period also serves a shorter one. */
function coversPeriod(loadedDays: number | undefined, wantedDays: number): boolean {
  const loaded = loadedDays ?? 0;
  if (loaded === 0) return true;
  return wantedDays !== 0 && loaded >= wantedDays;
}

function writeOverviewCache(workspaceId: string, data: SocialMonitoringOverview): void {
  overviewCache.set(workspaceId, { data, ts: Date.now() });
}

export const socialMonitoringService = {
  getCachedOverview(workspaceId: string, periodDays = 0): SocialMonitoringOverview | null {
    if (!isSupabaseConfigured) return DEMO_OVERVIEW;
    const hit = overviewCache.get(workspaceId);
    return hit && coversPeriod(hit.data.period_days, periodDays) ? hit.data : null;
  },

  invalidateOverviewCache(workspaceId?: string): void {
    if (workspaceId) {
      overviewCache.delete(workspaceId);
    } else {
      overviewCache.clear();
    }
  },

  /**
   * One page of published posts, filtered and counted in the database. Returns null when the server
   * cannot page (demo mode, tables not ready): the caller then slices the overview data it already has.
   */
  async listPosts(
    workspaceId: string,
    params: {
      page: number;
      pageSize: number;
      platform: string;
      format: string;
      since?: string;
      q?: string;
      campaignIds?: string[];
    },
  ): Promise<{ rows: SocialPostMetric[]; total: number } | null> {
    if (!isSupabaseConfigured) return null;
    const res = await callSocialEndpoint({
      action: 'list_posts',
      workspace_id: workspaceId,
      page: params.page,
      page_size: params.pageSize,
      platform: params.platform,
      format: params.format,
      since: params.since || '',
      q: params.q || '',
      campaign_ids: params.campaignIds || [],
    });
    if (res.fallback) return null;
    return { rows: (res.rows || []) as SocialPostMetric[], total: Number(res.total) || 0 };
  },

  /**
   * `periodDays` limits posts and comments to that many recent days (the server keeps older rows back and sends
   * counters instead); 0 / omitted = everything, which reports and the AI context need.
   */
  async getOverview(workspaceId: string, opts?: { force?: boolean; periodDays?: number }): Promise<SocialMonitoringOverview> {
    if (!isSupabaseConfigured) return DEMO_OVERVIEW;
    const periodDays = Math.max(0, opts?.periodDays ?? 0);
    if (!opts?.force) {
      const hit = overviewCache.get(workspaceId);
      if (hit && Date.now() - hit.ts < OVERVIEW_CACHE_TTL_MS && coversPeriod(hit.data.period_days, periodDays)) {
        return hit.data;
      }
    }
    const res = await callSocialEndpoint({ action: 'overview', workspace_id: workspaceId, period_days: periodDays });
    const result: SocialMonitoringOverview = {
      db_ready: Boolean(res.db_ready),
      can_edit: Boolean(res.can_edit),
      server_defaults: (res.server_defaults || undefined) as SocialMonitoringOverview['server_defaults'],
      connections: (res.connections || []) as SocialConnection[],
      metrics: (res.metrics || []) as SocialPostMetric[],
      mentions: (res.mentions || []) as SocialMention[],
      logs: (res.logs || []) as SocialSyncLog[],
      period_days: Number(res.period_days) || 0,
      totals: res.totals || undefined,
    };
    writeOverviewCache(workspaceId, result);
    return result;
  },

  async saveConnection(payload: {
    workspaceId: string;
    platform: 'youtube' | 'instagram' | 'tiktok' | 'website';
    displayName: string;
    handle?: string;
    followersCount?: number;
    config: Record<string, string>;
    secrets: Record<string, string>;
  }): Promise<{ connections: SocialConnection[]; logs: SocialSyncLog[] }> {
    if (!isSupabaseConfigured) {
      return { connections: DEMO_OVERVIEW.connections, logs: DEMO_OVERVIEW.logs };
    }
    const res = await callSocialEndpoint({
      action: 'save_connection',
      workspace_id: payload.workspaceId,
      platform: payload.platform,
      display_name: payload.displayName,
      handle: payload.handle || '',
      followers_count: payload.followersCount || 0,
      config: payload.config,
      secrets: payload.secrets,
    });
    overviewCache.delete(payload.workspaceId);
    return {
      connections: (res.connections || []) as SocialConnection[],
      logs: (res.logs || []) as SocialSyncLog[],
    };
  },

  async testConnection(payload: {
    workspaceId: string;
    platform: 'youtube' | 'instagram' | 'tiktok' | 'website';
    handle?: string;
    config: Record<string, string>;
    secrets: Record<string, string>;
  }): Promise<{ ok: boolean; summary?: string; error?: string; connection?: SocialConnection }> {
    if (!isSupabaseConfigured) {
      return { ok: true, summary: 'Demo connection verified successfully.' };
    }
    const res = await callSocialEndpoint({
      action: 'test_connection',
      workspace_id: payload.workspaceId,
      platform: payload.platform,
      handle: payload.handle || '',
      config: payload.config,
      secrets: payload.secrets,
    });
    const entry = res.results?.[payload.platform];
    return entry || { ok: false, error: 'Tidak ada respons dari platform.' };
  },

  async syncPlatform(
    workspaceId: string,
    platform?: 'youtube' | 'instagram' | 'tiktok' | 'website',
    periodDays = 0,
  ): Promise<SocialMonitoringOverview> {
    if (!isSupabaseConfigured) return DEMO_OVERVIEW;
    const res = await callSocialEndpoint({
      action: platform ? 'sync_platform' : 'sync_all',
      workspace_id: workspaceId,
      period_days: Math.max(0, periodDays),
      ...(platform ? { platform } : {}),
    });

    const results = res.results || {};
    const errors = Object.entries(results)
      .filter(([, val]: [string, any]) => !val?.ok)
      .map(([plat, val]: [string, any]) => `${plat}: ${val?.error || 'gagal'}`);
    if (!platform && errors.length === Object.keys(results).length && errors.length > 0) {
      throw new Error(errors.join(' | '));
    }
    if (platform && results[platform] && !results[platform].ok) {
      throw new Error(results[platform].error || `Gagal sinkronisasi ${platform}`);
    }

    const overviewResult: SocialMonitoringOverview = {
      db_ready: true,
      can_edit: true,
      server_defaults: (res.server_defaults || undefined) as SocialMonitoringOverview['server_defaults'],
      connections: (res.connections || []) as SocialConnection[],
      metrics: (res.metrics || []) as SocialPostMetric[],
      mentions: (res.mentions || []) as SocialMention[],
      logs: (res.logs || []) as SocialSyncLog[],
      period_days: Number(res.period_days) || 0,
      totals: res.totals || undefined,
    };
    writeOverviewCache(workspaceId, overviewResult);
    return overviewResult;
  },

  async getLiveWebsiteStatus(workspaceId: string): Promise<{
    web_stats: { active_visitors: number; unique_visitors: number; total_pageviews: number; last_hit_at?: string | null };
    probe?: Record<string, any> | null;
  } | null> {
    if (!isSupabaseConfigured) return null;
    const res = await callSocialEndpoint({ action: 'live_status', workspace_id: workspaceId });
    return {
      web_stats: res.web_stats,
      probe: res.probe || null,
    };
  },

  async startMetaOAuth(workspaceId: string): Promise<string> {
    if (!isSupabaseConfigured) {
      throw new Error('Meta OAuth popup hanya tersedia saat Supabase aktif.');
    }
    const res = await callSocialEndpoint({ action: 'start', workspace_id: workspaceId }, '/api/meta-oauth.php');
    if (!res?.auth_url) {
      throw new Error('URL otorisasi Meta tidak ditemukan.');
    }
    overviewCache.delete(workspaceId);
    return String(res.auth_url);
  },

  async disconnectPlatform(workspaceId: string, platform: 'youtube' | 'instagram' | 'tiktok' | 'website') {
    if (!isSupabaseConfigured) return DEMO_OVERVIEW;
    overviewCache.delete(workspaceId);
    return callSocialEndpoint({
      action: 'disconnect',
      workspace_id: workspaceId,
      platform,
    });
  },

  async importCsv(payload: {
    workspaceId: string;
    platform: SocialPlatform;
    campaignId?: string;
    rows: CsvImportRow[];
  }) {
    if (!isSupabaseConfigured) {
      return { imported: payload.rows.length, connections: DEMO_OVERVIEW.connections, metrics: DEMO_OVERVIEW.metrics, logs: DEMO_OVERVIEW.logs };
    }
    overviewCache.delete(payload.workspaceId);
    return callSocialEndpoint({
      action: 'import_csv',
      workspace_id: payload.workspaceId,
      platform: payload.platform,
      campaign_id: payload.campaignId || '',
      rows: payload.rows,
    });
  },

  async linkMentionTask(workspaceId: string, mentionId: string, taskId: string) {
    if (!isSupabaseConfigured) return { success: true };
    overviewCache.delete(workspaceId);
    return callSocialEndpoint({
      action: 'link_mention_task',
      workspace_id: workspaceId,
      mention_id: mentionId,
      task_id: taskId,
    });
  },
};
