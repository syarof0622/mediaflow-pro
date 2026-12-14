-- 063: One inbox notification per conversation (WhatsApp-style) instead of one per message.
--
-- Before: every chat message inserted a new notification row ("Pesan baru dari X" x27).
-- Now: while a user has an UNREAD chat notification of the same type for a channel, new messages update
-- that row (latest preview, fresh timestamp, message_count + 1). Once it is read, the next message starts a new row.

ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS message_count integer NOT NULL DEFAULT 1;

-- Collapse the existing unread chat notifications: keep the newest row of each (user, channel, type) group.
WITH ranked AS (
  SELECT id,
         row_number() OVER (PARTITION BY user_id, entity_id, type ORDER BY created_at DESC, id DESC) AS rn,
         count(*)     OVER (PARTITION BY user_id, entity_id, type) AS total
    FROM public.notifications
   WHERE read_at IS NULL
     AND entity_type = 'chat_channel'
     AND type IN ('direct_message', 'chat_mention', 'chat_reply')
),
bump AS (
  UPDATE public.notifications n
     SET message_count = r.total
    FROM ranked r
   WHERE n.id = r.id AND r.rn = 1 AND r.total > 1
  RETURNING n.id
)
DELETE FROM public.notifications n
 USING ranked r
 WHERE n.id = r.id AND r.rn > 1;

CREATE INDEX IF NOT EXISTS idx_notifications_chat_unread
  ON public.notifications (user_id, entity_id, type)
  WHERE read_at IS NULL AND entity_type = 'chat_channel';

CREATE OR REPLACE FUNCTION public.create_chat_notifications(
  p_workspace_id uuid,
  p_channel_id uuid,
  p_notifications jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_item jsonb;
  v_recipient uuid;
  v_type text;
  v_title text;
  v_body text;
  v_existing uuid;
  v_inserted integer := 0;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT public.is_workspace_member(p_workspace_id, v_caller)
     AND NOT public.can_access_chat_channel(p_channel_id, v_caller) THEN
    RAISE EXCEPTION 'Unauthorized channel notification target';
  END IF;

  IF p_notifications IS NULL OR jsonb_typeof(p_notifications) <> 'array' THEN
    RETURN 0;
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_notifications)
  LOOP
    v_recipient := NULLIF(v_item->>'user_id', '')::uuid;
    IF v_recipient IS NULL OR v_recipient = v_caller THEN
      CONTINUE;
    END IF;

    IF NOT public.is_workspace_member(p_workspace_id, v_recipient)
       AND NOT EXISTS (
         SELECT 1 FROM public.chat_channel_members ccm
         WHERE ccm.channel_id = p_channel_id AND ccm.user_id = v_recipient
       ) THEN
      CONTINUE;
    END IF;

    v_type := COALESCE(NULLIF(v_item->>'type', ''), 'direct_message');
    IF v_type NOT IN ('direct_message', 'chat_mention', 'chat_reply') THEN
      v_type := 'direct_message';
    END IF;

    v_title := COALESCE(NULLIF(v_item->>'title', ''), 'New message');
    v_body := NULLIF(v_item->>'body', '');

    -- Fold into the recipient's existing unread notification for this conversation, if any.
    SELECT id INTO v_existing
      FROM public.notifications
     WHERE user_id = v_recipient
       AND entity_type = 'chat_channel'
       AND entity_id = p_channel_id
       AND type = v_type
       AND read_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1
     FOR UPDATE;

    IF v_existing IS NOT NULL THEN
      UPDATE public.notifications
         SET title = v_title,
             body = v_body,
             created_at = now(),
             message_count = message_count + 1
       WHERE id = v_existing;
    ELSE
      INSERT INTO public.notifications (workspace_id, user_id, type, title, body, entity_type, entity_id)
      VALUES (p_workspace_id, v_recipient, v_type, v_title, v_body, 'chat_channel', p_channel_id);
    END IF;

    v_inserted := v_inserted + 1;
  END LOOP;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.create_chat_notifications(uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_chat_notifications(uuid, uuid, jsonb) TO authenticated;
