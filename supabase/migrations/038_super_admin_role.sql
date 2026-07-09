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
CREATE POLICY "Super Admins can insert notices" ON upgrade_notices
  FOR INSERT TO authenticated WITH CHECK (
    public.is_super_admin()
  );

CREATE POLICY "Super Admins can update notices" ON upgrade_notices
  FOR UPDATE TO authenticated USING (
    public.is_super_admin()
  );

CREATE POLICY "Super Admins can delete notices" ON upgrade_notices
  FOR DELETE TO authenticated USING (
    public.is_super_admin()
  );
