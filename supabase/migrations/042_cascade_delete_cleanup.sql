-- =========================================================================================
-- 042_cascade_delete_cleanup.sql
-- Description: Ensures full cascade deletion of files, logs, and notifications 
--              when a parent entity (task, project) is deleted.
-- =========================================================================================

-- 1. Fix Foreign Keys for media_assets
-- Drop existing constraints
ALTER TABLE IF EXISTS public.media_assets 
  DROP CONSTRAINT IF EXISTS media_assets_task_id_fkey,
  DROP CONSTRAINT IF EXISTS media_assets_campaign_id_fkey;

-- Recreate with ON DELETE CASCADE
ALTER TABLE public.media_assets 
  ADD CONSTRAINT media_assets_task_id_fkey 
  FOREIGN KEY (task_id) REFERENCES public.content_tasks(id) ON DELETE CASCADE,
  ADD CONSTRAINT media_assets_campaign_id_fkey 
  FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

-- =========================================================================================
-- 2. Storage Bucket File Cleanup Trigger
-- =========================================================================================
-- This function deletes the physical file from the `storage.objects` table 
-- whenever a row in `media_assets` is deleted.
-- Supabase handles S3 bucket removal when the `storage.objects` row is deleted.

CREATE OR REPLACE FUNCTION public.delete_storage_object_on_asset_delete()
RETURNS trigger AS $$
BEGIN
  -- Delete the object from the storage schema if it exists
  -- storage_path contains the full path including the folder (e.g., workspace_id/filename.png)
  DELETE FROM storage.objects 
  WHERE bucket_id = 'media-assets' 
  AND name = OLD.storage_path;
  
  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger on media_assets
DROP TRIGGER IF EXISTS trg_delete_storage_object ON public.media_assets;
CREATE TRIGGER trg_delete_storage_object
  AFTER DELETE ON public.media_assets
  FOR EACH ROW
  EXECUTE FUNCTION public.delete_storage_object_on_asset_delete();

-- =========================================================================================
-- 3. Polymorphic Metadata Cleanup (Activity Logs & Notifications)
-- =========================================================================================
-- Since these tables use generic `entity_id` and `entity_type`, we can't use standard foreign keys.
-- We must use triggers on the parent tables (content_tasks, campaigns).

CREATE OR REPLACE FUNCTION public.cleanup_orphaned_metadata()
RETURNS trigger AS $$
BEGIN
  -- Delete activity logs
  DELETE FROM public.activity_logs WHERE entity_id = OLD.id;
  
  -- Delete notifications
  DELETE FROM public.notifications WHERE entity_id = OLD.id;

  RETURN OLD;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger for content_tasks
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_task_delete ON public.content_tasks;
CREATE TRIGGER trg_cleanup_metadata_on_task_delete
  AFTER DELETE ON public.content_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for campaigns (projects)
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_campaign_delete ON public.campaigns;
CREATE TRIGGER trg_cleanup_metadata_on_campaign_delete
  AFTER DELETE ON public.campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for creative_requests
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_request_delete ON public.creative_requests;
CREATE TRIGGER trg_cleanup_metadata_on_request_delete
  AFTER DELETE ON public.creative_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for media_reports
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_report_delete ON public.media_reports;
CREATE TRIGGER trg_cleanup_metadata_on_report_delete
  AFTER DELETE ON public.media_reports
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Trigger for content_templates
DROP TRIGGER IF EXISTS trg_cleanup_metadata_on_template_delete ON public.content_templates;
CREATE TRIGGER trg_cleanup_metadata_on_template_delete
  AFTER DELETE ON public.content_templates
  FOR EACH ROW
  EXECUTE FUNCTION public.cleanup_orphaned_metadata();

-- Ensure `media_reports` also cascade deletes on campaign deletion
ALTER TABLE IF EXISTS public.media_reports 
  DROP CONSTRAINT IF EXISTS media_reports_campaign_id_fkey;

ALTER TABLE public.media_reports 
  ADD CONSTRAINT media_reports_campaign_id_fkey 
  FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

-- Ensure `creative_requests` also cascade deletes on campaign deletion
ALTER TABLE IF EXISTS public.creative_requests 
  DROP CONSTRAINT IF EXISTS creative_requests_campaign_id_fkey;

ALTER TABLE public.creative_requests 
  ADD CONSTRAINT creative_requests_campaign_id_fkey 
  FOREIGN KEY (campaign_id) REFERENCES public.campaigns(id) ON DELETE CASCADE;

-- Ensure `sections` also cascade deletes on campaign deletion
-- (already defined as ON DELETE CASCADE in schema, but good practice to be safe)
