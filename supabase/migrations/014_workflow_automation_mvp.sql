-- ================================================================
-- Migration 014: Workflow Automation MVP (self-contained)
-- Safe: creates tables only if missing, adds columns if absent
-- Does NOT depend on migration 002 having been applied first
-- ================================================================

-- 1. Ensure workflow_automations table exists (complete definition)
CREATE TABLE IF NOT EXISTS public.workflow_automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.campaigns(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT,
  conditions JSONB DEFAULT '{}'::JSONB,
  actions JSONB DEFAULT '{}'::JSONB,
  enabled BOOLEAN DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_run_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Safely add new columns if they don't exist yet
--    (safe even if migration 002 already created the base table)
ALTER TABLE public.workflow_automations
  ADD COLUMN IF NOT EXISTS description TEXT;

ALTER TABLE public.workflow_automations
  ADD COLUMN IF NOT EXISTS last_run_at TIMESTAMPTZ;

-- 3. Enable RLS on workflow_automations (idempotent)
ALTER TABLE public.workflow_automations ENABLE ROW LEVEL SECURITY;

-- 4. Ensure RLS policy exists for workflow_automations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'workflow_automations'
    AND policyname = 'Users can access their workspace workflow automations'
  ) THEN
    CREATE POLICY "Users can access their workspace workflow automations"
      ON public.workflow_automations
      FOR ALL
      USING (
        workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid()
        )
      );
  END IF;
END
$$;

-- 5. Indexes for workflow_automations
CREATE INDEX IF NOT EXISTS idx_workflow_automations_workspace_id
  ON public.workflow_automations(workspace_id);
CREATE INDEX IF NOT EXISTS idx_workflow_automations_campaign_id
  ON public.workflow_automations(campaign_id);
CREATE INDEX IF NOT EXISTS idx_workflow_automations_enabled
  ON public.workflow_automations(enabled);
CREATE INDEX IF NOT EXISTS idx_workflow_automations_trigger_type
  ON public.workflow_automations(trigger_type);

-- 6. Create workflow_automation_runs table
CREATE TABLE IF NOT EXISTS public.workflow_automation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES public.workspaces(id) ON DELETE CASCADE,
  automation_id UUID REFERENCES public.workflow_automations(id) ON DELETE CASCADE,
  triggered_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  trigger_type TEXT,
  entity_type TEXT,
  entity_id UUID,
  status TEXT DEFAULT 'success',
  message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Indexes for workflow_automation_runs
CREATE INDEX IF NOT EXISTS idx_automation_runs_workspace_id
  ON public.workflow_automation_runs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_automation_id
  ON public.workflow_automation_runs(automation_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_entity_id
  ON public.workflow_automation_runs(entity_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_created_at
  ON public.workflow_automation_runs(created_at);

-- 8. Enable RLS on workflow_automation_runs
ALTER TABLE public.workflow_automation_runs ENABLE ROW LEVEL SECURITY;

-- 9. RLS Policies for workflow_automation_runs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'workflow_automation_runs'
    AND policyname = 'automation_runs_workspace_read'
  ) THEN
    CREATE POLICY "automation_runs_workspace_read"
      ON public.workflow_automation_runs
      FOR SELECT
      USING (
        workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid()
          AND role IN ('owner', 'admin', 'editor')
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE tablename = 'workflow_automation_runs'
    AND policyname = 'automation_runs_workspace_insert'
  ) THEN
    CREATE POLICY "automation_runs_workspace_insert"
      ON public.workflow_automation_runs
      FOR INSERT
      WITH CHECK (
        workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid()
          AND role IN ('owner', 'admin', 'editor')
        )
      );
  END IF;
END
$$;
