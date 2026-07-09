-- 028_performance_indexes.sql
-- Optimizing queries for large datasets

-- 1. Redefine get_my_notifications with a limit
CREATE OR REPLACE FUNCTION public.get_my_notifications()
RETURNS SETOF public.notifications
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT * FROM public.notifications
  WHERE user_id = auth.uid()
  ORDER BY created_at DESC
  LIMIT 50;
$$;

-- 2. Add useful performance indexes

-- Speed up task list and dashboard queries
CREATE INDEX IF NOT EXISTS idx_content_tasks_workspace_id ON public.content_tasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_assignee_id ON public.content_tasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_content_tasks_status ON public.content_tasks(status);

-- Speed up chat queries
CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_id ON public.chat_messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_context ON public.chat_messages(context_type, context_id);

-- Speed up activity log queries
CREATE INDEX IF NOT EXISTS idx_activity_logs_workspace ON public.activity_logs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_activity_logs_entity ON public.activity_logs(entity_type, entity_id);

-- Speed up notifications
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id, read_at);
