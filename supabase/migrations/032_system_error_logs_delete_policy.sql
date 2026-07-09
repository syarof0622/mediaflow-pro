-- Add DELETE policy for system_error_logs to allow clearing logs
CREATE POLICY "Workspace admins can delete system error logs" ON public.system_error_logs
    FOR DELETE TO authenticated
    USING (
        workspace_id IS NOT NULL AND 
        public.is_workspace_admin(workspace_id, auth.uid())
    );
