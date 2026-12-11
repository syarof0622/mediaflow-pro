-- Egress optimization for get_my_assigned_tasks():
-- Replaces unbounded `SELECT ct.*` (which pulled rich HTML / inline-base64
-- description, content_brief, caption, and revision_notes across every task)
-- with lightweight list columns and a strict LIMIT 200 cap.

DROP FUNCTION IF EXISTS public.get_my_assigned_tasks();

CREATE OR REPLACE FUNCTION public.get_my_assigned_tasks()
RETURNS TABLE (
  id uuid,
  workspace_id uuid,
  campaign_id uuid,
  parent_task_id uuid,
  section_id uuid,
  title text,
  status text,
  priority text,
  approval_status text,
  assignee_id uuid,
  creator_id uuid,
  reviewer_id uuid,
  start_date date,
  due_date date,
  scheduled_at timestamptz,
  published_at timestamptz,
  "position" integer,
  content_type text,
  channel text,
  hashtags text,
  archived boolean,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT
    ct.id,
    ct.workspace_id,
    ct.campaign_id,
    ct.parent_task_id,
    ct.section_id,
    ct.title,
    ct.status,
    ct.priority,
    ct.approval_status,
    ct.assignee_id,
    ct.creator_id,
    ct.reviewer_id,
    ct.start_date,
    ct.due_date,
    ct.scheduled_at,
    ct.published_at,
    ct.position,
    ct.content_type,
    ct.channel,
    ct.hashtags,
    ct.archived,
    ct.created_at,
    ct.updated_at
  FROM public.content_tasks ct
  WHERE
    ct.assignee_id = auth.uid()
    OR ct.creator_id = auth.uid()
    OR ct.reviewer_id = auth.uid()
  ORDER BY ct.created_at DESC
  LIMIT 200;
END;
$$;
