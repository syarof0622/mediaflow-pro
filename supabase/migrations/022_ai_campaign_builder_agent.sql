-- Migration: 022_ai_campaign_builder_agent.sql
-- Description: Creates ai_agent_runs and ai_agent_actions tables to track AI operations safely.

CREATE TABLE IF NOT EXISTS ai_agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  agent_type text NOT NULL DEFAULT 'campaign_builder',
  prompt text NOT NULL,
  context jsonb DEFAULT '{}'::jsonb,
  generated_plan jsonb DEFAULT '{}'::jsonb,
  status text DEFAULT 'draft',
  error_message text,
  created_entities jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- status options:
-- 'draft', 'previewed', 'confirmed', 'executed', 'failed', 'cancelled'

CREATE TABLE IF NOT EXISTS ai_agent_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  run_id uuid REFERENCES ai_agent_runs(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  action_type text NOT NULL,
  entity_type text,
  entity_id uuid,
  payload jsonb DEFAULT '{}'::jsonb,
  status text DEFAULT 'pending',
  error_message text,
  created_at timestamptz DEFAULT now()
);

-- action_type examples:
-- 'generate_plan', 'create_campaign', 'create_task', 'create_subtask', 'create_goal', 'create_program', 'create_meeting', 'create_chat_channel', 'create_automation', 'create_notification'

-- Indexes
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_workspace_id ON ai_agent_runs(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_user_id ON ai_agent_runs(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_status ON ai_agent_runs(status);
CREATE INDEX IF NOT EXISTS idx_ai_agent_runs_created_at ON ai_agent_runs(created_at);

CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_workspace_id ON ai_agent_actions(workspace_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_run_id ON ai_agent_actions(run_id);
CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_entity_type ON ai_agent_actions(entity_type);
CREATE INDEX IF NOT EXISTS idx_ai_agent_actions_entity_id ON ai_agent_actions(entity_id);

-- RLS
ALTER TABLE ai_agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_agent_actions ENABLE ROW LEVEL SECURITY;

-- Helper function to check if user belongs to workspace
CREATE OR REPLACE FUNCTION user_in_workspace(check_workspace_id uuid)
RETURNS boolean
LANGUAGE sql SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM workspace_members
    WHERE workspace_id = check_workspace_id
    AND user_id = auth.uid()
  );
$$;

-- AI Agent Runs Policies
DROP POLICY IF EXISTS "Users can read AI runs in their workspaces" ON ai_agent_runs;
CREATE POLICY "Users can read AI runs in their workspaces"
ON ai_agent_runs FOR SELECT
TO authenticated
USING (user_in_workspace(workspace_id));

DROP POLICY IF EXISTS "Users can insert AI runs in their workspaces" ON ai_agent_runs;
CREATE POLICY "Users can insert AI runs in their workspaces"
ON ai_agent_runs FOR INSERT
TO authenticated
WITH CHECK (user_in_workspace(workspace_id));

DROP POLICY IF EXISTS "Users can update their own AI runs" ON ai_agent_runs;
CREATE POLICY "Users can update their own AI runs"
ON ai_agent_runs FOR UPDATE
TO authenticated
USING (user_id = auth.uid() AND user_in_workspace(workspace_id));

CREATE POLICY "Users can delete their own AI runs"
ON ai_agent_runs FOR DELETE
TO authenticated
USING (user_id = auth.uid() AND user_in_workspace(workspace_id));

-- AI Agent Actions Policies
CREATE POLICY "Users can read AI actions in their workspaces"
ON ai_agent_actions FOR SELECT
TO authenticated
USING (user_in_workspace(workspace_id));

CREATE POLICY "Users can insert AI actions in their workspaces"
ON ai_agent_actions FOR INSERT
TO authenticated
WITH CHECK (user_in_workspace(workspace_id));

CREATE POLICY "Users can update their own AI actions"
ON ai_agent_actions FOR UPDATE
TO authenticated
USING (user_id = auth.uid() AND user_in_workspace(workspace_id));

-- Add trigger for updated_at on ai_agent_runs
CREATE OR REPLACE FUNCTION update_ai_agent_runs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_ai_agent_runs_modtime
BEFORE UPDATE ON ai_agent_runs
FOR EACH ROW
EXECUTE FUNCTION update_ai_agent_runs_updated_at();
