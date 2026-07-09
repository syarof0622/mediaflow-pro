-- =============================================
-- 007: Notifications RLS and Trigger Verification
-- =============================================

-- Add INSERT policy for notifications table to allow authenticated workspace members to insert notifications
DROP POLICY IF EXISTS "Users can insert notifications" ON public.notifications;

CREATE POLICY "Users can insert notifications" ON public.notifications
  FOR INSERT WITH CHECK (
    auth.uid() IS NOT NULL
    AND public.is_workspace_member(workspace_id, auth.uid())
  );

-- Ensure the trigger notify_on_task_assignment is set up correctly
-- (Re-assert trigger from 006 just in case)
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

DROP TRIGGER IF EXISTS on_task_assigned ON public.content_tasks;
CREATE TRIGGER on_task_assigned
  AFTER INSERT OR UPDATE OF assignee_id ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_on_task_assignment();
