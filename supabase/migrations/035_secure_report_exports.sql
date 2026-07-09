-- Create a private bucket for report exports
INSERT INTO storage.buckets (id, name, public) 
VALUES ('report-exports', 'report-exports', false)
ON CONFLICT (id) DO NOTHING;

-- Policy 1: Authenticated users can upload to their workspace folder
CREATE POLICY "Authenticated users can upload exports to their workspace path" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (
    bucket_id = 'report-exports' AND
    (storage.foldername(name))[1] IN (
      SELECT w.id::text FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );

-- Policy 2: Workspace members can read exports from their workspace folder
CREATE POLICY "Workspace members can read exports" ON storage.objects
  FOR SELECT TO authenticated USING (
    bucket_id = 'report-exports' AND
    (storage.foldername(name))[1] IN (
      SELECT w.id::text FROM workspaces w
      JOIN workspace_members wm ON w.id = wm.workspace_id
      WHERE wm.user_id = auth.uid()
    )
  );
