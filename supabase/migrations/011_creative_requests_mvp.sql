-- 011: Creative Requests MVP
-- Creates the creative_requests table and its RLS policies.
-- =============================================

CREATE TABLE IF NOT EXISTS public.creative_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  requested_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  request_type TEXT,
  channel TEXT,
  priority TEXT DEFAULT 'Medium',
  due_date DATE,
  status TEXT DEFAULT 'Submitted',
  created_task_id UUID REFERENCES content_tasks(id) ON DELETE SET NULL,
  notes TEXT,
  attachments JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_creative_requests_workspace_id ON public.creative_requests(workspace_id);
CREATE INDEX IF NOT EXISTS idx_creative_requests_requested_by ON public.creative_requests(requested_by);
CREATE INDEX IF NOT EXISTS idx_creative_requests_campaign_id ON public.creative_requests(campaign_id);
CREATE INDEX IF NOT EXISTS idx_creative_requests_status ON public.creative_requests(status);
CREATE INDEX IF NOT EXISTS idx_creative_requests_priority ON public.creative_requests(priority);
CREATE INDEX IF NOT EXISTS idx_creative_requests_request_type ON public.creative_requests(request_type);
CREATE INDEX IF NOT EXISTS idx_creative_requests_channel ON public.creative_requests(channel);
CREATE INDEX IF NOT EXISTS idx_creative_requests_due_date ON public.creative_requests(due_date);
CREATE INDEX IF NOT EXISTS idx_creative_requests_created_at ON public.creative_requests(created_at);

-- RLS
ALTER TABLE public.creative_requests ENABLE ROW LEVEL SECURITY;

-- 1. Workspace owner/admin/editor can read all creative requests in their workspace
CREATE POLICY "creative_requests_workspace_read" ON public.creative_requests
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 2. Request owner can read their own requests
CREATE POLICY "creative_requests_owner_read" ON public.creative_requests
  FOR SELECT USING (
    requested_by = auth.uid()
  );

-- 3. User can read requests linked to campaigns they can access
CREATE POLICY "creative_requests_campaign_read" ON public.creative_requests
  FOR SELECT USING (
    campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid())
  );

-- 4. Authenticated workspace member can create requests in their own workspace
CREATE POLICY "creative_requests_workspace_insert" ON public.creative_requests
  FOR INSERT WITH CHECK (
    campaign_id IS NULL AND
    EXISTS (
      SELECT 1 FROM public.workspace_members
      WHERE workspace_id = public.creative_requests.workspace_id
      AND user_id = auth.uid()
      AND status = 'active'
    )
  );

-- 5. Invited campaign users can create requests only in campaigns they can access
CREATE POLICY "creative_requests_campaign_insert" ON public.creative_requests
  FOR INSERT WITH CHECK (
    campaign_id IS NOT NULL AND
    public.can_access_campaign(campaign_id, auth.uid())
  );

-- 6. Request owner can update their own request while status is Submitted or Reviewed
CREATE POLICY "creative_requests_owner_update" ON public.creative_requests
  FOR UPDATE USING (
    requested_by = auth.uid() AND status IN ('Submitted', 'Reviewed', 'New', 'In Review')
  );

-- 7. Workspace owner/admin/editor can update all requests
CREATE POLICY "creative_requests_workspace_update" ON public.creative_requests
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 8. Workspace owner/admin/editor can delete requests
CREATE POLICY "creative_requests_workspace_delete" ON public.creative_requests
  FOR DELETE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- 9. Request owner can delete their own request only before it is converted to task
CREATE POLICY "creative_requests_owner_delete" ON public.creative_requests
  FOR DELETE USING (
    requested_by = auth.uid() AND status != 'Converted to Task'
  );
