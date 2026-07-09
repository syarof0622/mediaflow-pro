-- =============================================================
-- Migration 019: Task Subtasks / Checklist MVP
-- =============================================================

-- 1. Create safe can_access_task helper function
CREATE OR REPLACE FUNCTION public.can_access_task(task_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_campaign_id uuid;
BEGIN
  SELECT campaign_id INTO v_campaign_id FROM public.content_tasks WHERE id = task_uuid;
  IF v_campaign_id IS NULL THEN
    RETURN FALSE;
  END IF;
  RETURN public.can_access_campaign(v_campaign_id, user_uuid);
END;
$$;

-- 2. Create task_subtasks table
CREATE TABLE IF NOT EXISTS public.task_subtasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.content_tasks(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text,
  completed boolean DEFAULT false,
  status text DEFAULT 'todo' CONSTRAINT chk_subtask_status CHECK (status IN ('todo', 'in_progress', 'done')),
  assignee_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  due_date date,
  position integer DEFAULT 0,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at timestamptz,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 3. Create updated_at trigger (idempotent)
DROP TRIGGER IF EXISTS update_task_subtasks_modtime ON public.task_subtasks;
CREATE TRIGGER update_task_subtasks_modtime 
  BEFORE UPDATE ON public.task_subtasks 
  FOR EACH ROW 
  EXECUTE PROCEDURE public.update_modified_column();

-- 4. Create Indexes for Performance
CREATE INDEX IF NOT EXISTS idx_task_subtasks_workspace_id ON public.task_subtasks(workspace_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_campaign_id ON public.task_subtasks(campaign_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_task_id ON public.task_subtasks(task_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_assignee_id ON public.task_subtasks(assignee_id);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_position ON public.task_subtasks(position);
CREATE INDEX IF NOT EXISTS idx_task_subtasks_completed ON public.task_subtasks(completed);

-- 5. Enable Row Level Security (RLS)
ALTER TABLE public.task_subtasks ENABLE ROW LEVEL SECURITY;

-- 6. RLS Policies

-- SELECT Policy: Access only if user can access the parent task
DROP POLICY IF EXISTS "task_subtasks_select" ON public.task_subtasks;
CREATE POLICY "task_subtasks_select" ON public.task_subtasks
  FOR SELECT USING (
    public.can_access_task(task_id, auth.uid())
  );

-- INSERT Policy: Create only if user can create/edit tasks in parent campaign
DROP POLICY IF EXISTS "task_subtasks_insert" ON public.task_subtasks;
CREATE POLICY "task_subtasks_insert" ON public.task_subtasks
  FOR INSERT WITH CHECK (
    public.can_create_task_in_campaign(campaign_id, auth.uid())
    AND created_by = auth.uid()
  );

-- UPDATE Policy: Allowed for managers, creators, and assignees
DROP POLICY IF EXISTS "task_subtasks_update" ON public.task_subtasks;
CREATE POLICY "task_subtasks_update" ON public.task_subtasks
  FOR UPDATE USING (
    public.can_create_task_in_campaign(campaign_id, auth.uid())
    OR assignee_id = auth.uid()
    OR (created_by = auth.uid() AND public.can_access_campaign(campaign_id, auth.uid()))
  );

-- DELETE Policy: Allowed for managers and creators
DROP POLICY IF EXISTS "task_subtasks_delete" ON public.task_subtasks;
CREATE POLICY "task_subtasks_delete" ON public.task_subtasks
  FOR DELETE USING (
    public.can_create_task_in_campaign(campaign_id, auth.uid())
    OR (created_by = auth.uid() AND public.can_access_campaign(campaign_id, auth.uid()))
  );

-- 7. Update validation trigger (Enforce assignee limited edit controls)
CREATE OR REPLACE FUNCTION public.check_subtask_update_permissions()
RETURNS TRIGGER AS $$
BEGIN
  -- A. If user can edit tasks in the campaign, allow anything
  IF public.can_create_task_in_campaign(OLD.campaign_id, auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- B. If user is the creator and has campaign access, allow anything
  IF OLD.created_by = auth.uid() AND public.can_access_campaign(OLD.campaign_id, auth.uid()) THEN
    RETURN NEW;
  END IF;

  -- C. If user is the assignee (and not creator/editor), they can only update completed/status related fields
  IF OLD.assignee_id = auth.uid() THEN
    IF (NEW.title IS DISTINCT FROM OLD.title) OR
       (NEW.description IS DISTINCT FROM OLD.description) OR
       (NEW.due_date IS DISTINCT FROM OLD.due_date) OR
       (NEW.assignee_id IS DISTINCT FROM OLD.assignee_id) OR
       (NEW.workspace_id IS DISTINCT FROM OLD.workspace_id) OR
       (NEW.campaign_id IS DISTINCT FROM OLD.campaign_id) OR
       (NEW.task_id IS DISTINCT FROM OLD.task_id) OR
       (NEW.position IS DISTINCT FROM OLD.position) OR
       (NEW.created_by IS DISTINCT FROM OLD.created_by)
    THEN
      RAISE EXCEPTION 'Assignees can only update subtask status and completion status.';
    END IF;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Unauthorized to update this subtask.';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS check_subtask_update_permissions_trig ON public.task_subtasks;
CREATE TRIGGER check_subtask_update_permissions_trig
  BEFORE UPDATE ON public.task_subtasks
  FOR EACH ROW EXECUTE FUNCTION public.check_subtask_update_permissions();
