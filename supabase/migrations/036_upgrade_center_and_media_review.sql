-- 1. Create upgrade_notices table
CREATE TABLE IF NOT EXISTS upgrade_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  notice_type text NOT NULL DEFAULT 'app_update',
  priority text NOT NULL DEFAULT 'medium',
  target_scope text NOT NULL DEFAULT 'workspace',
  target_role text,
  app_version text,
  required_app_version text,
  database_version text,
  required_database_version text,
  sql_instructions text,
  manual_steps text,
  cta_label text,
  cta_url text,
  deadline_at timestamptz,
  countdown_enabled boolean DEFAULT false,
  mandatory boolean DEFAULT false,
  dismissible boolean DEFAULT true,
  status text NOT NULL DEFAULT 'active',
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 2. Create upgrade_notice_reads table
CREATE TABLE IF NOT EXISTS upgrade_notice_reads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  notice_id uuid REFERENCES upgrade_notices(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  dismissed boolean DEFAULT false,
  dismissed_at timestamptz,
  acknowledged boolean DEFAULT false,
  acknowledged_at timestamptz,
  created_at timestamptz DEFAULT now(),
  UNIQUE(notice_id, user_id)
);

-- 3. Create app_connection_settings table
CREATE TABLE IF NOT EXISTS app_connection_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  app_id text DEFAULT 'mediaflow-pro',
  app_key text,
  verified_domain text,
  server_url text,
  app_version text DEFAULT '1.0.0',
  database_version text DEFAULT '1.0.0',
  connection_status text DEFAULT 'not_connected',
  last_checked_at timestamptz,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 4. Create task_media_links table
CREATE TABLE IF NOT EXISTS task_media_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id uuid REFERENCES content_tasks(id) ON DELETE CASCADE,
  url text NOT NULL,
  platform text NOT NULL DEFAULT 'generic',
  title text,
  description text,
  embed_url text,
  thumbnail_url text,
  duration_seconds integer,
  added_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 5. Create task_media_comments table
CREATE TABLE IF NOT EXISTS task_media_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  task_id uuid REFERENCES content_tasks(id) ON DELETE CASCADE,
  media_link_id uuid REFERENCES task_media_links(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  comment_text text NOT NULL,
  timestamp_seconds integer,
  timestamp_label text,
  parent_comment_id uuid REFERENCES task_media_comments(id) ON DELETE CASCADE,
  status text DEFAULT 'open',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Set Row Level Security (RLS)
ALTER TABLE upgrade_notices ENABLE ROW LEVEL SECURITY;
ALTER TABLE upgrade_notice_reads ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_connection_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_media_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_media_comments ENABLE ROW LEVEL SECURITY;

-- Workspace Isolation RLS Policies

-- upgrade_notices
CREATE POLICY "Users can read notices in their workspace" ON upgrade_notices
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Admins can insert notices" ON upgrade_notices
  FOR INSERT TO authenticated WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

CREATE POLICY "Admins can update notices" ON upgrade_notices
  FOR UPDATE TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

CREATE POLICY "Admins can delete notices" ON upgrade_notices
  FOR DELETE TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

-- upgrade_notice_reads
CREATE POLICY "Users can manage their own notice reads" ON upgrade_notice_reads
  FOR ALL TO authenticated USING (
    user_id = auth.uid() AND
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Admins can read all notice reads" ON upgrade_notice_reads
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

-- app_connection_settings
CREATE POLICY "Admins can manage connection settings" ON app_connection_settings
  FOR ALL TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

-- task_media_links
CREATE POLICY "Users can read task media links in their workspace" ON task_media_links
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert task media links in their workspace" ON task_media_links
  FOR INSERT TO authenticated WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update their own task media links or admins" ON task_media_links
  FOR UPDATE TO authenticated USING (
    (added_by = auth.uid() OR workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    ))
    AND workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete their own task media links or admins" ON task_media_links
  FOR DELETE TO authenticated USING (
    (added_by = auth.uid() OR workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    ))
    AND workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

-- task_media_comments
CREATE POLICY "Users can read task media comments in their workspace" ON task_media_comments
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can insert task media comments in their workspace" ON task_media_comments
  FOR INSERT TO authenticated WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can update their own task media comments or admins" ON task_media_comments
  FOR UPDATE TO authenticated USING (
    (user_id = auth.uid() OR workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    ))
    AND workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

CREATE POLICY "Users can delete their own task media comments or admins" ON task_media_comments
  FOR DELETE TO authenticated USING (
    (user_id = auth.uid() OR workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    ))
    AND workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );
