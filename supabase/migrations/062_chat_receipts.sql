-- 062: WhatsApp-style delivery / read receipts for Team Chat.
--
-- Problem: chat_channel_members may only be UPDATEd by workspace editors in non-private channels
-- (policy chat_channel_members_update), so a user's own "last_read_at" was never written for direct
-- messages: unread counts and read receipts did not work there.
--
-- Fix: two SECURITY DEFINER functions that touch ONLY the caller's own membership rows.
--   chat_mark_read(channel)       -> last_read_at = last_delivered_at = now()   (user opened the chat)
--   chat_mark_delivered(channel?) -> last_delivered_at = now()                  (user's app received the message)
-- A message counts as delivered to a member when last_delivered_at >= created_at, and as read when
-- last_read_at >= created_at. Membership changes are published to realtime so the sender's ticks update live.

ALTER TABLE public.chat_channel_members
  ADD COLUMN IF NOT EXISTS last_delivered_at timestamptz;

CREATE OR REPLACE FUNCTION public.chat_mark_read(p_channel_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.chat_channel_members
     SET last_read_at = now(),
         last_delivered_at = now()
   WHERE channel_id = p_channel_id
     AND user_id = auth.uid();

  -- Opening a chat also clears its unread inbox notifications (like WhatsApp's unread badge).
  UPDATE public.notifications
     SET read_at = now()
   WHERE user_id = auth.uid()
     AND entity_type = 'chat_channel'
     AND entity_id = p_channel_id
     AND read_at IS NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.chat_mark_delivered(p_channel_id uuid DEFAULT NULL)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.chat_channel_members
     SET last_delivered_at = now()
   WHERE user_id = auth.uid()
     AND (p_channel_id IS NULL OR channel_id = p_channel_id);
$$;

REVOKE ALL ON FUNCTION public.chat_mark_read(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.chat_mark_delivered(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.chat_mark_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.chat_mark_delivered(uuid) TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_channel_members'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_channel_members;
  END IF;
END
$$;
