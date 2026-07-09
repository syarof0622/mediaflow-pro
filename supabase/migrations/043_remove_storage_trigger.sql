-- =========================================================================================
-- 043_remove_storage_trigger.sql
-- Description: Supabase explicitly blocks direct deletion from storage.objects via SQL.
--              We must drop the database triggers and handle storage deletion via the API.
-- =========================================================================================

-- Drop the trigger on media_assets that attempts to delete from storage.objects
DROP TRIGGER IF EXISTS trg_delete_storage_object ON public.media_assets;

-- Drop the function that attempts to delete from storage.objects
DROP FUNCTION IF EXISTS public.delete_storage_object_on_asset_delete();
