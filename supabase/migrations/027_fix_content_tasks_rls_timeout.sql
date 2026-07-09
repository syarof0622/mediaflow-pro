-- =============================================
-- Migration 027: Fix Content Tasks RLS Timeout
-- =============================================
-- The previous RLS policies for `content_tasks` relied on helper functions like 
-- `can_access_task` and `can_manage_task`. These functions run a `SELECT` on the 
-- `content_tasks` table itself. When combined with old scoped policies that were 
-- never dropped, this creates an infinite recursion loop causing statement timeouts.
-- 
-- This migration drops the old recursive policies and replaces them with clean 
-- inline RLS policies to guarantee performance and prevent infinite loops.

-- 1. Drop old recursive / function-based policies
DROP POLICY IF EXISTS "task_select_scoped" ON public.content_tasks;
DROP POLICY IF EXISTS "content_tasks_strict_select" ON public.content_tasks;
DROP POLICY IF EXISTS "task_insert_campaign_access" ON public.content_tasks;
DROP POLICY IF EXISTS "task_update_managers" ON public.content_tasks;
DROP POLICY IF EXISTS "task_delete_managers" ON public.content_tasks;

-- 2. Create clean inline SELECT policy
CREATE POLICY "content_tasks_inline_select" ON public.content_tasks
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid()) 
    OR assignee_id = auth.uid() 
    OR creator_id = auth.uid() 
    OR reviewer_id = auth.uid()
  );

-- 3. Create clean inline UPDATE policy
CREATE POLICY "content_tasks_inline_update" ON public.content_tasks
  FOR UPDATE USING (
    public.can_manage_campaign(campaign_id, auth.uid())
    OR assignee_id = auth.uid() 
    OR creator_id = auth.uid() 
    OR reviewer_id = auth.uid()
  );

-- 4. Create clean inline DELETE policy
CREATE POLICY "content_tasks_inline_delete" ON public.content_tasks
  FOR DELETE USING (
    creator_id = auth.uid()
    OR public.is_workspace_admin(workspace_id, auth.uid())
    OR public.can_manage_campaign(campaign_id, auth.uid())
  );
