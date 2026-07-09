-- ============================================================
-- MEDIAFLOW PRO: COMPLETE FIX — Run this in Supabase SQL Editor
-- ============================================================
-- This fixes the RLS deadlock and ensures your account has
-- a workspace, membership, and all campaigns accessible.
-- ============================================================


-- STEP 1: Add RLS policy so workspace OWNERS can always read their workspace
DROP POLICY IF EXISTS "Workspace owners can read their own workspace" ON workspaces;
CREATE POLICY "Workspace owners can read their own workspace" ON workspaces
  FOR SELECT USING (owner_id = auth.uid());


-- STEP 2: Create a SECURITY DEFINER function to bootstrap workspace access
-- This bypasses RLS to ensure the current user always has a workspace + membership
CREATE OR REPLACE FUNCTION get_or_create_my_workspace()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_workspace_id uuid;
  v_workspace_name text;
  v_workspace json;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  -- Get user email from auth
  SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;

  -- Find existing membership
  SELECT workspace_id INTO v_workspace_id
  FROM workspace_members
  WHERE user_id = v_user_id
  LIMIT 1;

  -- If no membership, check if user owns a workspace
  IF v_workspace_id IS NULL THEN
    SELECT id INTO v_workspace_id
    FROM workspaces
    WHERE owner_id = v_user_id
    LIMIT 1;
  END IF;

  -- If no workspace at all, create one
  IF v_workspace_id IS NULL THEN
    v_workspace_name := COALESCE(split_part(v_user_email, '@', 1), 'My') || '''s Workspace';
    INSERT INTO workspaces (name, slug, owner_id)
    VALUES (
      v_workspace_name,
      lower(regexp_replace(split_part(v_user_email, '@', 1), '[^a-z0-9]', '-', 'g')) || '-' || extract(epoch from now())::bigint,
      v_user_id
    )
    RETURNING id INTO v_workspace_id;
  END IF;

  -- Ensure profile exists
  INSERT INTO profiles (id, email, full_name, role)
  SELECT v_user_id, v_user_email, split_part(v_user_email, '@', 1), 'owner'
  WHERE NOT EXISTS (SELECT 1 FROM profiles WHERE id = v_user_id)
  ON CONFLICT (id) DO NOTHING;

  -- Ensure membership exists and is active
  INSERT INTO workspace_members (workspace_id, user_id, role, status)
  VALUES (v_workspace_id, v_user_id, 'owner', 'active')
  ON CONFLICT (workspace_id, user_id)
  DO UPDATE SET status = 'active', role = 'owner';

  -- Return workspace as JSON
  SELECT row_to_json(w) INTO v_workspace
  FROM workspaces w
  WHERE w.id = v_workspace_id;

  RETURN v_workspace;
END;
$$;

-- Grant execute to authenticated users
GRANT EXECUTE ON FUNCTION get_or_create_my_workspace() TO authenticated;


-- STEP 3: Repair all existing workspaces (ensure every owner has membership)
INSERT INTO workspace_members (workspace_id, user_id, role, status)
SELECT w.id, w.owner_id, 'owner', 'active'
FROM workspaces w
WHERE w.owner_id IS NOT NULL
ON CONFLICT (workspace_id, user_id)
DO UPDATE SET status = 'active', role = 'owner';


-- STEP 4: Verify — check your workspaces and campaigns
SELECT
  w.id AS workspace_id,
  w.name AS workspace_name,
  p.email AS owner_email,
  wm.status AS member_status,
  (SELECT COUNT(*) FROM campaigns WHERE workspace_id = w.id) AS campaigns,
  (SELECT COUNT(*) FROM content_tasks WHERE workspace_id = w.id) AS tasks
FROM workspaces w
LEFT JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = w.owner_id
LEFT JOIN profiles p ON p.id = w.owner_id
ORDER BY w.created_at DESC;
