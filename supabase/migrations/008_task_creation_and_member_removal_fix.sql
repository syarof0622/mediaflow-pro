-- =============================================
-- 008: Task Creation & Member Removal Fixes
-- =============================================

-- 1. Create set_task_workspace_id BEFORE trigger function
CREATE OR REPLACE FUNCTION public.set_task_workspace_id()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.workspace_id IS NULL AND NEW.campaign_id IS NOT NULL THEN
    SELECT workspace_id INTO NEW.workspace_id
    FROM public.campaigns
    WHERE id = NEW.campaign_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS before_task_insert ON public.content_tasks;
CREATE TRIGGER before_task_insert
  BEFORE INSERT OR UPDATE OF campaign_id, workspace_id ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.set_task_workspace_id();

-- 2. Update is_workspace_admin and is_workspace_editor functions to check is_workspace_owner
CREATE OR REPLACE FUNCTION public.is_workspace_admin(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.is_workspace_owner(workspace_uuid, user_uuid) OR EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid
    AND status = 'active' AND role IN ('owner', 'admin')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.is_workspace_editor(workspace_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN public.is_workspace_owner(workspace_uuid, user_uuid) OR EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = workspace_uuid AND user_id = user_uuid
    AND status = 'active' AND role IN ('owner', 'admin', 'editor')
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 3. Update notify_on_task_assignment trigger to handle NULL workspace_id safely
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

    -- Safeguard: if workspace_id is null, resolve it from the campaign
    IF v_workspace_id IS NULL THEN
      SELECT workspace_id INTO v_workspace_id
      FROM public.campaigns
      WHERE id = NEW.campaign_id;
    END IF;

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
