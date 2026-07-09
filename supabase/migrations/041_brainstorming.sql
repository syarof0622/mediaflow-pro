-- Migration for Brainstorming Feature
-- Creates the brainstorming_boards table and sets up Row Level Security (RLS)

CREATE TABLE IF NOT EXISTS brainstorming_boards (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  workspace_id UUID NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  nodes JSONB DEFAULT '[]'::jsonb,
  edges JSONB DEFAULT '[]'::jsonb,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE brainstorming_boards ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can view brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can view brainstorming boards in their workspace"
ON brainstorming_boards FOR SELECT
USING (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Policy: Users can insert brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can insert brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can insert brainstorming boards in their workspace"
ON brainstorming_boards FOR INSERT
WITH CHECK (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Policy: Users can update brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can update brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can update brainstorming boards in their workspace"
ON brainstorming_boards FOR UPDATE
USING (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
))
WITH CHECK (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Policy: Users can delete brainstorming boards in their workspace
DROP POLICY IF EXISTS "Users can delete brainstorming boards in their workspace" ON brainstorming_boards;
CREATE POLICY "Users can delete brainstorming boards in their workspace"
ON brainstorming_boards FOR DELETE
USING (workspace_id IN (
  SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()
));

-- Force Supabase to reload schema cache
NOTIFY pgrst, 'reload schema';
