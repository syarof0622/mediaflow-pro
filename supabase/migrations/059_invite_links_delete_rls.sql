-- Ensure authorized workspace members (owner, admin, editor) and workspace owners
-- can permanently delete generated invite_links via Supabase RLS.
-- Migration 004 created SELECT, INSERT, and UPDATE policies on invite_links
-- without a FOR DELETE policy, causing direct client .delete() calls to remove 0 rows.

ALTER TABLE IF EXISTS public.invite_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invite_links_delete" ON public.invite_links;
CREATE POLICY "invite_links_delete" ON public.invite_links
  FOR DELETE
  TO authenticated
  USING (
    workspace_id IN (
      SELECT wm.workspace_id
      FROM public.workspace_members wm
      WHERE wm.user_id = auth.uid()
        AND wm.role IN ('owner', 'admin', 'editor')
    )
    OR workspace_id IN (
      SELECT w.id
      FROM public.workspaces w
      WHERE w.owner_id = auth.uid()
    )
  );
