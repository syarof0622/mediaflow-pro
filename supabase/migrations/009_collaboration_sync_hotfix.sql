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
CREATE POLICY "workspace_members_insert_campaign_invites" ON public.workspace_members
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND role IN ('guest', 'member')
    AND public.is_workspace_editor(workspace_id, auth.uid())
  );

-- 4. Update campaign_members policies to allow campaign managers to add members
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
