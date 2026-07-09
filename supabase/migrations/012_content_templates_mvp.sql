-- 012: Content Templates MVP
-- Creates the content_templates table and its RLS policies.
-- =============================================

-- Create table if it does not exist at all
CREATE TABLE IF NOT EXISTS public.content_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Safely add columns if they were missing from a previous version
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'content_type') THEN
    ALTER TABLE public.content_templates ADD COLUMN content_type TEXT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'channel') THEN
    ALTER TABLE public.content_templates ADD COLUMN channel TEXT;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'template_data') THEN
    ALTER TABLE public.content_templates ADD COLUMN template_data JSONB DEFAULT '{}'::jsonb;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'content_templates' AND column_name = 'is_shared') THEN
    ALTER TABLE public.content_templates ADD COLUMN is_shared BOOLEAN DEFAULT true;
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_content_templates_workspace_id ON public.content_templates(workspace_id);
CREATE INDEX IF NOT EXISTS idx_content_templates_created_by ON public.content_templates(created_by);
CREATE INDEX IF NOT EXISTS idx_content_templates_content_type ON public.content_templates(content_type);
CREATE INDEX IF NOT EXISTS idx_content_templates_channel ON public.content_templates(channel);
CREATE INDEX IF NOT EXISTS idx_content_templates_is_shared ON public.content_templates(is_shared);
CREATE INDEX IF NOT EXISTS idx_content_templates_created_at ON public.content_templates(created_at);

-- RLS
ALTER TABLE public.content_templates ENABLE ROW LEVEL SECURITY;

-- 1. Workspace owner/admin/editor can read all templates in workspace
CREATE POLICY "content_templates_workspace_admin_read" ON public.content_templates
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 2. Workspace members can read shared templates
CREATE POLICY "content_templates_shared_read" ON public.content_templates
  FOR SELECT USING (
    is_shared = true AND
    (
      public.is_workspace_member(workspace_id, auth.uid()) OR
      EXISTS (
        SELECT 1 FROM campaign_members cm
        JOIN campaigns c ON cm.campaign_id = c.id
        WHERE c.workspace_id = public.content_templates.workspace_id
        AND cm.user_id = auth.uid()
      )
    )
  );

-- 3. Template creator can read their own templates
CREATE POLICY "content_templates_owner_read" ON public.content_templates
  FOR SELECT USING (
    created_by = auth.uid()
  );

-- 4. Workspace owner/admin/editor can insert templates
CREATE POLICY "content_templates_admin_insert" ON public.content_templates
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 5. Normal members can insert templates if product allows (fallback to workspace check)
CREATE POLICY "content_templates_member_insert" ON public.content_templates
  FOR INSERT WITH CHECK (
    public.is_workspace_member(workspace_id, auth.uid())
  );

-- 6. Workspace admin/editor can update templates
CREATE POLICY "content_templates_admin_update" ON public.content_templates
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 7. Template owner can update their own templates
CREATE POLICY "content_templates_owner_update" ON public.content_templates
  FOR UPDATE USING (
    created_by = auth.uid()
  );

-- 8. Workspace admin/editor can delete templates
CREATE POLICY "content_templates_admin_delete" ON public.content_templates
  FOR DELETE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 9. Template owner can delete their own templates
CREATE POLICY "content_templates_owner_delete" ON public.content_templates
  FOR DELETE USING (
    created_by = auth.uid()
  );
