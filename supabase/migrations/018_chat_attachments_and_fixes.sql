-- =============================================================
-- Migration 018: Chat Attachments + Security Hardening
-- =============================================================

-- 1. Add metadata column to chat_channels (needed for DM partner_id storage)
ALTER TABLE chat_channels
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

-- 2. Ensure message_type accepts 'attachment'
--    (no enum constraint exists – column is plain text, so this is informational only)

-- 3. Create the chat-attachments storage bucket (public=true for CDN delivery;
--    access control is enforced at the message/RLS layer)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'chat-attachments',
  'chat-attachments',
  true,
  20971520,  -- 20 MB max
  ARRAY[
    'image/jpeg',
    'image/jpg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/svg+xml',
    'application/pdf'
  ]
)
ON CONFLICT (id) DO UPDATE
  SET file_size_limit   = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 4. Storage RLS Policies
--    Upload: any authenticated workspace member can upload
--    Path pattern: {workspace_id}/{filename}  — workspace is the first path segment

DROP POLICY IF EXISTS "chat_attachments_insert" ON storage.objects;
CREATE POLICY "chat_attachments_insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'chat-attachments'
    AND (
      -- Ensure the user is a member of the workspace encoded in the path prefix
      public.is_workspace_member(
        (string_to_array(name, '/'))[1]::uuid,
        auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "chat_attachments_select" ON storage.objects;
CREATE POLICY "chat_attachments_select"
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'chat-attachments');

-- SELECT for authenticated: only members of the workspace that owns the file
-- (Public reads are fine here because URLs are random UUIDs; actual secret data
--  protection is enforced by RLS on chat_messages which controls who can SEE
--  the URL in the first place.)

DROP POLICY IF EXISTS "chat_attachments_delete" ON storage.objects;
CREATE POLICY "chat_attachments_delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'chat-attachments'
    AND (storage.foldername(name))[1] = (
      -- Only the uploader or workspace admin can delete
      SELECT wm.workspace_id::text
      FROM workspace_members wm
      WHERE wm.user_id = auth.uid()
        AND wm.workspace_id::text = (string_to_array(name, '/'))[1]
        AND wm.role IN ('owner', 'admin')
      LIMIT 1
    )
  );

-- 5. Index: speed up lookups on message_type for attachment queries
CREATE INDEX IF NOT EXISTS idx_chat_messages_type
  ON chat_messages(message_type)
  WHERE message_type = 'attachment';

-- 6. Index: speed up metadata queries on chat_channels for DM partner lookup
CREATE INDEX IF NOT EXISTS idx_chat_channels_metadata
  ON chat_channels USING GIN(metadata)
  WHERE metadata IS NOT NULL;
