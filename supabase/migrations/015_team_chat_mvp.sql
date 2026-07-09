-- BATCH 25A: Team Chat / Workspace Chat MVP Migration

-- 1. Create chat_channels Table
CREATE TABLE IF NOT EXISTS chat_channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES campaigns(id) ON DELETE CASCADE,
  team_id uuid REFERENCES teams(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text,
  channel_type text DEFAULT 'workspace',
  is_private boolean DEFAULT false,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 2. Create chat_channel_members Table
CREATE TABLE IF NOT EXISTS chat_channel_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  role text DEFAULT 'member',
  muted boolean DEFAULT false,
  last_read_at timestamptz,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT chat_channel_members_channel_user_key UNIQUE (channel_id, user_id)
);

-- 3. Create chat_messages Table
CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE CASCADE,
  sender_id uuid REFERENCES profiles(id) ON DELETE SET NULL,
  content text NOT NULL,
  message_type text DEFAULT 'text',
  metadata jsonb DEFAULT '{}'::jsonb,
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz DEFAULT now()
);

-- 4. Create chat_message_reactions Table
CREATE TABLE IF NOT EXISTS chat_message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid REFERENCES chat_messages(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT chat_message_reactions_msg_user_emoji_key UNIQUE (message_id, user_id, emoji)
);

-- 5. Create Indexes for Optimal Query Performance
CREATE INDEX IF NOT EXISTS idx_chat_channels_workspace ON chat_channels(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_channels_campaign ON chat_channels(campaign_id) WHERE campaign_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_channels_team ON chat_channels(team_id) WHERE team_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_chat_channel_members_channel ON chat_channel_members(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_channel_members_user ON chat_channel_members(user_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_workspace ON chat_messages(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_channel ON chat_messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON chat_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_created ON chat_messages(created_at);
CREATE INDEX IF NOT EXISTS idx_chat_message_reactions_msg ON chat_message_reactions(message_id);

-- 6. Enable Row Level Security (RLS)
ALTER TABLE chat_channels ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_channel_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_message_reactions ENABLE ROW LEVEL SECURITY;

-- 7. Define RLS Policies for chat_channels
DROP POLICY IF EXISTS chat_channels_select ON chat_channels;
CREATE POLICY chat_channels_select ON chat_channels
  FOR SELECT
  USING (
    -- Workspace owners/admins/editors see all channels in their workspace
    EXISTS (
      SELECT 1 FROM workspace_members wm 
      WHERE wm.workspace_id = chat_channels.workspace_id 
        AND wm.user_id = auth.uid() 
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    -- Explicit channel members
    OR EXISTS (
      SELECT 1 FROM chat_channel_members ccm 
      WHERE ccm.channel_id = chat_channels.id 
        AND ccm.user_id = auth.uid()
    )
    -- Non-private workspace channels for any workspace member
    OR (
      channel_type = 'workspace' 
      AND is_private = false 
      AND EXISTS (
        SELECT 1 FROM workspace_members wm 
        WHERE wm.workspace_id = chat_channels.workspace_id 
          AND wm.user_id = auth.uid()
      )
    )
    -- Campaign channels for campaign members
    OR (
      channel_type = 'campaign'
      AND campaign_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM campaign_members cm
        WHERE cm.campaign_id = chat_channels.campaign_id
          AND cm.user_id = auth.uid()
      )
    )
    -- Team channels for team members
    OR (
      channel_type = 'team'
      AND team_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM team_members tm
        WHERE tm.team_id = chat_channels.team_id
          AND tm.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS chat_channels_insert ON chat_channels;
CREATE POLICY chat_channels_insert ON chat_channels
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor', 'member')
    )
  );

DROP POLICY IF EXISTS chat_channels_update ON chat_channels;
CREATE POLICY chat_channels_update ON chat_channels
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR (created_by = auth.uid())
  );

DROP POLICY IF EXISTS chat_channels_delete ON chat_channels;
CREATE POLICY chat_channels_delete ON chat_channels
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- 8. Define RLS Policies for chat_channel_members
DROP POLICY IF EXISTS chat_channel_members_select ON chat_channel_members;
CREATE POLICY chat_channel_members_select ON chat_channel_members
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS chat_channel_members_insert ON chat_channel_members;
CREATE POLICY chat_channel_members_insert ON chat_channel_members
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
  );

DROP POLICY IF EXISTS chat_channel_members_update ON chat_channel_members;
CREATE POLICY chat_channel_members_update ON chat_channel_members
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
  );

DROP POLICY IF EXISTS chat_channel_members_delete ON chat_channel_members;
CREATE POLICY chat_channel_members_delete ON chat_channel_members
  FOR DELETE
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channel_members.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
  );

-- 9. Define RLS Policies for chat_messages
DROP POLICY IF EXISTS chat_messages_select ON chat_messages;
CREATE POLICY chat_messages_select ON chat_messages
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM chat_channels cc
      WHERE cc.id = chat_messages.channel_id
    )
  );

DROP POLICY IF EXISTS chat_messages_insert ON chat_messages;
CREATE POLICY chat_messages_insert ON chat_messages
  FOR INSERT
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM chat_channels cc
      WHERE cc.id = chat_messages.channel_id
    )
  );

DROP POLICY IF EXISTS chat_messages_update ON chat_messages;
CREATE POLICY chat_messages_update ON chat_messages
  FOR UPDATE
  USING (
    sender_id = auth.uid()
  );

DROP POLICY IF EXISTS chat_messages_delete ON chat_messages;
CREATE POLICY chat_messages_delete ON chat_messages
  FOR DELETE
  USING (
    sender_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_messages.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin')
    )
  );

-- 10. Define RLS Policies for chat_message_reactions
DROP POLICY IF EXISTS chat_message_reactions_select ON chat_message_reactions;
CREATE POLICY chat_message_reactions_select ON chat_message_reactions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM chat_messages cm
      WHERE cm.id = chat_message_reactions.message_id
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_insert ON chat_message_reactions;
CREATE POLICY chat_message_reactions_insert ON chat_message_reactions
  FOR INSERT
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM chat_messages cm
      WHERE cm.id = chat_message_reactions.message_id
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_delete ON chat_message_reactions;
CREATE POLICY chat_message_reactions_delete ON chat_message_reactions
  FOR DELETE
  USING (
    user_id = auth.uid()
  );

-- 11. Enable Realtime Replication
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

do $$
begin
  begin
    alter publication supabase_realtime add table chat_messages;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table chat_message_reactions;
  exception
    when duplicate_object then null;
  end;
end $$;
