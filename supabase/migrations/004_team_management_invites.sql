-- =============================================
-- 004: Team Management & Invites
-- Safe additive migration — uses IF NOT EXISTS everywhere
-- =============================================

-- Step 1: Create teams table
CREATE TABLE IF NOT EXISTS teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT '#6366f1',
  icon TEXT,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_teams_workspace_id ON teams(workspace_id);
CREATE INDEX IF NOT EXISTS idx_teams_created_by ON teams(created_by);

-- Step 2: Create team_members table
CREATE TABLE IF NOT EXISTS team_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'member',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(team_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_team_members_workspace_id ON team_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_team_members_team_id ON team_members(team_id);
CREATE INDEX IF NOT EXISTS idx_team_members_user_id ON team_members(user_id);
CREATE INDEX IF NOT EXISTS idx_team_members_role ON team_members(role);

-- Step 3: Create campaign_members table
CREATE TABLE IF NOT EXISTS campaign_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'viewer',
  source TEXT DEFAULT 'manual',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(campaign_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_members_workspace_id ON campaign_members(workspace_id);
CREATE INDEX IF NOT EXISTS idx_campaign_members_campaign_id ON campaign_members(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_members_user_id ON campaign_members(user_id);
CREATE INDEX IF NOT EXISTS idx_campaign_members_role ON campaign_members(role);

-- Step 4: Create campaign_teams table
CREATE TABLE IF NOT EXISTS campaign_teams (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE,
  role TEXT DEFAULT 'viewer',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(campaign_id, team_id)
);

CREATE INDEX IF NOT EXISTS idx_campaign_teams_workspace_id ON campaign_teams(workspace_id);
CREATE INDEX IF NOT EXISTS idx_campaign_teams_campaign_id ON campaign_teams(campaign_id);
CREATE INDEX IF NOT EXISTS idx_campaign_teams_team_id ON campaign_teams(team_id);

-- Step 5: Create invite_links table
CREATE TABLE IF NOT EXISTS invite_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE CASCADE NULL,
  team_id UUID REFERENCES teams(id) ON DELETE CASCADE NULL,
  created_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  token TEXT UNIQUE NOT NULL,
  invite_type TEXT NOT NULL DEFAULT 'workspace',
  role TEXT DEFAULT 'member',
  require_login BOOLEAN DEFAULT TRUE,
  max_uses INTEGER,
  use_count INTEGER DEFAULT 0,
  expires_at TIMESTAMPTZ,
  disabled BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_invite_links_workspace_id ON invite_links(workspace_id);
CREATE INDEX IF NOT EXISTS idx_invite_links_token ON invite_links(token);
CREATE INDEX IF NOT EXISTS idx_invite_links_campaign_id ON invite_links(campaign_id);
CREATE INDEX IF NOT EXISTS idx_invite_links_team_id ON invite_links(team_id);
CREATE INDEX IF NOT EXISTS idx_invite_links_disabled ON invite_links(disabled);
CREATE INDEX IF NOT EXISTS idx_invite_links_expires_at ON invite_links(expires_at);

-- Step 6: Create invite_acceptances table
CREATE TABLE IF NOT EXISTS invite_acceptances (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invite_link_id UUID REFERENCES invite_links(id) ON DELETE CASCADE,
  workspace_id UUID REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES campaigns(id) ON DELETE SET NULL,
  team_id UUID REFERENCES teams(id) ON DELETE SET NULL,
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  accepted_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(invite_link_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_invite_acceptances_invite_link_id ON invite_acceptances(invite_link_id);
CREATE INDEX IF NOT EXISTS idx_invite_acceptances_user_id ON invite_acceptances(user_id);
CREATE INDEX IF NOT EXISTS idx_invite_acceptances_workspace_id ON invite_acceptances(workspace_id);

-- =============================================
-- RLS Policies
-- =============================================

ALTER TABLE teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE team_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE campaign_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE invite_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE invite_acceptances ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- Teams
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_select' AND tablename = 'teams') THEN
    CREATE POLICY "teams_select" ON teams FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_insert' AND tablename = 'teams') THEN
    CREATE POLICY "teams_insert" ON teams FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_update' AND tablename = 'teams') THEN
    CREATE POLICY "teams_update" ON teams FOR UPDATE USING (created_by = auth.uid() OR workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'teams_delete' AND tablename = 'teams') THEN
    CREATE POLICY "teams_delete" ON teams FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;

  -- Team Members
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_select' AND tablename = 'team_members') THEN
    CREATE POLICY "team_members_select" ON team_members FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_insert' AND tablename = 'team_members') THEN
    CREATE POLICY "team_members_insert" ON team_members FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_update' AND tablename = 'team_members') THEN
    CREATE POLICY "team_members_update" ON team_members FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'team_members_delete' AND tablename = 'team_members') THEN
    CREATE POLICY "team_members_delete" ON team_members FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;

  -- Campaign Members
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_select' AND tablename = 'campaign_members') THEN
    CREATE POLICY "campaign_members_select" ON campaign_members FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_insert' AND tablename = 'campaign_members') THEN
    CREATE POLICY "campaign_members_insert" ON campaign_members FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_update' AND tablename = 'campaign_members') THEN
    CREATE POLICY "campaign_members_update" ON campaign_members FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_members_delete' AND tablename = 'campaign_members') THEN
    CREATE POLICY "campaign_members_delete" ON campaign_members FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;

  -- Campaign Teams
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_select' AND tablename = 'campaign_teams') THEN
    CREATE POLICY "campaign_teams_select" ON campaign_teams FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_insert' AND tablename = 'campaign_teams') THEN
    CREATE POLICY "campaign_teams_insert" ON campaign_teams FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_update' AND tablename = 'campaign_teams') THEN
    CREATE POLICY "campaign_teams_update" ON campaign_teams FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'campaign_teams_delete' AND tablename = 'campaign_teams') THEN
    CREATE POLICY "campaign_teams_delete" ON campaign_teams FOR DELETE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;

  -- Invite Links
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_links_select' AND tablename = 'invite_links') THEN
    CREATE POLICY "invite_links_select" ON invite_links FOR SELECT USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid()));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_links_insert' AND tablename = 'invite_links') THEN
    CREATE POLICY "invite_links_insert" ON invite_links FOR INSERT WITH CHECK (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_links_update' AND tablename = 'invite_links') THEN
    CREATE POLICY "invite_links_update" ON invite_links FOR UPDATE USING (workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin', 'editor')));
  END IF;

  -- Invite Acceptances
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_acceptances_select' AND tablename = 'invite_acceptances') THEN
    CREATE POLICY "invite_acceptances_select" ON invite_acceptances FOR SELECT USING (user_id = auth.uid() OR workspace_id IN (SELECT workspace_id FROM workspace_members WHERE user_id = auth.uid() AND role IN ('owner', 'admin')));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'invite_acceptances_insert' AND tablename = 'invite_acceptances') THEN
    CREATE POLICY "invite_acceptances_insert" ON invite_acceptances FOR INSERT WITH CHECK (user_id = auth.uid());
  END IF;
END
$$;

-- =============================================
-- RPC Function to safely validate tokens
-- =============================================

CREATE OR REPLACE FUNCTION validate_invite_token(invite_token text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  invite_record RECORD;
  result json;
BEGIN
  SELECT 
    i.id,
    i.workspace_id,
    w.name as workspace_name,
    i.campaign_id,
    c.name as campaign_name,
    i.team_id,
    t.name as team_name,
    i.invite_type,
    i.role,
    i.disabled,
    i.expires_at,
    i.use_count,
    i.max_uses,
    i.require_login
  INTO invite_record
  FROM invite_links i
  LEFT JOIN workspaces w ON w.id = i.workspace_id
  LEFT JOIN campaigns c ON c.id = i.campaign_id
  LEFT JOIN teams t ON t.id = i.team_id
  WHERE i.token = invite_token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN json_build_object('valid', false, 'reason', 'not_found');
  END IF;

  IF invite_record.disabled THEN
    RETURN json_build_object('valid', false, 'reason', 'disabled');
  END IF;

  IF invite_record.expires_at IS NOT NULL AND invite_record.expires_at < NOW() THEN
    RETURN json_build_object('valid', false, 'reason', 'expired');
  END IF;

  IF invite_record.max_uses IS NOT NULL AND invite_record.use_count >= invite_record.max_uses THEN
    RETURN json_build_object('valid', false, 'reason', 'max_uses_reached');
  END IF;

  RETURN json_build_object(
    'valid', true,
    'id', invite_record.id,
    'invite_type', invite_record.invite_type,
    'workspace_id', invite_record.workspace_id,
    'workspace_name', invite_record.workspace_name,
    'campaign_id', invite_record.campaign_id,
    'campaign_name', invite_record.campaign_name,
    'team_id', invite_record.team_id,
    'team_name', invite_record.team_name,
    'role', invite_record.role,
    'require_login', invite_record.require_login
  );
END;
$$;
