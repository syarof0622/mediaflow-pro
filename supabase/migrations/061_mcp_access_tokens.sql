-- 061: Personal access tokens for the MediaFlow MCP server (supabase/functions/mcp).
--
-- A user creates a token in Settings > Integrations. The browser generates the
-- random token, stores only its SHA-256 hash here and shows the plain token once.
-- The MCP edge function looks the hash up (as the database owner), then runs every
-- query as that user (role "authenticated" + request.jwt.claims), so the normal
-- RLS policies decide what the token can read and change.

CREATE TABLE IF NOT EXISTS public.mcp_access_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 80),
  token_prefix text NOT NULL CHECK (char_length(token_prefix) BETWEEN 8 AND 16),
  token_hash   text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  scope        text NOT NULL DEFAULT 'read' CHECK (scope IN ('read', 'write')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz,
  last_used_at timestamptz,
  revoked_at   timestamptz
);

CREATE INDEX IF NOT EXISTS mcp_access_tokens_user_idx ON public.mcp_access_tokens (user_id, created_at DESC);

ALTER TABLE public.mcp_access_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.mcp_access_tokens FROM anon;
REVOKE ALL ON public.mcp_access_tokens FROM authenticated;
GRANT SELECT, INSERT, DELETE ON public.mcp_access_tokens TO authenticated;
-- Users may only flip revoked_at (and rename); the hash, scope and owner are immutable.
GRANT UPDATE (name, revoked_at) ON public.mcp_access_tokens TO authenticated;

DROP POLICY IF EXISTS mcp_tokens_select_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_select_own ON public.mcp_access_tokens
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS mcp_tokens_insert_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_insert_own ON public.mcp_access_tokens
  FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND revoked_at IS NULL AND last_used_at IS NULL);

DROP POLICY IF EXISTS mcp_tokens_update_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_update_own ON public.mcp_access_tokens
  FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));

DROP POLICY IF EXISTS mcp_tokens_delete_own ON public.mcp_access_tokens;
CREATE POLICY mcp_tokens_delete_own ON public.mcp_access_tokens
  FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

-- At most 10 live tokens per user.
CREATE OR REPLACE FUNCTION public.mcp_access_tokens_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (SELECT count(*) FROM public.mcp_access_tokens
       WHERE user_id = NEW.user_id
         AND revoked_at IS NULL
         AND (expires_at IS NULL OR expires_at > now())) >= 10 THEN
    RAISE EXCEPTION 'Maximum of 10 active MCP tokens reached. Revoke an old token first.'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.mcp_access_tokens_limit() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS mcp_access_tokens_limit_trg ON public.mcp_access_tokens;
CREATE TRIGGER mcp_access_tokens_limit_trg
  BEFORE INSERT ON public.mcp_access_tokens
  FOR EACH ROW EXECUTE FUNCTION public.mcp_access_tokens_limit();
