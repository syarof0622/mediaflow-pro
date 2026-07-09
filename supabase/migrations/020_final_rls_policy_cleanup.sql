-- =============================================================
-- Migration 020: Final RLS Policy Cleanup
-- =============================================================
-- Purpose: Replace old broad FOR ALL policies from Migration 002
-- with scoped, role-aware policies using existing helper functions.
-- =============================================================

-- ============================================
-- 1. MEDIA PROGRAMS
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace media programs" ON public.media_programs;

-- SELECT: Owner/admin/editor see all workspace programs.
-- Other roles see only programs linked to campaigns they can access.
CREATE POLICY "media_programs_select" ON public.media_programs
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.media_program_campaigns mpc
      JOIN public.campaigns c ON c.id = mpc.campaign_id
      WHERE mpc.media_program_id = media_programs.id
        AND public.can_access_campaign(c.id, auth.uid())
    )
  );

-- INSERT: Owner/admin/editor can create programs
CREATE POLICY "media_programs_insert" ON public.media_programs
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- UPDATE: Owner/admin/editor can update programs
CREATE POLICY "media_programs_update" ON public.media_programs
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- DELETE: Owner/admin only
CREATE POLICY "media_programs_delete" ON public.media_programs
  FOR DELETE USING (
    public.is_workspace_admin(workspace_id, auth.uid())
  );

-- ============================================
-- 2. MEDIA PROGRAM CAMPAIGNS (junction table)
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace media program campaigns" ON public.media_program_campaigns;

-- SELECT: Can see linkage if user can see the program
CREATE POLICY "media_program_campaigns_select" ON public.media_program_campaigns
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.media_programs mp
      WHERE mp.id = media_program_campaigns.media_program_id
        AND (
          public.can_view_all_workspace_data(mp.workspace_id, auth.uid())
          OR public.can_access_campaign(media_program_campaigns.campaign_id, auth.uid())
        )
    )
  );

-- INSERT: Owner/admin/editor can link campaigns
CREATE POLICY "media_program_campaigns_insert" ON public.media_program_campaigns
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.media_programs mp
      WHERE mp.id = media_program_campaigns.media_program_id
        AND public.can_view_all_workspace_data(mp.workspace_id, auth.uid())
    )
  );

-- DELETE: Owner/admin/editor can unlink campaigns
CREATE POLICY "media_program_campaigns_delete" ON public.media_program_campaigns
  FOR DELETE USING (
    EXISTS (
      SELECT 1 FROM public.media_programs mp
      WHERE mp.id = media_program_campaigns.media_program_id
        AND public.can_view_all_workspace_data(mp.workspace_id, auth.uid())
    )
  );

-- ============================================
-- 3. PUBLICATION GOALS
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace publication goals" ON public.publication_goals;

-- SELECT: Owner/admin/editor see all workspace goals.
-- Others see goals linked to accessible campaigns or owned by them.
CREATE POLICY "publication_goals_select" ON public.publication_goals
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR owner_id = auth.uid()
    OR (campaign_id IS NOT NULL AND public.can_access_campaign(campaign_id, auth.uid()))
  );

-- INSERT: Owner/admin/editor can create goals
CREATE POLICY "publication_goals_insert" ON public.publication_goals
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- UPDATE: Owner/admin/editor or goal owner can update
CREATE POLICY "publication_goals_update" ON public.publication_goals
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
    OR owner_id = auth.uid()
  );

-- DELETE: Owner/admin only
CREATE POLICY "publication_goals_delete" ON public.publication_goals
  FOR DELETE USING (
    public.is_workspace_admin(workspace_id, auth.uid())
    OR owner_id = auth.uid()
  );

-- ============================================
-- 4. WORKFLOW AUTOMATIONS
-- ============================================

-- Drop old broad policy
DROP POLICY IF EXISTS "Users can access their workspace workflow automations" ON public.workflow_automations;

-- SELECT: Owner/admin/editor can see all automations.
-- Members/viewers/guests cannot see automations.
CREATE POLICY "workflow_automations_select" ON public.workflow_automations
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- INSERT: Owner/admin/editor can create automations
CREATE POLICY "workflow_automations_insert" ON public.workflow_automations
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- UPDATE: Owner/admin/editor can update automations
CREATE POLICY "workflow_automations_update" ON public.workflow_automations
  FOR UPDATE USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- DELETE: Owner/admin only
CREATE POLICY "workflow_automations_delete" ON public.workflow_automations
  FOR DELETE USING (
    public.is_workspace_admin(workspace_id, auth.uid())
  );

-- ============================================
-- 5. WORKFLOW AUTOMATION RUNS (audit log)
-- ============================================
-- These are read-only audit entries. Restrict to owner/admin/editor.

DROP POLICY IF EXISTS "workflow_automation_runs_select" ON public.workflow_automation_runs;
CREATE POLICY "workflow_automation_runs_select" ON public.workflow_automation_runs
  FOR SELECT USING (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- INSERT is done by authenticated functions (logAutomationRun)
DROP POLICY IF EXISTS "workflow_automation_runs_insert" ON public.workflow_automation_runs;
CREATE POLICY "workflow_automation_runs_insert" ON public.workflow_automation_runs
  FOR INSERT WITH CHECK (
    public.can_view_all_workspace_data(workspace_id, auth.uid())
  );

-- ============================================
-- 6. STORAGE: chat-attachments security note
-- ============================================
-- SECURITY NOTE: The chat-attachments bucket is currently public (public=true).
-- The SELECT policy uses TO public, meaning anyone with a URL can access files.
-- 
-- For MVP demo this works because:
-- 1. URLs contain random UUIDs making them unguessable
-- 2. Access to the URL itself is controlled by RLS on chat_messages
--
-- PRODUCTION BLOCKER: Before production deployment:
-- 1. Make chat-attachments bucket private (public=false)
-- 2. Remove the TO public SELECT policy
-- 3. Use signed URLs for file access
-- 4. Enforce workspace membership before generating signed URLs
--
-- This is documented as a remaining security risk.
-- DO NOT claim production-ready security with public bucket.
