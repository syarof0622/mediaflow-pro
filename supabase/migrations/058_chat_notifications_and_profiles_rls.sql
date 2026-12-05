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
