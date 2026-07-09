-- =============================================
-- 006: Task Assignment Notification Trigger
-- Creates a DB-level notification when a task is
-- assigned or re-assigned to a user.
-- =============================================

-- =============================================
-- STEP 1: Function to send notification on task assignment
-- =============================================
CREATE OR REPLACE FUNCTION public.notify_on_task_assignment()
RETURNS TRIGGER AS $$
DECLARE
  v_task_title TEXT;
  v_workspace_id UUID;
  v_assigner_name TEXT;
BEGIN
  -- Only fire when assignee_id changes (or is set for the first time)
  IF (TG_OP = 'INSERT' AND NEW.assignee_id IS NOT NULL) OR
     (TG_OP = 'UPDATE' AND NEW.assignee_id IS DISTINCT FROM OLD.assignee_id AND NEW.assignee_id IS NOT NULL) THEN

    v_task_title := NEW.title;
    v_workspace_id := NEW.workspace_id;

    -- Get the name of the person who last modified (creator for inserts)
    SELECT full_name INTO v_assigner_name
    FROM public.profiles
    WHERE id = COALESCE(NEW.creator_id, auth.uid());

    -- Insert notification for the assignee
    INSERT INTO public.notifications (
      workspace_id,
      user_id,
      type,
      title,
      body,
      entity_type,
      entity_id,
      created_at
    ) VALUES (
      v_workspace_id,
      NEW.assignee_id,
      'task_assigned',
      'You have been assigned a task',
      COALESCE(v_assigner_name, 'Someone') || ' assigned you: "' || v_task_title || '"',
      'task',
      NEW.id,
      NOW()
    );

  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- =============================================
-- STEP 2: Attach trigger to content_tasks
-- =============================================
DROP TRIGGER IF EXISTS on_task_assigned ON public.content_tasks;
CREATE TRIGGER on_task_assigned
  AFTER INSERT OR UPDATE OF assignee_id ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_task_assignment();


-- =============================================
-- STEP 3: Fix task SELECT policy for assigned users
-- A user must be able to see tasks they are ASSIGNED to,
-- even if they only have 'guest' workspace access.
-- can_access_task already handles this via assignee_id check,
-- so we just ensure the RLS policy is correct.
-- =============================================

-- Verify can_access_task includes assignee check (already done in 005, but make robust)
CREATE OR REPLACE FUNCTION public.can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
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

  -- Directly assigned/created/reviewing → always accessible
  IF v_assignee_id = user_uuid OR v_creator_id = user_uuid OR v_reviewer_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- Can access campaign → can access task
  IF public.can_access_campaign(v_campaign_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;


-- =============================================
-- STEP 4: Add a direct "my tasks" RPC for efficiency
-- Returns all tasks where the current user is assignee, creator, or reviewer
-- Bypasses workspace scope (needed for cross-workspace assigned tasks)
-- =============================================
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
  ORDER BY ct.created_at DESC;
END;
$$;


-- =============================================
-- STEP 5: Mark existing notifications RLS as correct
-- (already set in 001, verifying)
-- =============================================
-- notifications: user_id = auth.uid() for SELECT
-- This ensures only the recipient sees their own notifications
-- (already configured in migration 001)
