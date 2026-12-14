-- =========================================================================================
-- MEDIAFLOW PRO: ULTIMATE SETUP (DROPS ALL DATA & RECREATES TABLES)
-- =========================================================================================
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==========================================
-- Safe Teardown (Drops existing tables before creating)
-- ==========================================
















































-- ==========================================
-- Executing Migrations 001 to 058
-- ==========================================
-- =========================================================================================
-- MEDIAFLOW PRO: SUPABASE CORE SCHEMA
-- =========================================================================================

-- Enable UUID extension just in case
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==========================================
-- Safe Teardown (Drops existing tables before creating)
-- ==========================================
















-- Drop generic tables from old schema if they exist




-- ==========================================
-- 0. Helper Functions (For RLS and Security)
-- ==========================================

CREATE OR REPLACE FUNCTION is_workspace_member(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid AND status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


CREATE OR REPLACE FUNCTION is_workspace_admin(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid AND status = 'active'
    AND role IN ('owner', 'admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


CREATE OR REPLACE FUNCTION can_access_campaign(campaign_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  camp_workspace_id uuid;
BEGIN
  SELECT workspace_id INTO camp_workspace_id FROM campaigns WHERE id = campaign_uuid;
  RETURN is_workspace_member(camp_workspace_id, user_uuid);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


CREATE OR REPLACE FUNCTION can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  task_workspace_id uuid;
BEGIN
  SELECT workspace_id INTO task_workspace_id FROM content_tasks WHERE id = task_uuid;
  RETURN is_workspace_member(task_workspace_id, user_uuid);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- ==========================================
-- 1. Table Definitions
-- ==========================================

-- 1. profiles
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  avatar_url TEXT,
  role TEXT DEFAULT 'member',
  job_title TEXT,
  department TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. workspaces
CREATE TABLE IF NOT EXISTS workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  logo_url TEXT,
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. workspace_members
CREATE TABLE IF NOT EXISTS workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'member', -- owner, admin, editor, reviewer, designer, writer, member, viewer, guest
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workspace_id, user_id)
);

-- 4. campaigns (replaces projects)
CREATE TABLE IF NOT EXISTS campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  campaign_type TEXT, 
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'Planning', 
  health TEXT DEFAULT 'On track', 
  priority TEXT DEFAULT 'Medium',
  privacy TEXT DEFAULT 'Workspace',
  start_date DATE,
  due_date DATE,
  progress NUMERIC DEFAULT 0,
  color TEXT DEFAULT '#6366f1',
  icon TEXT,
  archived BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. sections (Kanban/editorial workflow columns)
CREATE TABLE IF NOT EXISTS sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. content_tasks (replaces tasks)
CREATE TABLE IF NOT EXISTS content_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  section_id UUID REFERENCES sections(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT DEFAULT 'Idea',
  priority TEXT DEFAULT 'Medium',
  channel TEXT,
  content_type TEXT,
  approval_status TEXT DEFAULT 'Draft',
  assignee_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  creator_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  reviewer_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  start_date DATE,
  due_date DATE,
  scheduled_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  position INTEGER DEFAULT 0,
  caption TEXT,
  hashtags TEXT,
  content_brief TEXT,
  revision_notes TEXT,
  archived BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. task_comments
CREATE TABLE IF NOT EXISTS task_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES content_tasks(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  parent_comment_id UUID REFERENCES task_comments(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. task_dependencies
CREATE TABLE IF NOT EXISTS task_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES content_tasks(id) ON DELETE CASCADE,
  depends_on_task_id UUID REFERENCES content_tasks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(task_id, depends_on_task_id),
  CONSTRAINT no_self_dependency CHECK (task_id != depends_on_task_id)
);

-- 9. media_assets
CREATE TABLE IF NOT EXISTS media_assets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  task_id UUID REFERENCES content_tasks(id) ON DELETE SET NULL,
  uploaded_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  storage_path TEXT,
  file_type TEXT,
  mime_type TEXT,
  file_size BIGINT,
  asset_type TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 10. notifications
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  type TEXT,
  title TEXT NOT NULL,
  body TEXT,
  entity_type TEXT,
  entity_id UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 11. activity_logs
CREATE TABLE IF NOT EXISTS activity_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  entity_type TEXT,
  entity_id UUID,
  action TEXT NOT NULL,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 12. creative_requests
CREATE TABLE IF NOT EXISTS creative_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  requested_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  request_type TEXT,
  channel TEXT,
  priority TEXT DEFAULT 'Medium',
  due_date DATE,
  status TEXT DEFAULT 'Submitted',
  created_task_id UUID REFERENCES content_tasks(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 13. content_templates
CREATE TABLE IF NOT EXISTS content_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  content_type TEXT,
  channel TEXT,
  template_data JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 14. media_reports
CREATE TABLE IF NOT EXISTS media_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  report_type TEXT,
  date_start DATE,
  date_end DATE,
  summary TEXT,
  metrics JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);


-- ==========================================
-- 2. Triggers for updated_at
-- ==========================================

CREATE OR REPLACE FUNCTION update_modified_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_profiles_modtime ON profiles;
CREATE TRIGGER update_profiles_modtime BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_workspaces_modtime ON workspaces;
CREATE TRIGGER update_workspaces_modtime BEFORE UPDATE ON workspaces FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_campaigns_modtime ON campaigns;
CREATE TRIGGER update_campaigns_modtime BEFORE UPDATE ON campaigns FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_sections_modtime ON sections;
CREATE TRIGGER update_sections_modtime BEFORE UPDATE ON sections FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_content_tasks_modtime ON content_tasks;
CREATE TRIGGER update_content_tasks_modtime BEFORE UPDATE ON content_tasks FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_task_comments_modtime ON task_comments;
CREATE TRIGGER update_task_comments_modtime BEFORE UPDATE ON task_comments FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_media_assets_modtime ON media_assets;
CREATE TRIGGER update_media_assets_modtime BEFORE UPDATE ON media_assets FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_creative_requests_modtime ON creative_requests;
CREATE TRIGGER update_creative_requests_modtime BEFORE UPDATE ON creative_requests FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_content_templates_modtime ON content_templates;
CREATE TRIGGER update_content_templates_modtime BEFORE UPDATE ON content_templates FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
DROP TRIGGER IF EXISTS update_media_reports_modtime ON media_reports;
CREATE TRIGGER update_media_reports_modtime BEFORE UPDATE ON media_reports FOR EACH ROW EXECUTE PROCEDURE update_modified_column();


-- ==========================================
-- 3. Indexes for Performance
-- ==========================================

CREATE INDEX IF NOT EXISTS idx_workspace_members_user_workspace ON workspace_members(user_id, workspace_id);
CREATE INDEX IF NOT EXISTS idx_campaigns_workspace_id ON campaigns(workspace_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_campaign_id ON content_tasks(campaign_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_workspace_id ON content_tasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_assignee_id ON content_tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_creator_id ON content_tasks(creator_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_reviewer_id ON content_tasks(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_due_date ON content_tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_content_tasks_scheduled_at ON content_tasks(scheduled_at);
CREATE INDEX IF NOT EXISTS idx_content_tasks_published_at ON content_tasks(published_at);
CREATE INDEX IF NOT EXISTS idx_content_tasks_status ON content_tasks(status);
CREATE INDEX IF NOT EXISTS idx_content_tasks_approval_status ON content_tasks(approval_status);
CREATE INDEX IF NOT EXISTS idx_content_tasks_channel ON content_tasks(channel);
CREATE INDEX IF NOT EXISTS idx_content_tasks_created_at ON content_tasks(created_at);
CREATE INDEX IF NOT EXISTS idx_task_comments_task_id ON task_comments(task_id);
CREATE INDEX IF NOT EXISTS idx_media_assets_task_id ON media_assets(task_id);
CREATE INDEX IF NOT EXISTS idx_media_assets_campaign_id ON media_assets(campaign_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_workspace_id ON activity_logs(workspace_id);


-- ==========================================
-- 4. Supabase Auth Trigger (handle_new_user)
-- ==========================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
DECLARE
  new_workspace_id uuid;
BEGIN
  -- Insert into profiles
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    new.id,
    new.email,
    COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data->>'avatar_url'
  );

  -- Create a default personal workspace for the user
  INSERT INTO public.workspaces (name, slug, owner_id)
  VALUES (
    COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)) || '''s Workspace',
    LOWER(REGEXP_REPLACE(COALESCE(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)), '[^a-zA-Z0-9]', '-', 'g')) || '-' || extract(epoch from now())::int,
    new.id
  ) RETURNING id INTO new_workspace_id;

  -- Add user as owner of the new workspace
  INSERT INTO public.workspace_members (workspace_id, user_id, role, status)
  VALUES (new_workspace_id, new.id, 'owner', 'active');

  RETURN new;
END;
$$ language plpgsql security definer;

-- Trigger the function every time a user is created
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();


-- ==========================================
-- 5. Row Level Security Policies
-- ==========================================

-- Enable RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE creative_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE content_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_reports ENABLE ROW LEVEL SECURITY;

-- profiles
DROP POLICY IF EXISTS "Users can read profiles in the same workspace" ON profiles;
CREATE POLICY "Users can read profiles in the same workspace" ON profiles
  FOR SELECT USING (
    profiles.id IN (
      SELECT wm.user_id FROM workspace_members wm 
      WHERE wm.workspace_id IN (
        SELECT wm2.workspace_id FROM workspace_members wm2 WHERE wm2.user_id = auth.uid()
      )
    ) OR profiles.id = auth.uid()
  );
DROP POLICY IF EXISTS "Users can update their own profile" ON profiles;
CREATE POLICY "Users can update their own profile" ON profiles FOR UPDATE USING (auth.uid() = profiles.id);
-- Insert is usually handled by the auth trigger, but just in case:
DROP POLICY IF EXISTS "Users can insert their own profile" ON profiles;
CREATE POLICY "Users can insert their own profile" ON profiles FOR INSERT WITH CHECK (auth.uid() = profiles.id);


-- workspaces
DROP POLICY IF EXISTS "Workspace members can read workspace" ON workspaces;
CREATE POLICY "Workspace members can read workspace" ON workspaces
  FOR SELECT USING (is_workspace_member(workspaces.id, auth.uid()));
DROP POLICY IF EXISTS "Workspace owners/admins can update workspace" ON workspaces;
CREATE POLICY "Workspace owners/admins can update workspace" ON workspaces
  FOR UPDATE USING (is_workspace_admin(workspaces.id, auth.uid()));
DROP POLICY IF EXISTS "Workspace owners can delete workspace" ON workspaces;
CREATE POLICY "Workspace owners can delete workspace" ON workspaces
  FOR DELETE USING (workspaces.owner_id = auth.uid());
DROP POLICY IF EXISTS "Authenticated users can create workspaces" ON workspaces;
CREATE POLICY "Authenticated users can create workspaces" ON workspaces
  FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());


-- workspace_members
DROP POLICY IF EXISTS "Workspace members can read member list" ON workspace_members;
CREATE POLICY "Workspace members can read member list" ON workspace_members
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Owners/admins can manage members" ON workspace_members;
CREATE POLICY "Owners/admins can manage members" ON workspace_members
  FOR ALL USING (is_workspace_admin(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Users can read their own membership" ON workspace_members;
CREATE POLICY "Users can read their own membership" ON workspace_members
  FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Users can create their own membership" ON workspace_members;
CREATE POLICY "Users can create their own membership" ON workspace_members
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());


-- campaigns
DROP POLICY IF EXISTS "Workspace members can read campaigns" ON campaigns;
CREATE POLICY "Workspace members can read campaigns" ON campaigns
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can create campaigns" ON campaigns;
CREATE POLICY "Workspace members can create campaigns" ON campaigns
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Campaign owner, workspace owner, or admin can update campaigns" ON campaigns;
CREATE POLICY "Campaign owner, workspace owner, or admin can update campaigns" ON campaigns
  FOR UPDATE USING (
    owner_id = auth.uid() OR is_workspace_admin(workspace_id, auth.uid())
  );
DROP POLICY IF EXISTS "Workspace owner/admin can delete campaigns" ON campaigns;
CREATE POLICY "Workspace owner/admin can delete campaigns" ON campaigns
  FOR DELETE USING (is_workspace_admin(workspace_id, auth.uid()));


-- sections
DROP POLICY IF EXISTS "Workspace members can read sections" ON sections;
CREATE POLICY "Workspace members can read sections" ON sections
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can create/update sections" ON sections;
CREATE POLICY "Workspace members can create/update sections" ON sections
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can update sections" ON sections;
CREATE POLICY "Workspace members can update sections" ON sections
  FOR UPDATE USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace owner/admin can delete sections" ON sections;
CREATE POLICY "Workspace owner/admin can delete sections" ON sections
  FOR DELETE USING (is_workspace_admin(workspace_id, auth.uid()));


-- content_tasks
DROP POLICY IF EXISTS "Workspace members can read tasks" ON content_tasks;
CREATE POLICY "Workspace members can read tasks" ON content_tasks
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can create tasks" ON content_tasks;
CREATE POLICY "Workspace members can create tasks" ON content_tasks
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Targeted individuals or admins can update tasks" ON content_tasks;
CREATE POLICY "Targeted individuals or admins can update tasks" ON content_tasks
  FOR UPDATE USING (
    assignee_id = auth.uid() OR 
    creator_id = auth.uid() OR 
    reviewer_id = auth.uid() OR 
    is_workspace_admin(workspace_id, auth.uid()) OR
    (SELECT owner_id FROM campaigns WHERE id = content_tasks.campaign_id) = auth.uid()
  );
DROP POLICY IF EXISTS "Creator, campaign owner, workspace admin or owner can delete tasks" ON content_tasks;
CREATE POLICY "Creator, campaign owner, workspace admin or owner can delete tasks" ON content_tasks
  FOR DELETE USING (
    creator_id = auth.uid() OR 
    is_workspace_admin(workspace_id, auth.uid()) OR
    (SELECT owner_id FROM campaigns WHERE id = content_tasks.campaign_id) = auth.uid()
  );


-- task_comments
DROP POLICY IF EXISTS "Workspace members can read comments for accessible tasks" ON task_comments;
CREATE POLICY "Workspace members can read comments for accessible tasks" ON task_comments
  FOR SELECT USING (can_access_task(task_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can create comments for accessible tasks" ON task_comments;
CREATE POLICY "Workspace members can create comments for accessible tasks" ON task_comments
  FOR INSERT WITH CHECK (can_access_task(task_id, auth.uid()));
DROP POLICY IF EXISTS "Comment owner can update their own comment" ON task_comments;
CREATE POLICY "Comment owner can update their own comment" ON task_comments
  FOR UPDATE USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Comment owner or admin can delete comment" ON task_comments;
CREATE POLICY "Comment owner or admin can delete comment" ON task_comments
  FOR DELETE USING (
    user_id = auth.uid() OR 
    is_workspace_admin((SELECT workspace_id FROM content_tasks WHERE id = task_comments.task_id), auth.uid())
  );


-- task_dependencies
DROP POLICY IF EXISTS "Workspace members can read dependencies" ON task_dependencies;
CREATE POLICY "Workspace members can read dependencies" ON task_dependencies
  FOR SELECT USING (can_access_task(task_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can create dependencies" ON task_dependencies;
CREATE POLICY "Workspace members can create dependencies" ON task_dependencies
  FOR INSERT WITH CHECK (can_access_task(task_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can delete dependencies" ON task_dependencies;
CREATE POLICY "Workspace members can delete dependencies" ON task_dependencies
  FOR DELETE USING (can_access_task(task_id, auth.uid()));


-- media_assets
DROP POLICY IF EXISTS "Workspace members can read assets" ON media_assets;
CREATE POLICY "Workspace members can read assets" ON media_assets
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can upload assets" ON media_assets;
CREATE POLICY "Workspace members can upload assets" ON media_assets
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Asset uploader or admin can delete assets" ON media_assets;
CREATE POLICY "Asset uploader or admin can delete assets" ON media_assets
  FOR DELETE USING (
    uploaded_by = auth.uid() OR is_workspace_admin(workspace_id, auth.uid())
  );


-- notifications
DROP POLICY IF EXISTS "Users can read their own notifications" ON notifications;
CREATE POLICY "Users can read their own notifications" ON notifications
  FOR SELECT USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Users can update their own notifications as read" ON notifications;
CREATE POLICY "Users can update their own notifications as read" ON notifications
  FOR UPDATE USING (user_id = auth.uid());


-- activity_logs
DROP POLICY IF EXISTS "Workspace members can read activity logs" ON activity_logs;
CREATE POLICY "Workspace members can read activity logs" ON activity_logs
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "System/app can insert activity logs through authenticated users" ON activity_logs;
CREATE POLICY "System/app can insert activity logs through authenticated users" ON activity_logs
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));


-- creative_requests
DROP POLICY IF EXISTS "Workspace members can read requests" ON creative_requests;
CREATE POLICY "Workspace members can read requests" ON creative_requests
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace members can create requests" ON creative_requests;
CREATE POLICY "Workspace members can create requests" ON creative_requests
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Request owner or admin can update requests" ON creative_requests;
CREATE POLICY "Request owner or admin can update requests" ON creative_requests
  FOR UPDATE USING (
    requested_by = auth.uid() OR is_workspace_admin(workspace_id, auth.uid())
  );


-- content_templates
DROP POLICY IF EXISTS "Workspace members can read templates" ON content_templates;
CREATE POLICY "Workspace members can read templates" ON content_templates
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace admins and editors can manage templates" ON content_templates;
CREATE POLICY "Workspace admins and editors can manage templates" ON content_templates
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM workspace_members 
      WHERE workspace_id = content_templates.workspace_id 
      AND user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')
    )
  );


-- media_reports
DROP POLICY IF EXISTS "Workspace members can read reports" ON media_reports;
CREATE POLICY "Workspace members can read reports" ON media_reports
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
DROP POLICY IF EXISTS "Workspace admins and editors can create/update reports" ON media_reports;
CREATE POLICY "Workspace admins and editors can create/update reports" ON media_reports
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM workspace_members 
      WHERE workspace_id = media_reports.workspace_id 
      AND user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')
    )
  );


-- ==========================================
-- 6. Storage Bucket Configuration
-- ==========================================

-- Note: The following commands should ideally be executed via the Supabase Dashboard
-- or using the Supabase Service Role key in your migrations if you have privileges.
-- We are providing the standard SQL format used by Supabase to create and protect buckets.

INSERT INTO storage.buckets (id, name, public) 
VALUES ('media-assets', 'media-assets', true)
ON CONFLICT (id) DO NOTHING;

-- Storage Policies for 'media-assets' bucket
DROP POLICY IF EXISTS "Authenticated users can upload files to their workspace path" ON storage.objects;
CREATE POLICY "Authenticated users can upload files to their workspace path" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'media-assets' AND
    (storage.foldername(name))[1] IN (
      SELECT w.id::text FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Workspace members can read files" ON storage.objects;
CREATE POLICY "Workspace members can read files" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'media-assets' AND
    (storage.foldername(name))[1] IN (
      SELECT w.id::text FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

-- ==========================================
-- 7. Backward Compatibility Views (Option A)
-- ==========================================
-- These views ensure the frontend can still query "projects" and "tasks"
-- without breaking while we transition the frontend codebase incrementally.

CREATE OR REPLACE VIEW projects WITH (security_invoker = true) AS 
  SELECT 
    id, workspace_id, NULL as team_id, name, description, owner_id, status, 
    privacy, start_date, due_date, progress, color, icon, 
    created_at, updated_at
  FROM campaigns;

CREATE OR REPLACE VIEW tasks WITH (security_invoker = true) AS
  SELECT
    id, workspace_id, campaign_id as project_id, section_id, title, description,
    status, priority, assignee_id, creator_id, due_date, position,
    created_at, updated_at
  FROM content_tasks;

-- Create media_programs table
CREATE TABLE IF NOT EXISTS media_programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  status TEXT DEFAULT 'Planning',
  health TEXT DEFAULT 'On track',
  start_date DATE,
  due_date DATE,
  progress NUMERIC DEFAULT 0,
  color TEXT DEFAULT '#6366f1',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create media_program_campaigns junction table
CREATE TABLE IF NOT EXISTS media_program_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_program_id UUID REFERENCES media_programs(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  CONSTRAINT unique_program_campaign UNIQUE (media_program_id, campaign_id)
);

-- Create publication_goals table
CREATE TABLE IF NOT EXISTS publication_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  goal_type TEXT,
  target_value NUMERIC DEFAULT 0,
  current_value NUMERIC DEFAULT 0,
  unit TEXT,
  status TEXT DEFAULT 'Not Started',
  start_date DATE,
  due_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create workflow_automations table
CREATE TABLE IF NOT EXISTS workflow_automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  trigger_type TEXT,
  conditions JSONB DEFAULT '{}'::JSONB,
  actions JSONB DEFAULT '{}'::JSONB,
  enabled BOOLEAN DEFAULT TRUE,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE media_programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE media_program_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE publication_goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_automations ENABLE ROW LEVEL SECURITY;

-- Standard Policies
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can access their workspace media programs') THEN
    DROP POLICY IF EXISTS "Users can access their workspace media programs" ON media_programs;
CREATE POLICY "Users can access their workspace media programs" ON media_programs
      FOR ALL USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can access their workspace media program campaigns') THEN
    DROP POLICY IF EXISTS "Users can access their workspace media program campaigns" ON media_program_campaigns;
CREATE POLICY "Users can access their workspace media program campaigns" ON media_program_campaigns
      FOR ALL USING (media_program_id IN (SELECT id FROM media_programs));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can access their workspace publication goals') THEN
    DROP POLICY IF EXISTS "Users can access their workspace publication goals" ON publication_goals;
CREATE POLICY "Users can access their workspace publication goals" ON publication_goals
      FOR ALL USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can access their workspace workflow automations') THEN
    DROP POLICY IF EXISTS "Users can access their workspace workflow automations" ON workflow_automations;
CREATE POLICY "Users can access their workspace workflow automations" ON workflow_automations
      FOR ALL USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
END
$$;
-- =============================================
-- 003: Publication Goals — Full Setup
-- Creates table if missing, adds indexes, enables RLS
-- Safe additive — uses IF NOT EXISTS everywhere
-- =============================================

-- Step 1: Create publication_goals table if it doesn't exist
CREATE TABLE IF NOT EXISTS publication_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  goal_type TEXT,
  target_value NUMERIC DEFAULT 0,
  current_value NUMERIC DEFAULT 0,
  unit TEXT,
  status TEXT DEFAULT 'Not Started',
  start_date DATE,
  due_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Step 2: Add indexes
CREATE INDEX IF NOT EXISTS idx_publication_goals_workspace_id ON publication_goals(workspace_id);
CREATE INDEX IF NOT EXISTS idx_publication_goals_campaign_id ON publication_goals(campaign_id);
CREATE INDEX IF NOT EXISTS idx_publication_goals_owner_id ON publication_goals(owner_id);
CREATE INDEX IF NOT EXISTS idx_publication_goals_status ON publication_goals(status);
CREATE INDEX IF NOT EXISTS idx_publication_goals_goal_type ON publication_goals(goal_type);
CREATE INDEX IF NOT EXISTS idx_publication_goals_due_date ON publication_goals(due_date);

-- Step 3: Enable RLS
ALTER TABLE publication_goals ENABLE ROW LEVEL SECURITY;

-- Step 4: Create RLS policies
DO $$
BEGIN
  -- Drop old catch-all policy if it exists
  IF EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can access their workspace publication goals' AND tablename = 'publication_goals') THEN
    DROP POLICY "Users can access their workspace publication goals" ON publication_goals;
  END IF;

  -- SELECT: Workspace members can read
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_select' AND tablename = 'publication_goals') THEN
    DROP POLICY IF EXISTS "pub_goals_select" ON publication_goals;
CREATE POLICY "pub_goals_select" ON publication_goals
      FOR SELECT USING (
        workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid())
      );
  END IF;

  -- INSERT: Workspace members can create
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_insert' AND tablename = 'publication_goals') THEN
    DROP POLICY IF EXISTS "pub_goals_insert" ON publication_goals;
CREATE POLICY "pub_goals_insert" ON publication_goals
      FOR INSERT WITH CHECK (
        workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid())
      );
  END IF;

  -- UPDATE: Goal owner, workspace owner, or admin can update
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_update' AND tablename = 'publication_goals') THEN
    DROP POLICY IF EXISTS "pub_goals_update" ON publication_goals;
CREATE POLICY "pub_goals_update" ON publication_goals
      FOR UPDATE USING (
        owner_id = auth.uid()
        OR workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
        )
      );
  END IF;

  -- DELETE: Goal owner, workspace owner, or admin can delete
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_delete' AND tablename = 'publication_goals') THEN
    DROP POLICY IF EXISTS "pub_goals_delete" ON publication_goals;
CREATE POLICY "pub_goals_delete" ON publication_goals
      FOR DELETE USING (
        owner_id = auth.uid()
        OR workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
        )
      );
  END IF;
END
$$;
-- =============================================
-- 004: Team Management & Invites
-- Safe additive migration — uses IF NOT EXISTS everywhere
-- =============================================

-- Step 1: Create teams table
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT '#6366f1',
  icon TEXT,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_teams_workspace_id ON teams(workspace_id);
CREATE INDEX IF NOT EXISTS idx_teams_created_by ON teams(created_by);

-- Step 2: Create team_members table
CREATE TABLE IF NOT EXISTS team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'member',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(team_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_team_members_workspace_id ON team_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team_id ON team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_role ON team_members(role);

-- Step 3: Create campaign_members table
CREATE TABLE IF NOT EXISTS campaign_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'viewer',
  source TEXT DEFAULT 'manual',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(campaign_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_members_workspace_id ON campaign_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_campaign_members_campaign_id ON campaign_members(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_members_user_id ON campaign_members(user_id);
CREATE INDEX IF NOT EXISTS idx_campaign_members_role ON campaign_members(role);

-- Step 4: Create campaign_teams table
CREATE TABLE IF NOT EXISTS campaign_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'viewer',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(campaign_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_teams_workspace_id ON campaign_teams(workspace_id);
CREATE INDEX IF NOT EXISTS idx_campaign_teams_campaign_id ON campaign_teams(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_teams_team_id ON campaign_teams(team_id);

-- Step 5: Create invite_links table
CREATE TABLE IF NOT EXISTS invite_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE NULL,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE NULL,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  token TEXT UNIQUE NOT NULL,
  invite_type TEXT NOT NULL DEFAULT 'workspace',
  role TEXT DEFAULT 'member',
  require_login BOOLEAN DEFAULT TRUE,
  max_uses INTEGER,
  use_count INTEGER DEFAULT 0,
  expires_at TIMESTAMPTZ,
  disabled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invite_links_workspace_id ON invite_links(workspace_id);
CREATE INDEX IF NOT EXISTS idx_invite_links_token ON invite_links(token);
CREATE INDEX IF NOT EXISTS idx_invite_links_campaign_id ON invite_links(campaign_id);
CREATE INDEX IF NOT EXISTS idx_invite_links_team_id ON invite_links(team_id);
CREATE INDEX IF NOT EXISTS idx_invite_links_disabled ON invite_links(disabled);
CREATE INDEX IF NOT EXISTS idx_invite_links_expires_at ON invite_links(expires_at);

-- Step 6: Create invite_acceptances table
CREATE TABLE IF NOT EXISTS invite_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_link_id UUID REFERENCES invite_links(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  accepted_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(invite_link_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_invite_acceptances_invite_link_id ON invite_acceptances(invite_link_id);
CREATE INDEX IF NOT EXISTS idx_invite_acceptances_user_id ON invite_acceptances(user_id);
CREATE INDEX IF NOT EXISTS idx_invite_acceptances_workspace_id ON invite_acceptances(workspace_id);

-- =============================================
-- RLS Policies
-- =============================================

ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE invite_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE invite_acceptances ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- Teams
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_select' AND tablename = 'teams') THEN
    DROP POLICY IF EXISTS "teams_select" ON teams;
CREATE POLICY "teams_select" ON teams FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_insert' AND tablename = 'teams') THEN
    DROP POLICY IF EXISTS "teams_insert" ON teams;
CREATE POLICY "teams_insert" ON teams FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_update' AND tablename = 'teams') THEN
    DROP POLICY IF EXISTS "teams_update" ON teams;
CREATE POLICY "teams_update" ON teams FOR UPDATE USING (created_by = auth.uid() OR workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_delete' AND tablename = 'teams') THEN
    DROP POLICY IF EXISTS "teams_delete" ON teams;
CREATE POLICY "teams_delete" ON teams FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;

  -- Team Members
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_select' AND tablename = 'team_members') THEN
    DROP POLICY IF EXISTS "team_members_select" ON team_members;
CREATE POLICY "team_members_select" ON team_members FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_insert' AND tablename = 'team_members') THEN
    DROP POLICY IF EXISTS "team_members_insert" ON team_members;
CREATE POLICY "team_members_insert" ON team_members FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_update' AND tablename = 'team_members') THEN
    DROP POLICY IF EXISTS "team_members_update" ON team_members;
CREATE POLICY "team_members_update" ON team_members FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_delete' AND tablename = 'team_members') THEN
    DROP POLICY IF EXISTS "team_members_delete" ON team_members;
CREATE POLICY "team_members_delete" ON team_members FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;

  -- Campaign Members
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_select' AND tablename = 'campaign_members') THEN
    DROP POLICY IF EXISTS "campaign_members_select" ON campaign_members;
CREATE POLICY "campaign_members_select" ON campaign_members FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_insert' AND tablename = 'campaign_members') THEN
    DROP POLICY IF EXISTS "campaign_members_insert" ON campaign_members;
CREATE POLICY "campaign_members_insert" ON campaign_members FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_update' AND tablename = 'campaign_members') THEN
    DROP POLICY IF EXISTS "campaign_members_update" ON campaign_members;
CREATE POLICY "campaign_members_update" ON campaign_members FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_delete' AND tablename = 'campaign_members') THEN
    DROP POLICY IF EXISTS "campaign_members_delete" ON campaign_members;
CREATE POLICY "campaign_members_delete" ON campaign_members FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;

  -- Campaign Teams
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_select' AND tablename = 'campaign_teams') THEN
    DROP POLICY IF EXISTS "campaign_teams_select" ON campaign_teams;
CREATE POLICY "campaign_teams_select" ON campaign_teams FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_insert' AND tablename = 'campaign_teams') THEN
    DROP POLICY IF EXISTS "campaign_teams_insert" ON campaign_teams;
CREATE POLICY "campaign_teams_insert" ON campaign_teams FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_update' AND tablename = 'campaign_teams') THEN
    DROP POLICY IF EXISTS "campaign_teams_update" ON campaign_teams;
CREATE POLICY "campaign_teams_update" ON campaign_teams FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_delete' AND tablename = 'campaign_teams') THEN
    DROP POLICY IF EXISTS "campaign_teams_delete" ON campaign_teams;
CREATE POLICY "campaign_teams_delete" ON campaign_teams FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;

  -- Invite Links
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_links_select' AND tablename = 'invite_links') THEN
    DROP POLICY IF EXISTS "invite_links_select" ON invite_links;
CREATE POLICY "invite_links_select" ON invite_links FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_links_insert' AND tablename = 'invite_links') THEN
    DROP POLICY IF EXISTS "invite_links_insert" ON invite_links;
CREATE POLICY "invite_links_insert" ON invite_links FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_links_update' AND tablename = 'invite_links') THEN
    DROP POLICY IF EXISTS "invite_links_update" ON invite_links;
CREATE POLICY "invite_links_update" ON invite_links FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;

  -- Invite Acceptances
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_acceptances_select' AND tablename = 'invite_acceptances') THEN
    DROP POLICY IF EXISTS "invite_acceptances_select" ON invite_acceptances;
CREATE POLICY "invite_acceptances_select" ON invite_acceptances FOR SELECT USING (user_id = auth.uid() OR workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_acceptances_insert' AND tablename = 'invite_acceptances') THEN
    DROP POLICY IF EXISTS "invite_acceptances_insert" ON invite_acceptances;
CREATE POLICY "invite_acceptances_insert" ON invite_acceptances FOR INSERT WITH CHECK (user_id = auth.uid());
  END IF;
END
$$;

-- =============================================
-- RPC Function to safely validate tokens
-- =============================================

CREATE OR REPLACE FUNCTION validate_invite_token(invite_token text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  invite_record RECORD;
  result json;
BEGIN
  SELECT 
    i.id,
    i.workspace_id,
    w.name as workspace_name,
    i.campaign_id,
    c.name as campaign_name,
    i.team_id,
    t.name as team_name,
    i.invite_type,
    i.role,
    i.disabled,
    i.expires_at,
    i.use_count,
    i.max_uses,
    i.require_login
  INTO invite_record
  FROM invite_links i
  LEFT JOIN workspaces w ON w.id = i.workspace_id
  LEFT JOIN campaigns c ON c.id = i.campaign_id
  LEFT JOIN teams t ON t.id = i.team_id
  WHERE i.token = invite_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN json_build_object('valid', false, 'reason', 'not_found');
  END IF;

  IF invite_record.disabled THEN
    RETURN json_build_object('valid', false, 'reason', 'disabled');
  END IF;

  IF invite_record.expires_at IS NOT NULL AND invite_record.expires_at < NOW() THEN
    RETURN json_build_object('valid', false, 'reason', 'expired');
  END IF;

  IF invite_record.max_uses IS NOT NULL AND invite_record.use_count >= invite_record.max_uses THEN
    RETURN json_build_object('valid', false, 'reason', 'max_uses_reached');
  END IF;

  RETURN json_build_object(
    'valid', true,
    'id', invite_record.id,
    'invite_type', invite_record.invite_type,
    'workspace_id', invite_record.workspace_id,
    'workspace_name', invite_record.workspace_name,
    'campaign_id', invite_record.campaign_id,
    'campaign_name', invite_record.campaign_name,
    'team_id', invite_record.team_id,
    'team_name', invite_record.team_name,
    'role', invite_record.role,
    'require_login', invite_record.require_login
  );
END;
$$;
-- =============================================
-- 005: Tenant Isolation Hotfix
-- Fixes scoped RLS so invited users see ONLY what they were invited to.
-- Safe additive migration — uses CREATE OR REPLACE and IF NOT EXISTS.
-- =============================================

-- =============================================
-- STEP 1: Rebuild helper functions with correct scoped logic
-- =============================================

-- Returns the workspace role for a user (or NULL if not a member)
CREATE OR REPLACE FUNCTION public.get_workspace_role(workspace_uuid uuid, user_uuid uuid)
RETURNS TEXT AS $$
DECLARE
  v_role TEXT;
BEGIN
  SELECT role INTO v_role
  FROM public.workspace_members
  WHERE workspace_id = workspace_uuid AND user_id = user_uuid AND status = 'active'
  LIMIT 1;
  RETURN v_role;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- is_workspace_member: user has any active workspace_members row
CREATE OR REPLACE FUNCTION public.is_workspace_member(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid AND status = 'active'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- is_workspace_owner: user owns the workspace (owner_id) or has 'owner' role
CREATE OR REPLACE FUNCTION public.is_workspace_owner(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspaces
    WHERE id = workspace_uuid AND owner_id = user_uuid
  ) OR EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid 
    AND status = 'active' AND role = 'owner'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- is_workspace_admin: owner or admin
CREATE OR REPLACE FUNCTION public.is_workspace_admin(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid
    AND status = 'active' AND role IN ('owner', 'admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- is_workspace_editor: owner, admin, or editor
CREATE OR REPLACE FUNCTION public.is_workspace_editor(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid
    AND status = 'active' AND role IN ('owner', 'admin', 'editor')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- can_view_all_workspace_data: owner/admin/editor can see all workspace data
CREATE OR REPLACE FUNCTION public.can_view_all_workspace_data(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.is_workspace_editor(workspace_uuid, user_uuid);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- can_access_campaign: FIXED — checks owner/admin/editor role OR campaign_members OR campaign_teams
-- This is the CORE fix: invited users see ONLY their invited campaign, not all campaigns
CREATE OR REPLACE FUNCTION public.can_access_campaign(campaign_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_workspace_id uuid;
  v_owner_id uuid;
BEGIN
  -- Get campaign info once
  SELECT workspace_id, owner_id INTO v_workspace_id, v_owner_id
  FROM public.campaigns
  WHERE id = campaign_uuid;

  -- If campaign not found
  IF v_workspace_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Owner/admin/editor can access ALL campaigns in their workspace
  IF public.is_workspace_editor(v_workspace_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  -- Campaign owner can access
  IF v_owner_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- Explicitly added to campaign_members
  IF EXISTS (
    SELECT 1 FROM public.campaign_members
    WHERE campaign_id = campaign_uuid AND user_id = user_uuid
  ) THEN
    RETURN TRUE;
  END IF;

  -- Member of a team linked to this campaign via campaign_teams
  IF EXISTS (
    SELECT 1 FROM public.campaign_teams ct
    JOIN public.team_members tm ON tm.team_id = ct.team_id
    WHERE ct.campaign_id = campaign_uuid AND tm.user_id = user_uuid
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- can_manage_campaign: can edit/update the campaign
CREATE OR REPLACE FUNCTION public.can_manage_campaign(campaign_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_workspace_id uuid;
  v_owner_id uuid;
BEGIN
  SELECT workspace_id, owner_id INTO v_workspace_id, v_owner_id
  FROM public.campaigns
  WHERE id = campaign_uuid;

  IF v_workspace_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Workspace owner/admin/editor
  IF public.is_workspace_editor(v_workspace_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  -- Campaign owner
  IF v_owner_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- Campaign member with editor or owner role
  IF EXISTS (
    SELECT 1 FROM public.campaign_members
    WHERE campaign_id = campaign_uuid AND user_id = user_uuid
    AND role IN ('owner', 'editor', 'contributor')
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- can_access_task: FIXED — checks campaign access + task-level assignment
CREATE OR REPLACE FUNCTION public.can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_campaign_id uuid;
  v_assignee_id uuid;
  v_creator_id uuid;
  v_reviewer_id uuid;
BEGIN
  SELECT campaign_id, assignee_id, creator_id, reviewer_id
  INTO v_campaign_id, v_assignee_id, v_creator_id, v_reviewer_id
  FROM public.content_tasks
  WHERE id = task_uuid;

  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Can access campaign → can access task
  IF public.can_access_campaign(v_campaign_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  -- Or directly assigned/created/reviewing the task
  IF v_assignee_id = user_uuid OR v_creator_id = user_uuid OR v_reviewer_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- can_manage_task: can update a task
CREATE OR REPLACE FUNCTION public.can_manage_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_campaign_id uuid;
  v_assignee_id uuid;
  v_creator_id uuid;
  v_reviewer_id uuid;
BEGIN
  SELECT campaign_id, assignee_id, creator_id, reviewer_id
  INTO v_campaign_id, v_assignee_id, v_creator_id, v_reviewer_id
  FROM public.content_tasks
  WHERE id = task_uuid;

  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Campaign managers can manage tasks
  IF public.can_manage_campaign(v_campaign_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  -- Assigned/creator/reviewer
  IF v_assignee_id = user_uuid OR v_creator_id = user_uuid OR v_reviewer_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- =============================================
-- STEP 2: Drop old overly-broad RLS policies and replace with scoped ones
-- =============================================

-- ----- campaigns -----
DROP POLICY IF EXISTS "Workspace members can read campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "Workspace members can create campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "Campaign owner, workspace owner, or admin can update campaigns" ON public.campaigns;
DROP POLICY IF EXISTS "Workspace owner/admin can delete campaigns" ON public.campaigns;

DROP POLICY IF EXISTS "campaign_select_scoped" ON public.campaigns;
CREATE POLICY "campaign_select_scoped" ON public.campaigns
  FOR SELECT USING (public.can_access_campaign(id, auth.uid()));

DROP POLICY IF EXISTS "campaign_insert_editors" ON public.campaigns;
CREATE POLICY "campaign_insert_editors" ON public.campaigns
  FOR INSERT WITH CHECK (public.is_workspace_editor(workspace_id, auth.uid()));

DROP POLICY IF EXISTS "campaign_update_managers" ON public.campaigns;
CREATE POLICY "campaign_update_managers" ON public.campaigns
  FOR UPDATE USING (public.can_manage_campaign(id, auth.uid()));

DROP POLICY IF EXISTS "campaign_delete_admin" ON public.campaigns;
CREATE POLICY "campaign_delete_admin" ON public.campaigns
  FOR DELETE USING (
    public.is_workspace_admin(workspace_id, auth.uid())
    OR owner_id = auth.uid()
  );


-- ----- sections -----
DROP POLICY IF EXISTS "Workspace members can read sections" ON public.sections;
DROP POLICY IF EXISTS "Workspace members can create/update sections" ON public.sections;
DROP POLICY IF EXISTS "Workspace members can update sections" ON public.sections;
DROP POLICY IF EXISTS "Workspace owner/admin can delete sections" ON public.sections;

DROP POLICY IF EXISTS "section_select_scoped" ON public.sections;
CREATE POLICY "section_select_scoped" ON public.sections
  FOR SELECT USING (public.can_access_campaign(campaign_id, auth.uid()));

DROP POLICY IF EXISTS "section_insert_managers" ON public.sections;
CREATE POLICY "section_insert_managers" ON public.sections
  FOR INSERT WITH CHECK (public.can_manage_campaign(campaign_id, auth.uid()));

DROP POLICY IF EXISTS "section_update_managers" ON public.sections;
CREATE POLICY "section_update_managers" ON public.sections
  FOR UPDATE USING (public.can_manage_campaign(campaign_id, auth.uid()));

DROP POLICY IF EXISTS "section_delete_admin" ON public.sections;
CREATE POLICY "section_delete_admin" ON public.sections
  FOR DELETE USING (public.is_workspace_admin(workspace_id, auth.uid()));


-- ----- content_tasks -----
DROP POLICY IF EXISTS "Workspace members can read tasks" ON public.content_tasks;
DROP POLICY IF EXISTS "Workspace members can create tasks" ON public.content_tasks;
DROP POLICY IF EXISTS "Targeted individuals or admins can update tasks" ON public.content_tasks;
DROP POLICY IF EXISTS "Creator, campaign owner, workspace admin or owner can delete tasks" ON public.content_tasks;

DROP POLICY IF EXISTS "task_select_scoped" ON public.content_tasks;
CREATE POLICY "task_select_scoped" ON public.content_tasks
  FOR SELECT USING (public.can_access_task(id, auth.uid()));

DROP POLICY IF EXISTS "task_insert_campaign_access" ON public.content_tasks;
CREATE POLICY "task_insert_campaign_access" ON public.content_tasks
  FOR INSERT WITH CHECK (public.can_access_campaign(campaign_id, auth.uid()));

DROP POLICY IF EXISTS "task_update_managers" ON public.content_tasks;
CREATE POLICY "task_update_managers" ON public.content_tasks
  FOR UPDATE USING (public.can_manage_task(id, auth.uid()));

DROP POLICY IF EXISTS "task_delete_managers" ON public.content_tasks;
CREATE POLICY "task_delete_managers" ON public.content_tasks
  FOR DELETE USING (
    creator_id = auth.uid()
    OR public.is_workspace_admin(workspace_id, auth.uid())
    OR public.can_manage_campaign(campaign_id, auth.uid())
  );


-- ----- workspace_members -----
-- Already has "Users can read their own membership" and "Owners/admins can manage members"
-- Add: user can see other members in same workspace (for display purposes, limited)
DROP POLICY IF EXISTS "Workspace members can read member list" ON public.workspace_members;
-- Keep: owner/admin can see all members; other users see only their own row
-- (The existing "Users can read their own membership" covers individual self-read)
-- Add: workspace admins/editors can list all members (for sharing UI)
DROP POLICY IF EXISTS "workspace_members_select_self_or_admin" ON public.workspace_members;
CREATE POLICY "workspace_members_select_self_or_admin" ON public.workspace_members
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.is_workspace_admin(workspace_id, auth.uid())
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );


-- ----- media_assets -----
-- Tighten: should check campaign access, not just workspace membership
DROP POLICY IF EXISTS "Workspace members can read assets" ON public.media_assets;
DROP POLICY IF EXISTS "Workspace members can upload assets" ON public.media_assets;
DROP POLICY IF EXISTS "Asset uploader or admin can delete assets" ON public.media_assets;

DROP POLICY IF EXISTS "media_assets_select_scoped" ON public.media_assets;
CREATE POLICY "media_assets_select_scoped" ON public.media_assets
  FOR SELECT USING (
    public.is_workspace_editor(workspace_id, auth.uid())
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
    OR (task_id IS NOT NULL AND public.can_access_task(task_id, auth.uid()))
    OR uploaded_by = auth.uid()
  );

DROP POLICY IF EXISTS "media_assets_insert" ON public.media_assets;
CREATE POLICY "media_assets_insert" ON public.media_assets
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );

DROP POLICY IF EXISTS "media_assets_delete" ON public.media_assets;
CREATE POLICY "media_assets_delete" ON public.media_assets
  FOR DELETE USING (
    uploaded_by = auth.uid()
    OR public.is_workspace_admin(workspace_id, auth.uid())
  );


-- ----- activity_logs -----
DROP POLICY IF EXISTS "Workspace members can read activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "System/app can insert activity logs through authenticated users" ON public.activity_logs;

DROP POLICY IF EXISTS "activity_logs_select_scoped" ON public.activity_logs;
CREATE POLICY "activity_logs_select_scoped" ON public.activity_logs
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR actor_id = auth.uid()
  );

DROP POLICY IF EXISTS "activity_logs_insert" ON public.activity_logs;
CREATE POLICY "activity_logs_insert" ON public.activity_logs
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );


-- ----- creative_requests -----
DROP POLICY IF EXISTS "Workspace members can read requests" ON public.creative_requests;
DROP POLICY IF EXISTS "Workspace members can create requests" ON public.creative_requests;

DROP POLICY IF EXISTS "creative_requests_select_scoped" ON public.creative_requests;
CREATE POLICY "creative_requests_select_scoped" ON public.creative_requests
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR requested_by = auth.uid()
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
  );

DROP POLICY IF EXISTS "creative_requests_insert" ON public.creative_requests;
CREATE POLICY "creative_requests_insert" ON public.creative_requests
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );


-- ----- content_templates -----
DROP POLICY IF EXISTS "Workspace members can read templates" ON public.content_templates;

DROP POLICY IF EXISTS "content_templates_select_scoped" ON public.content_templates;
CREATE POLICY "content_templates_select_scoped" ON public.content_templates
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );


-- ----- media_reports -----
DROP POLICY IF EXISTS "Workspace members can read reports" ON public.media_reports;

DROP POLICY IF EXISTS "media_reports_select_scoped" ON public.media_reports;
CREATE POLICY "media_reports_select_scoped" ON public.media_reports
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
    OR created_by = auth.uid()
  );


-- =============================================
-- STEP 3: Ensure workspace_members has invite_source column for tracking
-- =============================================
ALTER TABLE public.workspace_members
  ADD COLUMN IF NOT EXISTS invite_source TEXT DEFAULT 'direct';
-- Values: 'direct' (owner/admin added), 'self_registered' (new user), 
--         'campaign_invite', 'team_invite', 'workspace_invite'


-- =============================================
-- STEP 4: Update campaign_members RLS (from 004) to be consistent
-- =============================================
DROP POLICY IF EXISTS "campaign_members_select" ON public.campaign_members;
DROP POLICY IF EXISTS "campaign_members_select_scoped" ON public.campaign_members;
CREATE POLICY "campaign_members_select_scoped" ON public.campaign_members
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.can_manage_campaign(campaign_id, auth.uid())
  );


-- =============================================
-- STEP 5: Add get_or_create_my_workspace RPC if not exists
-- Returns the user's OWN workspace (not a shared one)
-- =============================================
CREATE OR REPLACE FUNCTION public.get_or_create_my_workspace()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_workspace_id uuid;
  v_workspace_name text;
  v_workspace_slug text;
  v_result json;
  v_profile record;
BEGIN
  -- Get profile info
  SELECT id, email, full_name INTO v_profile
  FROM public.profiles WHERE id = auth.uid();

  -- Try to find workspace OWNED by current user
  SELECT id INTO v_workspace_id
  FROM public.workspaces
  WHERE owner_id = auth.uid()
  LIMIT 1;

  -- If not found, try workspace where user is member with 'owner' role
  IF v_workspace_id IS NULL THEN
    SELECT workspace_id INTO v_workspace_id
    FROM public.workspace_members
    WHERE user_id = auth.uid() AND role = 'owner' AND status = 'active'
    LIMIT 1;
  END IF;

  -- If still not found, create one
  IF v_workspace_id IS NULL THEN
    v_workspace_name := COALESCE(v_profile.full_name, split_part(v_profile.email, '@', 1)) || '''s Workspace';
    v_workspace_slug := LOWER(REGEXP_REPLACE(COALESCE(v_profile.full_name, split_part(v_profile.email, '@', 1)), '[^a-zA-Z0-9]', '-', 'g')) || '-' || extract(epoch from now())::int;

    INSERT INTO public.workspaces (name, slug, owner_id)
    VALUES (v_workspace_name, v_workspace_slug, auth.uid())
    RETURNING id INTO v_workspace_id;

    INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
    VALUES (v_workspace_id, auth.uid(), 'owner', 'active', 'self_registered')
    ON CONFLICT (workspace_id, user_id) DO NOTHING;
  ELSE
    -- Ensure owner row exists
    INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
    VALUES (v_workspace_id, auth.uid(), 'owner', 'active', 'self_registered')
    ON CONFLICT (workspace_id, user_id) DO NOTHING;
  END IF;

  -- Return workspace data
  SELECT row_to_json(w) INTO v_result
  FROM (
    SELECT w.*, wm.role as member_role
    FROM public.workspaces w
    JOIN public.workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = auth.uid()
    WHERE w.id = v_workspace_id
  ) w;

  RETURN v_result;
END;
$$;


-- =============================================
-- STEP 6: Add RPC to list ALL workspaces user has access to
-- =============================================
CREATE OR REPLACE FUNCTION public.list_my_workspaces()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result json;
BEGIN
  SELECT json_agg(row_to_json(w)) INTO v_result
  FROM (
    SELECT ws.*, wm.role as member_role
    FROM public.workspaces ws
    JOIN public.workspace_members wm ON wm.workspace_id = ws.id
    WHERE wm.user_id = auth.uid() AND wm.status = 'active'
    ORDER BY 
      CASE WHEN ws.owner_id = auth.uid() THEN 0 ELSE 1 END,
      ws.created_at ASC
  ) w;

  RETURN COALESCE(v_result, '[]'::json);
END;
$$;
-- =============================================
-- 006: Task Assignment Notification Trigger
-- Creates a DB-level notification when a task is
-- assigned or re-assigned to a user.
-- =============================================

-- =============================================
-- STEP 1: Function to send notification on task assignment
-- =============================================
CREATE OR REPLACE FUNCTION public.notify_on_task_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_task_title TEXT;
  v_workspace_id UUID;
  v_assigner_name TEXT;
BEGIN
  -- Only fire when assignee_id changes (or is set for the first time)
  IF (TG_OP = 'INSERT' AND NEW.assignee_id IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND NEW.assignee_id IS DISTINCT FROM OLD.assignee_id AND NEW.assignee_id IS NOT NULL) THEN

    v_task_title := NEW.title;
    v_workspace_id := NEW.workspace_id;

    -- Get the name of the person who last modified (creator for inserts)
    SELECT full_name INTO v_assigner_name
    FROM public.profiles
    WHERE id = COALESCE(NEW.creator_id, auth.uid());

    -- Insert notification for the assignee
    INSERT INTO public.notifications (
      workspace_id,
      user_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      created_at
    ) VALUES (
      v_workspace_id,
      NEW.assignee_id,
      'task_assigned',
      'You have been assigned a task',
      COALESCE(v_assigner_name, 'Someone') || ' assigned you: "' || v_task_title || '"',
      'task',
      NEW.id,
      NOW()
    );

  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- =============================================
-- STEP 2: Attach trigger to content_tasks
-- =============================================
DROP TRIGGER IF EXISTS on_task_assigned ON public.content_tasks;
DROP TRIGGER IF EXISTS on_task_assigned ON public.content_tasks;
CREATE TRIGGER on_task_assigned
  AFTER INSERT OR UPDATE OF assignee_id ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_task_assignment();


-- =============================================
-- STEP 3: Fix task SELECT policy for assigned users
-- A user must be able to see tasks they are ASSIGNED to,
-- even if they only have 'guest' workspace access.
-- can_access_task already handles this via assignee_id check,
-- so we just ensure the RLS policy is correct.
-- =============================================

-- Verify can_access_task includes assignee check (already done in 005, but make robust)
CREATE OR REPLACE FUNCTION public.can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_campaign_id uuid;
  v_assignee_id uuid;
  v_creator_id uuid;
  v_reviewer_id uuid;
BEGIN
  SELECT campaign_id, assignee_id, creator_id, reviewer_id
  INTO v_campaign_id, v_assignee_id, v_creator_id, v_reviewer_id
  FROM public.content_tasks
  WHERE id = task_uuid;

  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Directly assigned/created/reviewing → always accessible
  IF v_assignee_id = user_uuid OR v_creator_id = user_uuid OR v_reviewer_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- Can access campaign → can access task
  IF public.can_access_campaign(v_campaign_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- =============================================
-- STEP 4: Add a direct "my tasks" RPC for efficiency
-- Returns all tasks where the current user is assignee, creator, or reviewer
-- Bypasses workspace scope (needed for cross-workspace assigned tasks)
-- =============================================
CREATE OR REPLACE FUNCTION public.get_my_assigned_tasks()
RETURNS SETOF public.content_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT ct.*
  FROM public.content_tasks ct
  WHERE 
    ct.assignee_id = auth.uid()
    OR ct.creator_id = auth.uid()
    OR ct.reviewer_id = auth.uid()
  ORDER BY ct.created_at DESC;
END;
$$;


-- =============================================
-- STEP 5: Mark existing notifications RLS as correct
-- (already set in 001, verifying)
-- =============================================
-- notifications: user_id = auth.uid() for SELECT
-- This ensures only the recipient sees their own notifications
-- (already configured in migration 001)
-- =============================================
-- 007: Notifications RLS and Trigger Verification
-- =============================================

-- Add INSERT policy for notifications table to allow authenticated workspace members to insert notifications
DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;

DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;
CREATE POLICY "Users can insert notifications" ON public.notifications
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND public.is_workspace_member(workspace_id, auth.uid())
  );

-- Ensure the trigger notify_on_task_assignment is set up correctly
-- (Re-assert trigger from 006 just in case)
CREATE OR REPLACE FUNCTION public.notify_on_task_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_task_title TEXT;
  v_workspace_id UUID;
  v_assigner_name TEXT;
BEGIN
  -- Only fire when assignee_id changes (or is set for the first time)
  IF (TG_OP = 'INSERT' AND NEW.assignee_id IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND NEW.assignee_id IS DISTINCT FROM OLD.assignee_id AND NEW.assignee_id IS NOT NULL) THEN

    v_task_title := NEW.title;
    v_workspace_id := NEW.workspace_id;

    -- Get the name of the person who last modified (creator for inserts)
    SELECT full_name INTO v_assigner_name
    FROM public.profiles
    WHERE id = COALESCE(NEW.creator_id, auth.uid());

    -- Insert notification for the assignee
    INSERT INTO public.notifications (
      workspace_id,
      user_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      created_at
    ) VALUES (
      v_workspace_id,
      NEW.assignee_id,
      'task_assigned',
      'You have been assigned a task',
      COALESCE(v_assigner_name, 'Someone') || ' assigned you: "' || v_task_title || '"',
      'task',
      NEW.id,
      NOW()
    );

  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_task_assigned ON public.content_tasks;
DROP TRIGGER IF EXISTS on_task_assigned ON public.content_tasks;
CREATE TRIGGER on_task_assigned
  AFTER INSERT OR UPDATE OF assignee_id ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_task_assignment();
-- =============================================
-- 008: Task Creation & Member Removal Fixes
-- =============================================

-- 1. Create set_task_workspace_id BEFORE trigger function
CREATE OR REPLACE FUNCTION public.set_task_workspace_id()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.workspace_id IS NULL AND NEW.campaign_id IS NOT NULL THEN
    SELECT workspace_id INTO NEW.workspace_id
    FROM public.campaigns
    WHERE id = NEW.campaign_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS before_task_insert ON public.content_tasks;
DROP TRIGGER IF EXISTS before_task_insert ON public.content_tasks;
CREATE TRIGGER before_task_insert
  BEFORE INSERT OR UPDATE OF campaign_id, workspace_id ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_task_workspace_id();

-- 2. Update is_workspace_admin and is_workspace_editor functions to check is_workspace_owner
CREATE OR REPLACE FUNCTION public.is_workspace_admin(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.is_workspace_owner(workspace_uuid, user_uuid) OR EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid
    AND status = 'active' AND role IN ('owner', 'admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_workspace_editor(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.is_workspace_owner(workspace_uuid, user_uuid) OR EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid
    AND status = 'active' AND role IN ('owner', 'admin', 'editor')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 3. Update notify_on_task_assignment trigger to handle NULL workspace_id safely
CREATE OR REPLACE FUNCTION public.notify_on_task_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_task_title TEXT;
  v_workspace_id UUID;
  v_assigner_name TEXT;
BEGIN
  -- Only fire when assignee_id changes (or is set for the first time)
  IF (TG_OP = 'INSERT' AND NEW.assignee_id IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND NEW.assignee_id IS DISTINCT FROM OLD.assignee_id AND NEW.assignee_id IS NOT NULL) THEN

    v_task_title := NEW.title;
    v_workspace_id := NEW.workspace_id;

    -- Safeguard: if workspace_id is null, resolve it from the campaign
    IF v_workspace_id IS NULL THEN
      SELECT workspace_id INTO v_workspace_id
      FROM public.campaigns
      WHERE id = NEW.campaign_id;
    END IF;

    -- Get the name of the person who last modified (creator for inserts)
    SELECT full_name INTO v_assigner_name
    FROM public.profiles
    WHERE id = COALESCE(NEW.creator_id, auth.uid());

    -- Insert notification for the assignee
    INSERT INTO public.notifications (
      workspace_id,
      user_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      created_at
    ) VALUES (
      v_workspace_id,
      NEW.assignee_id,
      'task_assigned',
      'You have been assigned a task',
      COALESCE(v_assigner_name, 'Someone') || ' assigned you: "' || v_task_title || '"',
      'task',
      NEW.id,
      NOW()
    );

  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
-- =============================================
-- 009: Collaboration Sync Hotfix
-- Fixes RLS and adds helper functions to allow campaign editors to invite users.
-- =============================================

-- 1. Helper function for notifications
CREATE OR REPLACE FUNCTION public.can_create_notification_for_campaign(campaign_uuid uuid, target_user_uuid uuid, actor_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  -- Actor must be able to manage the campaign
  IF NOT public.can_manage_campaign(campaign_uuid, actor_uuid) THEN
    RETURN FALSE;
  END IF;
  
  -- Prevent spamming by ensuring target user is at least in workspace OR in campaign
  IF public.is_workspace_member((SELECT workspace_id FROM public.campaigns WHERE id = campaign_uuid), target_user_uuid) THEN
    RETURN TRUE;
  END IF;
  
  IF EXISTS (SELECT 1 FROM public.campaign_members WHERE campaign_id = campaign_uuid AND user_id = target_user_uuid) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 2. Update notifications INSERT policy to allow campaign managers to notify invitees
DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;

DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;
CREATE POLICY "Users can insert notifications" ON public.notifications
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND (
      public.is_workspace_member(workspace_id, auth.uid()) -- original logic
      OR 
      (entity_type = 'campaign' AND public.can_create_notification_for_campaign((entity_id::text)::uuid, user_id, auth.uid()))
    )
  );

-- 3. Update workspace_members INSERT policy to allow workspace editors to add 'guest'/'member' roles
DROP POLICY IF EXISTS "workspace_members_insert_campaign_invites" ON public.workspace_members;
DROP POLICY IF EXISTS "workspace_members_insert_campaign_invites" ON public.workspace_members;
CREATE POLICY "workspace_members_insert_campaign_invites" ON public.workspace_members
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND role IN ('guest', 'member')
    AND public.is_workspace_editor(workspace_id, auth.uid())
  );

-- 4. Update campaign_members policies to allow campaign managers to add members
DROP POLICY IF EXISTS "campaign_members_all_managers" ON public.campaign_members;
DROP POLICY IF EXISTS "campaign_members_all_managers" ON public.campaign_members;
CREATE POLICY "campaign_members_all_managers" ON public.campaign_members
  FOR ALL USING (
    public.can_manage_campaign(campaign_id, auth.uid())
  );

-- 5. Helper RPC to add user to campaign safely (Bypasses some frontend sequenced insert complexity)
-- This ensures atomicity when adding a user to a campaign
CREATE OR REPLACE FUNCTION public.add_user_to_campaign(
  p_campaign_id uuid,
  p_user_id uuid,
  p_role text
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_workspace_id uuid;
  v_actor_id uuid := auth.uid();
  v_result json;
  v_target_name text;
  v_campaign_name text;
BEGIN
  -- 1. Get campaign and workspace
  SELECT workspace_id, name INTO v_workspace_id, v_campaign_name
  FROM public.campaigns
  WHERE id = p_campaign_id;

  IF v_workspace_id IS NULL THEN
    RAISE EXCEPTION 'Campaign not found';
  END IF;

  -- 2. Verify permissions
  IF NOT public.can_manage_campaign(p_campaign_id, v_actor_id) THEN
    RAISE EXCEPTION 'Access denied. You cannot manage this campaign.';
  END IF;

  -- 3. Ensure target user has profile
  SELECT full_name INTO v_target_name FROM public.profiles WHERE id = p_user_id;
  IF v_target_name IS NULL THEN
    RAISE EXCEPTION 'Target user profile not found';
  END IF;

  -- 4. Ensure target user is in workspace_members (add as 'guest' if not exists)
  INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
  VALUES (v_workspace_id, p_user_id, 'guest', 'active', 'campaign_invite')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  -- 5. Upsert campaign_members
  INSERT INTO public.campaign_members (campaign_id, user_id, workspace_id, role, source)
  VALUES (p_campaign_id, p_user_id, v_workspace_id, p_role, 'manual')
  ON CONFLICT (campaign_id, user_id) 
  DO UPDATE SET role = EXCLUDED.role;

  -- 6. Create notification for target user (if not self)
  IF p_user_id != v_actor_id THEN
    INSERT INTO public.notifications (workspace_id, user_id, type, title, body, entity_type, entity_id, created_at)
    VALUES (
      v_workspace_id, 
      p_user_id, 
      'campaign_added', 
      'You were added to a campaign', 
      'You now have access to ' || v_campaign_name || '.', 
      'campaign', 
      p_campaign_id, 
      NOW()
    );
  END IF;

  -- 7. Create activity log
  INSERT INTO public.activity_logs (workspace_id, actor_id, entity_type, entity_id, action, metadata)
  VALUES (
    v_workspace_id, 
    v_actor_id, 
    'campaign', 
    p_campaign_id, 
    'campaign_member_added', 
    json_build_object('added_user_id', p_user_id, 'role', p_role)
  );

  -- 8. Return the inserted/updated campaign_member with profile
  SELECT json_build_object(
    'id', cm.id,
    'campaign_id', cm.campaign_id,
    'user_id', cm.user_id,
    'workspace_id', cm.workspace_id,
    'role', cm.role,
    'source', cm.source,
    'created_at', cm.created_at,
    'profiles', json_build_object(
      'id', p.id,
      'full_name', p.full_name,
      'avatar_url', p.avatar_url
    )
  ) INTO v_result
  FROM public.campaign_members cm
  JOIN public.profiles p ON p.id = cm.user_id
  WHERE cm.campaign_id = p_campaign_id AND cm.user_id = p_user_id;

  RETURN v_result;
END;
$$;

-- 6. Helper RPC to search for registered users by email safely
CREATE OR REPLACE FUNCTION public.search_user_by_email(search_email text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result json;
BEGIN
  SELECT json_build_object(
    'id', id,
    'full_name', full_name,
    'email', email,
    'avatar_url', avatar_url
  ) INTO v_result
  FROM public.profiles
  WHERE email ILIKE search_email
  LIMIT 1;
  
  RETURN COALESCE(v_result, 'null'::json);
END;
$$;
-- =============================================
-- 010: Collaboration Contract Fix
-- Comprehensive fix for multi-tenant collaboration sync,
-- strict context boundaries, and robust backend RPCs.
-- =============================================

-- 1. Additive schema changes for creative_requests
ALTER TABLE public.creative_requests ADD COLUMN IF NOT EXISTS requester_name TEXT;
ALTER TABLE public.creative_requests ADD COLUMN IF NOT EXISTS requester_email TEXT;

-- 2. get_my_workspaces()
CREATE OR REPLACE FUNCTION public.get_my_workspaces()
RETURNS SETOF public.workspaces
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ws.*
  FROM public.workspaces ws
  JOIN public.workspace_members wm ON wm.workspace_id = ws.id
  WHERE wm.user_id = auth.uid() AND wm.status = 'active'
  ORDER BY ws.created_at ASC;
$$;

-- 3. get_my_campaigns(p_workspace_id uuid)
DROP FUNCTION IF EXISTS public.get_my_campaigns(uuid);
CREATE OR REPLACE FUNCTION public.get_my_campaigns(p_workspace_id uuid)
RETURNS TABLE (
  id uuid,
  workspace_id uuid,
  name text,
  description text,
  campaign_type text,
  owner_id uuid,
  status text,
  health text,
  priority text,
  privacy text,
  start_date date,
  due_date date,
  progress numeric,
  color text,
  icon text,
  archived boolean,
  created_at timestamptz,
  updated_at timestamptz,
  workspace_role text,
  campaign_role text,
  can_manage boolean,
  can_create_task boolean,
  is_readonly boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_workspace_role text;
BEGIN
  -- Get user's role in this workspace
  SELECT role INTO v_workspace_role
  FROM public.workspace_members
  WHERE workspace_members.workspace_id = p_workspace_id
    AND workspace_members.user_id = v_user_id
    AND workspace_members.status = 'active';

  -- Return accessible campaigns with enriched permissions
  RETURN QUERY
  SELECT 
    c.id,
    c.workspace_id,
    c.name,
    c.description,
    c.campaign_type,
    c.owner_id,
    c.status,
    c.health,
    c.priority,
    c.privacy,
    c.start_date,
    c.due_date,
    c.progress,
    c.color,
    c.icon,
    c.archived,
    c.created_at,
    c.updated_at,
    v_workspace_role AS workspace_role,
    cm.role AS campaign_role,
    public.can_manage_campaign(c.id, v_user_id) AS can_manage,
    public.can_create_task_in_campaign(c.id, v_user_id) AS can_create_task,
    NOT public.can_create_task_in_campaign(c.id, v_user_id) AND NOT public.can_manage_campaign(c.id, v_user_id) AS is_readonly
  FROM public.campaigns c
  LEFT JOIN public.campaign_members cm ON cm.campaign_id = c.id AND cm.user_id = v_user_id
  WHERE c.workspace_id = p_workspace_id
    AND public.can_access_campaign(c.id, v_user_id)
  ORDER BY c.created_at DESC;
END;
$$;


-- 4. can_create_task_in_campaign(campaign_uuid, user_uuid)
CREATE OR REPLACE FUNCTION public.can_create_task_in_campaign(campaign_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    -- 1. Workspace owner/admin/editor
    SELECT 1 
    FROM public.campaigns c
    JOIN public.workspace_members wm ON wm.workspace_id = c.workspace_id
    WHERE c.id = campaign_uuid 
      AND wm.user_id = user_uuid 
      AND wm.status = 'active'
      AND wm.role IN ('owner', 'admin', 'editor')
    
    UNION
    
    -- 2. Campaign owner
    SELECT 1 
    FROM public.campaigns 
    WHERE id = campaign_uuid AND owner_id = user_uuid
    
    UNION
    
    -- 3. Campaign member (editor, contributor, reviewer)
    SELECT 1 
    FROM public.campaign_members 
    WHERE campaign_id = campaign_uuid 
      AND user_id = user_uuid
      AND role IN ('editor', 'contributor', 'reviewer')
      
    UNION
    
    -- 4. Team member via campaign_teams (editor, contributor, reviewer)
    SELECT 1
    FROM public.campaign_teams ct
    JOIN public.team_members tm ON tm.team_id = ct.team_id
    WHERE ct.campaign_id = campaign_uuid
      AND tm.user_id = user_uuid
      AND tm.role IN ('editor', 'contributor', 'reviewer')
  );
$$;

-- 5. get_campaign_access_context(p_campaign_id uuid)
CREATE OR REPLACE FUNCTION public.get_campaign_access_context(p_campaign_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_campaign record;
  v_workspace record;
  v_workspace_role text;
  v_campaign_role text;
  v_accessible boolean;
BEGIN
  -- Check explicit access
  v_accessible := public.can_access_campaign(p_campaign_id, v_user_id);
  
  IF NOT v_accessible THEN
    RETURN json_build_object('accessible', false);
  END IF;

  -- Load Campaign
  SELECT * INTO v_campaign FROM public.campaigns WHERE id = p_campaign_id;
  
  -- Load Workspace
  SELECT id, name INTO v_workspace FROM public.workspaces WHERE id = v_campaign.workspace_id;
  
  -- Roles
  SELECT role INTO v_workspace_role FROM public.workspace_members 
  WHERE workspace_id = v_campaign.workspace_id AND user_id = v_user_id AND status = 'active';
  
  SELECT role INTO v_campaign_role FROM public.campaign_members 
  WHERE campaign_id = p_campaign_id AND user_id = v_user_id;

  RETURN json_build_object(
    'accessible', true,
    'campaign', row_to_json(v_campaign),
    'workspace', row_to_json(v_workspace),
    'workspace_role', COALESCE(v_workspace_role, 'none'),
    'campaign_role', COALESCE(v_campaign_role, 'none'),
    'can_manage', public.can_manage_campaign(p_campaign_id, v_user_id),
    'can_create_task', public.can_create_task_in_campaign(p_campaign_id, v_user_id),
    'is_readonly', NOT public.can_create_task_in_campaign(p_campaign_id, v_user_id) AND NOT public.can_manage_campaign(p_campaign_id, v_user_id)
  );
END;
$$;

-- 6. accept_invite_rpc(p_token)
CREATE OR REPLACE FUNCTION public.accept_invite_rpc(p_token text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_invite record;
  v_final_workspace_role text;
  v_existing_workspace_role text;
  v_role_hierarchy text[] := ARRAY['guest', 'viewer', 'member', 'editor', 'admin', 'owner'];
  v_idx_new int;
  v_idx_old int;
BEGIN
  -- 1. Validate Token
  SELECT * INTO v_invite FROM public.invite_links WHERE token = p_token;
  IF NOT FOUND THEN RAISE EXCEPTION 'Invalid invite link.'; END IF;
  IF v_invite.disabled THEN RAISE EXCEPTION 'Invite link has been disabled.'; END IF;
  IF v_invite.expires_at IS NOT NULL AND v_invite.expires_at < NOW() THEN RAISE EXCEPTION 'Invite link has expired.'; END IF;
  IF v_invite.max_uses IS NOT NULL AND v_invite.use_count >= v_invite.max_uses THEN RAISE EXCEPTION 'Invite link has reached its maximum usage limit.'; END IF;

  -- 2. Determine workspace role (guests by default for campaign/team invites)
  IF v_invite.invite_type = 'workspace' THEN
    v_final_workspace_role := COALESCE(v_invite.role, 'member');
  ELSE
    v_final_workspace_role := 'guest';
  END IF;

  -- Upgrade role if existing is higher
  SELECT role INTO v_existing_workspace_role FROM public.workspace_members WHERE workspace_id = v_invite.workspace_id AND user_id = v_user_id;
  IF v_existing_workspace_role IS NOT NULL THEN
    v_idx_new := array_position(v_role_hierarchy, v_final_workspace_role);
    v_idx_old := array_position(v_role_hierarchy, v_existing_workspace_role);
    IF v_idx_old > v_idx_new THEN
      v_final_workspace_role := v_existing_workspace_role;
    END IF;
  END IF;

  -- Insert/Update workspace_members
  INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
  VALUES (v_invite.workspace_id, v_user_id, v_final_workspace_role, 'active', v_invite.invite_type || '_invite')
  ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role;

  -- 3. Team invites
  IF v_invite.team_id IS NOT NULL THEN
    INSERT INTO public.team_members (workspace_id, team_id, user_id, role)
    VALUES (v_invite.workspace_id, v_invite.team_id, v_user_id, CASE WHEN v_invite.invite_type IN ('team','campaign_team') THEN v_invite.role ELSE 'member' END)
    ON CONFLICT (team_id, user_id) DO NOTHING;
  END IF;

  -- 4. Campaign invites
  IF v_invite.campaign_id IS NOT NULL THEN
    INSERT INTO public.campaign_members (workspace_id, campaign_id, user_id, role, source)
    VALUES (v_invite.workspace_id, v_invite.campaign_id, v_user_id, CASE WHEN v_invite.invite_type = 'campaign' THEN v_invite.role ELSE 'contributor' END, 'invite')
    ON CONFLICT (campaign_id, user_id) DO NOTHING;
    
    -- Generate campaign notification for user
    INSERT INTO public.notifications (workspace_id, user_id, type, title, body, entity_type, entity_id, created_at)
    VALUES (v_invite.workspace_id, v_user_id, 'campaign_added', 'Joined via invite', 'You have successfully joined the campaign.', 'campaign', v_invite.campaign_id, NOW());
  END IF;

  -- 5. Record acceptance
  INSERT INTO public.invite_acceptances (invite_link_id, workspace_id, campaign_id, team_id, user_id)
  VALUES (v_invite.id, v_invite.workspace_id, v_invite.campaign_id, v_invite.team_id, v_user_id)
  ON CONFLICT (invite_link_id, user_id) DO NOTHING;

  -- 6. Increment uses
  UPDATE public.invite_links SET use_count = use_count + 1 WHERE id = v_invite.id;

  RETURN row_to_json(v_invite);
END;
$$;

-- 7. validate_invite_token_rpc (Safe read-only)
CREATE OR REPLACE FUNCTION public.validate_invite_token_rpc(p_token text)
RETURNS json
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'valid', CASE 
      WHEN disabled THEN false 
      WHEN expires_at IS NOT NULL AND expires_at < NOW() THEN false
      WHEN max_uses IS NOT NULL AND use_count >= max_uses THEN false
      ELSE true END,
    'reason', CASE 
      WHEN disabled THEN 'disabled'
      WHEN expires_at IS NOT NULL AND expires_at < NOW() THEN 'expired'
      WHEN max_uses IS NOT NULL AND use_count >= max_uses THEN 'max_uses_reached'
      ELSE 'valid' END,
    'id', id,
    'workspace_id', workspace_id,
    'campaign_id', campaign_id,
    'team_id', team_id,
    'role', role,
    'invite_type', invite_type,
    'use_count', use_count
  )
  FROM public.invite_links 
  WHERE token = p_token 
  LIMIT 1;
$$;

-- 8. Notifications helpers
CREATE OR REPLACE FUNCTION public.get_my_notifications()
RETURNS SETOF public.notifications
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.notifications
  WHERE user_id = auth.uid()
  ORDER BY created_at DESC;
$$;

CREATE OR REPLACE FUNCTION public.mark_notification_read_rpc(p_notification_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.notifications 
  SET read_at = NOW() 
  WHERE id = p_notification_id AND user_id = auth.uid();
$$;

-- 9. RLS CLEANUP
-- First drop broad policies
DROP POLICY IF EXISTS "Users can read campaigns in the same workspace" ON public.campaigns;
DROP POLICY IF EXISTS "campaign_select_scoped" ON public.campaigns;
DROP POLICY IF EXISTS "Users can read tasks in the same workspace" ON public.content_tasks;
DROP POLICY IF EXISTS "Users can read own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can read campaign members in the same workspace" ON public.campaign_members;
DROP POLICY IF EXISTS "Users can insert campaign members" ON public.campaign_members;
DROP POLICY IF EXISTS "campaign_members_all_managers" ON public.campaign_members;

-- Also drop our own strict policies in case this runs multiple times
DROP POLICY IF EXISTS "campaigns_strict_select" ON public.campaigns;
DROP POLICY IF EXISTS "content_tasks_strict_select" ON public.content_tasks;
DROP POLICY IF EXISTS "content_tasks_strict_insert" ON public.content_tasks;
DROP POLICY IF EXISTS "notifications_strict_select" ON public.notifications;
DROP POLICY IF EXISTS "campaign_members_strict_select" ON public.campaign_members;
DROP POLICY IF EXISTS "campaign_members_strict_write" ON public.campaign_members;

-- Strict Campaigns SELECT
DROP POLICY IF EXISTS "campaigns_strict_select" ON public.campaigns;
CREATE POLICY "campaigns_strict_select" ON public.campaigns
  FOR SELECT USING (public.can_access_campaign(id, auth.uid()));

-- Strict Content Tasks SELECT
DROP POLICY IF EXISTS "content_tasks_strict_select" ON public.content_tasks;
CREATE POLICY "content_tasks_strict_select" ON public.content_tasks
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid()) 
    OR assignee_id = auth.uid() 
    OR creator_id = auth.uid() 
    OR reviewer_id = auth.uid()
  );

-- Strict Content Tasks INSERT
DROP POLICY IF EXISTS "content_tasks_strict_insert" ON public.content_tasks;
CREATE POLICY "content_tasks_strict_insert" ON public.content_tasks
  FOR INSERT WITH CHECK (
    -- Enforce matching creator to prevent spoofing
    creator_id = auth.uid()
    -- Enforce the user is allowed to create task in the destination campaign
    AND public.can_create_task_in_campaign(campaign_id, auth.uid())
    -- Enforce workspace matches campaign
    AND workspace_id = (SELECT workspace_id FROM public.campaigns WHERE id = campaign_id)
  );

-- Strict Notifications SELECT
DROP POLICY IF EXISTS "notifications_strict_select" ON public.notifications;
CREATE POLICY "notifications_strict_select" ON public.notifications
  FOR SELECT USING (user_id = auth.uid());

-- Strict Campaign Members SELECT
DROP POLICY IF EXISTS "campaign_members_strict_select" ON public.campaign_members;
CREATE POLICY "campaign_members_strict_select" ON public.campaign_members
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid())
    OR public.can_manage_campaign(campaign_id, auth.uid())
  );

-- Strict Campaign Members INSERT/UPDATE/DELETE
DROP POLICY IF EXISTS "campaign_members_strict_write" ON public.campaign_members;
CREATE POLICY "campaign_members_strict_write" ON public.campaign_members
  FOR ALL USING (
    public.can_manage_campaign(campaign_id, auth.uid())
  );
-- 011: Creative Requests MVP
-- Creates the creative_requests table and its RLS policies.
-- =============================================

CREATE TABLE IF NOT EXISTS public.creative_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  requested_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  request_type TEXT,
  channel TEXT,
  priority TEXT DEFAULT 'Medium',
  due_date DATE,
  status TEXT DEFAULT 'Submitted',
  created_task_id UUID REFERENCES content_tasks(id) ON DELETE SET NULL,
  notes TEXT,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_creative_requests_workspace_id ON public.creative_requests(workspace_id);
CREATE INDEX IF NOT EXISTS idx_creative_requests_requested_by ON public.creative_requests(requested_by);
CREATE INDEX IF NOT EXISTS idx_creative_requests_campaign_id ON public.creative_requests(campaign_id);
CREATE INDEX IF NOT EXISTS idx_creative_requests_status ON public.creative_requests(status);
CREATE INDEX IF NOT EXISTS idx_creative_requests_priority ON public.creative_requests(priority);
CREATE INDEX IF NOT EXISTS idx_creative_requests_request_type ON public.creative_requests(request_type);
CREATE INDEX IF NOT EXISTS idx_creative_requests_channel ON public.creative_requests(channel);
CREATE INDEX IF NOT EXISTS idx_creative_requests_due_date ON public.creative_requests(due_date);
CREATE INDEX IF NOT EXISTS idx_creative_requests_created_at ON public.creative_requests(created_at);

-- RLS
ALTER TABLE public.creative_requests ENABLE ROW LEVEL SECURITY;

-- 1. Workspace owner/admin/editor can read all creative requests in their workspace
DROP POLICY IF EXISTS "creative_requests_workspace_read" ON public.creative_requests;
CREATE POLICY "creative_requests_workspace_read" ON public.creative_requests
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 2. Request owner can read their own requests
DROP POLICY IF EXISTS "creative_requests_owner_read" ON public.creative_requests;
CREATE POLICY "creative_requests_owner_read" ON public.creative_requests
  FOR SELECT USING (
    requested_by = auth.uid()
  );

-- 3. User can read requests linked to campaigns they can access
DROP POLICY IF EXISTS "creative_requests_campaign_read" ON public.creative_requests;
CREATE POLICY "creative_requests_campaign_read" ON public.creative_requests
  FOR SELECT USING (
    campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid())
  );

-- 4. Authenticated workspace member can create requests in their own workspace
DROP POLICY IF EXISTS "creative_requests_workspace_insert" ON public.creative_requests;
CREATE POLICY "creative_requests_workspace_insert" ON public.creative_requests
  FOR INSERT WITH CHECK (
    campaign_id IS NULL AND
    EXISTS (
      SELECT 1 FROM public.workspace_members
      WHERE workspace_id = public.creative_requests.workspace_id
      AND user_id = auth.uid()
      AND status = 'active'
    )
  );

-- 5. Invited campaign users can create requests only in campaigns they can access
DROP POLICY IF EXISTS "creative_requests_campaign_insert" ON public.creative_requests;
CREATE POLICY "creative_requests_campaign_insert" ON public.creative_requests
  FOR INSERT WITH CHECK (
    campaign_id IS NOT NULL AND
    public.can_access_campaign(campaign_id, auth.uid())
  );

-- 6. Request owner can update their own request while status is Submitted or Reviewed
DROP POLICY IF EXISTS "creative_requests_owner_update" ON public.creative_requests;
CREATE POLICY "creative_requests_owner_update" ON public.creative_requests
  FOR UPDATE USING (
    requested_by = auth.uid() AND status IN ('Submitted', 'Reviewed', 'New', 'In Review')
  );

-- 7. Workspace owner/admin/editor can update all requests
DROP POLICY IF EXISTS "creative_requests_workspace_update" ON public.creative_requests;
CREATE POLICY "creative_requests_workspace_update" ON public.creative_requests
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 8. Workspace owner/admin/editor can delete requests
DROP POLICY IF EXISTS "creative_requests_workspace_delete" ON public.creative_requests;
CREATE POLICY "creative_requests_workspace_delete" ON public.creative_requests
  FOR DELETE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 9. Request owner can delete their own request only before it is converted to task
DROP POLICY IF EXISTS "creative_requests_owner_delete" ON public.creative_requests;
CREATE POLICY "creative_requests_owner_delete" ON public.creative_requests
  FOR DELETE USING (
    requested_by = auth.uid() AND status != 'Converted to Task'
  );
-- 012: Content Templates MVP
-- Creates the content_templates table and its RLS policies.
-- =============================================

-- Create table if it does not exist at all
CREATE TABLE IF NOT EXISTS public.content_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safely add columns if they were missing from a previous version
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'content_type') THEN
    ALTER TABLE public.content_templates ADD COLUMN content_type TEXT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'channel') THEN
    ALTER TABLE public.content_templates ADD COLUMN channel TEXT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'template_data') THEN
    ALTER TABLE public.content_templates ADD COLUMN template_data JSONB DEFAULT '{}'::jsonb;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'is_shared') THEN
    ALTER TABLE public.content_templates ADD COLUMN is_shared BOOLEAN DEFAULT true;
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_content_templates_workspace_id ON public.content_templates(workspace_id);
CREATE INDEX IF NOT EXISTS idx_content_templates_created_by ON public.content_templates(created_by);
CREATE INDEX IF NOT EXISTS idx_content_templates_content_type ON public.content_templates(content_type);
CREATE INDEX IF NOT EXISTS idx_content_templates_channel ON public.content_templates(channel);
CREATE INDEX IF NOT EXISTS idx_content_templates_is_shared ON public.content_templates(is_shared);
CREATE INDEX IF NOT EXISTS idx_content_templates_created_at ON public.content_templates(created_at);

-- RLS
ALTER TABLE public.content_templates ENABLE ROW LEVEL SECURITY;

-- 1. Workspace owner/admin/editor can read all templates in workspace
DROP POLICY IF EXISTS "content_templates_workspace_admin_read" ON public.content_templates;
CREATE POLICY "content_templates_workspace_admin_read" ON public.content_templates
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 2. Workspace members can read shared templates
DROP POLICY IF EXISTS "content_templates_shared_read" ON public.content_templates;
CREATE POLICY "content_templates_shared_read" ON public.content_templates
  FOR SELECT USING (
    is_shared = true AND
    (
      public.is_workspace_member(workspace_id, auth.uid()) OR
      EXISTS (
        SELECT 1 FROM campaign_members cm
        JOIN campaigns c ON cm.campaign_id = c.id
        WHERE c.workspace_id = public.content_templates.workspace_id
        AND cm.user_id = auth.uid()
      )
    )
  );

-- 3. Template creator can read their own templates
DROP POLICY IF EXISTS "content_templates_owner_read" ON public.content_templates;
CREATE POLICY "content_templates_owner_read" ON public.content_templates
  FOR SELECT USING (
    created_by = auth.uid()
  );

-- 4. Workspace owner/admin/editor can insert templates
DROP POLICY IF EXISTS "content_templates_admin_insert" ON public.content_templates;
CREATE POLICY "content_templates_admin_insert" ON public.content_templates
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 5. Normal members can insert templates if product allows (fallback to workspace check)
DROP POLICY IF EXISTS "content_templates_member_insert" ON public.content_templates;
CREATE POLICY "content_templates_member_insert" ON public.content_templates
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );

-- 6. Workspace admin/editor can update templates
DROP POLICY IF EXISTS "content_templates_admin_update" ON public.content_templates;
CREATE POLICY "content_templates_admin_update" ON public.content_templates
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 7. Template owner can update their own templates
DROP POLICY IF EXISTS "content_templates_owner_update" ON public.content_templates;
CREATE POLICY "content_templates_owner_update" ON public.content_templates
  FOR UPDATE USING (
    created_by = auth.uid()
  );

-- 8. Workspace admin/editor can delete templates
DROP POLICY IF EXISTS "content_templates_admin_delete" ON public.content_templates;
CREATE POLICY "content_templates_admin_delete" ON public.content_templates
  FOR DELETE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 9. Template owner can delete their own templates
DROP POLICY IF EXISTS "content_templates_owner_delete" ON public.content_templates;
CREATE POLICY "content_templates_owner_delete" ON public.content_templates
  FOR DELETE USING (
    created_by = auth.uid()
  );
-- Step 1: Create user_preferences table
CREATE TABLE IF NOT EXISTS public.user_preferences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    workspace_id UUID NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
    preferences JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, workspace_id)
);

-- Step 2: Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_user_prefs_user_id ON public.user_preferences(user_id);
CREATE INDEX IF NOT EXISTS idx_user_prefs_workspace_id ON public.user_preferences(workspace_id);

-- Step 3: Enable RLS
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;

-- Step 4: Add Policies
-- Users can read their own preferences
DROP POLICY IF EXISTS "user_preferences_select" ON public.user_preferences;
CREATE POLICY "user_preferences_select" ON public.user_preferences
    FOR SELECT USING (auth.uid() = user_id);

-- Users can insert their own preferences
DROP POLICY IF EXISTS "user_preferences_insert" ON public.user_preferences;
CREATE POLICY "user_preferences_insert" ON public.user_preferences
    FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Users can update their own preferences
DROP POLICY IF EXISTS "user_preferences_update" ON public.user_preferences;
CREATE POLICY "user_preferences_update" ON public.user_preferences
    FOR UPDATE USING (auth.uid() = user_id);

-- Step 5: Add trigger for updated_at
CREATE OR REPLACE FUNCTION update_user_preferences_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_user_preferences_updated_at ON public.user_preferences;
DROP TRIGGER IF EXISTS update_user_preferences_updated_at ON public.user_preferences;
CREATE TRIGGER update_user_preferences_updated_at
    BEFORE UPDATE ON public.user_preferences
    FOR EACH ROW
    EXECUTE FUNCTION update_user_preferences_updated_at();
-- ================================================================
-- Migration 014: Workflow Automation MVP (self-contained)
-- Safe: creates tables only if missing, adds columns if absent
-- Does NOT depend on migration 002 having been applied first
-- ================================================================

-- 1. Ensure workflow_automations table exists (complete definition)
CREATE TABLE IF NOT EXISTS public.workflow_automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT,
  conditions JSONB DEFAULT '{}'::JSONB,
  actions JSONB DEFAULT '{}'::JSONB,
  enabled BOOLEAN DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Safely add new columns if they don't exist yet
--    (safe even if migration 002 already created the base table)
ALTER TABLE public.workflow_automations
  ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE public.workflow_automations
  ADD COLUMN IF NOT EXISTS last_run_at TIMESTAMPTZ;

-- 3. Enable RLS on workflow_automations (idempotent)
ALTER TABLE public.workflow_automations ENABLE ROW LEVEL SECURITY;

-- 4. Ensure RLS policy exists for workflow_automations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'workflow_automations'
    AND policyname = 'Users can access their workspace workflow automations'
  ) THEN
    DROP POLICY IF EXISTS "Users can access their workspace workflow automations" ON public.workflow_automations;
CREATE POLICY "Users can access their workspace workflow automations"
      ON public.workflow_automations
      FOR ALL
      USING (
        workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid()
        )
      );
  END IF;
END
$$;

-- 5. Indexes for workflow_automations
CREATE INDEX IF NOT EXISTS idx_workflow_automations_workspace_id
  ON public.workflow_automations(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workflow_automations_campaign_id
  ON public.workflow_automations(campaign_id);
CREATE INDEX IF NOT EXISTS idx_workflow_automations_enabled
  ON public.workflow_automations(enabled);
CREATE INDEX IF NOT EXISTS idx_workflow_automations_trigger_type
  ON public.workflow_automations(trigger_type);

-- 6. Create workflow_automation_runs table
CREATE TABLE IF NOT EXISTS public.workflow_automation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  automation_id UUID REFERENCES public.workflow_automations(id) ON DELETE CASCADE,
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  trigger_type TEXT,
  entity_type TEXT,
  entity_id UUID,
  status TEXT DEFAULT 'success',
  message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Indexes for workflow_automation_runs
CREATE INDEX IF NOT EXISTS idx_automation_runs_workspace_id
  ON public.workflow_automation_runs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_automation_id
  ON public.workflow_automation_runs(automation_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_entity_id
  ON public.workflow_automation_runs(entity_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_created_at
  ON public.workflow_automation_runs(created_at);

-- 8. Enable RLS on workflow_automation_runs
ALTER TABLE public.workflow_automation_runs ENABLE ROW LEVEL SECURITY;

-- 9. RLS Policies for workflow_automation_runs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'workflow_automation_runs'
    AND policyname = 'automation_runs_workspace_read'
  ) THEN
    DROP POLICY IF EXISTS "automation_runs_workspace_read" ON public.workflow_automation_runs;
CREATE POLICY "automation_runs_workspace_read"
      ON public.workflow_automation_runs
      FOR SELECT
      USING (
        workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid()
          AND role IN ('owner', 'admin', 'editor')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'workflow_automation_runs'
    AND policyname = 'automation_runs_workspace_insert'
  ) THEN
    DROP POLICY IF EXISTS "automation_runs_workspace_insert" ON public.workflow_automation_runs;
CREATE POLICY "automation_runs_workspace_insert"
      ON public.workflow_automation_runs
      FOR INSERT
      WITH CHECK (
        workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid()
          AND role IN ('owner', 'admin', 'editor')
        )
      );
  END IF;
END
$$;
-- BATCH 25A: Team Chat / Workspace Chat MVP Migration

-- 1. Create chat_channels Table
CREATE TABLE IF NOT EXISTS chat_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES campaigns(id) ON DELETE CASCADE,
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  channel_type text DEFAULT 'workspace',
  is_private boolean DEFAULT false,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 2. Create chat_channel_members Table
CREATE TABLE IF NOT EXISTS chat_channel_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  role text DEFAULT 'member',
  muted boolean DEFAULT false,
  last_read_at timestamptz,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT chat_channel_members_channel_user_key UNIQUE (channel_id, user_id)
);

-- 3. Create chat_messages Table
CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  content text NOT NULL,
  message_type text DEFAULT 'text',
  metadata jsonb DEFAULT '{}'::jsonb,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- 4. Create chat_message_reactions Table
CREATE TABLE IF NOT EXISTS chat_message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid REFERENCES chat_messages(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT chat_message_reactions_msg_user_emoji_key UNIQUE (message_id, user_id, emoji)
);

-- 5. Create Indexes for Optimal Query Performance
CREATE INDEX IF NOT EXISTS idx_chat_channels_workspace ON chat_channels(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_channels_campaign ON chat_channels(campaign_id) WHERE campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_channels_team ON chat_channels(team_id) WHERE team_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_channel_members_channel ON chat_channel_members(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_channel_members_user ON chat_channel_members(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_workspace ON chat_messages(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_channel ON chat_messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON chat_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_created ON chat_messages(created_at);
CREATE INDEX IF NOT EXISTS idx_chat_message_reactions_msg ON chat_message_reactions(message_id);

-- 6. Enable Row Level Security (RLS)
ALTER TABLE chat_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_message_reactions ENABLE ROW LEVEL SECURITY;

-- 7. Define RLS Policies for chat_channels
DROP POLICY IF EXISTS chat_channels_select ON chat_channels;
DROP POLICY IF EXISTS chat_channels_select ON chat_channels;
CREATE POLICY chat_channels_select ON chat_channels
  FOR SELECT
  USING (
    -- Workspace owners/admins/editors see all channels in their workspace
    EXISTS (
      SELECT 1 FROM workspace_members wm 
      WHERE wm.workspace_id = chat_channels.workspace_id 
        AND wm.user_id = auth.uid() 
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    -- Explicit channel members
    OR EXISTS (
      SELECT 1 FROM chat_channel_members ccm 
      WHERE ccm.channel_id = chat_channels.id 
        AND ccm.user_id = auth.uid()
    )
    -- Non-private workspace channels for any workspace member
    OR (
      channel_type = 'workspace' 
      AND is_private = false 
      AND EXISTS (
        SELECT 1 FROM workspace_members wm 
        WHERE wm.workspace_id = chat_channels.workspace_id 
          AND wm.user_id = auth.uid()
      )
    )
    -- Campaign channels for campaign members
    OR (
      channel_type = 'campaign'
      AND campaign_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM campaign_members cm
        WHERE cm.campaign_id = chat_channels.campaign_id
          AND cm.user_id = auth.uid()
      )
    )
    -- Team channels for team members
    OR (
      channel_type = 'team'
      AND team_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM team_members tm
        WHERE tm.team_id = chat_channels.team_id
          AND tm.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS chat_channels_insert ON chat_channels;
DROP POLICY IF EXISTS chat_channels_insert ON chat_channels;
CREATE POLICY chat_channels_insert ON chat_channels
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor', 'member')
    )
  );

DROP POLICY IF EXISTS chat_channels_update ON chat_channels;
DROP POLICY IF EXISTS chat_channels_update ON chat_channels;
CREATE POLICY chat_channels_update ON chat_channels
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR (created_by = auth.uid())
  );

DROP POLICY IF EXISTS chat_channels_delete ON chat_channels;
DROP POLICY IF EXISTS chat_channels_delete ON chat_channels;
CREATE POLICY chat_channels_delete ON chat_channels
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- 8. Define RLS Policies for chat_channel_members
DROP POLICY IF EXISTS chat_channel_members_select ON chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_select ON chat_channel_members;
CREATE POLICY chat_channel_members_select ON chat_channel_members
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS chat_channel_members_insert ON chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_insert ON chat_channel_members;
CREATE POLICY chat_channel_members_insert ON chat_channel_members
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
  );

DROP POLICY IF EXISTS chat_channel_members_update ON chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_update ON chat_channel_members;
CREATE POLICY chat_channel_members_update ON chat_channel_members
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
  );

DROP POLICY IF EXISTS chat_channel_members_delete ON chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_delete ON chat_channel_members;
CREATE POLICY chat_channel_members_delete ON chat_channel_members
  FOR DELETE
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
  );

-- 9. Define RLS Policies for chat_messages
DROP POLICY IF EXISTS chat_messages_select ON chat_messages;
DROP POLICY IF EXISTS chat_messages_select ON chat_messages;
CREATE POLICY chat_messages_select ON chat_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM chat_channels cc
      WHERE cc.id = chat_messages.channel_id
    )
  );

DROP POLICY IF EXISTS chat_messages_insert ON chat_messages;
DROP POLICY IF EXISTS chat_messages_insert ON chat_messages;
CREATE POLICY chat_messages_insert ON chat_messages
  FOR INSERT
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM chat_channels cc
      WHERE cc.id = chat_messages.channel_id
    )
  );

DROP POLICY IF EXISTS chat_messages_update ON chat_messages;
DROP POLICY IF EXISTS chat_messages_update ON chat_messages;
CREATE POLICY chat_messages_update ON chat_messages
  FOR UPDATE
  USING (
    sender_id = auth.uid()
  );

DROP POLICY IF EXISTS chat_messages_delete ON chat_messages;
DROP POLICY IF EXISTS chat_messages_delete ON chat_messages;
CREATE POLICY chat_messages_delete ON chat_messages
  FOR DELETE
  USING (
    sender_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_messages.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- 10. Define RLS Policies for chat_message_reactions
DROP POLICY IF EXISTS chat_message_reactions_select ON chat_message_reactions;
DROP POLICY IF EXISTS chat_message_reactions_select ON chat_message_reactions;
CREATE POLICY chat_message_reactions_select ON chat_message_reactions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM chat_messages cm
      WHERE cm.id = chat_message_reactions.message_id
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_insert ON chat_message_reactions;
DROP POLICY IF EXISTS chat_message_reactions_insert ON chat_message_reactions;
CREATE POLICY chat_message_reactions_insert ON chat_message_reactions
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM chat_messages cm
      WHERE cm.id = chat_message_reactions.message_id
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_delete ON chat_message_reactions;
DROP POLICY IF EXISTS chat_message_reactions_delete ON chat_message_reactions;
CREATE POLICY chat_message_reactions_delete ON chat_message_reactions
  FOR DELETE
  USING (
    user_id = auth.uid()
  );

-- 11. Enable Realtime Replication
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
begin
  begin
    alter publication supabase_realtime add table chat_messages;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table chat_message_reactions;
  exception
    when duplicate_object then null;
  end;
end $$;
-- Migration to support chat message replies/threads
ALTER TABLE chat_messages 
ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES chat_messages(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_chat_messages_parent ON chat_messages(parent_id) WHERE parent_id IS NOT NULL;
-- BATCH 25B: Contextual Chat & Meetings Migration

-- 1. Alter existing tables to add context and linking columns
ALTER TABLE chat_channels ADD COLUMN IF NOT EXISTS context_type text;
ALTER TABLE chat_channels ADD COLUMN IF NOT EXISTS context_id uuid;

ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS context_type text;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS context_id uuid;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS linked_entity_type text;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS linked_entity_id uuid;

-- 2. Create chat_context_links table
CREATE TABLE IF NOT EXISTS chat_context_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE CASCADE,
  message_id uuid REFERENCES chat_messages(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

-- 3. Create meetings table
CREATE TABLE IF NOT EXISTS meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES campaigns(id) ON DELETE SET NULL,
  media_program_id uuid REFERENCES media_programs(id) ON DELETE SET NULL,
  task_id uuid REFERENCES content_tasks(id) ON DELETE SET NULL,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE SET NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  agenda text,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  timezone text DEFAULT 'Asia/Jakarta',
  meeting_url text,
  location text,
  status text DEFAULT 'scheduled',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 4. Create meeting_participants table
CREATE TABLE IF NOT EXISTS meeting_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  meeting_id uuid REFERENCES meetings(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  response_status text DEFAULT 'pending',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT meeting_participants_meeting_user_key UNIQUE (meeting_id, user_id)
);

-- 5. Create Indexes for Optimal Query Performance
CREATE INDEX IF NOT EXISTS idx_chat_channels_workspace_id ON chat_channels(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_channels_context_type ON chat_channels(context_type);
CREATE INDEX IF NOT EXISTS idx_chat_channels_context_id ON chat_channels(context_id);

CREATE INDEX IF NOT EXISTS idx_chat_messages_workspace_id ON chat_messages(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_id ON chat_messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_context_type ON chat_messages(context_type);
CREATE INDEX IF NOT EXISTS idx_chat_messages_context_id ON chat_messages(context_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_linked_entity_type ON chat_messages(linked_entity_type);
CREATE INDEX IF NOT EXISTS idx_chat_messages_linked_entity_id ON chat_messages(linked_entity_id);

CREATE INDEX IF NOT EXISTS idx_chat_context_links_workspace_id ON chat_context_links(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_context_links_channel_id ON chat_context_links(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_context_links_entity_type ON chat_context_links(entity_type);
CREATE INDEX IF NOT EXISTS idx_chat_context_links_entity_id ON chat_context_links(entity_id);

CREATE INDEX IF NOT EXISTS idx_meetings_workspace_id ON meetings(workspace_id);
CREATE INDEX IF NOT EXISTS idx_meetings_campaign_id ON meetings(campaign_id);
CREATE INDEX IF NOT EXISTS idx_meetings_media_program_id ON meetings(media_program_id);
CREATE INDEX IF NOT EXISTS idx_meetings_task_id ON meetings(task_id);
CREATE INDEX IF NOT EXISTS idx_meetings_channel_id ON meetings(channel_id);
CREATE INDEX IF NOT EXISTS idx_meetings_start_time ON meetings(start_time);

CREATE INDEX IF NOT EXISTS idx_meeting_participants_meeting_id ON meeting_participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_user_id ON meeting_participants(user_id);

-- 6. Helper Functions for Media Programs and Context Check
CREATE OR REPLACE FUNCTION public.can_access_media_program(program_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_workspace_id uuid;
  v_owner_id uuid;
BEGIN
  -- Get program details
  SELECT workspace_id, owner_id INTO v_workspace_id, v_owner_id
  FROM public.media_programs
  WHERE id = program_uuid;

  -- If program not found
  IF v_workspace_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- 1. Workspace member can access
  IF public.is_workspace_member(v_workspace_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  -- 2. User owns the program
  IF v_owner_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- 3. Program includes campaigns user can access
  IF EXISTS (
    SELECT 1 FROM public.media_program_campaigns mpc
    WHERE mpc.media_program_id = program_uuid
      AND public.can_access_campaign(mpc.campaign_id, user_uuid)
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.can_access_chat_context(
  workspace_uuid uuid,
  context_type text,
  context_id uuid,
  user_uuid uuid
)
RETURNS BOOLEAN AS $$
BEGIN
  IF context_type = 'workspace' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = workspace_uuid 
        AND wm.user_id = user_uuid 
        AND wm.status = 'active'
    );
  ELSIF context_type = 'campaign' THEN
    RETURN public.can_access_campaign(context_id, user_uuid);
  ELSIF context_type = 'media_program' THEN
    RETURN public.can_access_media_program(context_id, user_uuid);
  ELSIF context_type = 'task' THEN
    RETURN public.can_access_task(context_id, user_uuid);
  ELSIF context_type = 'team' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = context_id
        AND tm.user_id = user_uuid
    ) OR public.is_workspace_editor(workspace_uuid, user_uuid);
  ELSIF context_type = 'private' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = workspace_uuid 
        AND wm.user_id = user_uuid 
        AND wm.status = 'active'
    );
  ELSE
    RETURN FALSE;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. Enable RLS and setup Policies
ALTER TABLE chat_context_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_participants ENABLE ROW LEVEL SECURITY;

-- Rebuild chat_channels policies to support contextual checks
DROP POLICY IF EXISTS chat_channels_select ON chat_channels;
DROP POLICY IF EXISTS chat_channels_select ON chat_channels;
CREATE POLICY chat_channels_select ON chat_channels
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm 
      WHERE wm.workspace_id = chat_channels.workspace_id 
        AND wm.user_id = auth.uid() 
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR EXISTS (
      SELECT 1 FROM chat_channel_members ccm 
      WHERE ccm.channel_id = chat_channels.id 
        AND ccm.user_id = auth.uid()
    )
    OR (
      channel_type = 'workspace' 
      AND is_private = false 
      AND EXISTS (
        SELECT 1 FROM workspace_members wm 
        WHERE wm.workspace_id = chat_channels.workspace_id 
          AND wm.user_id = auth.uid()
      )
    )
    OR (
      channel_type = 'campaign'
      AND campaign_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM campaign_members cm
        WHERE cm.campaign_id = chat_channels.campaign_id
          AND cm.user_id = auth.uid()
      )
    )
    OR (
      channel_type = 'team'
      AND team_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM team_members tm
        WHERE tm.team_id = chat_channels.team_id
          AND tm.user_id = auth.uid()
      )
    )
    OR (
      context_type IS NOT NULL 
      AND context_id IS NOT NULL
      AND public.can_access_chat_context(workspace_id, context_type, context_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channels_insert ON chat_channels;
DROP POLICY IF EXISTS chat_channels_insert ON chat_channels;
CREATE POLICY chat_channels_insert ON chat_channels
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor', 'member')
    )
    AND (
      context_type IS NULL
      OR public.can_access_chat_context(workspace_id, context_type, context_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channels_delete ON chat_channels;
DROP POLICY IF EXISTS chat_channels_delete ON chat_channels;
CREATE POLICY chat_channels_delete ON chat_channels
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR created_by = auth.uid()
  );

-- chat_context_links Policies
DROP POLICY IF EXISTS chat_context_links_select ON chat_context_links;
DROP POLICY IF EXISTS chat_context_links_select ON chat_context_links;
CREATE POLICY chat_context_links_select ON chat_context_links
  FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM chat_channels cc WHERE cc.id = channel_id)
  );

DROP POLICY IF EXISTS chat_context_links_insert ON chat_context_links;
DROP POLICY IF EXISTS chat_context_links_insert ON chat_context_links;
CREATE POLICY chat_context_links_insert ON chat_context_links
  FOR INSERT
  WITH CHECK (
    EXISTS (SELECT 1 FROM chat_channels cc WHERE cc.id = channel_id)
    AND (
      (entity_type = 'campaign' AND public.can_access_campaign(entity_id, auth.uid())) OR
      (entity_type = 'media_program' AND public.can_access_media_program(entity_id, auth.uid())) OR
      (entity_type = 'task' AND public.can_access_task(entity_id, auth.uid())) OR
      (entity_type = 'meeting' AND EXISTS (
        SELECT 1 FROM public.meetings m 
        WHERE m.id = entity_id 
          AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
      ))
    )
  );

DROP POLICY IF EXISTS chat_context_links_delete ON chat_context_links;
DROP POLICY IF EXISTS chat_context_links_delete ON chat_context_links;
CREATE POLICY chat_context_links_delete ON chat_context_links
  FOR DELETE
  USING (
    created_by = auth.uid()
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

-- meetings Policies
DROP POLICY IF EXISTS meetings_select ON meetings;
DROP POLICY IF EXISTS meetings_select ON meetings;
CREATE POLICY meetings_select ON meetings
  FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.meeting_participants mp WHERE mp.meeting_id = meetings.id AND mp.user_id = auth.uid())
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
    OR (media_program_id IS NOT NULL AND public.can_access_media_program(media_program_id, auth.uid()))
    OR (task_id IS NOT NULL AND public.can_access_task(task_id, auth.uid()))
    OR (channel_id IS NOT NULL AND EXISTS (SELECT 1 FROM chat_channels cc WHERE cc.id = channel_id))
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

DROP POLICY IF EXISTS meetings_insert ON meetings;
DROP POLICY IF EXISTS meetings_insert ON meetings;
CREATE POLICY meetings_insert ON meetings
  FOR INSERT
  WITH CHECK (
    created_by = auth.uid()
    AND (
      (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid())) OR
      (media_program_id IS NOT NULL AND public.can_access_media_program(media_program_id, auth.uid())) OR
      (task_id IS NOT NULL AND public.can_access_task(task_id, auth.uid())) OR
      (campaign_id IS NULL AND media_program_id IS NULL AND task_id IS NULL AND public.is_workspace_member(workspace_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS meetings_update ON meetings;
DROP POLICY IF EXISTS meetings_update ON meetings;
CREATE POLICY meetings_update ON meetings
  FOR UPDATE
  USING (
    created_by = auth.uid()
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

DROP POLICY IF EXISTS meetings_delete ON meetings;
DROP POLICY IF EXISTS meetings_delete ON meetings;
CREATE POLICY meetings_delete ON meetings
  FOR DELETE
  USING (
    created_by = auth.uid()
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

-- meeting_participants Policies
DROP POLICY IF EXISTS meeting_participants_select ON meeting_participants;
DROP POLICY IF EXISTS meeting_participants_select ON meeting_participants;
CREATE POLICY meeting_participants_select ON meeting_participants
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_workspace_member(workspace_id, auth.uid())
  );

DROP POLICY IF EXISTS meeting_participants_insert ON meeting_participants;
DROP POLICY IF EXISTS meeting_participants_insert ON meeting_participants;
CREATE POLICY meeting_participants_insert ON meeting_participants
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id
        AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS meeting_participants_update ON meeting_participants;
DROP POLICY IF EXISTS meeting_participants_update ON meeting_participants;
CREATE POLICY meeting_participants_update ON meeting_participants
  FOR UPDATE
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id
        AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS meeting_participants_delete ON meeting_participants;
DROP POLICY IF EXISTS meeting_participants_delete ON meeting_participants;
CREATE POLICY meeting_participants_delete ON meeting_participants
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id
        AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
    )
  );

-- 8. Add Tables to Realtime Replication
do $$
begin
  begin
    alter publication supabase_realtime add table meetings;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table meeting_participants;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table chat_context_links;
  exception
    when duplicate_object then null;
  end;
end $$;
-- =============================================================
-- Migration 018: Chat Attachments + Security Hardening
-- =============================================================

-- 1. Add metadata column to chat_channels (needed for DM partner_id storage)
ALTER TABLE chat_channels
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

-- 2. Ensure message_type accepts 'attachment'
--    (no enum constraint exists – column is plain text, so this is informational only)

-- 3. Create the chat-attachments storage bucket (public=true for CDN delivery;
--    access control is enforced at the message/RLS layer)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-attachments',
  'chat-attachments',
  true,
  20971520,  -- 20 MB max
  ARRAY[
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/svg+xml',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET file_size_limit   = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 4. Storage RLS Policies
--    Upload: any authenticated workspace member can upload
--    Path pattern: {workspace_id}/{filename}  — workspace is the first path segment

DROP POLICY IF EXISTS "chat_attachments_insert" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_insert" ON storage.objects;
CREATE POLICY "chat_attachments_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-attachments'
    AND (
      -- Ensure the user is a member of the workspace encoded in the path prefix
      public.is_workspace_member(
        (string_to_array(name, '/'))[1]::uuid,
        auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "chat_attachments_select" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_select" ON storage.objects;
CREATE POLICY "chat_attachments_select"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'chat-attachments');

-- SELECT for authenticated: only members of the workspace that owns the file
-- (Public reads are fine here because URLs are random UUIDs; actual secret data
--  protection is enforced by RLS on chat_messages which controls who can SEE
--  the URL in the first place.)

DROP POLICY IF EXISTS "chat_attachments_delete" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_delete" ON storage.objects;
CREATE POLICY "chat_attachments_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND (storage.foldername(name))[1] = (
      -- Only the uploader or workspace admin can delete
      SELECT wm.workspace_id::text
      FROM workspace_members wm
      WHERE wm.user_id = auth.uid()
        AND wm.workspace_id::text = (string_to_array(name, '/'))[1]
        AND wm.role IN ('owner', 'admin')
      LIMIT 1
    )
  );

-- 5. Index: speed up lookups on message_type for attachment queries
CREATE INDEX IF NOT EXISTS idx_chat_messages_type
  ON chat_messages(message_type)
  WHERE message_type = 'attachment';

-- 6. Index: speed up metadata queries on chat_channels for DM partner lookup
CREATE INDEX IF NOT EXISTS idx_chat_channels_metadata
  ON chat_channels USING GIN(metadata)
  WHERE metadata IS NOT NULL;
-- =============================================================
-- Migration 019: Task Subtasks / Checklist MVP
-- =============================================================

-- 1. Create safe can_access_task helper function
CREATE OR REPLACE FUNCTION public.can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign_id uuid;
BEGIN
  SELECT campaign_id INTO v_campaign_id FROM public.content_tasks WHERE id = task_uuid;
  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;
  RETURN public.can_access_campaign(v_campaign_id, user_uuid);
END;
$$;

-- 2. Create task_subtasks table
CREATE TABLE IF NOT EXISTS public.task_subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.content_tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  completed boolean DEFAULT false,
  status text DEFAULT 'todo' CONSTRAINT chk_subtask_status CHECK (status IN ('todo', 'in_progress', 'done')),
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date date,
  position integer DEFAULT 0,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 3. Create updated_at trigger (idempotent)
DROP TRIGGER IF EXISTS update_task_subtasks_modtime ON public.task_subtasks;
DROP TRIGGER IF EXISTS update_task_subtasks_modtime ON public.task_subtasks;
CREATE TRIGGER update_task_subtasks_modtime 
  BEFORE UPDATE ON public.task_subtasks 
  FOR EACH ROW 
  EXECUTE PROCEDURE public.update_modified_column();

-- 4. Create Indexes for Performance
CREATE INDEX IF NOT EXISTS idx_task_subtasks_workspace_id ON public.task_subtasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_campaign_id ON public.task_subtasks(campaign_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_task_id ON public.task_subtasks(task_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_assignee_id ON public.task_subtasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_position ON public.task_subtasks(position);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_completed ON public.task_subtasks(completed);

-- 5. Enable Row Level Security (RLS)
ALTER TABLE public.task_subtasks ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies

-- SELECT Policy: Access only if user can access the parent task
DROP POLICY IF EXISTS "task_subtasks_select" ON public.task_subtasks;
DROP POLICY IF EXISTS "task_subtasks_select" ON public.task_subtasks;
CREATE POLICY "task_subtasks_select" ON public.task_subtasks
  FOR SELECT USING (
    public.can_access_task(task_id, auth.uid())
  );

-- INSERT Policy: Create only if user can create/edit tasks in parent campaign
DROP POLICY IF EXISTS "task_subtasks_insert" ON public.task_subtasks;
DROP POLICY IF EXISTS "task_subtasks_insert" ON public.task_subtasks;
CREATE POLICY "task_subtasks_insert" ON public.task_subtasks
  FOR INSERT WITH CHECK (
    public.can_create_task_in_campaign(campaign_id, auth.uid())
    AND created_by = auth.uid()
  );

-- UPDATE Policy: Allowed for managers, creators, and assignees
DROP POLICY IF EXISTS "task_subtasks_update" ON public.task_subtasks;
DROP POLICY IF EXISTS "task_subtasks_update" ON public.task_subtasks;
CREATE POLICY "task_subtasks_update" ON public.task_subtasks
  FOR UPDATE USING (
    public.can_create_task_in_campaign(campaign_id, auth.uid())
    OR assignee_id = auth.uid()
    OR (created_by = auth.uid() AND public.can_access_campaign(campaign_id, auth.uid()))
  );

-- DELETE Policy: Allowed for managers and creators
DROP POLICY IF EXISTS "task_subtasks_delete" ON public.task_subtasks;
DROP POLICY IF EXISTS "task_subtasks_delete" ON public.task_subtasks;
CREATE POLICY "task_subtasks_delete" ON public.task_subtasks
  FOR DELETE USING (
    public.can_create_task_in_campaign(campaign_id, auth.uid())
    OR (created_by = auth.uid() AND public.can_access_campaign(campaign_id, auth.uid()))
  );

-- 7. Update validation trigger (Enforce assignee limited edit controls)
CREATE OR REPLACE FUNCTION public.check_subtask_update_permissions()
RETURNS TRIGGER AS $$
BEGIN
  -- A. If user can edit tasks in the campaign, allow anything
  IF public.can_create_task_in_campaign(OLD.campaign_id, auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- B. If user is the creator and has campaign access, allow anything
  IF OLD.created_by = auth.uid() AND public.can_access_campaign(OLD.campaign_id, auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- C. If user is the assignee (and not creator/editor), they can only update completed/status related fields
  IF OLD.assignee_id = auth.uid() THEN
    IF (NEW.title IS DISTINCT FROM OLD.title) OR
       (NEW.description IS DISTINCT FROM OLD.description) OR
       (NEW.due_date IS DISTINCT FROM OLD.due_date) OR
       (NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) OR
       (NEW.workspace_id IS DISTINCT FROM OLD.workspace_id) OR
       (NEW.campaign_id IS DISTINCT FROM OLD.campaign_id) OR
       (NEW.task_id IS DISTINCT FROM OLD.task_id) OR
       (NEW.position IS DISTINCT FROM OLD.position) OR
       (NEW.created_by IS DISTINCT FROM OLD.created_by)
    THEN
      RAISE EXCEPTION 'Assignees can only update subtask status and completion status.';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Unauthorized to update this subtask.';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS check_subtask_update_permissions_trig ON public.task_subtasks;
DROP TRIGGER IF EXISTS check_subtask_update_permissions_trig ON public.task_subtasks;
CREATE TRIGGER check_subtask_update_permissions_trig
  BEFORE UPDATE ON public.task_subtasks
  FOR EACH ROW EXECUTE FUNCTION public.check_subtask_update_permissions();
-- =============================================================
-- Migration 020: Final RLS Policy Cleanup
-- =============================================================
-- Purpose: Replace old broad FOR ALL policies from Migration 002
-- with scoped, role-aware policies using existing helper functions.
-- =============================================================

-- ============================================
-- 1. MEDIA PROGRAMS
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace media programs" ON public.media_programs;

-- SELECT: Owner/admin/editor see all workspace programs.
-- Other roles see only programs linked to campaigns they can access.
DROP POLICY IF EXISTS "media_programs_select" ON public.media_programs;
CREATE POLICY "media_programs_select" ON public.media_programs
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.media_program_campaigns mpc
      JOIN public.campaigns c ON c.id = mpc.campaign_id
      WHERE mpc.media_program_id = media_programs.id
        AND public.can_access_campaign(c.id, auth.uid())
    )
  );

-- INSERT: Owner/admin/editor can create programs
DROP POLICY IF EXISTS "media_programs_insert" ON public.media_programs;
CREATE POLICY "media_programs_insert" ON public.media_programs
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- UPDATE: Owner/admin/editor can update programs
DROP POLICY IF EXISTS "media_programs_update" ON public.media_programs;
CREATE POLICY "media_programs_update" ON public.media_programs
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- DELETE: Owner/admin only
DROP POLICY IF EXISTS "media_programs_delete" ON public.media_programs;
CREATE POLICY "media_programs_delete" ON public.media_programs
  FOR DELETE USING (
    public.is_workspace_admin(workspace_id, auth.uid())
  );

-- ============================================
-- 2. MEDIA PROGRAM CAMPAIGNS (junction table)
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace media program campaigns" ON public.media_program_campaigns;

-- SELECT: Can see linkage if user can see the program
DROP POLICY IF EXISTS "media_program_campaigns_select" ON public.media_program_campaigns;
CREATE POLICY "media_program_campaigns_select" ON public.media_program_campaigns
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.media_programs mp
      WHERE mp.id = media_program_campaigns.media_program_id
        AND (
          public.can_view_all_workspace_data(mp.workspace_id, auth.uid())
          OR public.can_access_campaign(media_program_campaigns.campaign_id, auth.uid())
        )
    )
  );

-- INSERT: Owner/admin/editor can link campaigns
DROP POLICY IF EXISTS "media_program_campaigns_insert" ON public.media_program_campaigns;
CREATE POLICY "media_program_campaigns_insert" ON public.media_program_campaigns
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.media_programs mp
      WHERE mp.id = media_program_campaigns.media_program_id
        AND public.can_view_all_workspace_data(mp.workspace_id, auth.uid())
    )
  );

-- DELETE: Owner/admin/editor can unlink campaigns
DROP POLICY IF EXISTS "media_program_campaigns_delete" ON public.media_program_campaigns;
CREATE POLICY "media_program_campaigns_delete" ON public.media_program_campaigns
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.media_programs mp
      WHERE mp.id = media_program_campaigns.media_program_id
        AND public.can_view_all_workspace_data(mp.workspace_id, auth.uid())
    )
  );

-- ============================================
-- 3. PUBLICATION GOALS
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace publication goals" ON public.publication_goals;

-- SELECT: Owner/admin/editor see all workspace goals.
-- Others see goals linked to accessible campaigns or owned by them.
DROP POLICY IF EXISTS "publication_goals_select" ON public.publication_goals;
CREATE POLICY "publication_goals_select" ON public.publication_goals
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR owner_id = auth.uid()
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
  );

-- INSERT: Owner/admin/editor can create goals
DROP POLICY IF EXISTS "publication_goals_insert" ON public.publication_goals;
CREATE POLICY "publication_goals_insert" ON public.publication_goals
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- UPDATE: Owner/admin/editor or goal owner can update
DROP POLICY IF EXISTS "publication_goals_update" ON public.publication_goals;
CREATE POLICY "publication_goals_update" ON public.publication_goals
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR owner_id = auth.uid()
  );

-- DELETE: Owner/admin only
DROP POLICY IF EXISTS "publication_goals_delete" ON public.publication_goals;
CREATE POLICY "publication_goals_delete" ON public.publication_goals
  FOR DELETE USING (
    public.is_workspace_admin(workspace_id, auth.uid())
    OR owner_id = auth.uid()
  );

-- ============================================
-- 4. WORKFLOW AUTOMATIONS
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace workflow automations" ON public.workflow_automations;

-- SELECT: Owner/admin/editor can see all automations.
-- Members/viewers/guests cannot see automations.
DROP POLICY IF EXISTS "workflow_automations_select" ON public.workflow_automations;
CREATE POLICY "workflow_automations_select" ON public.workflow_automations
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- INSERT: Owner/admin/editor can create automations
DROP POLICY IF EXISTS "workflow_automations_insert" ON public.workflow_automations;
CREATE POLICY "workflow_automations_insert" ON public.workflow_automations
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- UPDATE: Owner/admin/editor can update automations
DROP POLICY IF EXISTS "workflow_automations_update" ON public.workflow_automations;
CREATE POLICY "workflow_automations_update" ON public.workflow_automations
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- DELETE: Owner/admin only
DROP POLICY IF EXISTS "workflow_automations_delete" ON public.workflow_automations;
CREATE POLICY "workflow_automations_delete" ON public.workflow_automations
  FOR DELETE USING (
    public.is_workspace_admin(workspace_id, auth.uid())
  );

-- ============================================
-- 5. WORKFLOW AUTOMATION RUNS (audit log)
-- ============================================
-- These are read-only audit entries. Restrict to owner/admin/editor.

DROP POLICY IF EXISTS "workflow_automation_runs_select" ON public.workflow_automation_runs;
DROP POLICY IF EXISTS "workflow_automation_runs_select" ON public.workflow_automation_runs;
CREATE POLICY "workflow_automation_runs_select" ON public.workflow_automation_runs
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- INSERT is done by authenticated functions (logAutomationRun)
DROP POLICY IF EXISTS "workflow_automation_runs_insert" ON public.workflow_automation_runs;
DROP POLICY IF EXISTS "workflow_automation_runs_insert" ON public.workflow_automation_runs;
CREATE POLICY "workflow_automation_runs_insert" ON public.workflow_automation_runs
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- ============================================
-- 6. STORAGE: chat-attachments security note
-- ============================================
-- SECURITY NOTE: The chat-attachments bucket is currently public (public=true).
-- The SELECT policy uses TO public, meaning anyone with a URL can access files.
-- 
-- For MVP demo this works because:
-- 1. URLs contain random UUIDs making them unguessable
-- 2. Access to the URL itself is controlled by RLS on chat_messages
--
-- PRODUCTION BLOCKER: Before production deployment:
-- 1. Make chat-attachments bucket private (public=false)
-- 2. Remove the TO public SELECT policy
-- 3. Use signed URLs for file access
-- 4. Enforce workspace membership before generating signed URLs
--
-- This is documented as a remaining security risk.
-- DO NOT claim production-ready security with public bucket.
-- =============================================================
-- Migration 021: Restore Task Access and Security Hardening
-- =============================================================

-- 1. Restore robust can_access_task function
-- Previous migration 019 overwrote this with a campaign-only check,
-- which removed access for direct assignees, creators, or reviewers
-- if they were not also full campaign members.
CREATE OR REPLACE FUNCTION public.can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign_id uuid;
  v_assignee_id uuid;
  v_creator_id uuid;
  v_reviewer_id uuid;
BEGIN
  SELECT campaign_id, assignee_id, creator_id, reviewer_id
  INTO v_campaign_id, v_assignee_id, v_creator_id, v_reviewer_id
  FROM public.content_tasks
  WHERE id = task_uuid;

  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- 1. Allow if user is directly assigned, the creator, or the designated reviewer
  IF v_assignee_id = user_uuid OR v_creator_id = user_uuid OR v_reviewer_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- 2. Allow if user has general access to the campaign
  IF public.can_access_campaign(v_campaign_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

-- =============================================================
-- SECURITY NOTE: STORAGE BUCKETS (PRODUCTION BLOCKER)
-- =============================================================
-- 1. The `media-assets` bucket is currently public.
-- 2. The `chat-attachments` bucket is currently public.
--
-- This setup allows MVP functionality without complex signed URL 
-- generation logic on the frontend. However, it is a significant 
-- security risk for production as anyone with the URL can access 
-- the files regardless of RLS on database records.
--
-- Before Final Production Release:
-- - Both buckets must be set to `public = false`.
-- - The `SELECT TO public` policies must be dropped.
-- - The frontend must use `supabase.storage.from(...).createSignedUrl(...)`.
-- - The signed URL generation must enforce workspace membership checks.
-- =============================================================
-- Migration: 022_ai_campaign_builder_agent.sql
-- Description: Creates ai_agent_runs and ai_agent_actions tables to track AI operations safely.

CREATE TABLE IF NOT EXISTS ai_agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  agent_type text NOT NULL DEFAULT 'campaign_builder',
  prompt text NOT NULL,
  context jsonb DEFAULT '{}'::jsonb,
  generated_plan jsonb DEFAULT '{}'::jsonb,
  status text DEFAULT 'draft',
  error_message text,
  created_entities jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- status options:
-- 'draft', 'previewed', 'confirmed', 'executed', 'failed', 'cancelled'

CREATE TABLE IF NOT EXISTS ai_agent_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid REFERENCES ai_agent_runs(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action_type text NOT NULL,
  entity_type text,
  entity_id uuid,
  payload jsonb DEFAULT '{}'::jsonb,
  status text DEFAULT 'pending',
  error_message text,
  created_at timestamptz DEFAULT now()
);

-- action_type examples:
-- 'generate_plan', 'create_campaign', 'create_task', 'create_subtask', 'create_goal', 'create_program', 'create_meeting', 'create_chat_channel', 'create_automation', 'create_notification'

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_workspace_id ON ai_agent_runs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_user_id ON ai_agent_runs(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_status ON ai_agent_runs(status);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_created_at ON ai_agent_runs(created_at);

CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_workspace_id ON ai_agent_actions(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_run_id ON ai_agent_actions(run_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_entity_type ON ai_agent_actions(entity_type);
CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_entity_id ON ai_agent_actions(entity_id);

-- RLS
ALTER TABLE ai_agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_agent_actions ENABLE ROW LEVEL SECURITY;

-- Helper function to check if user belongs to workspace
CREATE OR REPLACE FUNCTION user_in_workspace(check_workspace_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members
    WHERE workspace_id = check_workspace_id
    AND user_id = auth.uid()
  );
$$;

-- AI Agent Runs Policies
DROP POLICY IF EXISTS "Users can read AI runs in their workspaces" ON ai_agent_runs;
DROP POLICY IF EXISTS "Users can read AI runs in their workspaces" ON ai_agent_runs;
CREATE POLICY "Users can read AI runs in their workspaces"
ON ai_agent_runs FOR SELECT
TO authenticated
USING (user_in_workspace(workspace_id));

DROP POLICY IF EXISTS "Users can insert AI runs in their workspaces" ON ai_agent_runs;
DROP POLICY IF EXISTS "Users can insert AI runs in their workspaces" ON ai_agent_runs;
CREATE POLICY "Users can insert AI runs in their workspaces"
ON ai_agent_runs FOR INSERT
TO authenticated
WITH CHECK (user_in_workspace(workspace_id));

DROP POLICY IF EXISTS "Users can update their own AI runs" ON ai_agent_runs;
DROP POLICY IF EXISTS "Users can update their own AI runs" ON ai_agent_runs;
CREATE POLICY "Users can update their own AI runs"
ON ai_agent_runs FOR UPDATE
TO authenticated
USING (user_id = auth.uid() AND user_in_workspace(workspace_id));

DROP POLICY IF EXISTS "Users can delete their own AI runs" ON ai_agent_runs;
CREATE POLICY "Users can delete their own AI runs"
ON ai_agent_runs FOR DELETE
TO authenticated
USING (user_id = auth.uid() AND user_in_workspace(workspace_id));

-- AI Agent Actions Policies
DROP POLICY IF EXISTS "Users can read AI actions in their workspaces" ON ai_agent_actions;
CREATE POLICY "Users can read AI actions in their workspaces"
ON ai_agent_actions FOR SELECT
TO authenticated
USING (user_in_workspace(workspace_id));

DROP POLICY IF EXISTS "Users can insert AI actions in their workspaces" ON ai_agent_actions;
CREATE POLICY "Users can insert AI actions in their workspaces"
ON ai_agent_actions FOR INSERT
TO authenticated
WITH CHECK (user_in_workspace(workspace_id));

DROP POLICY IF EXISTS "Users can update their own AI actions" ON ai_agent_actions;
CREATE POLICY "Users can update their own AI actions"
ON ai_agent_actions FOR UPDATE
TO authenticated
USING (user_id = auth.uid() AND user_in_workspace(workspace_id));

-- Add trigger for updated_at on ai_agent_runs
CREATE OR REPLACE FUNCTION update_ai_agent_runs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_ai_agent_runs_modtime ON ai_agent_runs;
CREATE TRIGGER update_ai_agent_runs_modtime
BEFORE UPDATE ON ai_agent_runs
FOR EACH ROW
EXECUTE FUNCTION update_ai_agent_runs_updated_at();
-- =============================================
-- Migration 023: Fix Campaigns Insert RLS Bug
-- =============================================
-- The previous SELECT policy on campaigns used the `can_access_campaign` function.
-- However, that function performs a `SELECT` on the `campaigns` table itself.
-- During an `INSERT ... RETURNING` statement, the newly inserted row is not yet 
-- visible to inner queries, causing `can_access_campaign` to return FALSE, 
-- which in turn causes the `RETURNING` clause to fail with an RLS violation.
--
-- This migration replaces the function-based SELECT policy with an inline policy
-- that directly evaluates the row columns, bypassing the visibility issue.

-- 1. Drop the problematic recursive policies
DROP POLICY IF EXISTS "campaigns_strict_select" ON public.campaigns;
DROP POLICY IF EXISTS "campaign_select_scoped" ON public.campaigns;
DROP POLICY IF EXISTS "Workspace members can read campaigns" ON public.campaigns;

-- 2. Create the new, robust inline SELECT policy
DROP POLICY IF EXISTS "campaigns_inline_select" ON public.campaigns;
CREATE POLICY "campaigns_inline_select" ON public.campaigns
  FOR SELECT USING (
    -- 1. Workspace owner/admin/editor
    public.is_workspace_editor(workspace_id, auth.uid())
    
    -- 2. Campaign owner
    OR owner_id = auth.uid()
    
    -- 3. Explicitly invited campaign member
    OR EXISTS (
      SELECT 1 FROM public.campaign_members
      WHERE campaign_id = campaigns.id AND user_id = auth.uid()
    )
    
    -- 4. Member of a team assigned to this campaign
    OR EXISTS (
      SELECT 1 FROM public.campaign_teams ct
      JOIN public.team_members tm ON tm.team_id = ct.team_id
      WHERE ct.campaign_id = campaigns.id AND tm.user_id = auth.uid()
    )
  );

-- 3. Ensure INSERT policy is robust and allows creation
DROP POLICY IF EXISTS "campaign_insert_editors" ON public.campaigns;
DROP POLICY IF EXISTS "Workspace members can create campaigns" ON public.campaigns;

-- Allows owners, admins, and editors to create campaigns
DROP POLICY IF EXISTS "campaigns_insert_editors" ON public.campaigns;
CREATE POLICY "campaigns_insert_editors" ON public.campaigns
  FOR INSERT WITH CHECK (
    public.is_workspace_editor(workspace_id, auth.uid())
  );
-- =============================================
-- Migration 024: System Error Logs
-- =============================================

CREATE TABLE IF NOT EXISTS public.system_error_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    error_message TEXT NOT NULL,
    stack_trace TEXT,
    url TEXT,
    context JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    resolved BOOLEAN DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_system_error_logs_workspace_id ON public.system_error_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_system_error_logs_created_at ON public.system_error_logs(created_at DESC);

ALTER TABLE public.system_error_logs ENABLE ROW LEVEL SECURITY;

-- 1. INSERT POLICY
-- Any authenticated user can insert an error log.
-- We use a simple `authenticated` role check.
DROP POLICY IF EXISTS "Users can insert system error logs" ON public.system_error_logs;
CREATE POLICY "Users can insert system error logs" ON public.system_error_logs
    FOR INSERT TO authenticated
    WITH CHECK (true);

-- 2. SELECT POLICY
-- Only Workspace Owners, Admins, and Editors (or just Owners/Admins) can view logs for their workspace.
-- We will use `public.is_workspace_admin` to restrict it strictly to owners and admins.
DROP POLICY IF EXISTS "Workspace admins can read system error logs" ON public.system_error_logs;
CREATE POLICY "Workspace admins can read system error logs" ON public.system_error_logs
    FOR SELECT TO authenticated
    USING (
        workspace_id IS NOT NULL AND 
        public.is_workspace_admin(workspace_id, auth.uid())
    );

-- 3. UPDATE POLICY
-- Admins can update logs (e.g., mark them as resolved)
DROP POLICY IF EXISTS "Workspace admins can update system error logs" ON public.system_error_logs;
CREATE POLICY "Workspace admins can update system error logs" ON public.system_error_logs
    FOR UPDATE TO authenticated
    USING (
        workspace_id IS NOT NULL AND 
        public.is_workspace_admin(workspace_id, auth.uid())
    );
-- =============================================
-- Migration 025: Infinite Nested Tasks
-- =============================================

-- 1. Add parent_task_id to content_tasks allowing tasks to nest indefinitely
ALTER TABLE public.content_tasks
ADD COLUMN IF NOT EXISTS parent_task_id UUID REFERENCES public.content_tasks(id) ON DELETE CASCADE;

-- 2. Add index for efficient hierarchy querying
CREATE INDEX IF NOT EXISTS idx_content_tasks_parent_task_id ON public.content_tasks(parent_task_id);

-- Note: The existing RLS policies on content_tasks will naturally apply to these subtasks 
-- because they share the same workspace_id and campaign_id.
-- =============================================
-- Migration 026: Fix Infinite Recursion in Media Programs RLS
-- =============================================
-- The previous policies created a cyclic dependency where:
-- media_programs SELECT policy queried media_program_campaigns
-- media_program_campaigns SELECT policy queried media_programs
-- 
-- We break the cycle by making media_program_campaigns rely
-- purely on the campaign_id it already holds.

DROP POLICY IF EXISTS "media_program_campaigns_select" ON public.media_program_campaigns;

DROP POLICY IF EXISTS "media_program_campaigns_select" ON public.media_program_campaigns;
CREATE POLICY "media_program_campaigns_select" ON public.media_program_campaigns
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid())
  );

-- Just to be safe, we also simplify the DELETE policy to avoid joining media_programs
DROP POLICY IF EXISTS "media_program_campaigns_delete" ON public.media_program_campaigns;

DROP POLICY IF EXISTS "media_program_campaigns_delete" ON public.media_program_campaigns;
CREATE POLICY "media_program_campaigns_delete" ON public.media_program_campaigns
  FOR DELETE USING (
    -- If they have access to modify the campaign, they can unlink it
    public.can_create_task_in_campaign(campaign_id, auth.uid())
  );
-- =============================================
-- Migration 027: Fix Content Tasks RLS Timeout
-- =============================================
-- The previous RLS policies for `content_tasks` relied on helper functions like 
-- `can_access_task` and `can_manage_task`. These functions run a `SELECT` on the 
-- `content_tasks` table itself. When combined with old scoped policies that were 
-- never dropped, this creates an infinite recursion loop causing statement timeouts.
-- 
-- This migration drops the old recursive policies and replaces them with clean 
-- inline RLS policies to guarantee performance and prevent infinite loops.

-- 1. Drop old recursive / function-based policies
DROP POLICY IF EXISTS "task_select_scoped" ON public.content_tasks;
DROP POLICY IF EXISTS "content_tasks_strict_select" ON public.content_tasks;
DROP POLICY IF EXISTS "task_insert_campaign_access" ON public.content_tasks;
DROP POLICY IF EXISTS "task_update_managers" ON public.content_tasks;
DROP POLICY IF EXISTS "task_delete_managers" ON public.content_tasks;

-- 2. Create clean inline SELECT policy
DROP POLICY IF EXISTS "content_tasks_inline_select" ON public.content_tasks;
CREATE POLICY "content_tasks_inline_select" ON public.content_tasks
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid()) 
    OR assignee_id = auth.uid() 
    OR creator_id = auth.uid() 
    OR reviewer_id = auth.uid()
  );

-- 3. Create clean inline UPDATE policy
DROP POLICY IF EXISTS "content_tasks_inline_update" ON public.content_tasks;
CREATE POLICY "content_tasks_inline_update" ON public.content_tasks
  FOR UPDATE USING (
    public.can_manage_campaign(campaign_id, auth.uid())
    OR assignee_id = auth.uid() 
    OR creator_id = auth.uid() 
    OR reviewer_id = auth.uid()
  );

-- 4. Create clean inline DELETE policy
DROP POLICY IF EXISTS "content_tasks_inline_delete" ON public.content_tasks;
CREATE POLICY "content_tasks_inline_delete" ON public.content_tasks
  FOR DELETE USING (
    creator_id = auth.uid()
    OR public.is_workspace_admin(workspace_id, auth.uid())
    OR public.can_manage_campaign(campaign_id, auth.uid())
  );
-- 028_performance_indexes.sql
-- Optimizing queries for large datasets

-- 1. Redefine get_my_notifications with a limit
CREATE OR REPLACE FUNCTION public.get_my_notifications()
RETURNS SETOF public.notifications
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.notifications
  WHERE user_id = auth.uid()
  ORDER BY created_at DESC
  LIMIT 50;
$$;

-- 2. Add useful performance indexes

-- Speed up task list and dashboard queries
CREATE INDEX IF NOT EXISTS idx_content_tasks_workspace_id ON public.content_tasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_assignee_id ON public.content_tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_status ON public.content_tasks(status);

-- Speed up chat queries
CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_id ON public.chat_messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_context ON public.chat_messages(context_type, context_id);

-- Speed up activity log queries
CREATE INDEX IF NOT EXISTS idx_activity_logs_workspace ON public.activity_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity ON public.activity_logs(entity_type, entity_id);

-- Speed up notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id, read_at);
-- Add DELETE policy to notifications table so users can clear their inbox

DROP POLICY IF EXISTS "Users can delete their own notifications" ON public.notifications;

DROP POLICY IF EXISTS "Users can delete their own notifications" ON public.notifications;
CREATE POLICY "Users can delete their own notifications" ON public.notifications
  FOR DELETE USING (user_id = auth.uid());
-- 030_performance_indexes_v2.sql
-- Adding missing indexes to speed up task and subtask queries based on Dashboard & Kanban loads

-- 1. Index for campaign_id: speeds up taskService.listTasksByCampaign
CREATE INDEX IF NOT EXISTS idx_content_tasks_campaign_id ON public.content_tasks(campaign_id);

-- 2. Index for parent_task_id: speeds up taskService.getSubtasks and Kanban subtask bulk loads
CREATE INDEX IF NOT EXISTS idx_content_tasks_parent_task_id ON public.content_tasks(parent_task_id);

-- 3. Index for section_id: speeds up general Kanban queries where tasks are filtered by section
CREATE INDEX IF NOT EXISTS idx_content_tasks_section_id ON public.content_tasks(section_id);

-- 4. Composite index for My Tasks: speeds up taskService.listMyAssignedTasks
-- We use assignee_id often together with status or due_date
CREATE INDEX IF NOT EXISTS idx_content_tasks_assignee_status ON public.content_tasks(assignee_id, status);
-- Enable storage if not already enabled
-- Note: 'storage' schema is typically managed by Supabase natively, 
-- but we ensure the bucket exists and set up RLS.

INSERT INTO storage.buckets (id, name, public) 
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

-- Policy to allow public access to avatars
DROP POLICY IF EXISTS "Avatar images are publicly accessible." ON storage.objects;
CREATE POLICY "Avatar images are publicly accessible." 
ON storage.objects FOR SELECT 
USING ( bucket_id = 'avatars' );

-- Policy to allow authenticated users to upload their own avatar
DROP POLICY IF EXISTS "Users can upload their own avatar." ON storage.objects;
CREATE POLICY "Users can upload their own avatar." 
ON storage.objects FOR INSERT 
WITH CHECK ( 
  bucket_id = 'avatars' AND 
  auth.role() = 'authenticated'
);

-- Policy to allow authenticated users to update their own avatar
DROP POLICY IF EXISTS "Users can update their own avatar." ON storage.objects;
CREATE POLICY "Users can update their own avatar." 
ON storage.objects FOR UPDATE 
USING ( 
  auth.role() = 'authenticated' AND 
  bucket_id = 'avatars' AND 
  auth.uid() = owner
)
WITH CHECK ( 
  bucket_id = 'avatars' AND 
  auth.role() = 'authenticated'
);

-- Policy to allow authenticated users to delete their own avatar
DROP POLICY IF EXISTS "Users can delete their own avatar." ON storage.objects;
CREATE POLICY "Users can delete their own avatar." 
ON storage.objects FOR DELETE 
USING ( 
  auth.role() = 'authenticated' AND 
  bucket_id = 'avatars' AND 
  auth.uid() = owner
);
-- Add DELETE policy for system_error_logs to allow clearing logs
DROP POLICY IF EXISTS "Workspace admins can delete system error logs" ON public.system_error_logs;
CREATE POLICY "Workspace admins can delete system error logs" ON public.system_error_logs
    FOR DELETE TO authenticated
    USING (
        workspace_id IS NOT NULL AND 
        public.is_workspace_admin(workspace_id, auth.uid())
    );
-- =============================================
-- Migration 033: RPC for Transferring Workspace Ownership
-- =============================================

CREATE OR REPLACE FUNCTION public.transfer_workspace_ownership(workspace_uuid uuid, new_owner_uuid uuid)
RETURNS void AS $$
DECLARE
    current_owner_id uuid;
    is_new_owner_member boolean;
BEGIN
    -- 1. Verifikasi caller adalah owner yang sah saat ini
    SELECT owner_id INTO current_owner_id FROM workspaces WHERE id = workspace_uuid;
    
    IF current_owner_id IS NULL THEN
        RAISE EXCEPTION 'Workspace not found';
    END IF;

    IF current_owner_id != auth.uid() THEN
        RAISE EXCEPTION 'Only the current owner can transfer ownership';
    END IF;

    -- 2. Verifikasi pengguna baru ada di workspace dan berstatus aktif
    SELECT EXISTS (
        SELECT 1 FROM workspace_members 
        WHERE workspace_id = workspace_uuid AND user_id = new_owner_uuid AND status = 'active'
    ) INTO is_new_owner_member;

    IF NOT is_new_owner_member THEN
        RAISE EXCEPTION 'The new owner must be an active member of the workspace';
    END IF;

    -- 3. Eksekusi perpindahan:
    -- Demote old owner to admin
    UPDATE workspace_members 
    SET role = 'admin', updated_at = NOW() 
    WHERE workspace_id = workspace_uuid AND user_id = current_owner_id;

    -- Promote new owner
    UPDATE workspace_members 
    SET role = 'owner', updated_at = NOW() 
    WHERE workspace_id = workspace_uuid AND user_id = new_owner_uuid;

    -- Ubah owner_id di workspaces
    UPDATE workspaces 
    SET owner_id = new_owner_uuid, updated_at = NOW() 
    WHERE id = workspace_uuid;

END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
-- Add SEO fields to workspaces table
ALTER TABLE workspaces
ADD COLUMN IF NOT EXISTS seo_title TEXT,
ADD COLUMN IF NOT EXISTS seo_description TEXT,
ADD COLUMN IF NOT EXISTS seo_favicon_url TEXT,
ADD COLUMN IF NOT EXISTS seo_og_image_url TEXT;
-- Create a private bucket for report exports
INSERT INTO storage.buckets (id, name, public) 
VALUES ('report-exports', 'report-exports', false)
ON CONFLICT (id) DO NOTHING;

-- Policy 1: Authenticated users can upload to their workspace folder
DROP POLICY IF EXISTS "Authenticated users can upload exports to their workspace path" ON storage.objects;
CREATE POLICY "Authenticated users can upload exports to their workspace path" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'report-exports' AND
    (storage.foldername(name))[1] IN (
      SELECT w.id::text FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

-- Policy 2: Workspace members can read exports from their workspace folder
DROP POLICY IF EXISTS "Workspace members can read exports" ON storage.objects;
CREATE POLICY "Workspace members can read exports" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'report-exports' AND
    (storage.foldername(name))[1] IN (
      SELECT w.id::text FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );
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
DROP POLICY IF EXISTS "Users can read notices in their workspace" ON upgrade_notices;
CREATE POLICY "Users can read notices in their workspace" ON upgrade_notices
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins can insert notices" ON upgrade_notices;
CREATE POLICY "Admins can insert notices" ON upgrade_notices
  FOR INSERT TO authenticated WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

DROP POLICY IF EXISTS "Admins can update notices" ON upgrade_notices;
CREATE POLICY "Admins can update notices" ON upgrade_notices
  FOR UPDATE TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

DROP POLICY IF EXISTS "Admins can delete notices" ON upgrade_notices;
CREATE POLICY "Admins can delete notices" ON upgrade_notices
  FOR DELETE TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

-- upgrade_notice_reads
DROP POLICY IF EXISTS "Users can manage their own notice reads" ON upgrade_notice_reads;
CREATE POLICY "Users can manage their own notice reads" ON upgrade_notice_reads
  FOR ALL TO authenticated USING (
    user_id = auth.uid() AND
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Admins can read all notice reads" ON upgrade_notice_reads;
CREATE POLICY "Admins can read all notice reads" ON upgrade_notice_reads
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

-- app_connection_settings
DROP POLICY IF EXISTS "Admins can manage connection settings" ON app_connection_settings;
CREATE POLICY "Admins can manage connection settings" ON app_connection_settings
  FOR ALL TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid() AND (wm.role = 'admin' OR wm.role = 'owner')
    )
  );

-- task_media_links
DROP POLICY IF EXISTS "Users can read task media links in their workspace" ON task_media_links;
CREATE POLICY "Users can read task media links in their workspace" ON task_media_links
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert task media links in their workspace" ON task_media_links;
CREATE POLICY "Users can insert task media links in their workspace" ON task_media_links
  FOR INSERT TO authenticated WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update their own task media links or admins" ON task_media_links;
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

DROP POLICY IF EXISTS "Users can delete their own task media links or admins" ON task_media_links;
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
DROP POLICY IF EXISTS "Users can read task media comments in their workspace" ON task_media_comments;
CREATE POLICY "Users can read task media comments in their workspace" ON task_media_comments
  FOR SELECT TO authenticated USING (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can insert task media comments in their workspace" ON task_media_comments;
CREATE POLICY "Users can insert task media comments in their workspace" ON task_media_comments
  FOR INSERT TO authenticated WITH CHECK (
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Users can update their own task media comments or admins" ON task_media_comments;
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

DROP POLICY IF EXISTS "Users can delete their own task media comments or admins" ON task_media_comments;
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
-- Create app_connection_settings table
CREATE TABLE IF NOT EXISTS public.app_connection_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  app_id text DEFAULT 'mediaflow-pro',
  app_key text,
  verified_domain text,
  server_url text,
  app_version text DEFAULT '1.0.0',
  database_version text DEFAULT '1.0.0',
  connection_status text DEFAULT 'not_connected',
  last_checked_at timestamptz,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Ensure a single workspace only has one connection settings row
CREATE UNIQUE INDEX IF NOT EXISTS app_connection_settings_workspace_idx ON public.app_connection_settings (workspace_id);

-- RLS
ALTER TABLE public.app_connection_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workspace owners and admins can manage app settings" ON public.app_connection_settings;
CREATE POLICY "Workspace owners and admins can manage app settings"
  ON public.app_connection_settings
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members
      WHERE workspace_id = app_connection_settings.workspace_id
      AND user_id = auth.uid()
      AND role IN ('owner', 'admin')
    )
  );

DROP POLICY IF EXISTS "Workspace members can read app settings" ON public.app_connection_settings;
CREATE POLICY "Workspace members can read app settings"
  ON public.app_connection_settings
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members
      WHERE workspace_id = app_connection_settings.workspace_id
      AND user_id = auth.uid()
    )
  );
-- 1. Add is_super_admin column to profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_super_admin boolean DEFAULT false;

-- 2. Create a helper function to easily check super admin status in RLS
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_super_admin = true
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Set specific user as Super Admin automatically
UPDATE public.profiles 
SET is_super_admin = true 
FROM auth.users 
WHERE auth.users.id = public.profiles.id 
  AND auth.users.email = 'syarof0622@gmail.com';

-- 4. Update upgrade_notices RLS
-- Drop the old policies
DROP POLICY IF EXISTS "Admins can insert notices" ON upgrade_notices;
DROP POLICY IF EXISTS "Admins can update notices" ON upgrade_notices;
DROP POLICY IF EXISTS "Admins can delete notices" ON upgrade_notices;
DROP POLICY IF EXISTS "Users can read notices in their workspace" ON upgrade_notices;

-- Everyone in the workspace can read OR if it's a global notice (workspace_id IS NULL)
DROP POLICY IF EXISTS "Users can read notices in their workspace or global" ON upgrade_notices;
CREATE POLICY "Users can read notices in their workspace or global" ON upgrade_notices
  FOR SELECT TO authenticated USING (
    workspace_id IS NULL OR
    workspace_id IN (
      SELECT w.id FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

-- ONLY Super Admins can manage notices
DROP POLICY IF EXISTS "Super Admins can insert notices" ON upgrade_notices;
CREATE POLICY "Super Admins can insert notices" ON upgrade_notices
  FOR INSERT TO authenticated WITH CHECK (
    public.is_super_admin()
  );

DROP POLICY IF EXISTS "Super Admins can update notices" ON upgrade_notices;
CREATE POLICY "Super Admins can update notices" ON upgrade_notices
  FOR UPDATE TO authenticated USING (
    public.is_super_admin()
  );

DROP POLICY IF EXISTS "Super Admins can delete notices" ON upgrade_notices;
CREATE POLICY "Super Admins can delete notices" ON upgrade_notices
  FOR DELETE TO authenticated USING (
    public.is_super_admin()
  );
-- =========================================================================================
-- MIGRATION: 039_workspace_license_plans.sql
-- PURPOSE: Implement database-level License Feature Gating using RLS Restrictive Policies
-- =========================================================================================

-- 1. Add license tracking columns to workspaces
ALTER TABLE workspaces 
  ADD COLUMN IF NOT EXISTS license_plan TEXT DEFAULT 'Free',
  ADD COLUMN IF NOT EXISTS license_status TEXT DEFAULT 'invalid',
  ADD COLUMN IF NOT EXISTS license_features JSONB DEFAULT '[]'::jsonb;

-- 2. Helper Function: Convert plan name to a hierarchical rank integer
CREATE OR REPLACE FUNCTION public.get_plan_rank(plan_name TEXT) 
RETURNS INT AS $$
BEGIN
  RETURN CASE lower(COALESCE(plan_name, 'free'))
    WHEN 'free' THEN 0
    WHEN 'basic' THEN 1
    WHEN 'standard' THEN 2
    WHEN 'pro' THEN 3
    WHEN 'enterprise' THEN 4
    ELSE 0
  END;
END;
$$ LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER;

-- 3. Apply RESTRICTIVE policies (Hard Gates)
-- Note: 'AS RESTRICTIVE' means this policy is combined with existing policies using 'AND'.
-- Even if a user is an 'owner', if the workspace is 'Free', they are blocked.

-- A. Creative Requests require ENTERPRISE (rank 4)
DROP POLICY IF EXISTS "Require Enterprise Plan for creative requests" ON creative_requests;
DROP POLICY IF EXISTS "Require Enterprise Plan for creative requests" ON creative_requests;
CREATE POLICY "Require Enterprise Plan for creative requests" 
ON creative_requests 
AS RESTRICTIVE 
FOR ALL 
USING (
  get_plan_rank((SELECT license_plan FROM workspaces WHERE id = creative_requests.workspace_id)) >= 4
);

-- B. Content Templates require BASIC (rank 1)
DROP POLICY IF EXISTS "Require Basic Plan for content templates" ON content_templates;
DROP POLICY IF EXISTS "Require Basic Plan for content templates" ON content_templates;
CREATE POLICY "Require Basic Plan for content templates" 
ON content_templates 
AS RESTRICTIVE 
FOR ALL 
USING (
  get_plan_rank((SELECT license_plan FROM workspaces WHERE id = content_templates.workspace_id)) >= 1
);

-- C. Media Reports require STANDARD (rank 2)
DROP POLICY IF EXISTS "Require Standard Plan for media reports" ON media_reports;
DROP POLICY IF EXISTS "Require Standard Plan for media reports" ON media_reports;
CREATE POLICY "Require Standard Plan for media reports" 
ON media_reports 
AS RESTRICTIVE 
FOR ALL 
USING (
  get_plan_rank((SELECT license_plan FROM workspaces WHERE id = media_reports.workspace_id)) >= 2
);

-- =========================================================================================
-- END MIGRATION
-- =========================================================================================
-- Create support_tickets table
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number text NOT NULL UNIQUE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  email text NOT NULL,
  category text,
  subject text NOT NULL,
  message text NOT NULL,
  status text DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS support_tickets_ticket_number_idx ON public.support_tickets (ticket_number);
CREATE INDEX IF NOT EXISTS support_tickets_status_idx ON public.support_tickets (status);

-- RLS
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

-- 1. Anyone authenticated can insert a ticket
DROP POLICY IF EXISTS "Authenticated users can insert tickets" ON public.support_tickets;
DROP POLICY IF EXISTS "Authenticated users can insert tickets" ON public.support_tickets;
CREATE POLICY "Authenticated users can insert tickets"
  ON public.support_tickets
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL);

-- 2. Users can read their own tickets
DROP POLICY IF EXISTS "Users can read their own tickets" ON public.support_tickets;
DROP POLICY IF EXISTS "Users can read their own tickets" ON public.support_tickets;
CREATE POLICY "Users can read their own tickets"
  ON public.support_tickets
  FOR SELECT
  USING (user_id = auth.uid());

-- 3. Super Admins can read, update, delete ALL tickets
DROP POLICY IF EXISTS "Super admins can manage all tickets" ON public.support_tickets;
DROP POLICY IF EXISTS "Super admins can manage all tickets" ON public.support_tickets;
CREATE POLICY "Super admins can manage all tickets"
  ON public.support_tickets
  FOR ALL
  USING (public.is_super_admin());
-- Migration for Brainstorming Feature
-- Creates the brainstorming_boards table and sets up Row Level Security (RLS)

CREATE TABLE IF NOT EXISTS brainstorming_boards (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  nodes JSONB DEFAULT '[]'::jsonb,
  edges JSONB DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE brainstorming_boards ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can view brainstorming boards in their workspace" ON brainstorming_boards;
DROP POLICY IF EXISTS "Users can view brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can view brainstorming boards in their workspace"
ON brainstorming_boards FOR SELECT
USING (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Policy: Users can insert brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can insert brainstorming boards in their workspace" ON brainstorming_boards;
DROP POLICY IF EXISTS "Users can insert brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can insert brainstorming boards in their workspace"
ON brainstorming_boards FOR INSERT
WITH CHECK (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Policy: Users can update brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can update brainstorming boards in their workspace" ON brainstorming_boards;
DROP POLICY IF EXISTS "Users can update brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can update brainstorming boards in their workspace"
ON brainstorming_boards FOR UPDATE
USING (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
))
WITH CHECK (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Policy: Users can delete brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can delete brainstorming boards in their workspace" ON brainstorming_boards;
DROP POLICY IF EXISTS "Users can delete brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can delete brainstorming boards in their workspace"
ON brainstorming_boards FOR DELETE
USING (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Force Supabase to reload schema cache
NOTIFY pgrst, 'reload schema';
-- =========================================================================================
-- 042_cascade_delete_cleanup.sql
-- Description: Ensures full cascade deletion of files, logs, and notifications 
--              when a parent entity (task, project) is deleted.
-- =========================================================================================

-- 1. Fix Foreign Keys for media_assets
-- Drop existing constraints
ALTER TABLE IF EXISTS public.media_assets 
  DROP CONSTRAINT IF EXISTS media_assets_task_id_fkey,
  DROP CONSTRAINT IF EXISTS media_assets_campaign_id_fkey;

-- Recreate with ON DELETE CASCADE
ALTER TABLE public.media_assets 
  ADD CONSTRAINT media_assets_task_id_fkey 
  FOREIGN KEY (task_id) REFERENCES public.content_tasks(id) ON DELETE CASCADE,
  ADD CONSTRAINT media_assets_campaign_id_fkey 
  FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

-- =========================================================================================
-- 2. Storage Bucket File Cleanup Trigger
-- =========================================================================================
-- This function deletes the physical file from the `storage.objects` table 
-- whenever a row in `media_assets` is deleted.
-- Supabase handles S3 bucket removal when the `storage.objects` row is deleted.

CREATE OR REPLACE FUNCTION public.delete_storage_object_on_asset_delete()
RETURNS trigger AS $$
BEGIN
  -- Delete the object from the storage schema if it exists
  -- storage_path contains the full path including the folder (e.g., workspace_id/filename.png)
  DELETE FROM storage.objects 
  WHERE bucket_id = 'media-assets' 
  AND name = OLD.storage_path;
  
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger on media_assets
DROP TRIGGER IF EXISTS trg_delete_storage_object ON public.media_assets;
DROP TRIGGER IF EXISTS trg_delete_storage_object ON public.media_assets;
CREATE TRIGGER trg_delete_storage_object
  AFTER DELETE ON public.media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.delete_storage_object_on_asset_delete();

-- =========================================================================================
-- 3. Polymorphic Metadata Cleanup (Activity Logs & Notifications)
-- =========================================================================================
-- Since these tables use generic `entity_id` and `entity_type`, we can't use standard foreign keys.
-- We must use triggers on the parent tables (content_tasks, campaigns).

CREATE OR REPLACE FUNCTION public.cleanup_orphaned_metadata()
RETURNS trigger AS $$
BEGIN
  -- Delete activity logs
  DELETE FROM public.activity_logs WHERE entity_id = OLD.id;
  
  -- Delete notifications
  DELETE FROM public.notifications WHERE entity_id = OLD.id;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for content_tasks
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_task_delete ON public.content_tasks;
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_task_delete ON public.content_tasks;
CREATE TRIGGER trg_cleanup_metadata_on_task_delete
  AFTER DELETE ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for campaigns (projects)
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_campaign_delete ON public.campaigns;
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_campaign_delete ON public.campaigns;
CREATE TRIGGER trg_cleanup_metadata_on_campaign_delete
  AFTER DELETE ON public.campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for creative_requests
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_request_delete ON public.creative_requests;
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_request_delete ON public.creative_requests;
CREATE TRIGGER trg_cleanup_metadata_on_request_delete
  AFTER DELETE ON public.creative_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for media_reports
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_report_delete ON public.media_reports;
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_report_delete ON public.media_reports;
CREATE TRIGGER trg_cleanup_metadata_on_report_delete
  AFTER DELETE ON public.media_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for content_templates
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_template_delete ON public.content_templates;
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_template_delete ON public.content_templates;
CREATE TRIGGER trg_cleanup_metadata_on_template_delete
  AFTER DELETE ON public.content_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Ensure `media_reports` also cascade deletes on campaign deletion
ALTER TABLE IF EXISTS public.media_reports 
  DROP CONSTRAINT IF EXISTS media_reports_campaign_id_fkey;

ALTER TABLE public.media_reports 
  ADD CONSTRAINT media_reports_campaign_id_fkey 
  FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

-- Ensure `creative_requests` also cascade deletes on campaign deletion
ALTER TABLE IF EXISTS public.creative_requests 
  DROP CONSTRAINT IF EXISTS creative_requests_campaign_id_fkey;

ALTER TABLE public.creative_requests 
  ADD CONSTRAINT creative_requests_campaign_id_fkey 
  FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

-- Ensure `sections` also cascade deletes on campaign deletion
-- (already defined as ON DELETE CASCADE in schema, but good practice to be safe)
-- =========================================================================================
-- 043_fix_task_delete_policy.sql
-- Description: Allow assignees to delete their assigned tasks/subtasks, and fix RLS block.
-- =========================================================================================

DROP POLICY IF EXISTS "Creator, campaign owner, workspace admin or owner can delete tasks" ON content_tasks;

DROP POLICY IF EXISTS "Creator, assignee, campaign owner, workspace admin can delete tasks" ON content_tasks;
CREATE POLICY "Creator, assignee, campaign owner, workspace admin can delete tasks" ON content_tasks
  FOR DELETE USING (
    creator_id = auth.uid() OR 
    assignee_id = auth.uid() OR 
    is_workspace_admin(workspace_id, auth.uid()) OR
    (SELECT owner_id FROM campaigns WHERE id = content_tasks.campaign_id) = auth.uid()
  );
-- =========================================================================================
-- 043_remove_storage_trigger.sql
-- Description: Supabase explicitly blocks direct deletion from storage.objects via SQL.
--              We must drop the database triggers and handle storage deletion via the API.
-- =========================================================================================

-- Drop the trigger on media_assets that attempts to delete from storage.objects
DROP TRIGGER IF EXISTS trg_delete_storage_object ON public.media_assets;

-- Drop the function that attempts to delete from storage.objects
DROP FUNCTION IF EXISTS public.delete_storage_object_on_asset_delete();
-- Migration 045: Public campaigns for read-only share links

-- Add is_public boolean to campaigns
ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT false;

-- Update can_access_campaign to allow access if is_public is true
CREATE OR REPLACE FUNCTION public.can_access_campaign(campaign_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_workspace_id uuid;
  v_owner_id uuid;
  v_is_public boolean;
BEGIN
  -- Get campaign info once
  SELECT workspace_id, owner_id, is_public INTO v_workspace_id, v_owner_id, v_is_public
  FROM public.campaigns
  WHERE id = campaign_uuid;

  -- If campaign not found
  IF v_workspace_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- If campaign is public, anyone can access (read-only handled by context and RLS)
  IF v_is_public THEN
    RETURN TRUE;
  END IF;
  
  -- If user_uuid is null but campaign is not public, deny
  IF user_uuid IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Owner/admin/editor can access ALL campaigns in their workspace
  IF public.is_workspace_editor(v_workspace_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  -- Campaign owner can access
  IF v_owner_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- Explicitly added to campaign_members
  IF EXISTS (
    SELECT 1 FROM public.campaign_members
    WHERE campaign_id = campaign_uuid AND user_id = user_uuid
  ) THEN
    RETURN TRUE;
  END IF;

  -- Member of a team linked to this campaign via campaign_teams
  IF EXISTS (
    SELECT 1 FROM public.campaign_teams ct
    JOIN public.team_members tm ON tm.team_id = ct.team_id
    WHERE ct.campaign_id = campaign_uuid AND tm.user_id = user_uuid
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- Update get_campaign_access_context to handle null user_uuid and public campaigns
CREATE OR REPLACE FUNCTION public.get_campaign_access_context(p_campaign_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_campaign record;
  v_workspace record;
  v_workspace_role text;
  v_campaign_role text;
  v_accessible boolean;
BEGIN
  -- Load Campaign first to check if it's public
  SELECT * INTO v_campaign FROM public.campaigns WHERE id = p_campaign_id;
  
  IF v_campaign IS NULL THEN
    RETURN json_build_object('accessible', false);
  END IF;

  -- Check explicit access (now handles public implicitly if we pass null user_id)
  v_accessible := public.can_access_campaign(p_campaign_id, v_user_id);
  
  IF NOT v_accessible THEN
    RETURN json_build_object('accessible', false);
  END IF;

  -- Load Workspace
  SELECT id, name INTO v_workspace FROM public.workspaces WHERE id = v_campaign.workspace_id;
  
  -- Roles (handle unauthenticated safely)
  IF v_user_id IS NOT NULL THEN
    SELECT role INTO v_workspace_role FROM public.workspace_members 
    WHERE workspace_id = v_campaign.workspace_id AND user_id = v_user_id AND status = 'active';
    
    SELECT role INTO v_campaign_role FROM public.campaign_members 
    WHERE campaign_id = p_campaign_id AND user_id = v_user_id;
  END IF;

  RETURN json_build_object(
    'accessible', true,
    'campaign', row_to_json(v_campaign),
    'workspace', row_to_json(v_workspace),
    'workspace_role', COALESCE(v_workspace_role, 'none'),
    'campaign_role', COALESCE(v_campaign_role, 'none'),
    'can_manage', CASE WHEN v_user_id IS NULL THEN false ELSE public.can_manage_campaign(p_campaign_id, v_user_id) END,
    'can_create_task', CASE WHEN v_user_id IS NULL THEN false ELSE public.can_create_task_in_campaign(p_campaign_id, v_user_id) END,
    'is_readonly', CASE WHEN v_user_id IS NULL THEN true ELSE NOT public.can_create_task_in_campaign(p_campaign_id, v_user_id) AND NOT public.can_manage_campaign(p_campaign_id, v_user_id) END
  );
END;
$$;

-- Enable RLS read access for public campaigns to anon and authenticated users
DROP POLICY IF EXISTS "public_campaigns_select" ON public.campaigns;
CREATE POLICY "public_campaigns_select" ON public.campaigns
  FOR SELECT USING (is_public = true);

DROP POLICY IF EXISTS "public_campaigns_sections_select" ON public.sections;
CREATE POLICY "public_campaigns_sections_select" ON public.sections
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.campaigns WHERE id = public.sections.campaign_id AND is_public = true)
  );

DROP POLICY IF EXISTS "public_campaigns_tasks_select" ON public.content_tasks;
CREATE POLICY "public_campaigns_tasks_select" ON public.content_tasks
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.campaigns WHERE id = public.content_tasks.campaign_id AND is_public = true)
  );

DROP POLICY IF EXISTS "public_campaigns_subtasks_select" ON public.task_subtasks;
CREATE POLICY "public_campaigns_subtasks_select" ON public.task_subtasks
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.campaigns WHERE id = public.task_subtasks.campaign_id AND is_public = true)
  );
-- Migration 046: Global License Check RPC
-- Make get_global_license_status SECURITY DEFINER to allow new users to check 
-- if the installation is globally licensed regardless of their workspace membership.

CREATE OR REPLACE FUNCTION public.get_global_license_status()
RETURNS json
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  valid_plan text;
BEGIN
  -- Look for ANY valid workspace license in the installation
  SELECT license_plan INTO valid_plan
  FROM public.workspaces
  WHERE license_status = 'valid'
  LIMIT 1;

  IF valid_plan IS NOT NULL THEN
    RETURN json_build_object('valid', true, 'plan', valid_plan);
  ELSE
    RETURN json_build_object('valid', false);
  END IF;
END;
$$ LANGUAGE plpgsql;
-- Migration 047: Fix get_or_create_my_workspace to find any active workspace
CREATE OR REPLACE FUNCTION public.get_or_create_my_workspace()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_workspace_id uuid;
  v_workspace_name text;
  v_workspace_slug text;
  v_result json;
  v_profile record;
BEGIN
  -- Get profile info
  SELECT id, email, full_name INTO v_profile
  FROM public.profiles WHERE id = auth.uid();

  -- Try to find ANY workspace where user is an active member
  -- Prioritize workspaces they own or admin
  SELECT workspace_id INTO v_workspace_id
  FROM public.workspace_members
  WHERE user_id = auth.uid() AND status = 'active'
  ORDER BY 
    CASE WHEN role = 'owner' THEN 1
         WHEN role = 'admin' THEN 2
         ELSE 3 END,
    created_at ASC
  LIMIT 1;

  -- If still not found, create one
  IF v_workspace_id IS NULL THEN
    v_workspace_name := COALESCE(v_profile.full_name, split_part(v_profile.email, '@', 1)) || '''s Workspace';
    v_workspace_slug := LOWER(REGEXP_REPLACE(COALESCE(v_profile.full_name, split_part(v_profile.email, '@', 1)), '[^a-zA-Z0-9]', '-', 'g')) || '-' || extract(epoch from now())::int;

    INSERT INTO public.workspaces (name, slug, owner_id)
    VALUES (v_workspace_name, v_workspace_slug, auth.uid())
    RETURNING id INTO v_workspace_id;

    INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
    VALUES (v_workspace_id, auth.uid(), 'owner', 'active', 'self_registered')
    ON CONFLICT (workspace_id, user_id) DO NOTHING;
  END IF;

  -- Return workspace data
  SELECT row_to_json(w) INTO v_result
  FROM (
    SELECT w.*, wm.role as member_role
    FROM public.workspaces w
    JOIN public.workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = auth.uid()
    WHERE w.id = v_workspace_id
  ) w;

  RETURN v_result;
END;
$$;
-- =========================================================================================
-- MIGRATION: 048_secure_license_columns.sql
-- PURPOSE: Prevent authenticated users from modifying their own license_plan and license_status
-- =========================================================================================

CREATE OR REPLACE FUNCTION public.protect_license_columns()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if the license columns are being modified
  IF (NEW.license_plan IS DISTINCT FROM OLD.license_plan OR 
      NEW.license_status IS DISTINCT FROM OLD.license_status) THEN
    
    -- If the role is a normal authenticated or anon user (from PostgREST)
    IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon') THEN
      -- Silently revert the license columns to their original values
      -- This allows the rest of the UPDATE (e.g. workspace name change) to succeed
      NEW.license_plan = OLD.license_plan;
      NEW.license_status = OLD.license_status;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop trigger if exists to allow re-running
DROP TRIGGER IF EXISTS enforce_license_security ON public.workspaces;

DROP TRIGGER IF EXISTS enforce_license_security ON public.workspaces;
CREATE TRIGGER enforce_license_security
BEFORE UPDATE ON public.workspaces
FOR EACH ROW
EXECUTE FUNCTION public.protect_license_columns();
-- Migration 048: Sync profiles trigger
-- Ensures that when an email or metadata is updated in auth.users, it syncs to public.profiles

CREATE OR REPLACE FUNCTION public.handle_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET 
    email = NEW.email,
    full_name = COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    avatar_url = COALESCE(NEW.raw_user_meta_data->>'avatar_url', avatar_url)
  WHERE id = NEW.id;
  
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_update();

-- Run a one-time sync to fix any currently out-of-sync users
UPDATE public.profiles p
SET 
  email = u.email,
  full_name = COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1))
FROM auth.users u
WHERE p.id = u.id AND (p.email != u.email OR p.email IS NULL);
-- Create or reuse a one-to-one private channel and atomically add both users.
-- This avoids client-side inserts being rejected by chat_channel_members RLS.
CREATE OR REPLACE FUNCTION public.get_or_create_private_channel(
  p_workspace_id uuid,
  p_target_user_id uuid,
  p_encryption_key text
)
RETURNS public.chat_channels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  private_channel public.chat_channels;
  caller_name text;
  target_name text;
BEGIN
  IF caller_id IS NULL OR p_target_user_id IS NULL OR caller_id = p_target_user_id THEN
    RAISE EXCEPTION 'Invalid private chat participants';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = p_workspace_id AND user_id = caller_id AND status = 'active'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = p_workspace_id AND user_id = p_target_user_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Both users must be active workspace members';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_workspace_id::text || ':' || LEAST(caller_id::text, p_target_user_id::text) || ':' || GREATEST(caller_id::text, p_target_user_id::text),
      0
    )
  );

  SELECT channel.* INTO private_channel
  FROM public.chat_channels channel
  WHERE channel.workspace_id = p_workspace_id
    AND channel.channel_type = 'private'
    AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
    AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
    AND channel.metadata->'dm_user_ids' ? caller_id::text
    AND channel.metadata->'dm_user_ids' ? p_target_user_id::text
  ORDER BY channel.created_at
  LIMIT 1;

  IF private_channel.id IS NULL THEN
    SELECT COALESCE(full_name, 'User') INTO caller_name FROM public.profiles WHERE id = caller_id;
    SELECT COALESCE(full_name, 'User') INTO target_name FROM public.profiles WHERE id = p_target_user_id;

    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by, metadata
    ) VALUES (
      p_workspace_id,
      split_part(caller_name, ' ', 1) || ' & ' || split_part(target_name, ' ', 1),
      'Direct message thread',
      'private',
      true,
      caller_id,
      jsonb_build_object(
        'dm_user_ids', jsonb_build_array(caller_id, p_target_user_id),
        'encryption_key', p_encryption_key
      )
    )
    RETURNING * INTO private_channel;
  END IF;

  INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
  VALUES
    (p_workspace_id, private_channel.id, caller_id, 'owner'),
    (p_workspace_id, private_channel.id, p_target_user_id, 'member')
  ON CONFLICT (channel_id, user_id) DO NOTHING;

  RETURN private_channel;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) TO authenticated;

-- Repair private channels created by the old client flow where adding the
-- second participant was silently rejected by RLS.
INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
SELECT
  channel.workspace_id,
  channel.id,
  participant.user_id,
  CASE WHEN participant.user_id = channel.created_by THEN 'owner' ELSE 'member' END
FROM public.chat_channels channel
CROSS JOIN LATERAL (
  SELECT participant_id::uuid AS user_id
  FROM jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(channel.metadata->'dm_user_ids') = 'array' THEN channel.metadata->'dm_user_ids'
      ELSE '[]'::jsonb
    END
  ) AS participant_ids(participant_id)
) participant
JOIN public.workspace_members workspace_member
  ON workspace_member.workspace_id = channel.workspace_id
 AND workspace_member.user_id = participant.user_id
 AND workspace_member.status = 'active'
WHERE channel.channel_type = 'private'
  AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
  AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
  AND channel.created_by::text IN (
    SELECT jsonb_array_elements_text(channel.metadata->'dm_user_ids')
  )
ON CONFLICT (channel_id, user_id) DO NOTHING;
-- MediaFlow Pro comprehensive remediation (additive / re-runnable)
-- Fixes private-chat isolation, missing chat RPCs, workspace bootstrap drift,
-- log/ticket spoofing, context-channel races, and public Supabase buckets.

-- ---------------------------------------------------------------------------
-- 1. Workspace/bootstrap functions missing from some installer bundles
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_global_license_status()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  valid_plan text;
BEGIN
  SELECT license_plan INTO valid_plan
  FROM public.workspaces
  WHERE license_status = 'valid'
  ORDER BY created_at
  LIMIT 1;

  RETURN CASE
    WHEN valid_plan IS NULL THEN json_build_object('valid', false)
    ELSE json_build_object('valid', true, 'plan', valid_plan)
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.get_global_license_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_global_license_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_my_workspace()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_workspace_id uuid;
  v_workspace_name text;
  v_workspace_slug text;
  v_result json;
  v_profile record;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, email, full_name INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  -- Reuse an invited workspace instead of silently creating an empty personal
  -- workspace. Prefer owner/admin roles and then the oldest membership.
  SELECT workspace_id INTO v_workspace_id
  FROM public.workspace_members
  WHERE user_id = v_user_id AND status = 'active'
  ORDER BY
    CASE role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 WHEN 'editor' THEN 3 ELSE 4 END,
    created_at ASC
  LIMIT 1;

  IF v_workspace_id IS NULL THEN
    IF v_profile.id IS NULL THEN
      RAISE EXCEPTION 'Profile not found';
    END IF;

    v_workspace_name := COALESCE(NULLIF(v_profile.full_name, ''), split_part(v_profile.email, '@', 1), 'User') || '''s Workspace';
    v_workspace_slug := lower(regexp_replace(COALESCE(NULLIF(v_profile.full_name, ''), split_part(v_profile.email, '@', 1), 'workspace'), '[^a-zA-Z0-9]', '-', 'g'))
      || '-' || extract(epoch from clock_timestamp())::bigint;

    INSERT INTO public.workspaces (name, slug, owner_id)
    VALUES (v_workspace_name, v_workspace_slug, v_user_id)
    RETURNING id INTO v_workspace_id;

    INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
    VALUES (v_workspace_id, v_user_id, 'owner', 'active', 'self_registered')
    ON CONFLICT (workspace_id, user_id) DO UPDATE
      SET role = 'owner', status = 'active';
  END IF;

  SELECT row_to_json(result_row) INTO v_result
  FROM (
    SELECT workspace.*, member.role AS member_role
    FROM public.workspaces workspace
    JOIN public.workspace_members member
      ON member.workspace_id = workspace.id
     AND member.user_id = v_user_id
     AND member.status = 'active'
    WHERE workspace.id = v_workspace_id
  ) result_row;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_my_workspace() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_my_workspace() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET
    email = NEW.email,
    full_name = COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), full_name, split_part(NEW.email, '@', 1)),
    avatar_url = COALESCE(NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''), avatar_url),
    updated_at = now()
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_update();

-- ---------------------------------------------------------------------------
-- 2. Chat authorization helpers and strict private-channel RLS
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_access_chat_channel(channel_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  channel_record public.chat_channels%ROWTYPE;
BEGIN
  IF user_uuid IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO channel_record
  FROM public.chat_channels
  WHERE id = channel_uuid;

  IF channel_record.id IS NULL THEN
    RETURN false;
  END IF;

  -- Private means participants only. Workspace roles never bypass this branch.
  IF channel_record.channel_type = 'private' OR channel_record.is_private THEN
    RETURN EXISTS (
      SELECT 1 FROM public.chat_channel_members member
      WHERE member.channel_id = channel_uuid AND member.user_id = user_uuid
    );
  END IF;

  IF public.is_workspace_editor(channel_record.workspace_id, user_uuid) THEN
    RETURN true;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chat_channel_members member
    WHERE member.channel_id = channel_uuid AND member.user_id = user_uuid
  ) THEN
    RETURN true;
  END IF;

  IF channel_record.channel_type = 'workspace' THEN
    RETURN public.is_workspace_member(channel_record.workspace_id, user_uuid);
  END IF;

  IF channel_record.channel_type = 'campaign' AND channel_record.campaign_id IS NOT NULL THEN
    RETURN public.can_access_campaign(channel_record.campaign_id, user_uuid);
  END IF;

  IF channel_record.channel_type = 'team' AND channel_record.team_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.team_members team_member
      WHERE team_member.team_id = channel_record.team_id AND team_member.user_id = user_uuid
    );
  END IF;

  IF channel_record.context_type IS NOT NULL AND channel_record.context_id IS NOT NULL THEN
    RETURN public.can_access_chat_context(
      channel_record.workspace_id,
      channel_record.context_type,
      channel_record.context_id,
      user_uuid
    );
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_chat_channel(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_chat_channel(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS chat_channels_select ON public.chat_channels;
DROP POLICY IF EXISTS chat_channels_select ON public.chat_channels;
CREATE POLICY chat_channels_select ON public.chat_channels
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(id, auth.uid()));

DROP POLICY IF EXISTS chat_channels_insert ON public.chat_channels;
DROP POLICY IF EXISTS chat_channels_insert ON public.chat_channels;
CREATE POLICY chat_channels_insert ON public.chat_channels
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND channel_type <> 'private'
    AND is_private = false
    AND public.is_workspace_member(workspace_id, auth.uid())
    AND (
      context_type IS NULL
      OR public.can_access_chat_context(workspace_id, context_type, context_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channels_update ON public.chat_channels;
DROP POLICY IF EXISTS chat_channels_update ON public.chat_channels;
CREATE POLICY chat_channels_update ON public.chat_channels
  FOR UPDATE TO authenticated
  USING (
    public.can_access_chat_channel(id, auth.uid())
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  )
  WITH CHECK (
    workspace_id IS NOT NULL
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  );

DROP POLICY IF EXISTS chat_channels_delete ON public.chat_channels;
DROP POLICY IF EXISTS chat_channels_delete ON public.chat_channels;
CREATE POLICY chat_channels_delete ON public.chat_channels
  FOR DELETE TO authenticated
  USING (
    public.can_access_chat_channel(id, auth.uid())
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  );

CREATE OR REPLACE FUNCTION public.protect_chat_scope_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon')
     AND (
       NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.channel_type IS DISTINCT FROM OLD.channel_type
       OR NEW.is_private IS DISTINCT FROM OLD.is_private
       OR NEW.context_type IS DISTINCT FROM OLD.context_type
       OR NEW.context_id IS DISTINCT FROM OLD.context_id
       OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id
       OR NEW.team_id IS DISTINCT FROM OLD.team_id
     ) THEN
    RAISE EXCEPTION 'Chat channel scope cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_chat_scope ON public.chat_channels;
DROP TRIGGER IF EXISTS protect_chat_scope ON public.chat_channels;
CREATE TRIGGER protect_chat_scope
  BEFORE UPDATE ON public.chat_channels
  FOR EACH ROW EXECUTE FUNCTION public.protect_chat_scope_columns();

CREATE OR REPLACE FUNCTION public.protect_chat_message_scope_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon')
     AND (
       NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.channel_id IS DISTINCT FROM OLD.channel_id
       OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
     ) THEN
    RAISE EXCEPTION 'Chat message ownership and scope cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_chat_message_scope ON public.chat_messages;
DROP TRIGGER IF EXISTS protect_chat_message_scope ON public.chat_messages;
CREATE TRIGGER protect_chat_message_scope
  BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.protect_chat_message_scope_columns();

DROP POLICY IF EXISTS chat_channel_members_select ON public.chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_select ON public.chat_channel_members;
CREATE POLICY chat_channel_members_select ON public.chat_channel_members
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_channel_members_insert ON public.chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_insert ON public.chat_channel_members;
CREATE POLICY chat_channel_members_insert ON public.chat_channel_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND (
          user_id = auth.uid()
          OR public.is_workspace_editor(channel.workspace_id, auth.uid())
        )
    )
  );

DROP POLICY IF EXISTS chat_channel_members_update ON public.chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_update ON public.chat_channel_members;
CREATE POLICY chat_channel_members_update ON public.chat_channel_members
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_editor(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channel_members_delete ON public.chat_channel_members;
DROP POLICY IF EXISTS chat_channel_members_delete ON public.chat_channel_members;
CREATE POLICY chat_channel_members_delete ON public.chat_channel_members
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_editor(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
CREATE POLICY chat_messages_insert ON public.chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.can_access_chat_channel(channel_id, auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id AND channel.workspace_id = workspace_id
    )
  );

DROP POLICY IF EXISTS chat_messages_update ON public.chat_messages;
DROP POLICY IF EXISTS chat_messages_update ON public.chat_messages;
CREATE POLICY chat_messages_update ON public.chat_messages
  FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() AND public.can_access_chat_channel(channel_id, auth.uid()))
  WITH CHECK (sender_id = auth.uid() AND public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
CREATE POLICY chat_messages_delete ON public.chat_messages
  FOR DELETE TO authenticated
  USING (
    sender_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_admin(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_select ON public.chat_message_reactions;
DROP POLICY IF EXISTS chat_message_reactions_select ON public.chat_message_reactions;
CREATE POLICY chat_message_reactions_select ON public.chat_message_reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_messages message
      WHERE message.id = message_id
        AND public.can_access_chat_channel(message.channel_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_insert ON public.chat_message_reactions;
DROP POLICY IF EXISTS chat_message_reactions_insert ON public.chat_message_reactions;
CREATE POLICY chat_message_reactions_insert ON public.chat_message_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_messages message
      WHERE message.id = message_id
        AND public.can_access_chat_channel(message.channel_id, auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Atomic private/context channel creation and message hiding
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_or_create_private_channel(
  p_workspace_id uuid,
  p_target_user_id uuid,
  p_encryption_key text
)
RETURNS public.chat_channels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  private_channel public.chat_channels;
  caller_name text;
  target_name text;
BEGIN
  IF caller_id IS NULL OR p_target_user_id IS NULL OR caller_id = p_target_user_id THEN
    RAISE EXCEPTION 'Invalid private chat participants';
  END IF;

  IF NOT public.is_workspace_member(p_workspace_id, caller_id)
     OR NOT public.is_workspace_member(p_workspace_id, p_target_user_id) THEN
    RAISE EXCEPTION 'Both users must be active workspace members';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_workspace_id::text || ':' || least(caller_id::text, p_target_user_id::text) || ':' || greatest(caller_id::text, p_target_user_id::text),
    0
  ));

  SELECT channel.* INTO private_channel
  FROM public.chat_channels channel
  WHERE channel.workspace_id = p_workspace_id
    AND channel.channel_type = 'private'
    AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
    AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
    AND channel.metadata->'dm_user_ids' ? caller_id::text
    AND channel.metadata->'dm_user_ids' ? p_target_user_id::text
  ORDER BY channel.created_at
  LIMIT 1;

  IF private_channel.id IS NULL THEN
    SELECT COALESCE(NULLIF(full_name, ''), 'User') INTO caller_name FROM public.profiles WHERE id = caller_id;
    SELECT COALESCE(NULLIF(full_name, ''), 'User') INTO target_name FROM public.profiles WHERE id = p_target_user_id;

    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by, context_type, context_id, metadata
    ) VALUES (
      p_workspace_id,
      split_part(caller_name, ' ', 1) || ' & ' || split_part(target_name, ' ', 1),
      'Direct message thread',
      'private',
      true,
      caller_id,
      'private',
      gen_random_uuid(),
      jsonb_build_object(
        'dm_user_ids', jsonb_build_array(caller_id, p_target_user_id),
        'encryption_key', p_encryption_key
      )
    )
    RETURNING * INTO private_channel;
  END IF;

  INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
  VALUES
    (p_workspace_id, private_channel.id, caller_id, 'owner'),
    (p_workspace_id, private_channel.id, p_target_user_id, 'member')
  ON CONFLICT (channel_id, user_id) DO NOTHING;

  RETURN private_channel;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_context_channel(
  p_workspace_id uuid,
  p_context_type text,
  p_context_id uuid,
  p_name text,
  p_description text,
  p_channel_type text,
  p_campaign_id uuid DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_encryption_key text DEFAULT NULL
)
RETURNS public.chat_channels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  context_channel public.chat_channels;
BEGIN
  IF caller_id IS NULL OR p_context_id IS NULL OR p_context_type IS NULL THEN
    RAISE EXCEPTION 'Invalid chat context';
  END IF;

  IF NOT public.can_access_chat_context(p_workspace_id, p_context_type, p_context_id, caller_id) THEN
    RAISE EXCEPTION 'Chat context access denied';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_workspace_id::text || ':' || p_context_type || ':' || p_context_id::text,
    0
  ));

  SELECT channel.* INTO context_channel
  FROM public.chat_channels channel
  WHERE channel.workspace_id = p_workspace_id
    AND channel.context_type = p_context_type
    AND channel.context_id = p_context_id
    AND channel.channel_type <> 'private'
  ORDER BY channel.created_at
  LIMIT 1;

  IF context_channel.id IS NULL THEN
    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by,
      context_type, context_id, campaign_id, team_id, metadata
    ) VALUES (
      p_workspace_id,
      left(COALESCE(NULLIF(p_name, ''), p_context_type || '-' || left(p_context_id::text, 8)), 50),
      p_description,
      CASE WHEN p_channel_type IN ('workspace', 'campaign', 'team') THEN p_channel_type ELSE 'workspace' END,
      false,
      caller_id,
      p_context_type,
      p_context_id,
      p_campaign_id,
      p_team_id,
      CASE WHEN p_encryption_key IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('encryption_key', p_encryption_key) END
    ) RETURNING * INTO context_channel;
  END IF;

  INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
  VALUES (p_workspace_id, context_channel.id, caller_id, 'member')
  ON CONFLICT (channel_id, user_id) DO NOTHING;

  RETURN context_channel;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_context_channel(uuid, text, uuid, text, text, text, uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_context_channel(uuid, text, uuid, text, text, text, uuid, uuid, text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.chat_channels
    WHERE channel_type <> 'private' AND context_type IS NOT NULL AND context_id IS NOT NULL
    GROUP BY workspace_id, context_type, context_id
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS chat_channels_unique_context
      ON public.chat_channels(workspace_id, context_type, context_id)
      WHERE channel_type <> 'private' AND context_type IS NOT NULL AND context_id IS NOT NULL;
  ELSE
    RAISE NOTICE 'Context channel duplicates exist; application RPC will reuse the oldest channel. Review duplicates before adding the unique index.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.hide_chat_message(p_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  target_channel_id uuid;
BEGIN
  SELECT channel_id INTO target_channel_id
  FROM public.chat_messages
  WHERE id = p_message_id;

  IF caller_id IS NULL OR target_channel_id IS NULL
     OR NOT public.can_access_chat_channel(target_channel_id, caller_id) THEN
    RAISE EXCEPTION 'Message access denied';
  END IF;

  UPDATE public.chat_messages
  SET metadata = jsonb_set(
    COALESCE(metadata, '{}'::jsonb),
    '{deleted_for}',
    COALESCE(metadata->'deleted_for', '[]'::jsonb) || to_jsonb(caller_id::text),
    true
  )
  WHERE id = p_message_id
    AND NOT (COALESCE(metadata->'deleted_for', '[]'::jsonb) ? caller_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.hide_chat_message(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hide_chat_message(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.hide_chat_channel_history(p_channel_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
BEGIN
  IF caller_id IS NULL OR NOT public.can_access_chat_channel(p_channel_id, caller_id) THEN
    RAISE EXCEPTION 'Channel access denied';
  END IF;

  UPDATE public.chat_messages
  SET metadata = jsonb_set(
    COALESCE(metadata, '{}'::jsonb),
    '{deleted_for}',
    COALESCE(metadata->'deleted_for', '[]'::jsonb) || to_jsonb(caller_id::text),
    true
  )
  WHERE channel_id = p_channel_id
    AND NOT (COALESCE(metadata->'deleted_for', '[]'::jsonb) ? caller_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.hide_chat_channel_history(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hide_chat_channel_history(uuid) TO authenticated;

-- Repair membership rows for legacy private channels. No message/channel is deleted.
INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
SELECT
  channel.workspace_id,
  channel.id,
  participant.user_id,
  CASE WHEN participant.user_id = channel.created_by THEN 'owner' ELSE 'member' END
FROM public.chat_channels channel
CROSS JOIN LATERAL (
  SELECT participant_id::uuid AS user_id
  FROM jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(channel.metadata->'dm_user_ids') = 'array' THEN channel.metadata->'dm_user_ids'
      ELSE '[]'::jsonb
    END
  ) AS participant_ids(participant_id)
) participant
JOIN public.workspace_members workspace_member
  ON workspace_member.workspace_id = channel.workspace_id
 AND workspace_member.user_id = participant.user_id
 AND workspace_member.status = 'active'
WHERE channel.channel_type = 'private'
  AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
  AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
ON CONFLICT (channel_id, user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Prevent forged error logs and support tickets
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can insert system error logs" ON public.system_error_logs;
DROP POLICY IF EXISTS "Users can insert their own system error logs" ON public.system_error_logs;
CREATE POLICY "Users can insert their own system error logs" ON public.system_error_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (workspace_id IS NULL OR public.is_workspace_member(workspace_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Authenticated users can insert tickets" ON public.support_tickets;
DROP POLICY IF EXISTS "Users can insert their own tickets" ON public.support_tickets;
CREATE POLICY "Users can insert their own tickets" ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND workspace_id IS NOT NULL
    AND public.is_workspace_member(workspace_id, auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.integration_request_log (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  operation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS integration_request_log_lookup
  ON public.integration_request_log(workspace_id, user_id, operation, created_at DESC);

ALTER TABLE public.integration_request_log ENABLE ROW LEVEL SECURITY;
-- Deliberately no client policies: only service-role Edge Functions use this table.

CREATE TABLE IF NOT EXISTS public.user_integration_secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider text NOT NULL,
  api_key text,
  relay_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  relay_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id, user_id, provider)
);

ALTER TABLE public.user_integration_secrets ENABLE ROW LEVEL SECURITY;
-- Deliberately no direct client policies. Credentials are written via the
-- narrow SECURITY DEFINER RPC and read only by the server-side AI proxy.

CREATE OR REPLACE FUNCTION public.set_my_gemini_credentials(
  p_workspace_id uuid,
  p_api_key text,
  p_relay_keys jsonb DEFAULT NULL,
  p_relay_enabled boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  normalized_key text := NULLIF(btrim(COALESCE(p_api_key, '')), '');
  normalized_relay jsonb := CASE
    WHEN p_relay_keys IS NULL THEN NULL
    WHEN jsonb_typeof(p_relay_keys) = 'array' THEN p_relay_keys
    ELSE '[]'::jsonb
  END;
BEGIN
  IF caller_id IS NULL OR NOT public.is_workspace_member(p_workspace_id, caller_id) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;

  IF normalized_key IS NOT NULL AND length(normalized_key) < 10 THEN
    RAISE EXCEPTION 'Invalid Gemini API key';
  END IF;

  INSERT INTO public.user_integration_secrets (
    workspace_id, user_id, provider, api_key, relay_keys, relay_enabled, updated_at
  ) VALUES (
    p_workspace_id, caller_id, 'gemini', normalized_key, COALESCE(normalized_relay, '[]'::jsonb), p_relay_enabled, now()
  )
  ON CONFLICT (workspace_id, user_id, provider) DO UPDATE SET
    api_key = COALESCE(EXCLUDED.api_key, user_integration_secrets.api_key),
    relay_keys = CASE
      WHEN p_relay_keys IS NULL THEN user_integration_secrets.relay_keys
      ELSE EXCLUDED.relay_keys
    END,
    relay_enabled = EXCLUDED.relay_enabled,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_gemini_credentials(uuid, text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_my_gemini_credentials(uuid, text, jsonb, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_my_gemini_credentials(p_workspace_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_workspace_member(p_workspace_id, auth.uid()) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;
  DELETE FROM public.user_integration_secrets
  WHERE workspace_id = p_workspace_id AND user_id = auth.uid() AND provider = 'gemini';
END;
$$;

REVOKE ALL ON FUNCTION public.clear_my_gemini_credentials(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_my_gemini_credentials(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_gemini_status(p_workspace_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  secret_record record;
BEGIN
  IF caller_id IS NULL OR NOT public.is_workspace_member(p_workspace_id, caller_id) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;

  SELECT api_key, relay_keys, relay_enabled INTO secret_record
  FROM public.user_integration_secrets
  WHERE workspace_id = p_workspace_id AND user_id = caller_id AND provider = 'gemini';

  RETURN json_build_object(
    'configured', COALESCE(length(secret_record.api_key) >= 10, false),
    'relay_enabled', COALESCE(secret_record.relay_enabled, false),
    'relay_key_count', COALESCE(jsonb_array_length(secret_record.relay_keys), 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_gemini_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_gemini_status(uuid) TO authenticated;

-- One-time migration from legacy browser-readable preferences.
INSERT INTO public.user_integration_secrets (
  workspace_id, user_id, provider, api_key, relay_keys, relay_enabled
)
SELECT
  workspace_id,
  user_id,
  'gemini',
  NULLIF(preferences->>'gemini_api_key', ''),
  CASE
    WHEN jsonb_typeof(preferences->'gemini_relay_keys') = 'array' THEN preferences->'gemini_relay_keys'
    ELSE '[]'::jsonb
  END,
  COALESCE((preferences->>'gemini_relay_enabled')::boolean, false)
FROM public.user_preferences
WHERE NULLIF(preferences->>'gemini_api_key', '') IS NOT NULL
   OR jsonb_typeof(preferences->'gemini_relay_keys') = 'array'
ON CONFLICT (workspace_id, user_id, provider) DO UPDATE SET
  api_key = COALESCE(EXCLUDED.api_key, user_integration_secrets.api_key),
  relay_keys = CASE
    WHEN jsonb_array_length(EXCLUDED.relay_keys) > 0 THEN EXCLUDED.relay_keys
    ELSE user_integration_secrets.relay_keys
  END,
  relay_enabled = EXCLUDED.relay_enabled,
  updated_at = now();

UPDATE public.user_preferences
SET preferences = preferences - 'gemini_api_key' - 'gemini_relay_keys', updated_at = now()
WHERE preferences ? 'gemini_api_key' OR preferences ? 'gemini_relay_keys';

-- ---------------------------------------------------------------------------
-- 5. Supabase file buckets: private data must require an authenticated policy
-- ---------------------------------------------------------------------------

UPDATE storage.buckets
SET public = false
WHERE id IN ('chat-attachments', 'report-exports');

-- `media-assets` is retained as a legacy public bucket because it currently
-- also stores public workspace SEO/branding URLs. New private collaboration
-- uploads should use chat-attachments (private) or a future dedicated private
-- media bucket; flipping this legacy bucket in-place would break stored URLs.

DROP POLICY IF EXISTS "chat_attachments_select" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_select" ON storage.objects;
CREATE POLICY "chat_attachments_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND public.is_workspace_member(
      CASE
        WHEN (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (string_to_array(name, '/'))[1]::uuid
        ELSE NULL
      END,
      auth.uid()
    )
    AND (
      -- New format: workspace/channel/uploader/file.
      (
        array_length(string_to_array(name, '/'), 1) >= 4
        AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
      )
      -- Legacy two-segment paths remain readable to workspace members so old
      -- messages do not break. All new uploads use the scoped format above.
      OR array_length(string_to_array(name, '/'), 1) = 2
    )
  );

DROP POLICY IF EXISTS "chat_attachments_insert" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_insert" ON storage.objects;
CREATE POLICY "chat_attachments_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'chat-attachments'
    AND array_length(string_to_array(name, '/'), 1) >= 4
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (string_to_array(name, '/'))[3] = auth.uid()::text
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
    AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "chat_attachments_delete" ON storage.objects;
DROP POLICY IF EXISTS "chat_attachments_delete" ON storage.objects;
CREATE POLICY "chat_attachments_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND (
      (
        array_length(string_to_array(name, '/'), 1) >= 4
        AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND (string_to_array(name, '/'))[3] = auth.uid()::text
        AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
      )
      OR (
        array_length(string_to_array(name, '/'), 1) = 2
        AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.is_workspace_admin((string_to_array(name, '/'))[1]::uuid, auth.uid())
      )
    )
  );

NOTIFY pgrst, 'reload schema';







-- BEGIN MIGRATION 045_add_thumbnail_url_to_media_assets.sql
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;

COMMENT ON COLUMN public.media_assets.thumbnail_url IS 'URL of the server-generated 320px WebP thumbnail. NULL for non-image files. Original full file is stored in file_url.';
-- END MIGRATION 045_add_thumbnail_url_to_media_assets.sql









-- BEGIN MIGRATION 050_comprehensive_remediation.sql
-- MediaFlow Pro comprehensive remediation (additive / re-runnable)
-- Fixes private-chat isolation, missing chat RPCs, workspace bootstrap drift,
-- log/ticket spoofing, context-channel races, and public Supabase buckets.

-- ---------------------------------------------------------------------------
-- 1. Workspace/bootstrap functions missing from some installer bundles
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_global_license_status()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  valid_plan text;
BEGIN
  SELECT license_plan INTO valid_plan
  FROM public.workspaces
  WHERE license_status = 'valid'
  ORDER BY created_at
  LIMIT 1;

  RETURN CASE
    WHEN valid_plan IS NULL THEN json_build_object('valid', false)
    ELSE json_build_object('valid', true, 'plan', valid_plan)
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.get_global_license_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_global_license_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_my_workspace()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_workspace_id uuid;
  v_workspace_name text;
  v_workspace_slug text;
  v_result json;
  v_profile record;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, email, full_name INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  -- Reuse an invited workspace instead of silently creating an empty personal
  -- workspace. Prefer owner/admin roles and then the oldest membership.
  SELECT workspace_id INTO v_workspace_id
  FROM public.workspace_members
  WHERE user_id = v_user_id AND status = 'active'
  ORDER BY
    CASE role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 WHEN 'editor' THEN 3 ELSE 4 END,
    created_at ASC
  LIMIT 1;

  IF v_workspace_id IS NULL THEN
    IF v_profile.id IS NULL THEN
      RAISE EXCEPTION 'Profile not found';
    END IF;

    v_workspace_name := COALESCE(NULLIF(v_profile.full_name, ''), split_part(v_profile.email, '@', 1), 'User') || '''s Workspace';
    v_workspace_slug := lower(regexp_replace(COALESCE(NULLIF(v_profile.full_name, ''), split_part(v_profile.email, '@', 1), 'workspace'), '[^a-zA-Z0-9]', '-', 'g'))
      || '-' || extract(epoch from clock_timestamp())::bigint;

    INSERT INTO public.workspaces (name, slug, owner_id)
    VALUES (v_workspace_name, v_workspace_slug, v_user_id)
    RETURNING id INTO v_workspace_id;

    INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
    VALUES (v_workspace_id, v_user_id, 'owner', 'active', 'self_registered')
    ON CONFLICT (workspace_id, user_id) DO UPDATE
      SET role = 'owner', status = 'active';
  END IF;

  SELECT row_to_json(result_row) INTO v_result
  FROM (
    SELECT workspace.*, member.role AS member_role
    FROM public.workspaces workspace
    JOIN public.workspace_members member
      ON member.workspace_id = workspace.id
     AND member.user_id = v_user_id
     AND member.status = 'active'
    WHERE workspace.id = v_workspace_id
  ) result_row;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_my_workspace() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_my_workspace() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET
    email = NEW.email,
    full_name = COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), full_name, split_part(NEW.email, '@', 1)),
    avatar_url = COALESCE(NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''), avatar_url),
    updated_at = now()
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_update();

-- ---------------------------------------------------------------------------
-- 2. Chat authorization helpers and strict private-channel RLS
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_access_chat_channel(channel_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  channel_record public.chat_channels%ROWTYPE;
BEGIN
  IF user_uuid IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO channel_record
  FROM public.chat_channels
  WHERE id = channel_uuid;

  IF channel_record.id IS NULL THEN
    RETURN false;
  END IF;

  -- Private means participants only. Workspace roles never bypass this branch.
  IF channel_record.channel_type = 'private' OR channel_record.is_private THEN
    RETURN EXISTS (
      SELECT 1 FROM public.chat_channel_members member
      WHERE member.channel_id = channel_uuid AND member.user_id = user_uuid
    );
  END IF;

  IF public.is_workspace_editor(channel_record.workspace_id, user_uuid) THEN
    RETURN true;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chat_channel_members member
    WHERE member.channel_id = channel_uuid AND member.user_id = user_uuid
  ) THEN
    RETURN true;
  END IF;

  IF channel_record.channel_type = 'workspace' THEN
    RETURN public.is_workspace_member(channel_record.workspace_id, user_uuid);
  END IF;

  IF channel_record.channel_type = 'campaign' AND channel_record.campaign_id IS NOT NULL THEN
    RETURN public.can_access_campaign(channel_record.campaign_id, user_uuid);
  END IF;

  IF channel_record.channel_type = 'team' AND channel_record.team_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.team_members team_member
      WHERE team_member.team_id = channel_record.team_id AND team_member.user_id = user_uuid
    );
  END IF;

  IF channel_record.context_type IS NOT NULL AND channel_record.context_id IS NOT NULL THEN
    RETURN public.can_access_chat_context(
      channel_record.workspace_id,
      channel_record.context_type,
      channel_record.context_id,
      user_uuid
    );
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_chat_channel(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_chat_channel(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS chat_channels_select ON public.chat_channels;
CREATE POLICY chat_channels_select ON public.chat_channels
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(id, auth.uid()));

DROP POLICY IF EXISTS chat_channels_insert ON public.chat_channels;
CREATE POLICY chat_channels_insert ON public.chat_channels
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND channel_type <> 'private'
    AND is_private = false
    AND public.is_workspace_member(workspace_id, auth.uid())
    AND (
      context_type IS NULL
      OR public.can_access_chat_context(workspace_id, context_type, context_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channels_update ON public.chat_channels;
CREATE POLICY chat_channels_update ON public.chat_channels
  FOR UPDATE TO authenticated
  USING (
    public.can_access_chat_channel(id, auth.uid())
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  )
  WITH CHECK (
    workspace_id IS NOT NULL
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  );

DROP POLICY IF EXISTS chat_channels_delete ON public.chat_channels;
CREATE POLICY chat_channels_delete ON public.chat_channels
  FOR DELETE TO authenticated
  USING (
    public.can_access_chat_channel(id, auth.uid())
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  );

CREATE OR REPLACE FUNCTION public.protect_chat_scope_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon')
     AND (
       NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.channel_type IS DISTINCT FROM OLD.channel_type
       OR NEW.is_private IS DISTINCT FROM OLD.is_private
       OR NEW.context_type IS DISTINCT FROM OLD.context_type
       OR NEW.context_id IS DISTINCT FROM OLD.context_id
       OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id
       OR NEW.team_id IS DISTINCT FROM OLD.team_id
     ) THEN
    RAISE EXCEPTION 'Chat channel scope cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_chat_scope ON public.chat_channels;
CREATE TRIGGER protect_chat_scope
  BEFORE UPDATE ON public.chat_channels
  FOR EACH ROW EXECUTE FUNCTION public.protect_chat_scope_columns();

CREATE OR REPLACE FUNCTION public.protect_chat_message_scope_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon')
     AND (
       NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.channel_id IS DISTINCT FROM OLD.channel_id
       OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
     ) THEN
    RAISE EXCEPTION 'Chat message ownership and scope cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_chat_message_scope ON public.chat_messages;
CREATE TRIGGER protect_chat_message_scope
  BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.protect_chat_message_scope_columns();

DROP POLICY IF EXISTS chat_channel_members_select ON public.chat_channel_members;
CREATE POLICY chat_channel_members_select ON public.chat_channel_members
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_channel_members_insert ON public.chat_channel_members;
CREATE POLICY chat_channel_members_insert ON public.chat_channel_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND (
          user_id = auth.uid()
          OR public.is_workspace_editor(channel.workspace_id, auth.uid())
        )
    )
  );

DROP POLICY IF EXISTS chat_channel_members_update ON public.chat_channel_members;
CREATE POLICY chat_channel_members_update ON public.chat_channel_members
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_editor(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channel_members_delete ON public.chat_channel_members;
CREATE POLICY chat_channel_members_delete ON public.chat_channel_members
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_editor(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
CREATE POLICY chat_messages_insert ON public.chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.can_access_chat_channel(channel_id, auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id AND channel.workspace_id = workspace_id
    )
  );

DROP POLICY IF EXISTS chat_messages_update ON public.chat_messages;
CREATE POLICY chat_messages_update ON public.chat_messages
  FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() AND public.can_access_chat_channel(channel_id, auth.uid()))
  WITH CHECK (sender_id = auth.uid() AND public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
CREATE POLICY chat_messages_delete ON public.chat_messages
  FOR DELETE TO authenticated
  USING (
    sender_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_admin(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_select ON public.chat_message_reactions;
CREATE POLICY chat_message_reactions_select ON public.chat_message_reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_messages message
      WHERE message.id = message_id
        AND public.can_access_chat_channel(message.channel_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_insert ON public.chat_message_reactions;
CREATE POLICY chat_message_reactions_insert ON public.chat_message_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_messages message
      WHERE message.id = message_id
        AND public.can_access_chat_channel(message.channel_id, auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Atomic private/context channel creation and message hiding
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_or_create_private_channel(
  p_workspace_id uuid,
  p_target_user_id uuid,
  p_encryption_key text
)
RETURNS public.chat_channels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  private_channel public.chat_channels;
  caller_name text;
  target_name text;
BEGIN
  IF caller_id IS NULL OR p_target_user_id IS NULL OR caller_id = p_target_user_id THEN
    RAISE EXCEPTION 'Invalid private chat participants';
  END IF;

  IF NOT public.is_workspace_member(p_workspace_id, caller_id)
     OR NOT public.is_workspace_member(p_workspace_id, p_target_user_id) THEN
    RAISE EXCEPTION 'Both users must be active workspace members';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_workspace_id::text || ':' || least(caller_id::text, p_target_user_id::text) || ':' || greatest(caller_id::text, p_target_user_id::text),
    0
  ));

  SELECT channel.* INTO private_channel
  FROM public.chat_channels channel
  WHERE channel.workspace_id = p_workspace_id
    AND channel.channel_type = 'private'
    AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
    AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
    AND channel.metadata->'dm_user_ids' ? caller_id::text
    AND channel.metadata->'dm_user_ids' ? p_target_user_id::text
  ORDER BY channel.created_at
  LIMIT 1;

  IF private_channel.id IS NULL THEN
    SELECT COALESCE(NULLIF(full_name, ''), 'User') INTO caller_name FROM public.profiles WHERE id = caller_id;
    SELECT COALESCE(NULLIF(full_name, ''), 'User') INTO target_name FROM public.profiles WHERE id = p_target_user_id;

    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by, context_type, context_id, metadata
    ) VALUES (
      p_workspace_id,
      split_part(caller_name, ' ', 1) || ' & ' || split_part(target_name, ' ', 1),
      'Direct message thread',
      'private',
      true,
      caller_id,
      'private',
      gen_random_uuid(),
      jsonb_build_object(
        'dm_user_ids', jsonb_build_array(caller_id, p_target_user_id),
        'encryption_key', p_encryption_key
      )
    )
    RETURNING * INTO private_channel;
  END IF;

  INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
  VALUES
    (p_workspace_id, private_channel.id, caller_id, 'owner'),
    (p_workspace_id, private_channel.id, p_target_user_id, 'member')
  ON CONFLICT (channel_id, user_id) DO NOTHING;

  RETURN private_channel;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_context_channel(
  p_workspace_id uuid,
  p_context_type text,
  p_context_id uuid,
  p_name text,
  p_description text,
  p_channel_type text,
  p_campaign_id uuid DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_encryption_key text DEFAULT NULL
)
RETURNS public.chat_channels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  context_channel public.chat_channels;
BEGIN
  IF caller_id IS NULL OR p_context_id IS NULL OR p_context_type IS NULL THEN
    RAISE EXCEPTION 'Invalid chat context';
  END IF;

  IF NOT public.can_access_chat_context(p_workspace_id, p_context_type, p_context_id, caller_id) THEN
    RAISE EXCEPTION 'Chat context access denied';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_workspace_id::text || ':' || p_context_type || ':' || p_context_id::text,
    0
  ));

  SELECT channel.* INTO context_channel
  FROM public.chat_channels channel
  WHERE channel.workspace_id = p_workspace_id
    AND channel.context_type = p_context_type
    AND channel.context_id = p_context_id
    AND channel.channel_type <> 'private'
  ORDER BY channel.created_at
  LIMIT 1;

  IF context_channel.id IS NULL THEN
    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by,
      context_type, context_id, campaign_id, team_id, metadata
    ) VALUES (
      p_workspace_id,
      left(COALESCE(NULLIF(p_name, ''), p_context_type || '-' || left(p_context_id::text, 8)), 50),
      p_description,
      CASE WHEN p_channel_type IN ('workspace', 'campaign', 'team') THEN p_channel_type ELSE 'workspace' END,
      false,
      caller_id,
      p_context_type,
      p_context_id,
      p_campaign_id,
      p_team_id,
      CASE WHEN p_encryption_key IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('encryption_key', p_encryption_key) END
    ) RETURNING * INTO context_channel;
  END IF;

  INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
  VALUES (p_workspace_id, context_channel.id, caller_id, 'member')
  ON CONFLICT (channel_id, user_id) DO NOTHING;

  RETURN context_channel;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_context_channel(uuid, text, uuid, text, text, text, uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_context_channel(uuid, text, uuid, text, text, text, uuid, uuid, text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.chat_channels
    WHERE channel_type <> 'private' AND context_type IS NOT NULL AND context_id IS NOT NULL
    GROUP BY workspace_id, context_type, context_id
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS chat_channels_unique_context
      ON public.chat_channels(workspace_id, context_type, context_id)
      WHERE channel_type <> 'private' AND context_type IS NOT NULL AND context_id IS NOT NULL;
  ELSE
    RAISE NOTICE 'Context channel duplicates exist; application RPC will reuse the oldest channel. Review duplicates before adding the unique index.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.hide_chat_message(p_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  target_channel_id uuid;
BEGIN
  SELECT channel_id INTO target_channel_id
  FROM public.chat_messages
  WHERE id = p_message_id;

  IF caller_id IS NULL OR target_channel_id IS NULL
     OR NOT public.can_access_chat_channel(target_channel_id, caller_id) THEN
    RAISE EXCEPTION 'Message access denied';
  END IF;

  UPDATE public.chat_messages
  SET metadata = jsonb_set(
    COALESCE(metadata, '{}'::jsonb),
    '{deleted_for}',
    COALESCE(metadata->'deleted_for', '[]'::jsonb) || to_jsonb(caller_id::text),
    true
  )
  WHERE id = p_message_id
    AND NOT (COALESCE(metadata->'deleted_for', '[]'::jsonb) ? caller_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.hide_chat_message(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hide_chat_message(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.hide_chat_channel_history(p_channel_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
BEGIN
  IF caller_id IS NULL OR NOT public.can_access_chat_channel(p_channel_id, caller_id) THEN
    RAISE EXCEPTION 'Channel access denied';
  END IF;

  UPDATE public.chat_messages
  SET metadata = jsonb_set(
    COALESCE(metadata, '{}'::jsonb),
    '{deleted_for}',
    COALESCE(metadata->'deleted_for', '[]'::jsonb) || to_jsonb(caller_id::text),
    true
  )
  WHERE channel_id = p_channel_id
    AND NOT (COALESCE(metadata->'deleted_for', '[]'::jsonb) ? caller_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.hide_chat_channel_history(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hide_chat_channel_history(uuid) TO authenticated;

-- Repair membership rows for legacy private channels. No message/channel is deleted.
INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
SELECT
  channel.workspace_id,
  channel.id,
  participant.user_id,
  CASE WHEN participant.user_id = channel.created_by THEN 'owner' ELSE 'member' END
FROM public.chat_channels channel
CROSS JOIN LATERAL (
  SELECT participant_id::uuid AS user_id
  FROM jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(channel.metadata->'dm_user_ids') = 'array' THEN channel.metadata->'dm_user_ids'
      ELSE '[]'::jsonb
    END
  ) AS participant_ids(participant_id)
) participant
JOIN public.workspace_members workspace_member
  ON workspace_member.workspace_id = channel.workspace_id
 AND workspace_member.user_id = participant.user_id
 AND workspace_member.status = 'active'
WHERE channel.channel_type = 'private'
  AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
  AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
ON CONFLICT (channel_id, user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Prevent forged error logs and support tickets
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can insert system error logs" ON public.system_error_logs;
CREATE POLICY "Users can insert their own system error logs" ON public.system_error_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (workspace_id IS NULL OR public.is_workspace_member(workspace_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Authenticated users can insert tickets" ON public.support_tickets;
CREATE POLICY "Users can insert their own tickets" ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND workspace_id IS NOT NULL
    AND public.is_workspace_member(workspace_id, auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.integration_request_log (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  operation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS integration_request_log_lookup
  ON public.integration_request_log(workspace_id, user_id, operation, created_at DESC);

ALTER TABLE public.integration_request_log ENABLE ROW LEVEL SECURITY;
-- Deliberately no client policies: only service-role Edge Functions use this table.

CREATE TABLE IF NOT EXISTS public.user_integration_secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider text NOT NULL,
  api_key text,
  relay_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  relay_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id, user_id, provider)
);

ALTER TABLE public.user_integration_secrets ENABLE ROW LEVEL SECURITY;
-- Deliberately no direct client policies. Credentials are written via the
-- narrow SECURITY DEFINER RPC and read only by the server-side AI proxy.

CREATE OR REPLACE FUNCTION public.set_my_gemini_credentials(
  p_workspace_id uuid,
  p_api_key text,
  p_relay_keys jsonb DEFAULT NULL,
  p_relay_enabled boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  normalized_key text := NULLIF(btrim(COALESCE(p_api_key, '')), '');
  normalized_relay jsonb := CASE
    WHEN p_relay_keys IS NULL THEN NULL
    WHEN jsonb_typeof(p_relay_keys) = 'array' THEN p_relay_keys
    ELSE '[]'::jsonb
  END;
BEGIN
  IF caller_id IS NULL OR NOT public.is_workspace_member(p_workspace_id, caller_id) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;

  IF normalized_key IS NOT NULL AND length(normalized_key) < 10 THEN
    RAISE EXCEPTION 'Invalid Gemini API key';
  END IF;

  INSERT INTO public.user_integration_secrets (
    workspace_id, user_id, provider, api_key, relay_keys, relay_enabled, updated_at
  ) VALUES (
    p_workspace_id, caller_id, 'gemini', normalized_key, COALESCE(normalized_relay, '[]'::jsonb), p_relay_enabled, now()
  )
  ON CONFLICT (workspace_id, user_id, provider) DO UPDATE SET
    api_key = COALESCE(EXCLUDED.api_key, user_integration_secrets.api_key),
    relay_keys = CASE
      WHEN p_relay_keys IS NULL THEN user_integration_secrets.relay_keys
      ELSE EXCLUDED.relay_keys
    END,
    relay_enabled = EXCLUDED.relay_enabled,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_gemini_credentials(uuid, text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_my_gemini_credentials(uuid, text, jsonb, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_my_gemini_credentials(p_workspace_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_workspace_member(p_workspace_id, auth.uid()) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;
  DELETE FROM public.user_integration_secrets
  WHERE workspace_id = p_workspace_id AND user_id = auth.uid() AND provider = 'gemini';
END;
$$;

REVOKE ALL ON FUNCTION public.clear_my_gemini_credentials(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_my_gemini_credentials(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_gemini_status(p_workspace_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  secret_record record;
BEGIN
  IF caller_id IS NULL OR NOT public.is_workspace_member(p_workspace_id, caller_id) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;

  SELECT api_key, relay_keys, relay_enabled INTO secret_record
  FROM public.user_integration_secrets
  WHERE workspace_id = p_workspace_id AND user_id = caller_id AND provider = 'gemini';

  RETURN json_build_object(
    'configured', COALESCE(length(secret_record.api_key) >= 10, false),
    'relay_enabled', COALESCE(secret_record.relay_enabled, false),
    'relay_key_count', COALESCE(jsonb_array_length(secret_record.relay_keys), 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_gemini_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_gemini_status(uuid) TO authenticated;

-- One-time migration from legacy browser-readable preferences.
INSERT INTO public.user_integration_secrets (
  workspace_id, user_id, provider, api_key, relay_keys, relay_enabled
)
SELECT
  workspace_id,
  user_id,
  'gemini',
  NULLIF(preferences->>'gemini_api_key', ''),
  CASE
    WHEN jsonb_typeof(preferences->'gemini_relay_keys') = 'array' THEN preferences->'gemini_relay_keys'
    ELSE '[]'::jsonb
  END,
  COALESCE((preferences->>'gemini_relay_enabled')::boolean, false)
FROM public.user_preferences
WHERE NULLIF(preferences->>'gemini_api_key', '') IS NOT NULL
   OR jsonb_typeof(preferences->'gemini_relay_keys') = 'array'
ON CONFLICT (workspace_id, user_id, provider) DO UPDATE SET
  api_key = COALESCE(EXCLUDED.api_key, user_integration_secrets.api_key),
  relay_keys = CASE
    WHEN jsonb_array_length(EXCLUDED.relay_keys) > 0 THEN EXCLUDED.relay_keys
    ELSE user_integration_secrets.relay_keys
  END,
  relay_enabled = EXCLUDED.relay_enabled,
  updated_at = now();

UPDATE public.user_preferences
SET preferences = preferences - 'gemini_api_key' - 'gemini_relay_keys', updated_at = now()
WHERE preferences ? 'gemini_api_key' OR preferences ? 'gemini_relay_keys';

-- ---------------------------------------------------------------------------
-- 5. Supabase file buckets: private data must require an authenticated policy
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('media-assets', 'media-assets', true),
  ('private-media', 'private-media', false),
  ('chat-attachments', 'chat-attachments', false),
  ('report-exports', 'report-exports', false),
  ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

UPDATE storage.buckets
SET public = false
WHERE id IN ('chat-attachments', 'report-exports');

DROP POLICY IF EXISTS "media_assets_delete" ON storage.objects;
CREATE POLICY "media_assets_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('media-assets', 'private-media')
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "private_media_select" ON storage.objects;
CREATE POLICY "private_media_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'private-media'
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "private_media_insert" ON storage.objects;
CREATE POLICY "private_media_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'private-media'
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
  );

-- `media-assets` is retained as a legacy public bucket because it currently
-- also stores public workspace SEO/branding URLs. New private collaboration
-- uploads should use chat-attachments (private) or a future dedicated private
-- media bucket; flipping this legacy bucket in-place would break stored URLs.

DROP POLICY IF EXISTS "chat_attachments_select" ON storage.objects;
CREATE POLICY "chat_attachments_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND public.is_workspace_member(
      CASE
        WHEN (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (string_to_array(name, '/'))[1]::uuid
        ELSE NULL
      END,
      auth.uid()
    )
    AND (
      -- New format: workspace/channel/uploader/file.
      (
        array_length(string_to_array(name, '/'), 1) >= 4
        AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
      )
      -- Legacy two-segment paths remain readable to workspace members so old
      -- messages do not break. All new uploads use the scoped format above.
      OR array_length(string_to_array(name, '/'), 1) = 2
    )
  );

DROP POLICY IF EXISTS "chat_attachments_insert" ON storage.objects;
CREATE POLICY "chat_attachments_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'chat-attachments'
    AND array_length(string_to_array(name, '/'), 1) >= 4
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (string_to_array(name, '/'))[3] = auth.uid()::text
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
    AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "chat_attachments_delete" ON storage.objects;
CREATE POLICY "chat_attachments_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND (
      (
        array_length(string_to_array(name, '/'), 1) >= 4
        AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND (string_to_array(name, '/'))[3] = auth.uid()::text
        AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
      )
      OR (
        array_length(string_to_array(name, '/'), 1) = 2
        AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.is_workspace_admin((string_to_array(name, '/'))[1]::uuid, auth.uid())
      )
    )
  );

NOTIFY pgrst, 'reload schema';
-- END MIGRATION 050_comprehensive_remediation.sql

-- BEGIN MIGRATION 052_professional_campaign_permalinks.sql
-- Migration 052: Professional campaign permalinks
-- Adds stable slugs for campaigns while preserving legacy ID-based links.

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS slug TEXT;

CREATE OR REPLACE FUNCTION public.slugify_text(input_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  result text;
BEGIN
  result := lower(coalesce(input_text, ''));
  result := regexp_replace(result, '[^a-z0-9]+', '-', 'g');
  result := regexp_replace(result, '^-+|-+$', '', 'g');
  result := regexp_replace(result, '-{2,}', '-', 'g');
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_campaign_slug(p_name text, p_campaign_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_base text := public.slugify_text(coalesce(nullif(p_name, ''), 'campaign'));
  v_candidate text;
  v_suffix text := CASE WHEN p_campaign_id IS NULL THEN '' ELSE substr(replace(p_campaign_id::text, '-', ''), 1, 8) END;
  v_counter integer := 0;
BEGIN
  IF v_base = '' THEN
    v_base := 'campaign';
  END IF;

  v_candidate := v_base;
  LOOP
    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.campaigns c
      WHERE c.slug = v_candidate
        AND (p_campaign_id IS NULL OR c.id <> p_campaign_id)
    );

    IF v_suffix <> '' THEN
      v_candidate := v_base || '-' || v_suffix;
      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM public.campaigns c
        WHERE c.slug = v_candidate
          AND (p_campaign_id IS NULL OR c.id <> p_campaign_id)
      );
    END IF;

    v_counter := v_counter + 1;
    v_candidate := v_base || '-' || v_counter::text;
  END LOOP;

  RETURN v_candidate;
END;
$$;

UPDATE public.campaigns
SET slug = public.generate_campaign_slug(name, id)
WHERE slug IS NULL OR slug = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_campaigns_slug ON public.campaigns(slug);

CREATE OR REPLACE FUNCTION public.ensure_campaign_slug()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := public.generate_campaign_slug(NEW.name, NEW.id);
  ELSE
    NEW.slug := public.slugify_text(NEW.slug);
    IF NEW.slug = '' THEN
      NEW.slug := public.generate_campaign_slug(NEW.name, NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_campaign_slug ON public.campaigns;
CREATE TRIGGER trg_ensure_campaign_slug
BEFORE INSERT OR UPDATE OF name, slug ON public.campaigns
FOR EACH ROW
EXECUTE FUNCTION public.ensure_campaign_slug();

CREATE OR REPLACE FUNCTION public.get_campaign_access_context_by_permalink(p_campaign_permalink text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_campaign record;
  v_workspace record;
  v_workspace_role text;
  v_campaign_role text;
  v_accessible boolean;
BEGIN
  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE id::text = p_campaign_permalink
     OR slug = p_campaign_permalink
  LIMIT 1;

  IF v_campaign IS NULL THEN
    RETURN json_build_object('accessible', false);
  END IF;

  v_accessible := public.can_access_campaign(v_campaign.id, v_user_id);

  IF NOT v_accessible THEN
    RETURN json_build_object('accessible', false);
  END IF;

  SELECT id, name INTO v_workspace
  FROM public.workspaces
  WHERE id = v_campaign.workspace_id;

  IF v_user_id IS NOT NULL THEN
    SELECT role INTO v_workspace_role
    FROM public.workspace_members
    WHERE workspace_id = v_campaign.workspace_id
      AND user_id = v_user_id
      AND status = 'active';

    SELECT role INTO v_campaign_role
    FROM public.campaign_members
    WHERE campaign_id = v_campaign.id
      AND user_id = v_user_id;
  END IF;

  RETURN json_build_object(
    'accessible', true,
    'campaign', row_to_json(v_campaign),
    'workspace', row_to_json(v_workspace),
    'workspace_role', COALESCE(v_workspace_role, 'none'),
    'campaign_role', COALESCE(v_campaign_role, 'none'),
    'can_manage', CASE WHEN v_user_id IS NULL THEN false ELSE public.can_manage_campaign(v_campaign.id, v_user_id) END,
    'can_create_task', CASE WHEN v_user_id IS NULL THEN false ELSE public.can_create_task_in_campaign(v_campaign.id, v_user_id) END,
    'is_readonly', CASE WHEN v_user_id IS NULL THEN true ELSE NOT public.can_create_task_in_campaign(v_campaign.id, v_user_id) AND NOT public.can_manage_campaign(v_campaign.id, v_user_id) END
  );
END;
$$;
-- END MIGRATION 052_professional_campaign_permalinks.sql

-- BEGIN MIGRATION 052_workspace_feature_flags.sql
-- =========================================================================================
-- MIGRATION: 052_workspace_feature_flags.sql
-- PURPOSE: Add feature_flags column to workspaces for phased module rollout
-- =========================================================================================

ALTER TABLE workspaces 
  ADD COLUMN IF NOT EXISTS feature_flags JSONB DEFAULT '{}'::jsonb;
-- END MIGRATION 052_workspace_feature_flags.sql

-- BEGIN MIGRATION 053_delete_account_and_workspace_rpcs.sql
-- =========================================================================================
-- MIGRATION: 053_delete_account_and_workspace_rpcs.sql
-- PURPOSE: Restore delete_workspace_data & delete_current_account_data with search_path
-- =========================================================================================

CREATE OR REPLACE FUNCTION public.delete_workspace_data(target_workspace_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = target_workspace_id
      AND user_id = auth.uid()
      AND role = 'owner'
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Access denied: Only workspace owners can delete a workspace.';
  END IF;

  BEGIN
    DELETE FROM storage.objects
    WHERE bucket_id IN ('media-assets', 'private-media', 'chat-attachments', 'report-exports')
      AND (
        name LIKE target_workspace_id::text || '/%'
        OR name LIKE 'workspaces/' || target_workspace_id::text || '/%'
      );
  EXCEPTION WHEN OTHERS THEN
    -- Storage API cleanup is handled client-side where direct SQL deletion is restricted.
    NULL;
  END;

  DELETE FROM public.workspaces WHERE id = target_workspace_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_workspace_data(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_workspace_data(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_current_account_data(target_user_uuid UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  owned_workspace_count integer;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> target_user_uuid THEN
    RAISE EXCEPTION 'Access denied: you can only delete your own account.';
  END IF;

  SELECT COUNT(*) INTO owned_workspace_count
  FROM public.workspaces
  WHERE owner_id = target_user_uuid;

  IF owned_workspace_count > 0 THEN
    RAISE EXCEPTION 'Transfer ownership or delete owned workspaces before deleting your account.';
  END IF;

  DELETE FROM public.profiles WHERE id = target_user_uuid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_current_account_data(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_current_account_data(UUID) TO authenticated;
-- END MIGRATION 053_delete_account_and_workspace_rpcs.sql

-- BEGIN MIGRATION 054_security_hardening.sql
-- =========================================================================================
-- MIGRATION: 054_security_hardening.sql
-- PURPOSE: Restrict app_connection_settings SELECT to active workspace owners/admins only
-- =========================================================================================

ALTER TABLE public.app_connection_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Workspace members can read app settings" ON public.app_connection_settings;
DROP POLICY IF EXISTS "Workspace owners and admins can manage app settings" ON public.app_connection_settings;
DROP POLICY IF EXISTS "Admins can manage connection settings" ON public.app_connection_settings;

CREATE POLICY "Workspace owners and admins can manage app settings"
  ON public.app_connection_settings
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_members
      WHERE workspace_id = app_connection_settings.workspace_id
        AND user_id = auth.uid()
        AND role IN ('owner', 'admin')
        AND status = 'active'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workspace_members
      WHERE workspace_id = app_connection_settings.workspace_id
        AND user_id = auth.uid()
        AND role IN ('owner', 'admin')
        AND status = 'active'
    )
  );
-- END MIGRATION 054_security_hardening.sql


-- BEGIN MIGRATION 057_social_media_monitoring.sql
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
-- END MIGRATION 057_social_media_monitoring.sql

-- BEGIN MIGRATION 058_chat_notifications_and_profiles_rls.sql
-- =========================================================================================
-- MIGRATION: 058_chat_notifications_and_profiles_rls.sql
-- PURPOSE:
--   1. Fix teammate profile visibility for all active workspace/chat members regardless of role
--      (prevents non-admin/editor members from seeing "Unknown User" in chat threads).
--   2. Provide SECURITY DEFINER list_workspace_directory RPC for DM & mention pickers.
--   3. Provide SECURITY DEFINER create_chat_notifications RPC for DM, reply, and mention alerts.
-- =========================================================================================

-- 1. Profile visibility helper (bypasses workspace_members RLS cleanly via SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.can_view_profile(target_user_id uuid, viewer_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    target_user_id = viewer_id
    OR EXISTS (
      SELECT 1
      FROM public.workspace_members wm_target
      JOIN public.workspace_members wm_viewer
        ON wm_viewer.workspace_id = wm_target.workspace_id
      WHERE wm_target.user_id = target_user_id
        AND wm_viewer.user_id = viewer_id
        AND wm_target.status = 'active'
        AND wm_viewer.status = 'active'
    )
    OR EXISTS (
      SELECT 1
      FROM public.chat_channel_members ccm_target
      JOIN public.chat_channel_members ccm_viewer
        ON ccm_viewer.channel_id = ccm_target.channel_id
      WHERE ccm_target.user_id = target_user_id
        AND ccm_viewer.user_id = viewer_id
    );
$$;

REVOKE ALL ON FUNCTION public.can_view_profile(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS "Users can read profiles in the same workspace" ON public.profiles;
CREATE POLICY "Users can read profiles in the same workspace" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.can_view_profile(id, auth.uid()));

-- 2. Directory RPC so any active workspace member can resolve teammates in Chat/Mentions
CREATE OR REPLACE FUNCTION public.list_workspace_directory(p_workspace_id uuid)
RETURNS TABLE (
  id uuid,
  full_name text,
  email text,
  avatar_url text,
  role text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_workspace_member(p_workspace_id, auth.uid()) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;

  RETURN QUERY
  SELECT
    p.id,
    COALESCE(NULLIF(trim(p.full_name), ''), NULLIF(split_part(p.email, '@', 1), ''), 'Teammate') AS full_name,
    p.email,
    p.avatar_url,
    wm.role::text
  FROM public.workspace_members wm
  JOIN public.profiles p ON p.id = wm.user_id
  WHERE wm.workspace_id = p_workspace_id
    AND wm.status = 'active'
  ORDER BY full_name ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_workspace_directory(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_workspace_directory(uuid) TO authenticated;

-- 3. Reliable notification creation RPC for DM, chat replies, and chat mentions
CREATE OR REPLACE FUNCTION public.create_chat_notifications(
  p_workspace_id uuid,
  p_channel_id uuid,
  p_notifications jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_item jsonb;
  v_recipient uuid;
  v_type text;
  v_title text;
  v_body text;
  v_inserted integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_workspace_member(p_workspace_id, v_caller)
     AND NOT public.can_access_chat_channel(p_channel_id, v_caller) THEN
    RAISE EXCEPTION 'Unauthorized channel notification target';
  END IF;

  IF p_notifications IS NULL OR jsonb_typeof(p_notifications) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_notifications)
  LOOP
    v_recipient := NULLIF(v_item->>'user_id', '')::uuid;
    IF v_recipient IS NULL OR v_recipient = v_caller THEN
      CONTINUE;
    END IF;

    -- Ensure recipient belongs to workspace or channel
    IF NOT public.is_workspace_member(p_workspace_id, v_recipient)
       AND NOT EXISTS (
         SELECT 1 FROM public.chat_channel_members ccm
         WHERE ccm.channel_id = p_channel_id AND ccm.user_id = v_recipient
       ) THEN
      CONTINUE;
    END IF;

    v_type := COALESCE(NULLIF(v_item->>'type', ''), 'direct_message');
    IF v_type NOT IN ('direct_message', 'chat_mention', 'chat_reply') THEN
      v_type := 'direct_message';
    END IF;

    v_title := COALESCE(NULLIF(v_item->>'title', ''), 'New message');
    v_body := NULLIF(v_item->>'body', '');

    INSERT INTO public.notifications (
      workspace_id,
      user_id,
      type,
      title,
      body,
      entity_type,
      entity_id
    ) VALUES (
      p_workspace_id,
      v_recipient,
      v_type,
      v_title,
      v_body,
      'chat_channel',
      p_channel_id
    );

    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.create_chat_notifications(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_chat_notifications(uuid, uuid, jsonb) TO authenticated;
-- END MIGRATION 058_chat_notifications_and_profiles_rls.sql

-- BEGIN MIGRATION 059_invite_links_delete_rls.sql
-- Ensure authorized workspace members (owner, admin, editor) and workspace owners
-- can permanently delete generated invite_links via Supabase RLS.
-- Migration 004 created SELECT, INSERT, and UPDATE policies on invite_links
-- without a FOR DELETE policy, causing direct client .delete() calls to remove 0 rows.

ALTER TABLE IF EXISTS public.invite_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invite_links_delete" ON public.invite_links;
CREATE POLICY "invite_links_delete" ON public.invite_links
  FOR DELETE
  TO authenticated
  USING (
    workspace_id IN (
      SELECT wm.workspace_id
      FROM public.workspace_members wm
      WHERE wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR workspace_id IN (
      SELECT w.id
      FROM public.workspaces w
      WHERE w.owner_id = auth.uid()
    )
  );
-- END MIGRATION 059_invite_links_delete_rls.sql

-- BEGIN MIGRATION 060_egress_optimization_rpc.sql
-- Egress optimization for get_my_assigned_tasks():
-- Replaces unbounded `SELECT ct.*` (which pulled rich HTML / inline-base64
-- description, content_brief, caption, and revision_notes across every task)
-- with lightweight list columns and a strict LIMIT 200 cap.

DROP FUNCTION IF EXISTS public.get_my_assigned_tasks();

CREATE OR REPLACE FUNCTION public.get_my_assigned_tasks()
RETURNS TABLE (
  id uuid,
  workspace_id uuid,
  campaign_id uuid,
  parent_task_id uuid,
  section_id uuid,
  title text,
  status text,
  priority text,
  approval_status text,
  assignee_id uuid,
  creator_id uuid,
  reviewer_id uuid,
  start_date date,
  due_date date,
  scheduled_at timestamptz,
  published_at timestamptz,
  "position" integer,
  content_type text,
  channel text,
  hashtags text,
  archived boolean,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    ct.id,
    ct.workspace_id,
    ct.campaign_id,
    ct.parent_task_id,
    ct.section_id,
    ct.title,
    ct.status,
    ct.priority,
    ct.approval_status,
    ct.assignee_id,
    ct.creator_id,
    ct.reviewer_id,
    ct.start_date,
    ct.due_date,
    ct.scheduled_at,
    ct.published_at,
    ct.position,
    ct.content_type,
    ct.channel,
    ct.hashtags,
    ct.archived,
    ct.created_at,
    ct.updated_at
  FROM public.content_tasks ct
  WHERE
    ct.assignee_id = auth.uid()
    OR ct.creator_id = auth.uid()
    OR ct.reviewer_id = auth.uid()
  ORDER BY ct.created_at DESC
  LIMIT 200;
END;
$$;
-- END MIGRATION 060_egress_optimization_rpc.sql

-- BEGIN MIGRATION 061_mcp_access_tokens.sql
-- 061: Personal access tokens for the MediaFlow MCP server (supabase/functions/mcp).
--
-- A user creates a token in Settings > Integrations. The browser generates the
-- random token, stores only its SHA-256 hash here and shows the plain token once.
-- The MCP edge function looks the hash up (as the database owner), then runs every
-- query as that user (role "authenticated" + request.jwt.claims), so the normal
-- RLS policies decide what the token can read and change.

CREATE TABLE IF NOT EXISTS public.mcp_access_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  token_prefix text NOT NULL CHECK (char_length(token_prefix) BETWEEN 8 AND 16),
  token_hash   text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  scope        text NOT NULL DEFAULT 'read' CHECK (scope IN ('read', 'write')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz,
  last_used_at timestamptz,
  revoked_at   timestamptz
);

CREATE INDEX IF NOT EXISTS mcp_access_tokens_user_idx ON public.mcp_access_tokens (user_id, created_at DESC);

ALTER TABLE public.mcp_access_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mcp_access_tokens FROM anon;
REVOKE ALL ON public.mcp_access_tokens FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.mcp_access_tokens TO authenticated;
-- Users may only flip revoked_at (and rename); the hash, scope and owner are immutable.
GRANT UPDATE (name, revoked_at) ON public.mcp_access_tokens TO authenticated;

DROP POLICY IF EXISTS mcp_tokens_select_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_select_own ON public.mcp_access_tokens
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS mcp_tokens_insert_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_insert_own ON public.mcp_access_tokens
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND revoked_at IS NULL AND last_used_at IS NULL);

DROP POLICY IF EXISTS mcp_tokens_update_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_update_own ON public.mcp_access_tokens
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS mcp_tokens_delete_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_delete_own ON public.mcp_access_tokens
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

-- At most 10 live tokens per user.
CREATE OR REPLACE FUNCTION public.mcp_access_tokens_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.mcp_access_tokens
       WHERE user_id = NEW.user_id
         AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > now())) >= 10 THEN
    RAISE EXCEPTION 'Maximum of 10 active MCP tokens reached. Revoke an old token first.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.mcp_access_tokens_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mcp_access_tokens_limit_trg ON public.mcp_access_tokens;
CREATE TRIGGER mcp_access_tokens_limit_trg
  BEFORE INSERT ON public.mcp_access_tokens
  FOR EACH ROW EXECUTE FUNCTION public.mcp_access_tokens_limit();
-- END MIGRATION 061_mcp_access_tokens.sql

-- BEGIN MIGRATION 062_chat_receipts.sql
-- 062: WhatsApp-style delivery / read receipts for Team Chat.
--
-- Problem: chat_channel_members may only be UPDATEd by workspace editors in non-private channels
-- (policy chat_channel_members_update), so a user's own "last_read_at" was never written for direct
-- messages: unread counts and read receipts did not work there.
--
-- Fix: two SECURITY DEFINER functions that touch ONLY the caller's own membership rows.
--   chat_mark_read(channel)       -> last_read_at = last_delivered_at = now()   (user opened the chat)
--   chat_mark_delivered(channel?) -> last_delivered_at = now()                  (user's app received the message)
-- A message counts as delivered to a member when last_delivered_at >= created_at, and as read when
-- last_read_at >= created_at. Membership changes are published to realtime so the sender's ticks update live.

ALTER TABLE public.chat_channel_members
  ADD COLUMN IF NOT EXISTS last_delivered_at timestamptz;

CREATE OR REPLACE FUNCTION public.chat_mark_read(p_channel_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.chat_channel_members
     SET last_read_at = now(),
         last_delivered_at = now()
   WHERE channel_id = p_channel_id
     AND user_id = auth.uid();

  -- Opening a chat also clears its unread inbox notifications (like WhatsApp's unread badge).
  UPDATE public.notifications
     SET read_at = now()
   WHERE user_id = auth.uid()
     AND entity_type = 'chat_channel'
     AND entity_id = p_channel_id
     AND read_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.chat_mark_delivered(p_channel_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.chat_channel_members
     SET last_delivered_at = now()
   WHERE user_id = auth.uid()
     AND (p_channel_id IS NULL OR channel_id = p_channel_id);
$$;

REVOKE ALL ON FUNCTION public.chat_mark_read(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chat_mark_delivered(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_mark_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chat_mark_delivered(uuid) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_channel_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_channel_members;
  END IF;
END
$$;
-- END MIGRATION 062_chat_receipts.sql

-- BEGIN MIGRATION 063_chat_notification_grouping.sql
-- 063: One inbox notification per conversation (WhatsApp-style) instead of one per message.
--
-- Before: every chat message inserted a new notification row ("Pesan baru dari X" x27).
-- Now: while a user has an UNREAD chat notification of the same type for a channel, new messages update
-- that row (latest preview, fresh timestamp, message_count + 1). Once it is read, the next message starts a new row.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS message_count integer NOT NULL DEFAULT 1;

-- Collapse the existing unread chat notifications: keep the newest row of each (user, channel, type) group.
WITH ranked AS (
  SELECT id,
         row_number() OVER (PARTITION BY user_id, entity_id, type ORDER BY created_at DESC, id DESC) AS rn,
         count(*)     OVER (PARTITION BY user_id, entity_id, type) AS total
    FROM public.notifications
   WHERE read_at IS NULL
     AND entity_type = 'chat_channel'
     AND type IN ('direct_message', 'chat_mention', 'chat_reply')
),
bump AS (
  UPDATE public.notifications n
     SET message_count = r.total
    FROM ranked r
   WHERE n.id = r.id AND r.rn = 1 AND r.total > 1
  RETURNING n.id
)
DELETE FROM public.notifications n
 USING ranked r
 WHERE n.id = r.id AND r.rn > 1;

CREATE INDEX IF NOT EXISTS idx_notifications_chat_unread
  ON public.notifications (user_id, entity_id, type)
  WHERE read_at IS NULL AND entity_type = 'chat_channel';

CREATE OR REPLACE FUNCTION public.create_chat_notifications(
  p_workspace_id uuid,
  p_channel_id uuid,
  p_notifications jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_item jsonb;
  v_recipient uuid;
  v_type text;
  v_title text;
  v_body text;
  v_existing uuid;
  v_inserted integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_workspace_member(p_workspace_id, v_caller)
     AND NOT public.can_access_chat_channel(p_channel_id, v_caller) THEN
    RAISE EXCEPTION 'Unauthorized channel notification target';
  END IF;

  IF p_notifications IS NULL OR jsonb_typeof(p_notifications) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_notifications)
  LOOP
    v_recipient := NULLIF(v_item->>'user_id', '')::uuid;
    IF v_recipient IS NULL OR v_recipient = v_caller THEN
      CONTINUE;
    END IF;

    IF NOT public.is_workspace_member(p_workspace_id, v_recipient)
       AND NOT EXISTS (
         SELECT 1 FROM public.chat_channel_members ccm
         WHERE ccm.channel_id = p_channel_id AND ccm.user_id = v_recipient
       ) THEN
      CONTINUE;
    END IF;

    v_type := COALESCE(NULLIF(v_item->>'type', ''), 'direct_message');
    IF v_type NOT IN ('direct_message', 'chat_mention', 'chat_reply') THEN
      v_type := 'direct_message';
    END IF;

    v_title := COALESCE(NULLIF(v_item->>'title', ''), 'New message');
    v_body := NULLIF(v_item->>'body', '');

    -- Fold into the recipient's existing unread notification for this conversation, if any.
    SELECT id INTO v_existing
      FROM public.notifications
     WHERE user_id = v_recipient
       AND entity_type = 'chat_channel'
       AND entity_id = p_channel_id
       AND type = v_type
       AND read_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1
     FOR UPDATE;

    IF v_existing IS NOT NULL THEN
      UPDATE public.notifications
         SET title = v_title,
             body = v_body,
             created_at = now(),
             message_count = message_count + 1
       WHERE id = v_existing;
    ELSE
      INSERT INTO public.notifications (workspace_id, user_id, type, title, body, entity_type, entity_id)
      VALUES (p_workspace_id, v_recipient, v_type, v_title, v_body, 'chat_channel', p_channel_id);
    END IF;

    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.create_chat_notifications(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_chat_notifications(uuid, uuid, jsonb) TO authenticated;
-- END MIGRATION 063_chat_notification_grouping.sql
