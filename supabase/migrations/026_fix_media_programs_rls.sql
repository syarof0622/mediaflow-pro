-- =============================================
-- Migration 026: Fix Infinite Recursion in Media Programs RLS
-- =============================================
-- The previous policies created a cyclic dependency where:
-- media_programs SELECT policy queried media_program_campaigns
-- media_program_campaigns SELECT policy queried media_programs
-- 
-- We break the cycle by making media_program_campaigns rely
-- purely on the campaign_id it already holds.

DROP POLICY IF EXISTS "media_program_campaigns_select" ON public.media_program_campaigns;

CREATE POLICY "media_program_campaigns_select" ON public.media_program_campaigns
  FOR SELECT USING (
    public.can_access_campaign(campaign_id, auth.uid())
  );

-- Just to be safe, we also simplify the DELETE policy to avoid joining media_programs
DROP POLICY IF EXISTS "media_program_campaigns_delete" ON public.media_program_campaigns;

CREATE POLICY "media_program_campaigns_delete" ON public.media_program_campaigns
  FOR DELETE USING (
    -- If they have access to modify the campaign, they can unlink it
    public.can_create_task_in_campaign(campaign_id, auth.uid())
  );
