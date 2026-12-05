-- =========================================================================================
-- MIGRATION: 053_delete_account_and_workspace_rpcs.sql
-- PURPOSE: Restore delete_workspace_data & delete_current_account_data with search_path
-- =========================================================================================

CREATE OR REPLACE FUNCTION public.delete_workspace_data(target_workspace_id UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.workspace_members
    WHERE workspace_id = target_workspace_id
      AND user_id = auth.uid()
      AND role = 'owner'
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Access denied: Only workspace owners can delete a workspace.';
  END IF;

  BEGIN
    DELETE FROM storage.objects
    WHERE bucket_id IN ('media-assets', 'private-media', 'chat-attachments', 'report-exports')
      AND (
        name LIKE target_workspace_id::text || '/%'
        OR name LIKE 'workspaces/' || target_workspace_id::text || '/%'
      );
  EXCEPTION WHEN OTHERS THEN
    -- Storage API cleanup is handled client-side where direct SQL deletion is restricted.
    NULL;
  END;

  DELETE FROM public.workspaces WHERE id = target_workspace_id;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_workspace_data(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_workspace_data(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_current_account_data(target_user_uuid UUID)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  owned_workspace_count integer;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> target_user_uuid THEN
    RAISE EXCEPTION 'Access denied: you can only delete your own account.';
  END IF;

  SELECT COUNT(*) INTO owned_workspace_count
  FROM public.workspaces
  WHERE owner_id = target_user_uuid;

  IF owned_workspace_count > 0 THEN
    RAISE EXCEPTION 'Transfer ownership or delete owned workspaces before deleting your account.';
  END IF;

  DELETE FROM public.profiles WHERE id = target_user_uuid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_current_account_data(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_current_account_data(UUID) TO authenticated;
