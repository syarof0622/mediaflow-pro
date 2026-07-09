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
CREATE POLICY "public_campaigns_select" ON public.campaigns
  FOR SELECT USING (is_public = true);

CREATE POLICY "public_campaigns_sections_select" ON public.sections
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.campaigns WHERE id = public.sections.campaign_id AND is_public = true)
  );

CREATE POLICY "public_campaigns_tasks_select" ON public.content_tasks
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.campaigns WHERE id = public.content_tasks.campaign_id AND is_public = true)
  );

CREATE POLICY "public_campaigns_subtasks_select" ON public.task_subtasks
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.campaigns WHERE id = public.task_subtasks.campaign_id AND is_public = true)
  );
