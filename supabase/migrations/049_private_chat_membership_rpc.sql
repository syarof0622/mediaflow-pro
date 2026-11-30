-- Create or reuse a one-to-one private channel and atomically add both users.
-- This avoids client-side inserts being rejected by chat_channel_members RLS.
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

  IF NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = p_workspace_id AND user_id = caller_id AND status = 'active'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = p_workspace_id AND user_id = p_target_user_id AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Both users must be active workspace members';
  END IF;

  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_workspace_id::text || ':' || LEAST(caller_id::text, p_target_user_id::text) || ':' || GREATEST(caller_id::text, p_target_user_id::text),
      0
    )
  );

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
    SELECT COALESCE(full_name, 'User') INTO caller_name FROM public.profiles WHERE id = caller_id;
    SELECT COALESCE(full_name, 'User') INTO target_name FROM public.profiles WHERE id = p_target_user_id;

    INSERT INTO public.chat_channels (
      workspace_id, name, description, channel_type, is_private, created_by, metadata
    ) VALUES (
      p_workspace_id,
      split_part(caller_name, ' ', 1) || ' & ' || split_part(target_name, ' ', 1),
      'Direct message thread',
      'private',
      true,
      caller_id,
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

-- Repair private channels created by the old client flow where adding the
-- second participant was silently rejected by RLS.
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
  AND channel.created_by::text IN (
    SELECT jsonb_array_elements_text(channel.metadata->'dm_user_ids')
  )
ON CONFLICT (channel_id, user_id) DO NOTHING;
