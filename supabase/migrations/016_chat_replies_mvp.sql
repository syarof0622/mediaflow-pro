-- Migration to support chat message replies/threads
ALTER TABLE chat_messages 
ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES chat_messages(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_chat_messages_parent ON chat_messages(parent_id) WHERE parent_id IS NOT NULL;
