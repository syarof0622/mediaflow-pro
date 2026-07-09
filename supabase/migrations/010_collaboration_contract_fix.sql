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
CREATE POLICY "campaigns_strict_select" ON public.campaigns
  FOR SELECT USING (public.can_access_campaign(id, auth.uid()));

-- Strict Content Tasks SELECT
CREATE POLICY "content_tasks_strict_select" ON public.content_tasks
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid()) 
    OR assignee_id = auth.uid() 
    OR creator_id = auth.uid() 
    OR reviewer_id = auth.uid()
  );

-- Strict Content Tasks INSERT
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
CREATE POLICY "notifications_strict_select" ON public.notifications
  FOR SELECT USING (user_id = auth.uid());

-- Strict Campaign Members SELECT
CREATE POLICY "campaign_members_strict_select" ON public.campaign_members
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid())
    OR public.can_manage_campaign(campaign_id, auth.uid())
  );

-- Strict Campaign Members INSERT/UPDATE/DELETE
CREATE POLICY "campaign_members_strict_write" ON public.campaign_members
  FOR ALL USING (
    public.can_manage_campaign(campaign_id, auth.uid())
  );
