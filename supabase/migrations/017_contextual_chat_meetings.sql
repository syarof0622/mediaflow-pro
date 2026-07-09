-- BATCH 25B: Contextual Chat & Meetings Migration

-- 1. Alter existing tables to add context and linking columns
ALTER TABLE chat_channels ADD COLUMN IF NOT EXISTS context_type text;
ALTER TABLE chat_channels ADD COLUMN IF NOT EXISTS context_id uuid;

ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS context_type text;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS context_id uuid;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS linked_entity_type text;
ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS linked_entity_id uuid;

-- 2. Create chat_context_links table
CREATE TABLE IF NOT EXISTS chat_context_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE CASCADE,
  message_id uuid REFERENCES chat_messages(id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  created_at timestamptz DEFAULT now()
);

-- 3. Create meetings table
CREATE TABLE IF NOT EXISTS meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES campaigns(id) ON DELETE SET NULL,
  media_program_id uuid REFERENCES media_programs(id) ON DELETE SET NULL,
  task_id uuid REFERENCES content_tasks(id) ON DELETE SET NULL,
  channel_id uuid REFERENCES chat_channels(id) ON DELETE SET NULL,
  created_by uuid REFERENCES profiles(id) ON DELETE SET NULL,
  title text NOT NULL,
  description text,
  agenda text,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  timezone text DEFAULT 'Asia/Jakarta',
  meeting_url text,
  location text,
  status text DEFAULT 'scheduled',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 4. Create meeting_participants table
CREATE TABLE IF NOT EXISTS meeting_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  meeting_id uuid REFERENCES meetings(id) ON DELETE CASCADE,
  user_id uuid REFERENCES profiles(id) ON DELETE CASCADE,
  response_status text DEFAULT 'pending',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT meeting_participants_meeting_user_key UNIQUE (meeting_id, user_id)
);

-- 5. Create Indexes for Optimal Query Performance
CREATE INDEX IF NOT EXISTS idx_chat_channels_workspace_id ON chat_channels(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_channels_context_type ON chat_channels(context_type);
CREATE INDEX IF NOT EXISTS idx_chat_channels_context_id ON chat_channels(context_id);

CREATE INDEX IF NOT EXISTS idx_chat_messages_workspace_id ON chat_messages(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_channel_id ON chat_messages(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_context_type ON chat_messages(context_type);
CREATE INDEX IF NOT EXISTS idx_chat_messages_context_id ON chat_messages(context_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_linked_entity_type ON chat_messages(linked_entity_type);
CREATE INDEX IF NOT EXISTS idx_chat_messages_linked_entity_id ON chat_messages(linked_entity_id);

CREATE INDEX IF NOT EXISTS idx_chat_context_links_workspace_id ON chat_context_links(workspace_id);
CREATE INDEX IF NOT EXISTS idx_chat_context_links_channel_id ON chat_context_links(channel_id);
CREATE INDEX IF NOT EXISTS idx_chat_context_links_entity_type ON chat_context_links(entity_type);
CREATE INDEX IF NOT EXISTS idx_chat_context_links_entity_id ON chat_context_links(entity_id);

CREATE INDEX IF NOT EXISTS idx_meetings_workspace_id ON meetings(workspace_id);
CREATE INDEX IF NOT EXISTS idx_meetings_campaign_id ON meetings(campaign_id);
CREATE INDEX IF NOT EXISTS idx_meetings_media_program_id ON meetings(media_program_id);
CREATE INDEX IF NOT EXISTS idx_meetings_task_id ON meetings(task_id);
CREATE INDEX IF NOT EXISTS idx_meetings_channel_id ON meetings(channel_id);
CREATE INDEX IF NOT EXISTS idx_meetings_start_time ON meetings(start_time);

CREATE INDEX IF NOT EXISTS idx_meeting_participants_meeting_id ON meeting_participants(meeting_id);
CREATE INDEX IF NOT EXISTS idx_meeting_participants_user_id ON meeting_participants(user_id);

-- 6. Helper Functions for Media Programs and Context Check
CREATE OR REPLACE FUNCTION public.can_access_media_program(program_uuid uuid, user_uuid uuid)
RETURNS BOOLEAN AS $$
DECLARE
  v_workspace_id uuid;
  v_owner_id uuid;
BEGIN
  -- Get program details
  SELECT workspace_id, owner_id INTO v_workspace_id, v_owner_id
  FROM public.media_programs
  WHERE id = program_uuid;

  -- If program not found
  IF v_workspace_id IS NULL THEN
    RETURN FALSE;
  END IF;

  -- 1. Workspace member can access
  IF public.is_workspace_member(v_workspace_id, user_uuid) THEN
    RETURN TRUE;
  END IF;

  -- 2. User owns the program
  IF v_owner_id = user_uuid THEN
    RETURN TRUE;
  END IF;

  -- 3. Program includes campaigns user can access
  IF EXISTS (
    SELECT 1 FROM public.media_program_campaigns mpc
    WHERE mpc.media_program_id = program_uuid
      AND public.can_access_campaign(mpc.campaign_id, user_uuid)
  ) THEN
    RETURN TRUE;
  END IF;

  RETURN FALSE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

CREATE OR REPLACE FUNCTION public.can_access_chat_context(
  workspace_uuid uuid,
  context_type text,
  context_id uuid,
  user_uuid uuid
)
RETURNS BOOLEAN AS $$
BEGIN
  IF context_type = 'workspace' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = workspace_uuid 
        AND wm.user_id = user_uuid 
        AND wm.status = 'active'
    );
  ELSIF context_type = 'campaign' THEN
    RETURN public.can_access_campaign(context_id, user_uuid);
  ELSIF context_type = 'media_program' THEN
    RETURN public.can_access_media_program(context_id, user_uuid);
  ELSIF context_type = 'task' THEN
    RETURN public.can_access_task(context_id, user_uuid);
  ELSIF context_type = 'team' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = context_id
        AND tm.user_id = user_uuid
    ) OR public.is_workspace_editor(workspace_uuid, user_uuid);
  ELSIF context_type = 'private' THEN
    RETURN EXISTS (
      SELECT 1 FROM public.workspace_members wm
      WHERE wm.workspace_id = workspace_uuid 
        AND wm.user_id = user_uuid 
        AND wm.status = 'active'
    );
  ELSE
    RETURN FALSE;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- 7. Enable RLS and setup Policies
ALTER TABLE chat_context_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE meeting_participants ENABLE ROW LEVEL SECURITY;

-- Rebuild chat_channels policies to support contextual checks
DROP POLICY IF EXISTS chat_channels_select ON chat_channels;
CREATE POLICY chat_channels_select ON chat_channels
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm 
      WHERE wm.workspace_id = chat_channels.workspace_id 
        AND wm.user_id = auth.uid() 
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR EXISTS (
      SELECT 1 FROM chat_channel_members ccm 
      WHERE ccm.channel_id = chat_channels.id 
        AND ccm.user_id = auth.uid()
    )
    OR (
      channel_type = 'workspace' 
      AND is_private = false 
      AND EXISTS (
        SELECT 1 FROM workspace_members wm 
        WHERE wm.workspace_id = chat_channels.workspace_id 
          AND wm.user_id = auth.uid()
      )
    )
    OR (
      channel_type = 'campaign'
      AND campaign_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM campaign_members cm
        WHERE cm.campaign_id = chat_channels.campaign_id
          AND cm.user_id = auth.uid()
      )
    )
    OR (
      channel_type = 'team'
      AND team_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM team_members tm
        WHERE tm.team_id = chat_channels.team_id
          AND tm.user_id = auth.uid()
      )
    )
    OR (
      context_type IS NOT NULL 
      AND context_id IS NOT NULL
      AND public.can_access_chat_context(workspace_id, context_type, context_id, auth.uid())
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
    AND (
      context_type IS NULL
      OR public.can_access_chat_context(workspace_id, context_type, context_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channels_delete ON chat_channels;
CREATE POLICY chat_channels_delete ON chat_channels
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM workspace_members wm
      WHERE wm.workspace_id = chat_channels.workspace_id
        AND wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR created_by = auth.uid()
  );

-- chat_context_links Policies
DROP POLICY IF EXISTS chat_context_links_select ON chat_context_links;
CREATE POLICY chat_context_links_select ON chat_context_links
  FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM chat_channels cc WHERE cc.id = channel_id)
  );

DROP POLICY IF EXISTS chat_context_links_insert ON chat_context_links;
CREATE POLICY chat_context_links_insert ON chat_context_links
  FOR INSERT
  WITH CHECK (
    EXISTS (SELECT 1 FROM chat_channels cc WHERE cc.id = channel_id)
    AND (
      (entity_type = 'campaign' AND public.can_access_campaign(entity_id, auth.uid())) OR
      (entity_type = 'media_program' AND public.can_access_media_program(entity_id, auth.uid())) OR
      (entity_type = 'task' AND public.can_access_task(entity_id, auth.uid())) OR
      (entity_type = 'meeting' AND EXISTS (
        SELECT 1 FROM public.meetings m 
        WHERE m.id = entity_id 
          AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
      ))
    )
  );

DROP POLICY IF EXISTS chat_context_links_delete ON chat_context_links;
CREATE POLICY chat_context_links_delete ON chat_context_links
  FOR DELETE
  USING (
    created_by = auth.uid()
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

-- meetings Policies
DROP POLICY IF EXISTS meetings_select ON meetings;
CREATE POLICY meetings_select ON meetings
  FOR SELECT
  USING (
    EXISTS (SELECT 1 FROM public.meeting_participants mp WHERE mp.meeting_id = meetings.id AND mp.user_id = auth.uid())
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
    OR (media_program_id IS NOT NULL AND public.can_access_media_program(media_program_id, auth.uid()))
    OR (task_id IS NOT NULL AND public.can_access_task(task_id, auth.uid()))
    OR (channel_id IS NOT NULL AND EXISTS (SELECT 1 FROM chat_channels cc WHERE cc.id = channel_id))
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

DROP POLICY IF EXISTS meetings_insert ON meetings;
CREATE POLICY meetings_insert ON meetings
  FOR INSERT
  WITH CHECK (
    created_by = auth.uid()
    AND (
      (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid())) OR
      (media_program_id IS NOT NULL AND public.can_access_media_program(media_program_id, auth.uid())) OR
      (task_id IS NOT NULL AND public.can_access_task(task_id, auth.uid())) OR
      (campaign_id IS NULL AND media_program_id IS NULL AND task_id IS NULL AND public.is_workspace_member(workspace_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS meetings_update ON meetings;
CREATE POLICY meetings_update ON meetings
  FOR UPDATE
  USING (
    created_by = auth.uid()
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

DROP POLICY IF EXISTS meetings_delete ON meetings;
CREATE POLICY meetings_delete ON meetings
  FOR DELETE
  USING (
    created_by = auth.uid()
    OR public.is_workspace_editor(workspace_id, auth.uid())
  );

-- meeting_participants Policies
DROP POLICY IF EXISTS meeting_participants_select ON meeting_participants;
CREATE POLICY meeting_participants_select ON meeting_participants
  FOR SELECT
  USING (
    user_id = auth.uid()
    OR public.is_workspace_member(workspace_id, auth.uid())
  );

DROP POLICY IF EXISTS meeting_participants_insert ON meeting_participants;
CREATE POLICY meeting_participants_insert ON meeting_participants
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id
        AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS meeting_participants_update ON meeting_participants;
CREATE POLICY meeting_participants_update ON meeting_participants
  FOR UPDATE
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id
        AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
    )
  );

DROP POLICY IF EXISTS meeting_participants_delete ON meeting_participants;
CREATE POLICY meeting_participants_delete ON meeting_participants
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM public.meetings m
      WHERE m.id = meeting_id
        AND (m.created_by = auth.uid() OR public.is_workspace_editor(m.workspace_id, auth.uid()))
    )
  );

-- 8. Add Tables to Realtime Replication
do $$
begin
  begin
    alter publication supabase_realtime add table meetings;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table meeting_participants;
  exception
    when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table chat_context_links;
  exception
    when duplicate_object then null;
  end;
end $$;
