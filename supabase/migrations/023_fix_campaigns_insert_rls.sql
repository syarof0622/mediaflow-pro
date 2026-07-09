-- =============================================
-- Migration 023: Fix Campaigns Insert RLS Bug
-- =============================================
-- The previous SELECT policy on campaigns used the `can_access_campaign` function.
-- However, that function performs a `SELECT` on the `campaigns` table itself.
-- During an `INSERT ... RETURNING` statement, the newly inserted row is not yet 
-- visible to inner queries, causing `can_access_campaign` to return FALSE, 
-- which in turn causes the `RETURNING` clause to fail with an RLS violation.
--
-- This migration replaces the function-based SELECT policy with an inline policy
-- that directly evaluates the row columns, bypassing the visibility issue.

-- 1. Drop the problematic recursive policies
DROP POLICY IF EXISTS "campaigns_strict_select" ON public.campaigns;
DROP POLICY IF EXISTS "campaign_select_scoped" ON public.campaigns;
DROP POLICY IF EXISTS "Workspace members can read campaigns" ON public.campaigns;

-- 2. Create the new, robust inline SELECT policy
CREATE POLICY "campaigns_inline_select" ON public.campaigns
  FOR SELECT USING (
    -- 1. Workspace owner/admin/editor
    public.is_workspace_editor(workspace_id, auth.uid())
    
    -- 2. Campaign owner
    OR owner_id = auth.uid()
    
    -- 3. Explicitly invited campaign member
    OR EXISTS (
      SELECT 1 FROM public.campaign_members
      WHERE campaign_id = campaigns.id AND user_id = auth.uid()
    )
    
    -- 4. Member of a team assigned to this campaign
    OR EXISTS (
      SELECT 1 FROM public.campaign_teams ct
      JOIN public.team_members tm ON tm.team_id = ct.team_id
      WHERE ct.campaign_id = campaigns.id AND tm.user_id = auth.uid()
    )
  );

-- 3. Ensure INSERT policy is robust and allows creation
DROP POLICY IF EXISTS "campaign_insert_editors" ON public.campaigns;
DROP POLICY IF EXISTS "Workspace members can create campaigns" ON public.campaigns;

-- Allows owners, admins, and editors to create campaigns
CREATE POLICY "campaigns_insert_editors" ON public.campaigns
  FOR INSERT WITH CHECK (
    public.is_workspace_editor(workspace_id, auth.uid())
  );
