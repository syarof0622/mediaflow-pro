-- =============================================================
-- Migration 021: Restore Task Access and Security Hardening
-- =============================================================

-- 1. Restore robust can_access_task function
-- Previous migration 019 overwrote this with a campaign-only check,
-- which removed access for direct assignees, creators, or reviewers
-- if they were not also full campaign members.
CREATE OR REPLACE FUNCTION public.can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign_id uuid;
  v_assignee_id uuid;
  v_creator_id uuid;
  v_reviewer_id uuid;
BEGIN
  SELECT campaign_id, assignee_id, creator_id, reviewer_id
  INTO v_campaign_id, v_assignee_id, v_creator_id, v_reviewer_id
  FROM public.content_tasks
  WHERE id = task_uuid;

  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- 1. Allow if user is directly assigned, the creator, or the designated reviewer
  IF v_assignee_id = user_uuid OR v_creator_id = user_uuid OR v_reviewer_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- 2. Allow if user has general access to the campaign
  IF public.can_access_campaign(v_campaign_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$;

-- =============================================================
-- SECURITY NOTE: STORAGE BUCKETS (PRODUCTION BLOCKER)
-- =============================================================
-- 1. The `media-assets` bucket is currently public.
-- 2. The `chat-attachments` bucket is currently public.
--
-- This setup allows MVP functionality without complex signed URL 
-- generation logic on the frontend. However, it is a significant 
-- security risk for production as anyone with the URL can access 
-- the files regardless of RLS on database records.
--
-- Before Final Production Release:
-- - Both buckets must be set to `public = false`.
-- - The `SELECT TO public` policies must be dropped.
-- - The frontend must use `supabase.storage.from(...).createSignedUrl(...)`.
-- - The signed URL generation must enforce workspace membership checks.
-- =============================================================
