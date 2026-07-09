-- =========================================================================================
-- 043_fix_task_delete_policy.sql
-- Description: Allow assignees to delete their assigned tasks/subtasks, and fix RLS block.
-- =========================================================================================

DROP POLICY IF EXISTS "Creator, campaign owner, workspace admin or owner can delete tasks" ON content_tasks;

CREATE POLICY "Creator, assignee, campaign owner, workspace admin can delete tasks" ON content_tasks
  FOR DELETE USING (
    creator_id = auth.uid() OR 
    assignee_id = auth.uid() OR 
    is_workspace_admin(workspace_id, auth.uid()) OR
    (SELECT owner_id FROM campaigns WHERE id = content_tasks.campaign_id) = auth.uid()
  );
