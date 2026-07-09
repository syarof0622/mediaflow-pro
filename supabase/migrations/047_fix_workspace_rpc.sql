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
