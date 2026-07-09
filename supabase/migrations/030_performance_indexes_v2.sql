-- 030_performance_indexes_v2.sql
-- Adding missing indexes to speed up task and subtask queries based on Dashboard & Kanban loads

-- 1. Index for campaign_id: speeds up taskService.listTasksByCampaign
CREATE INDEX IF NOT EXISTS idx_content_tasks_campaign_id ON public.content_tasks(campaign_id);

-- 2. Index for parent_task_id: speeds up taskService.getSubtasks and Kanban subtask bulk loads
CREATE INDEX IF NOT EXISTS idx_content_tasks_parent_task_id ON public.content_tasks(parent_task_id);

-- 3. Index for section_id: speeds up general Kanban queries where tasks are filtered by section
CREATE INDEX IF NOT EXISTS idx_content_tasks_section_id ON public.content_tasks(section_id);

-- 4. Composite index for My Tasks: speeds up taskService.listMyAssignedTasks
-- We use assignee_id often together with status or due_date
CREATE INDEX IF NOT EXISTS idx_content_tasks_assignee_status ON public.content_tasks(assignee_id, status);
