export type SocialPlatform = 'youtube' | 'instagram' | 'tiktok' | 'website' | 'facebook';

export type SocialConnectionStatus = 'connected' | 'csv_only' | 'pending' | 'error' | 'disconnected';

export interface WebsiteProbeInfo {
  online?: boolean;
  http_status?: number;
  latency_ms?: number;
  ssl?: boolean;
  effective_url?: string;
  page_title?: string;
  script_detected?: boolean;
  script_behind_cache?: boolean;
  checked_at?: string;
  error?: string | null;
}

export interface WebsiteLiveStats {
  active_visitors: number;
  unique_visitors: number;
  total_pageviews: number;
  last_hit_at?: string | null;
}

export interface SocialConnection {
  id?: string;
  workspace_id?: string;
  platform: SocialPlatform;
  display_name: string;
  handle?: string | null;
  status: SocialConnectionStatus;
  followers_count: number;
  config: Record<string, any>;
  has_credentials?: boolean;
  uses_default_key?: boolean;
  masked_credentials?: Record<string, string>;
  web_stats?: WebsiteLiveStats;
  last_synced_at?: string | null;
  last_error?: string | null;
}

export interface SocialPostMetric {
  id: string;
  workspace_id?: string;
  campaign_id?: string | null;
  task_id?: string | null;
  media_link_id?: string | null;
  platform: SocialPlatform;
  external_post_id?: string;
  post_url?: string | null;
  title: string;
  format: string;
  thumbnail_url?: string | null;
  published_at?: string | null;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
  engagement_rate: number;
  source: 'api' | 'csv' | 'manual';
  synced_at?: string | null;
}

export type MentionSentiment = 'positive' | 'question' | 'needs_action';

export interface SocialMention {
  id: string;
  platform: SocialPlatform;
  external_comment_id?: string;
  author_handle: string;
  post_title?: string | null;
  post_url?: string | null;
  comment_text: string;
  sentiment: MentionSentiment;
  linked_task_id?: string | null;
  commented_at: string;
}

export interface SocialSyncLog {
  id: string;
  platform: string;
  status: 'success' | 'warning' | 'error';
  summary: string;
  items_synced: number;
  created_at: string;
}

export interface SocialMonitoringOverview {
  db_ready: boolean;
  can_edit: boolean;
  server_defaults?: {
    youtube_api_key?: boolean;
    instagram_discovery?: boolean;
    instagram_oauth?: boolean;
  };
  connections: SocialConnection[];
  metrics: SocialPostMetric[];
  mentions: SocialMention[];
  logs: SocialSyncLog[];
  /** Days of history `metrics` / `mentions` cover (0 or missing = everything). The server trims older rows. */
  period_days?: number;
  /** Rows stored in total (before the period was applied), so counters stay true when older rows are not sent. */
  totals?: {
    metrics: number;
    mentions: number;
    metrics_by_platform: Record<string, number>;
    mentions_by_platform: Record<string, number>;
  };
}

export interface CsvImportRow {
  title: string;
  post_url?: string;
  format?: string;
  published_at?: string;
  views: number;
  reach: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  clicks: number;
  engagement_rate?: number;
}
