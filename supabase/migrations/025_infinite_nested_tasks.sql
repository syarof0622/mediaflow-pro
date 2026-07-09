-- =============================================
-- Migration 025: Infinite Nested Tasks
-- =============================================

-- 1. Add parent_task_id to content_tasks allowing tasks to nest indefinitely
ALTER TABLE public.content_tasks
ADD COLUMN IF NOT EXISTS parent_task_id UUID REFERENCES public.content_tasks(id) ON DELETE CASCADE;

-- 2. Add index for efficient hierarchy querying
CREATE INDEX IF NOT EXISTS idx_content_tasks_parent_task_id ON public.content_tasks(parent_task_id);

-- Note: The existing RLS policies on content_tasks will naturally apply to these subtasks 
-- because they share the same workspace_id and campaign_id.
