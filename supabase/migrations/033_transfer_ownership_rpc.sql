-- =============================================
-- Migration 033: RPC for Transferring Workspace Ownership
-- =============================================

CREATE OR REPLACE FUNCTION public.transfer_workspace_ownership(workspace_uuid uuid, new_owner_uuid uuid)
RETURNS void AS $$
DECLARE
    current_owner_id uuid;
    is_new_owner_member boolean;
BEGIN
    -- 1. Verifikasi caller adalah owner yang sah saat ini
    SELECT owner_id INTO current_owner_id FROM workspaces WHERE id = workspace_uuid;
    
    IF current_owner_id IS NULL THEN
        RAISE EXCEPTION 'Workspace not found';
    END IF;

    IF current_owner_id != auth.uid() THEN
        RAISE EXCEPTION 'Only the current owner can transfer ownership';
    END IF;

    -- 2. Verifikasi pengguna baru ada di workspace dan berstatus aktif
    SELECT EXISTS (
        SELECT 1 FROM workspace_members 
        WHERE workspace_id = workspace_uuid AND user_id = new_owner_uuid AND status = 'active'
    ) INTO is_new_owner_member;

    IF NOT is_new_owner_member THEN
        RAISE EXCEPTION 'The new owner must be an active member of the workspace';
    END IF;

    -- 3. Eksekusi perpindahan:
    -- Demote old owner to admin
    UPDATE workspace_members 
    SET role = 'admin', updated_at = NOW() 
    WHERE workspace_id = workspace_uuid AND user_id = current_owner_id;

    -- Promote new owner
    UPDATE workspace_members 
    SET role = 'owner', updated_at = NOW() 
    WHERE workspace_id = workspace_uuid AND user_id = new_owner_uuid;

    -- Ubah owner_id di workspaces
    UPDATE workspaces 
    SET owner_id = new_owner_uuid, updated_at = NOW() 
    WHERE id = workspace_uuid;

END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
