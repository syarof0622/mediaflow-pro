-- Migration 057: Social Media Monitoring & Attribution Tables

CREATE TABLE IF NOT EXISTS public.social_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'instagram', 'tiktok', 'umami', 'facebook')),
  display_name TEXT NOT NULL,
  handle TEXT,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'csv_only', 'pending', 'error', 'disconnected')),
  followers_count INTEGER NOT NULL DEFAULT 0,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(workspace_id, platform)
);

CREATE TABLE IF NOT EXISTS public.social_post_metrics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  task_id UUID REFERENCES public.content_tasks(id) ON DELETE SET NULL,
  media_link_id UUID REFERENCES public.task_media_links(id) ON DELETE SET NULL,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'instagram', 'tiktok', 'umami', 'facebook')),
  external_post_id TEXT NOT NULL,
  post_url TEXT,
  title TEXT NOT NULL,
  format TEXT NOT NULL DEFAULT 'Post',
  thumbnail_url TEXT,
  published_at TIMESTAMPTZ,
  views INTEGER NOT NULL DEFAULT 0,
  reach INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  comments INTEGER NOT NULL DEFAULT 0,
  shares INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  engagement_rate NUMERIC(6, 2) NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'api' CHECK (source IN ('api', 'csv', 'manual')),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(workspace_id, platform, external_post_id)
);

CREATE TABLE IF NOT EXISTS public.social_mentions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('youtube', 'instagram', 'tiktok', 'umami', 'facebook')),
  external_comment_id TEXT NOT NULL,
  author_handle TEXT NOT NULL,
  post_title TEXT,
  post_url TEXT,
  comment_text TEXT NOT NULL,
  sentiment TEXT NOT NULL DEFAULT 'positive' CHECK (sentiment IN ('positive', 'question', 'needs_action')),
  linked_task_id UUID REFERENCES public.content_tasks(id) ON DELETE SET NULL,
  commented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(workspace_id, platform, external_comment_id)
);

CREATE TABLE IF NOT EXISTS public.social_sync_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('success', 'warning', 'error')),
  summary TEXT NOT NULL,
  items_synced INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_social_post_metrics_workspace_pub ON public.social_post_metrics(workspace_id, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_post_metrics_task ON public.social_post_metrics(task_id);
CREATE INDEX IF NOT EXISTS idx_social_mentions_workspace_time ON public.social_mentions(workspace_id, commented_at DESC);
CREATE INDEX IF NOT EXISTS idx_social_sync_logs_workspace_time ON public.social_sync_logs(workspace_id, created_at DESC);

ALTER TABLE public.social_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_post_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.social_sync_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workspace members read social connections" ON public.social_connections;
CREATE POLICY "Workspace members read social connections" ON public.social_connections
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "Workspace editors manage social connections" ON public.social_connections;
CREATE POLICY "Workspace editors manage social connections" ON public.social_connections
  FOR ALL TO authenticated
  USING (public.is_workspace_editor(workspace_id, auth.uid()))
  WITH CHECK (public.is_workspace_editor(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "Workspace members read social post metrics" ON public.social_post_metrics;
CREATE POLICY "Workspace members read social post metrics" ON public.social_post_metrics
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "Workspace editors manage social post metrics" ON public.social_post_metrics;
CREATE POLICY "Workspace editors manage social post metrics" ON public.social_post_metrics
  FOR ALL TO authenticated
  USING (public.is_workspace_editor(workspace_id, auth.uid()))
  WITH CHECK (public.is_workspace_editor(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "Workspace members read social mentions" ON public.social_mentions;
CREATE POLICY "Workspace members read social mentions" ON public.social_mentions
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "Workspace editors manage social mentions" ON public.social_mentions;
CREATE POLICY "Workspace editors manage social mentions" ON public.social_mentions
  FOR ALL TO authenticated
  USING (public.is_workspace_editor(workspace_id, auth.uid()))
  WITH CHECK (public.is_workspace_editor(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "Workspace members read social sync logs" ON public.social_sync_logs;
CREATE POLICY "Workspace members read social sync logs" ON public.social_sync_logs
  FOR SELECT TO authenticated
  USING (public.is_workspace_member(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "Workspace editors insert social sync logs" ON public.social_sync_logs;
CREATE POLICY "Workspace editors insert social sync logs" ON public.social_sync_logs
  FOR INSERT TO authenticated
  WITH CHECK (public.is_workspace_editor(workspace_id, auth.uid()));
