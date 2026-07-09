-- =============================================
-- Migration 024: System Error Logs
-- =============================================

CREATE TABLE IF NOT EXISTS public.system_error_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
    user_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    error_message TEXT NOT NULL,
    stack_trace TEXT,
    url TEXT,
    context JSONB,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    resolved BOOLEAN DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_system_error_logs_workspace_id ON public.system_error_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_system_error_logs_created_at ON public.system_error_logs(created_at DESC);

ALTER TABLE public.system_error_logs ENABLE ROW LEVEL SECURITY;

-- 1. INSERT POLICY
-- Any authenticated user can insert an error log.
-- We use a simple `authenticated` role check.
CREATE POLICY "Users can insert system error logs" ON public.system_error_logs
    FOR INSERT TO authenticated
    WITH CHECK (true);

-- 2. SELECT POLICY
-- Only Workspace Owners, Admins, and Editors (or just Owners/Admins) can view logs for their workspace.
-- We will use `public.is_workspace_admin` to restrict it strictly to owners and admins.
CREATE POLICY "Workspace admins can read system error logs" ON public.system_error_logs
    FOR SELECT TO authenticated
    USING (
        workspace_id IS NOT NULL AND 
        public.is_workspace_admin(workspace_id, auth.uid())
    );

-- 3. UPDATE POLICY
-- Admins can update logs (e.g., mark them as resolved)
CREATE POLICY "Workspace admins can update system error logs" ON public.system_error_logs
    FOR UPDATE TO authenticated
    USING (
        workspace_id IS NOT NULL AND 
        public.is_workspace_admin(workspace_id, auth.uid())
    );
