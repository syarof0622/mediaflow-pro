-- ============================================================================
-- Fix Duplicate Sections
-- ============================================================================
-- This script removes duplicate sections within each campaign.
-- It keeps the OLDEST section (by created_at or id) and deletes the rest.
-- Tasks pointing to deleted sections will be reassigned to the surviving section.
-- ============================================================================

DO $$
DECLARE
  dup RECORD;
  keep_id UUID;
  del_ids UUID[];
  del_id UUID;
BEGIN
  -- Find section names that appear more than once per campaign
  FOR dup IN
    SELECT campaign_id, name, COUNT(*) as cnt
    FROM sections
    GROUP BY campaign_id, name
    HAVING COUNT(*) > 1
  LOOP
    RAISE NOTICE 'Duplicate found: campaign=%, name=%, count=%', dup.campaign_id, dup.name, dup.cnt;

    -- Keep the first one (oldest by created_at, fallback to id)
    SELECT id INTO keep_id
    FROM sections
    WHERE campaign_id = dup.campaign_id AND name = dup.name
    ORDER BY created_at ASC NULLS LAST, id ASC
    LIMIT 1;

    -- Get IDs to delete (all except the kept one)
    SELECT ARRAY_AGG(id) INTO del_ids
    FROM sections
    WHERE campaign_id = dup.campaign_id AND name = dup.name AND id != keep_id;

    -- Reassign tasks from duplicate sections to the kept section
    FOREACH del_id IN ARRAY del_ids LOOP
      UPDATE content_tasks SET section_id = keep_id WHERE section_id = del_id;
      RAISE NOTICE '  Reassigned tasks from section % to %', del_id, keep_id;
    END LOOP;

    -- Delete the duplicates
    DELETE FROM sections WHERE id = ANY(del_ids);
    RAISE NOTICE '  Deleted % duplicate section(s)', array_length(del_ids, 1);
  END LOOP;

  RAISE NOTICE 'Done! All duplicate sections have been cleaned up.';
END $$;
