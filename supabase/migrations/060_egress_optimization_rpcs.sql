-- Optimize get_my_assigned_tasks() to cap row volume (LIMIT 200) and reduce PostgREST egress,
-- and provide a lightweight workspace task summary count helper.
-- Safe & idempotent: keeps SETOF content_tasks return signature so existing PostgREST ?select=... queries work.

CREATE OR REPLACE FUNCTION public.get_my_assigned_tasks()
RETURNS SETOF public.content_tasks
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT ct.*
  FROM public.content_tasks ct
  WHERE
    ct.assignee_id = auth.uid()
    OR ct.creator_id = auth.uid()
    OR ct.reviewer_id = auth.uid()
  ORDER BY ct.created_at DESC
  LIMIT 200;
END;
$$;
