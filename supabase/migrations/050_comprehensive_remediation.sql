-- MediaFlow Pro comprehensive remediation (additive / re-runnable)
-- Fixes private-chat isolation, missing chat RPCs, workspace bootstrap drift,
-- log/ticket spoofing, context-channel races, and public Supabase buckets.

-- ---------------------------------------------------------------------------
-- 1. Workspace/bootstrap functions missing from some installer bundles
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_global_license_status()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  valid_plan text;
BEGIN
  SELECT license_plan INTO valid_plan
  FROM public.workspaces
  WHERE license_status = 'valid'
  ORDER BY created_at
  LIMIT 1;

  RETURN CASE
    WHEN valid_plan IS NULL THEN json_build_object('valid', false)
    ELSE json_build_object('valid', true, 'plan', valid_plan)
  END;
END;
$$;

REVOKE ALL ON FUNCTION public.get_global_license_status() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_global_license_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_my_workspace()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_workspace_id uuid;
  v_workspace_name text;
  v_workspace_slug text;
  v_result json;
  v_profile record;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id, email, full_name INTO v_profile
  FROM public.profiles
  WHERE id = v_user_id;

  -- Reuse an invited workspace instead of silently creating an empty personal
  -- workspace. Prefer owner/admin roles and then the oldest membership.
  SELECT workspace_id INTO v_workspace_id
  FROM public.workspace_members
  WHERE user_id = v_user_id AND status = 'active'
  ORDER BY
    CASE role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 WHEN 'editor' THEN 3 ELSE 4 END,
    created_at ASC
  LIMIT 1;

  IF v_workspace_id IS NULL THEN
    IF v_profile.id IS NULL THEN
      RAISE EXCEPTION 'Profile not found';
    END IF;

    v_workspace_name := COALESCE(NULLIF(v_profile.full_name, ''), split_part(v_profile.email, '@', 1), 'User') || '''s Workspace';
    v_workspace_slug := lower(regexp_replace(COALESCE(NULLIF(v_profile.full_name, ''), split_part(v_profile.email, '@', 1), 'workspace'), '[^a-zA-Z0-9]', '-', 'g'))
      || '-' || extract(epoch from clock_timestamp())::bigint;

    INSERT INTO public.workspaces (name, slug, owner_id)
    VALUES (v_workspace_name, v_workspace_slug, v_user_id)
    RETURNING id INTO v_workspace_id;

    INSERT INTO public.workspace_members (workspace_id, user_id, role, status, invite_source)
    VALUES (v_workspace_id, v_user_id, 'owner', 'active', 'self_registered')
    ON CONFLICT (workspace_id, user_id) DO UPDATE
      SET role = 'owner', status = 'active';
  END IF;

  SELECT row_to_json(result_row) INTO v_result
  FROM (
    SELECT workspace.*, member.role AS member_role
    FROM public.workspaces workspace
    JOIN public.workspace_members member
      ON member.workspace_id = workspace.id
     AND member.user_id = v_user_id
     AND member.status = 'active'
    WHERE workspace.id = v_workspace_id
  ) result_row;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_my_workspace() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_my_workspace() TO authenticated;

CREATE OR REPLACE FUNCTION public.handle_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
  SET
    email = NEW.email,
    full_name = COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), full_name, split_part(NEW.email, '@', 1)),
    avatar_url = COALESCE(NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''), avatar_url),
    updated_at = now()
  WHERE id = NEW.id;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_updated ON auth.users;
CREATE TRIGGER on_auth_user_updated
  AFTER UPDATE OF email, raw_user_meta_data ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_user_update();

-- ---------------------------------------------------------------------------
-- 2. Chat authorization helpers and strict private-channel RLS
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.can_access_chat_channel(channel_uuid uuid, user_uuid uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  channel_record public.chat_channels%ROWTYPE;
BEGIN
  IF user_uuid IS NULL THEN
    RETURN false;
  END IF;

  SELECT * INTO channel_record
  FROM public.chat_channels
  WHERE id = channel_uuid;

  IF channel_record.id IS NULL THEN
    RETURN false;
  END IF;

  -- Private means participants only. Workspace roles never bypass this branch.
  IF channel_record.channel_type = 'private' OR channel_record.is_private THEN
    RETURN EXISTS (
      SELECT 1 FROM public.chat_channel_members member
      WHERE member.channel_id = channel_uuid AND member.user_id = user_uuid
    );
  END IF;

  IF public.is_workspace_editor(channel_record.workspace_id, user_uuid) THEN
    RETURN true;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.chat_channel_members member
    WHERE member.channel_id = channel_uuid AND member.user_id = user_uuid
  ) THEN
    RETURN true;
  END IF;

  IF channel_record.channel_type = 'workspace' THEN
    RETURN public.is_workspace_member(channel_record.workspace_id, user_uuid);
  END IF;

  IF channel_record.channel_type = 'campaign' AND channel_record.campaign_id IS NOT NULL THEN
    RETURN public.can_access_campaign(channel_record.campaign_id, user_uuid);
  END IF;

  IF channel_record.channel_type = 'team' AND channel_record.team_id IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM public.team_members team_member
      WHERE team_member.team_id = channel_record.team_id AND team_member.user_id = user_uuid
    );
  END IF;

  IF channel_record.context_type IS NOT NULL AND channel_record.context_id IS NOT NULL THEN
    RETURN public.can_access_chat_context(
      channel_record.workspace_id,
      channel_record.context_type,
      channel_record.context_id,
      user_uuid
    );
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.can_access_chat_channel(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_access_chat_channel(uuid, uuid) TO authenticated;

DROP POLICY IF EXISTS chat_channels_select ON public.chat_channels;
CREATE POLICY chat_channels_select ON public.chat_channels
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(id, auth.uid()));

DROP POLICY IF EXISTS chat_channels_insert ON public.chat_channels;
CREATE POLICY chat_channels_insert ON public.chat_channels
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND channel_type <> 'private'
    AND is_private = false
    AND public.is_workspace_member(workspace_id, auth.uid())
    AND (
      context_type IS NULL
      OR public.can_access_chat_context(workspace_id, context_type, context_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channels_update ON public.chat_channels;
CREATE POLICY chat_channels_update ON public.chat_channels
  FOR UPDATE TO authenticated
  USING (
    public.can_access_chat_channel(id, auth.uid())
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  )
  WITH CHECK (
    workspace_id IS NOT NULL
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  );

DROP POLICY IF EXISTS chat_channels_delete ON public.chat_channels;
CREATE POLICY chat_channels_delete ON public.chat_channels
  FOR DELETE TO authenticated
  USING (
    public.can_access_chat_channel(id, auth.uid())
    AND (
      ((channel_type = 'private' OR is_private) AND created_by = auth.uid())
      OR ((channel_type <> 'private' AND NOT is_private) AND (
        created_by = auth.uid() OR public.is_workspace_editor(workspace_id, auth.uid())
      ))
    )
  );

CREATE OR REPLACE FUNCTION public.protect_chat_scope_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon')
     AND (
       NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.created_by IS DISTINCT FROM OLD.created_by
       OR NEW.channel_type IS DISTINCT FROM OLD.channel_type
       OR NEW.is_private IS DISTINCT FROM OLD.is_private
       OR NEW.context_type IS DISTINCT FROM OLD.context_type
       OR NEW.context_id IS DISTINCT FROM OLD.context_id
       OR NEW.campaign_id IS DISTINCT FROM OLD.campaign_id
       OR NEW.team_id IS DISTINCT FROM OLD.team_id
     ) THEN
    RAISE EXCEPTION 'Chat channel scope cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_chat_scope ON public.chat_channels;
CREATE TRIGGER protect_chat_scope
  BEFORE UPDATE ON public.chat_channels
  FOR EACH ROW EXECUTE FUNCTION public.protect_chat_scope_columns();

CREATE OR REPLACE FUNCTION public.protect_chat_message_scope_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon')
     AND (
       NEW.workspace_id IS DISTINCT FROM OLD.workspace_id
       OR NEW.channel_id IS DISTINCT FROM OLD.channel_id
       OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
     ) THEN
    RAISE EXCEPTION 'Chat message ownership and scope cannot be changed';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_chat_message_scope ON public.chat_messages;
CREATE TRIGGER protect_chat_message_scope
  BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW EXECUTE FUNCTION public.protect_chat_message_scope_columns();

DROP POLICY IF EXISTS chat_channel_members_select ON public.chat_channel_members;
CREATE POLICY chat_channel_members_select ON public.chat_channel_members
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_channel_members_insert ON public.chat_channel_members;
CREATE POLICY chat_channel_members_insert ON public.chat_channel_members
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND (
          user_id = auth.uid()
          OR public.is_workspace_editor(channel.workspace_id, auth.uid())
        )
    )
  );

DROP POLICY IF EXISTS chat_channel_members_update ON public.chat_channel_members;
CREATE POLICY chat_channel_members_update ON public.chat_channel_members
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_editor(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_channel_members_delete ON public.chat_channel_members;
CREATE POLICY chat_channel_members_delete ON public.chat_channel_members
  FOR DELETE TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_editor(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_messages_select ON public.chat_messages;
CREATE POLICY chat_messages_select ON public.chat_messages
  FOR SELECT TO authenticated
  USING (public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_messages_insert ON public.chat_messages;
CREATE POLICY chat_messages_insert ON public.chat_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.can_access_chat_channel(channel_id, auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id AND channel.workspace_id = workspace_id
    )
  );

DROP POLICY IF EXISTS chat_messages_update ON public.chat_messages;
CREATE POLICY chat_messages_update ON public.chat_messages
  FOR UPDATE TO authenticated
  USING (sender_id = auth.uid() AND public.can_access_chat_channel(channel_id, auth.uid()))
  WITH CHECK (sender_id = auth.uid() AND public.can_access_chat_channel(channel_id, auth.uid()));

DROP POLICY IF EXISTS chat_messages_delete ON public.chat_messages;
CREATE POLICY chat_messages_delete ON public.chat_messages
  FOR DELETE TO authenticated
  USING (
    sender_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.chat_channels channel
      WHERE channel.id = channel_id
        AND channel.channel_type <> 'private'
        AND channel.is_private = false
        AND public.is_workspace_admin(channel.workspace_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_select ON public.chat_message_reactions;
CREATE POLICY chat_message_reactions_select ON public.chat_message_reactions
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_messages message
      WHERE message.id = message_id
        AND public.can_access_chat_channel(message.channel_id, auth.uid())
    )
  );

DROP POLICY IF EXISTS chat_message_reactions_insert ON public.chat_message_reactions;
CREATE POLICY chat_message_reactions_insert ON public.chat_message_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.chat_messages message
      WHERE message.id = message_id
        AND public.can_access_chat_channel(message.channel_id, auth.uid())
    )
  );

-- ---------------------------------------------------------------------------
-- 3. Atomic private/context channel creation and message hiding
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_or_create_private_channel(
  p_workspace_id uuid,
  p_target_user_id uuid,
  p_encryption_key text
)
RETURNS public.chat_channels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  private_channel public.chat_channels;
  caller_name text;
  target_name text;
BEGIN
  IF caller_id IS NULL OR p_target_user_id IS NULL OR caller_id = p_target_user_id THEN
    RAISE EXCEPTION 'Invalid private chat participants';
  END IF;

  IF NOT public.is_workspace_member(p_workspace_id, caller_id)
     OR NOT public.is_workspace_member(p_workspace_id, p_target_user_id) THEN
    RAISE EXCEPTION 'Both users must be active workspace members';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_workspace_id::text || ':' || least(caller_id::text, p_target_user_id::text) || ':' || greatest(caller_id::text, p_target_user_id::text),
    0
  ));

  SELECT channel.* INTO private_channel
  FROM public.chat_channels channel
  WHERE channel.workspace_id = p_workspace_id
    AND channel.channel_type = 'private'
    AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
    AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
    AND channel.metadata->'dm_user_ids' ? caller_id::text
    AND channel.metadata->'dm_user_ids' ? p_target_user_id::text
  ORDER BY channel.created_at
  LIMIT 1;

  IF private_channel.id IS NULL THEN
    SELECT COALESCE(NULLIF(full_name, ''), 'User') INTO caller_name FROM public.profiles WHERE id = caller_id;
    SELECT COALESCE(NULLIF(full_name, ''), 'User') INTO target_name FROM public.profiles WHERE id = p_target_user_id;

    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by, context_type, context_id, metadata
    ) VALUES (
      p_workspace_id,
      split_part(caller_name, ' ', 1) || ' & ' || split_part(target_name, ' ', 1),
      'Direct message thread',
      'private',
      true,
      caller_id,
      'private',
      gen_random_uuid(),
      jsonb_build_object(
        'dm_user_ids', jsonb_build_array(caller_id, p_target_user_id),
        'encryption_key', p_encryption_key
      )
    )
    RETURNING * INTO private_channel;
  END IF;

  INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
  VALUES
    (p_workspace_id, private_channel.id, caller_id, 'owner'),
    (p_workspace_id, private_channel.id, p_target_user_id, 'member')
  ON CONFLICT (channel_id, user_id) DO NOTHING;

  RETURN private_channel;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_private_channel(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_or_create_context_channel(
  p_workspace_id uuid,
  p_context_type text,
  p_context_id uuid,
  p_name text,
  p_description text,
  p_channel_type text,
  p_campaign_id uuid DEFAULT NULL,
  p_team_id uuid DEFAULT NULL,
  p_encryption_key text DEFAULT NULL
)
RETURNS public.chat_channels
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  context_channel public.chat_channels;
BEGIN
  IF caller_id IS NULL OR p_context_id IS NULL OR p_context_type IS NULL THEN
    RAISE EXCEPTION 'Invalid chat context';
  END IF;

  IF NOT public.can_access_chat_context(p_workspace_id, p_context_type, p_context_id, caller_id) THEN
    RAISE EXCEPTION 'Chat context access denied';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_workspace_id::text || ':' || p_context_type || ':' || p_context_id::text,
    0
  ));

  SELECT channel.* INTO context_channel
  FROM public.chat_channels channel
  WHERE channel.workspace_id = p_workspace_id
    AND channel.context_type = p_context_type
    AND channel.context_id = p_context_id
    AND channel.channel_type <> 'private'
  ORDER BY channel.created_at
  LIMIT 1;

  IF context_channel.id IS NULL THEN
    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by,
      context_type, context_id, campaign_id, team_id, metadata
    ) VALUES (
      p_workspace_id,
      left(COALESCE(NULLIF(p_name, ''), p_context_type || '-' || left(p_context_id::text, 8)), 50),
      p_description,
      CASE WHEN p_channel_type IN ('workspace', 'campaign', 'team') THEN p_channel_type ELSE 'workspace' END,
      false,
      caller_id,
      p_context_type,
      p_context_id,
      p_campaign_id,
      p_team_id,
      CASE WHEN p_encryption_key IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('encryption_key', p_encryption_key) END
    ) RETURNING * INTO context_channel;
  END IF;

  INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
  VALUES (p_workspace_id, context_channel.id, caller_id, 'member')
  ON CONFLICT (channel_id, user_id) DO NOTHING;

  RETURN context_channel;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_context_channel(uuid, text, uuid, text, text, text, uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_or_create_context_channel(uuid, text, uuid, text, text, text, uuid, uuid, text) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.chat_channels
    WHERE channel_type <> 'private' AND context_type IS NOT NULL AND context_id IS NOT NULL
    GROUP BY workspace_id, context_type, context_id
    HAVING count(*) > 1
  ) THEN
    CREATE UNIQUE INDEX IF NOT EXISTS chat_channels_unique_context
      ON public.chat_channels(workspace_id, context_type, context_id)
      WHERE channel_type <> 'private' AND context_type IS NOT NULL AND context_id IS NOT NULL;
  ELSE
    RAISE NOTICE 'Context channel duplicates exist; application RPC will reuse the oldest channel. Review duplicates before adding the unique index.';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.hide_chat_message(p_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  target_channel_id uuid;
BEGIN
  SELECT channel_id INTO target_channel_id
  FROM public.chat_messages
  WHERE id = p_message_id;

  IF caller_id IS NULL OR target_channel_id IS NULL
     OR NOT public.can_access_chat_channel(target_channel_id, caller_id) THEN
    RAISE EXCEPTION 'Message access denied';
  END IF;

  UPDATE public.chat_messages
  SET metadata = jsonb_set(
    COALESCE(metadata, '{}'::jsonb),
    '{deleted_for}',
    COALESCE(metadata->'deleted_for', '[]'::jsonb) || to_jsonb(caller_id::text),
    true
  )
  WHERE id = p_message_id
    AND NOT (COALESCE(metadata->'deleted_for', '[]'::jsonb) ? caller_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.hide_chat_message(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hide_chat_message(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.hide_chat_channel_history(p_channel_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
BEGIN
  IF caller_id IS NULL OR NOT public.can_access_chat_channel(p_channel_id, caller_id) THEN
    RAISE EXCEPTION 'Channel access denied';
  END IF;

  UPDATE public.chat_messages
  SET metadata = jsonb_set(
    COALESCE(metadata, '{}'::jsonb),
    '{deleted_for}',
    COALESCE(metadata->'deleted_for', '[]'::jsonb) || to_jsonb(caller_id::text),
    true
  )
  WHERE channel_id = p_channel_id
    AND NOT (COALESCE(metadata->'deleted_for', '[]'::jsonb) ? caller_id::text);
END;
$$;

REVOKE ALL ON FUNCTION public.hide_chat_channel_history(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hide_chat_channel_history(uuid) TO authenticated;

-- Repair membership rows for legacy private channels. No message/channel is deleted.
INSERT INTO public.chat_channel_members (workspace_id, channel_id, user_id, role)
SELECT
  channel.workspace_id,
  channel.id,
  participant.user_id,
  CASE WHEN participant.user_id = channel.created_by THEN 'owner' ELSE 'member' END
FROM public.chat_channels channel
CROSS JOIN LATERAL (
  SELECT participant_id::uuid AS user_id
  FROM jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(channel.metadata->'dm_user_ids') = 'array' THEN channel.metadata->'dm_user_ids'
      ELSE '[]'::jsonb
    END
  ) AS participant_ids(participant_id)
) participant
JOIN public.workspace_members workspace_member
  ON workspace_member.workspace_id = channel.workspace_id
 AND workspace_member.user_id = participant.user_id
 AND workspace_member.status = 'active'
WHERE channel.channel_type = 'private'
  AND jsonb_typeof(channel.metadata->'dm_user_ids') = 'array'
  AND jsonb_array_length(channel.metadata->'dm_user_ids') = 2
ON CONFLICT (channel_id, user_id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4. Prevent forged error logs and support tickets
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Users can insert system error logs" ON public.system_error_logs;
CREATE POLICY "Users can insert their own system error logs" ON public.system_error_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND (workspace_id IS NULL OR public.is_workspace_member(workspace_id, auth.uid()))
  );

DROP POLICY IF EXISTS "Authenticated users can insert tickets" ON public.support_tickets;
CREATE POLICY "Users can insert their own tickets" ON public.support_tickets
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND workspace_id IS NOT NULL
    AND public.is_workspace_member(workspace_id, auth.uid())
  );

CREATE TABLE IF NOT EXISTS public.integration_request_log (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
  operation text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS integration_request_log_lookup
  ON public.integration_request_log(workspace_id, user_id, operation, created_at DESC);

ALTER TABLE public.integration_request_log ENABLE ROW LEVEL SECURITY;
-- Deliberately no client policies: only service-role Edge Functions use this table.

CREATE TABLE IF NOT EXISTS public.user_integration_secrets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider text NOT NULL,
  api_key text,
  relay_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  relay_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(workspace_id, user_id, provider)
);

ALTER TABLE public.user_integration_secrets ENABLE ROW LEVEL SECURITY;
-- Deliberately no direct client policies. Credentials are written via the
-- narrow SECURITY DEFINER RPC and read only by the server-side AI proxy.

CREATE OR REPLACE FUNCTION public.set_my_gemini_credentials(
  p_workspace_id uuid,
  p_api_key text,
  p_relay_keys jsonb DEFAULT NULL,
  p_relay_enabled boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  normalized_key text := NULLIF(btrim(COALESCE(p_api_key, '')), '');
  normalized_relay jsonb := CASE
    WHEN p_relay_keys IS NULL THEN NULL
    WHEN jsonb_typeof(p_relay_keys) = 'array' THEN p_relay_keys
    ELSE '[]'::jsonb
  END;
BEGIN
  IF caller_id IS NULL OR NOT public.is_workspace_member(p_workspace_id, caller_id) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;

  IF normalized_key IS NOT NULL AND length(normalized_key) < 10 THEN
    RAISE EXCEPTION 'Invalid Gemini API key';
  END IF;

  INSERT INTO public.user_integration_secrets (
    workspace_id, user_id, provider, api_key, relay_keys, relay_enabled, updated_at
  ) VALUES (
    p_workspace_id, caller_id, 'gemini', normalized_key, COALESCE(normalized_relay, '[]'::jsonb), p_relay_enabled, now()
  )
  ON CONFLICT (workspace_id, user_id, provider) DO UPDATE SET
    api_key = COALESCE(EXCLUDED.api_key, user_integration_secrets.api_key),
    relay_keys = CASE
      WHEN p_relay_keys IS NULL THEN user_integration_secrets.relay_keys
      ELSE EXCLUDED.relay_keys
    END,
    relay_enabled = EXCLUDED.relay_enabled,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_gemini_credentials(uuid, text, jsonb, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_my_gemini_credentials(uuid, text, jsonb, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_my_gemini_credentials(p_workspace_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_workspace_member(p_workspace_id, auth.uid()) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;
  DELETE FROM public.user_integration_secrets
  WHERE workspace_id = p_workspace_id AND user_id = auth.uid() AND provider = 'gemini';
END;
$$;

REVOKE ALL ON FUNCTION public.clear_my_gemini_credentials(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.clear_my_gemini_credentials(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_gemini_status(p_workspace_id uuid)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  caller_id uuid := auth.uid();
  secret_record record;
BEGIN
  IF caller_id IS NULL OR NOT public.is_workspace_member(p_workspace_id, caller_id) THEN
    RAISE EXCEPTION 'Workspace access denied';
  END IF;

  SELECT api_key, relay_keys, relay_enabled INTO secret_record
  FROM public.user_integration_secrets
  WHERE workspace_id = p_workspace_id AND user_id = caller_id AND provider = 'gemini';

  RETURN json_build_object(
    'configured', COALESCE(length(secret_record.api_key) >= 10, false),
    'relay_enabled', COALESCE(secret_record.relay_enabled, false),
    'relay_key_count', COALESCE(jsonb_array_length(secret_record.relay_keys), 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_gemini_status(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_gemini_status(uuid) TO authenticated;

-- One-time migration from legacy browser-readable preferences.
INSERT INTO public.user_integration_secrets (
  workspace_id, user_id, provider, api_key, relay_keys, relay_enabled
)
SELECT
  workspace_id,
  user_id,
  'gemini',
  NULLIF(preferences->>'gemini_api_key', ''),
  CASE
    WHEN jsonb_typeof(preferences->'gemini_relay_keys') = 'array' THEN preferences->'gemini_relay_keys'
    ELSE '[]'::jsonb
  END,
  COALESCE((preferences->>'gemini_relay_enabled')::boolean, false)
FROM public.user_preferences
WHERE NULLIF(preferences->>'gemini_api_key', '') IS NOT NULL
   OR jsonb_typeof(preferences->'gemini_relay_keys') = 'array'
ON CONFLICT (workspace_id, user_id, provider) DO UPDATE SET
  api_key = COALESCE(EXCLUDED.api_key, user_integration_secrets.api_key),
  relay_keys = CASE
    WHEN jsonb_array_length(EXCLUDED.relay_keys) > 0 THEN EXCLUDED.relay_keys
    ELSE user_integration_secrets.relay_keys
  END,
  relay_enabled = EXCLUDED.relay_enabled,
  updated_at = now();

UPDATE public.user_preferences
SET preferences = preferences - 'gemini_api_key' - 'gemini_relay_keys', updated_at = now()
WHERE preferences ? 'gemini_api_key' OR preferences ? 'gemini_relay_keys';

-- ---------------------------------------------------------------------------
-- 5. Supabase file buckets: private data must require an authenticated policy
-- ---------------------------------------------------------------------------

INSERT INTO storage.buckets (id, name, public)
VALUES
  ('media-assets', 'media-assets', true),
  ('private-media', 'private-media', false),
  ('chat-attachments', 'chat-attachments', false),
  ('report-exports', 'report-exports', false),
  ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

UPDATE storage.buckets
SET public = false
WHERE id IN ('chat-attachments', 'report-exports');

DROP POLICY IF EXISTS "media_assets_delete" ON storage.objects;
CREATE POLICY "media_assets_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id IN ('media-assets', 'private-media')
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "private_media_select" ON storage.objects;
CREATE POLICY "private_media_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'private-media'
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "private_media_insert" ON storage.objects;
CREATE POLICY "private_media_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'private-media'
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
  );

-- `media-assets` is retained as a legacy public bucket because it currently
-- also stores public workspace SEO/branding URLs. New private collaboration
-- uploads should use chat-attachments (private) or a future dedicated private
-- media bucket; flipping this legacy bucket in-place would break stored URLs.

DROP POLICY IF EXISTS "chat_attachments_select" ON storage.objects;
CREATE POLICY "chat_attachments_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND public.is_workspace_member(
      CASE
        WHEN (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          THEN (string_to_array(name, '/'))[1]::uuid
        ELSE NULL
      END,
      auth.uid()
    )
    AND (
      -- New format: workspace/channel/uploader/file.
      (
        array_length(string_to_array(name, '/'), 1) >= 4
        AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
      )
      -- Legacy two-segment paths remain readable to workspace members so old
      -- messages do not break. All new uploads use the scoped format above.
      OR array_length(string_to_array(name, '/'), 1) = 2
    )
  );

DROP POLICY IF EXISTS "chat_attachments_insert" ON storage.objects;
CREATE POLICY "chat_attachments_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'chat-attachments'
    AND array_length(string_to_array(name, '/'), 1) >= 4
    AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND (string_to_array(name, '/'))[3] = auth.uid()::text
    AND public.is_workspace_member((string_to_array(name, '/'))[1]::uuid, auth.uid())
    AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
  );

DROP POLICY IF EXISTS "chat_attachments_delete" ON storage.objects;
CREATE POLICY "chat_attachments_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND (
      (
        array_length(string_to_array(name, '/'), 1) >= 4
        AND (string_to_array(name, '/'))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND (string_to_array(name, '/'))[3] = auth.uid()::text
        AND public.can_access_chat_channel((string_to_array(name, '/'))[2]::uuid, auth.uid())
      )
      OR (
        array_length(string_to_array(name, '/'), 1) = 2
        AND (string_to_array(name, '/'))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        AND public.is_workspace_admin((string_to_array(name, '/'))[1]::uuid, auth.uid())
      )
    )
  );

NOTIFY pgrst, 'reload schema';
