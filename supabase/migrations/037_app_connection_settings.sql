-- Create app_connection_settings table
CREATE TABLE IF NOT EXISTS public.app_connection_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  app_id text DEFAULT 'mediaflow-pro',
  app_key text,
  verified_domain text,
  server_url text,
  app_version text DEFAULT '1.0.0',
  database_version text DEFAULT '1.0.0',
  connection_status text DEFAULT 'not_connected',
  last_checked_at timestamptz,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- Ensure a single workspace only has one connection settings row
CREATE UNIQUE INDEX IF NOT EXISTS app_connection_settings_workspace_idx ON public.app_connection_settings (workspace_id);

-- RLS
ALTER TABLE public.app_connection_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Workspace owners and admins can manage app settings"
  ON public.app_connection_settings
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members
      WHERE workspace_id = app_connection_settings.workspace_id
      AND user_id = auth.uid()
      AND role IN ('owner', 'admin')
    )
  );

CREATE POLICY "Workspace members can read app settings"
  ON public.app_connection_settings
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_members
      WHERE workspace_id = app_connection_settings.workspace_id
      AND user_id = auth.uid()
    )
  );
