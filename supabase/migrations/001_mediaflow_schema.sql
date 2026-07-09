-- =========================================================================================
-- MEDIAFLOW PRO: SUPABASE CORE SCHEMA
-- =========================================================================================

-- Enable UUID extension just in case
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==========================================
-- Safe Teardown (Drops existing tables before creating)
-- ==========================================
DROP VIEW IF EXISTS tasks CASCADE;
DROP VIEW IF EXISTS projects CASCADE;
DROP TABLE IF EXISTS media_reports CASCADE;
DROP TABLE IF EXISTS content_templates CASCADE;
DROP TABLE IF EXISTS creative_requests CASCADE;
DROP TABLE IF EXISTS activity_logs CASCADE;
DROP TABLE IF EXISTS notifications CASCADE;
DROP TABLE IF EXISTS media_assets CASCADE;
DROP TABLE IF EXISTS task_dependencies CASCADE;
DROP TABLE IF EXISTS task_comments CASCADE;
DROP TABLE IF EXISTS content_tasks CASCADE;
DROP TABLE IF EXISTS sections CASCADE;
DROP TABLE IF EXISTS campaigns CASCADE;
DROP TABLE IF EXISTS workspace_members CASCADE;
DROP TABLE IF EXISTS workspaces CASCADE;
DROP TABLE IF EXISTS profiles CASCADE;

-- Drop generic tables from old schema if they exist
DROP TABLE IF EXISTS task_attachments CASCADE;
DROP TABLE IF EXISTS project_members CASCADE;
DROP TABLE IF EXISTS teams CASCADE;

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
CREATE TABLE profiles (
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
CREATE TABLE workspaces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  logo_url TEXT,
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. workspace_members
CREATE TABLE workspace_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'member', -- owner, admin, editor, reviewer, designer, writer, member, viewer, guest
  status TEXT DEFAULT 'active',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(workspace_id, user_id)
);

-- 4. campaigns (replaces projects)
CREATE TABLE campaigns (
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
CREATE TABLE sections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. content_tasks (replaces tasks)
CREATE TABLE content_tasks (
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
CREATE TABLE task_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES content_tasks(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  parent_comment_id UUID REFERENCES task_comments(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. task_dependencies
CREATE TABLE task_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID REFERENCES content_tasks(id) ON DELETE CASCADE,
  depends_on_task_id UUID REFERENCES content_tasks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(task_id, depends_on_task_id),
  CONSTRAINT no_self_dependency CHECK (task_id != depends_on_task_id)
);

-- 9. media_assets
CREATE TABLE media_assets (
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
CREATE TABLE notifications (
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
CREATE TABLE activity_logs (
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
CREATE TABLE creative_requests (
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
CREATE TABLE content_templates (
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
CREATE TABLE media_reports (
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

CREATE TRIGGER update_profiles_modtime BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_workspaces_modtime BEFORE UPDATE ON workspaces FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_campaigns_modtime BEFORE UPDATE ON campaigns FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_sections_modtime BEFORE UPDATE ON sections FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_content_tasks_modtime BEFORE UPDATE ON content_tasks FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_task_comments_modtime BEFORE UPDATE ON task_comments FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_media_assets_modtime BEFORE UPDATE ON media_assets FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_creative_requests_modtime BEFORE UPDATE ON creative_requests FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_content_templates_modtime BEFORE UPDATE ON content_templates FOR EACH ROW EXECUTE PROCEDURE update_modified_column();
CREATE TRIGGER update_media_reports_modtime BEFORE UPDATE ON media_reports FOR EACH ROW EXECUTE PROCEDURE update_modified_column();


-- ==========================================
-- 3. Indexes for Performance
-- ==========================================

CREATE INDEX idx_workspace_members_user_workspace ON workspace_members(user_id, workspace_id);
CREATE INDEX idx_campaigns_workspace_id ON campaigns(workspace_id);
CREATE INDEX idx_content_tasks_campaign_id ON content_tasks(campaign_id);
CREATE INDEX idx_content_tasks_workspace_id ON content_tasks(workspace_id);
CREATE INDEX idx_content_tasks_assignee_id ON content_tasks(assignee_id);
CREATE INDEX idx_content_tasks_creator_id ON content_tasks(creator_id);
CREATE INDEX idx_content_tasks_reviewer_id ON content_tasks(reviewer_id);
CREATE INDEX idx_content_tasks_due_date ON content_tasks(due_date);
CREATE INDEX idx_content_tasks_scheduled_at ON content_tasks(scheduled_at);
CREATE INDEX idx_content_tasks_published_at ON content_tasks(published_at);
CREATE INDEX idx_content_tasks_status ON content_tasks(status);
CREATE INDEX idx_content_tasks_approval_status ON content_tasks(approval_status);
CREATE INDEX idx_content_tasks_channel ON content_tasks(channel);
CREATE INDEX idx_content_tasks_created_at ON content_tasks(created_at);
CREATE INDEX idx_task_comments_task_id ON task_comments(task_id);
CREATE INDEX idx_media_assets_task_id ON media_assets(task_id);
CREATE INDEX idx_media_assets_campaign_id ON media_assets(campaign_id);
CREATE INDEX idx_notifications_user_id ON notifications(user_id);
CREATE INDEX idx_activity_logs_workspace_id ON activity_logs(workspace_id);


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
CREATE POLICY "Users can read profiles in the same workspace" ON profiles
  FOR SELECT USING (
    profiles.id IN (
      SELECT wm.user_id FROM workspace_members wm 
      WHERE wm.workspace_id IN (
        SELECT wm2.workspace_id FROM workspace_members wm2 WHERE wm2.user_id = auth.uid()
      )
    ) OR profiles.id = auth.uid()
  );
CREATE POLICY "Users can update their own profile" ON profiles FOR UPDATE USING (auth.uid() = profiles.id);
-- Insert is usually handled by the auth trigger, but just in case:
CREATE POLICY "Users can insert their own profile" ON profiles FOR INSERT WITH CHECK (auth.uid() = profiles.id);


-- workspaces
CREATE POLICY "Workspace members can read workspace" ON workspaces
  FOR SELECT USING (is_workspace_member(workspaces.id, auth.uid()));
CREATE POLICY "Workspace owners/admins can update workspace" ON workspaces
  FOR UPDATE USING (is_workspace_admin(workspaces.id, auth.uid()));
CREATE POLICY "Workspace owners can delete workspace" ON workspaces
  FOR DELETE USING (workspaces.owner_id = auth.uid());
CREATE POLICY "Authenticated users can create workspaces" ON workspaces
  FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());


-- workspace_members
CREATE POLICY "Workspace members can read member list" ON workspace_members
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Owners/admins can manage members" ON workspace_members
  FOR ALL USING (is_workspace_admin(workspace_id, auth.uid()));
CREATE POLICY "Users can read their own membership" ON workspace_members
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can create their own membership" ON workspace_members
  FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());



-- campaigns
CREATE POLICY "Workspace members can read campaigns" ON campaigns
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace members can create campaigns" ON campaigns
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Campaign owner, workspace owner, or admin can update campaigns" ON campaigns
  FOR UPDATE USING (
    owner_id = auth.uid() OR is_workspace_admin(workspace_id, auth.uid())
  );
CREATE POLICY "Workspace owner/admin can delete campaigns" ON campaigns
  FOR DELETE USING (is_workspace_admin(workspace_id, auth.uid()));


-- sections
CREATE POLICY "Workspace members can read sections" ON sections
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace members can create/update sections" ON sections
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace members can update sections" ON sections
  FOR UPDATE USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace owner/admin can delete sections" ON sections
  FOR DELETE USING (is_workspace_admin(workspace_id, auth.uid()));


-- content_tasks
CREATE POLICY "Workspace members can read tasks" ON content_tasks
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace members can create tasks" ON content_tasks
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Targeted individuals or admins can update tasks" ON content_tasks
  FOR UPDATE USING (
    assignee_id = auth.uid() OR 
    creator_id = auth.uid() OR 
    reviewer_id = auth.uid() OR 
    is_workspace_admin(workspace_id, auth.uid()) OR
    (SELECT owner_id FROM campaigns WHERE id = content_tasks.campaign_id) = auth.uid()
  );
CREATE POLICY "Creator, campaign owner, workspace admin or owner can delete tasks" ON content_tasks
  FOR DELETE USING (
    creator_id = auth.uid() OR 
    is_workspace_admin(workspace_id, auth.uid()) OR
    (SELECT owner_id FROM campaigns WHERE id = content_tasks.campaign_id) = auth.uid()
  );


-- task_comments
CREATE POLICY "Workspace members can read comments for accessible tasks" ON task_comments
  FOR SELECT USING (can_access_task(task_id, auth.uid()));
CREATE POLICY "Workspace members can create comments for accessible tasks" ON task_comments
  FOR INSERT WITH CHECK (can_access_task(task_id, auth.uid()));
CREATE POLICY "Comment owner can update their own comment" ON task_comments
  FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Comment owner or admin can delete comment" ON task_comments
  FOR DELETE USING (
    user_id = auth.uid() OR 
    is_workspace_admin((SELECT workspace_id FROM content_tasks WHERE id = task_comments.task_id), auth.uid())
  );


-- task_dependencies
CREATE POLICY "Workspace members can read dependencies" ON task_dependencies
  FOR SELECT USING (can_access_task(task_id, auth.uid()));
CREATE POLICY "Workspace members can create dependencies" ON task_dependencies
  FOR INSERT WITH CHECK (can_access_task(task_id, auth.uid()));
CREATE POLICY "Workspace members can delete dependencies" ON task_dependencies
  FOR DELETE USING (can_access_task(task_id, auth.uid()));


-- media_assets
CREATE POLICY "Workspace members can read assets" ON media_assets
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace members can upload assets" ON media_assets
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Asset uploader or admin can delete assets" ON media_assets
  FOR DELETE USING (
    uploaded_by = auth.uid() OR is_workspace_admin(workspace_id, auth.uid())
  );


-- notifications
CREATE POLICY "Users can read their own notifications" ON notifications
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can update their own notifications as read" ON notifications
  FOR UPDATE USING (user_id = auth.uid());


-- activity_logs
CREATE POLICY "Workspace members can read activity logs" ON activity_logs
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "System/app can insert activity logs through authenticated users" ON activity_logs
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));


-- creative_requests
CREATE POLICY "Workspace members can read requests" ON creative_requests
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace members can create requests" ON creative_requests
  FOR INSERT WITH CHECK (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Request owner or admin can update requests" ON creative_requests
  FOR UPDATE USING (
    requested_by = auth.uid() OR is_workspace_admin(workspace_id, auth.uid())
  );


-- content_templates
CREATE POLICY "Workspace members can read templates" ON content_templates
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
CREATE POLICY "Workspace admins and editors can manage templates" ON content_templates
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM workspace_members 
      WHERE workspace_id = content_templates.workspace_id 
      AND user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')
    )
  );


-- media_reports
CREATE POLICY "Workspace members can read reports" ON media_reports
  FOR SELECT USING (is_workspace_member(workspace_id, auth.uid()));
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
CREATE POLICY "Authenticated users can upload files to their workspace path" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'media-assets' AND
    (storage.foldername(name))[1] IN (
      SELECT w.id::text FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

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

