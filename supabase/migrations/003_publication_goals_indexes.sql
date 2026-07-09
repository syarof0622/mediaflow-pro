-- =============================================
-- 003: Publication Goals — Full Setup
-- Creates table if missing, adds indexes, enables RLS
-- Safe additive — uses IF NOT EXISTS everywhere
-- =============================================

-- Step 1: Create publication_goals table if it doesn't exist
CREATE TABLE IF NOT EXISTS publication_goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  owner_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  goal_type TEXT,
  target_value NUMERIC DEFAULT 0,
  current_value NUMERIC DEFAULT 0,
  unit TEXT,
  status TEXT DEFAULT 'Not Started',
  start_date DATE,
  due_date DATE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Step 2: Add indexes
CREATE INDEX IF NOT EXISTS idx_publication_goals_workspace_id ON publication_goals(workspace_id);
CREATE INDEX IF NOT EXISTS idx_publication_goals_campaign_id ON publication_goals(campaign_id);
CREATE INDEX IF NOT EXISTS idx_publication_goals_owner_id ON publication_goals(owner_id);
CREATE INDEX IF NOT EXISTS idx_publication_goals_status ON publication_goals(status);
CREATE INDEX IF NOT EXISTS idx_publication_goals_goal_type ON publication_goals(goal_type);
CREATE INDEX IF NOT EXISTS idx_publication_goals_due_date ON publication_goals(due_date);

-- Step 3: Enable RLS
ALTER TABLE publication_goals ENABLE ROW LEVEL SECURITY;

-- Step 4: Create RLS policies
DO $$
BEGIN
  -- Drop old catch-all policy if it exists
  IF EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Users can access their workspace publication goals' AND tablename = 'publication_goals') THEN
    DROP POLICY "Users can access their workspace publication goals" ON publication_goals;
  END IF;

  -- SELECT: Workspace members can read
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_select' AND tablename = 'publication_goals') THEN
    CREATE POLICY "pub_goals_select" ON publication_goals
      FOR SELECT USING (
        workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid())
      );
  END IF;

  -- INSERT: Workspace members can create
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_insert' AND tablename = 'publication_goals') THEN
    CREATE POLICY "pub_goals_insert" ON publication_goals
      FOR INSERT WITH CHECK (
        workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid())
      );
  END IF;

  -- UPDATE: Goal owner, workspace owner, or admin can update
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_update' AND tablename = 'publication_goals') THEN
    CREATE POLICY "pub_goals_update" ON publication_goals
      FOR UPDATE USING (
        owner_id = auth.uid()
        OR workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
        )
      );
  END IF;

  -- DELETE: Goal owner, workspace owner, or admin can delete
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'pub_goals_delete' AND tablename = 'publication_goals') THEN
    CREATE POLICY "pub_goals_delete" ON publication_goals
      FOR DELETE USING (
        owner_id = auth.uid()
        OR workspace_id IN (
          SELECT workspace_id FROM workspace_members
          WHERE user_id = auth.uid() AND role IN ('owner', 'admin')
        )
      );
  END IF;
END
$$;
