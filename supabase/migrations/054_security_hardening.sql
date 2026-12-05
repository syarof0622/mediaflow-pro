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
