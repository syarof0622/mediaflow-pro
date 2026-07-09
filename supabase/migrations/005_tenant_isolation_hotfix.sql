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

CREATE POLICY "campaign_select_scoped" ON public.campaigns
  FOR SELECT USING (public.can_access_campaign(id, auth.uid()));

CREATE POLICY "campaign_insert_editors" ON public.campaigns
  FOR INSERT WITH CHECK (public.is_workspace_editor(workspace_id, auth.uid()));

CREATE POLICY "campaign_update_managers" ON public.campaigns
  FOR UPDATE USING (public.can_manage_campaign(id, auth.uid()));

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

CREATE POLICY "section_select_scoped" ON public.sections
  FOR SELECT USING (public.can_access_campaign(campaign_id, auth.uid()));

CREATE POLICY "section_insert_managers" ON public.sections
  FOR INSERT WITH CHECK (public.can_manage_campaign(campaign_id, auth.uid()));

CREATE POLICY "section_update_managers" ON public.sections
  FOR UPDATE USING (public.can_manage_campaign(campaign_id, auth.uid()));

CREATE POLICY "section_delete_admin" ON public.sections
  FOR DELETE USING (public.is_workspace_admin(workspace_id, auth.uid()));


-- ----- content_tasks -----
DROP POLICY IF EXISTS "Workspace members can read tasks" ON public.content_tasks;
DROP POLICY IF EXISTS "Workspace members can create tasks" ON public.content_tasks;
DROP POLICY IF EXISTS "Targeted individuals or admins can update tasks" ON public.content_tasks;
DROP POLICY IF EXISTS "Creator, campaign owner, workspace admin or owner can delete tasks" ON public.content_tasks;

CREATE POLICY "task_select_scoped" ON public.content_tasks
  FOR SELECT USING (public.can_access_task(id, auth.uid()));

CREATE POLICY "task_insert_campaign_access" ON public.content_tasks
  FOR INSERT WITH CHECK (public.can_access_campaign(campaign_id, auth.uid()));

CREATE POLICY "task_update_managers" ON public.content_tasks
  FOR UPDATE USING (public.can_manage_task(id, auth.uid()));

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

CREATE POLICY "media_assets_select_scoped" ON public.media_assets
  FOR SELECT USING (
    public.is_workspace_editor(workspace_id, auth.uid())
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
    OR (task_id IS NOT NULL AND public.can_access_task(task_id, auth.uid()))
    OR uploaded_by = auth.uid()
  );

CREATE POLICY "media_assets_insert" ON public.media_assets
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );

CREATE POLICY "media_assets_delete" ON public.media_assets
  FOR DELETE USING (
    uploaded_by = auth.uid()
    OR public.is_workspace_admin(workspace_id, auth.uid())
  );


-- ----- activity_logs -----
DROP POLICY IF EXISTS "Workspace members can read activity logs" ON public.activity_logs;
DROP POLICY IF EXISTS "System/app can insert activity logs through authenticated users" ON public.activity_logs;

CREATE POLICY "activity_logs_select_scoped" ON public.activity_logs
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR actor_id = auth.uid()
  );

CREATE POLICY "activity_logs_insert" ON public.activity_logs
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );


-- ----- creative_requests -----
DROP POLICY IF EXISTS "Workspace members can read requests" ON public.creative_requests;
DROP POLICY IF EXISTS "Workspace members can create requests" ON public.creative_requests;

CREATE POLICY "creative_requests_select_scoped" ON public.creative_requests
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR requested_by = auth.uid()
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
  );

CREATE POLICY "creative_requests_insert" ON public.creative_requests
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );


-- ----- content_templates -----
DROP POLICY IF EXISTS "Workspace members can read templates" ON public.content_templates;

CREATE POLICY "content_templates_select_scoped" ON public.content_templates
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );


-- ----- media_reports -----
DROP POLICY IF EXISTS "Workspace members can read reports" ON public.media_reports;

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
