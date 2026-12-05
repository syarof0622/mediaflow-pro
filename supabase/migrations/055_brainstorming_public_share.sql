-- Migration 055: Public vs Teams sharing support for Brainstorming Boards
ALTER TABLE public.brainstorming_boards ADD COLUMN IF NOT EXISTS is_public BOOLEAN DEFAULT false;

DROP POLICY IF EXISTS "Public brainstorming boards are readable by anyone" ON public.brainstorming_boards;
CREATE POLICY "Public brainstorming boards are readable by anyone"
ON public.brainstorming_boards FOR SELECT
USING (is_public = true);
