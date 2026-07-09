-- =========================================================================================
-- MIGRATION: 039_workspace_license_plans.sql
-- PURPOSE: Implement database-level License Feature Gating using RLS Restrictive Policies
-- =========================================================================================

-- 1. Add license tracking columns to workspaces
ALTER TABLE workspaces 
  ADD COLUMN IF NOT EXISTS license_plan TEXT DEFAULT 'Free',
  ADD COLUMN IF NOT EXISTS license_status TEXT DEFAULT 'invalid',
  ADD COLUMN IF NOT EXISTS license_features JSONB DEFAULT '[]'::jsonb;

-- 2. Helper Function: Convert plan name to a hierarchical rank integer
CREATE OR REPLACE FUNCTION public.get_plan_rank(plan_name TEXT) 
RETURNS INT AS $$
BEGIN
  RETURN CASE lower(COALESCE(plan_name, 'free'))
    WHEN 'free' THEN 0
    WHEN 'basic' THEN 1
    WHEN 'standard' THEN 2
    WHEN 'pro' THEN 3
    WHEN 'enterprise' THEN 4
    ELSE 0
  END;
END;
$$ LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER;

-- 3. Apply RESTRICTIVE policies (Hard Gates)
-- Note: 'AS RESTRICTIVE' means this policy is combined with existing policies using 'AND'.
-- Even if a user is an 'owner', if the workspace is 'Free', they are blocked.

-- A. Creative Requests require ENTERPRISE (rank 4)
DROP POLICY IF EXISTS "Require Enterprise Plan for creative requests" ON creative_requests;
CREATE POLICY "Require Enterprise Plan for creative requests" 
ON creative_requests 
AS RESTRICTIVE 
FOR ALL 
USING (
  get_plan_rank((SELECT license_plan FROM workspaces WHERE id = creative_requests.workspace_id)) >= 4
);

-- B. Content Templates require BASIC (rank 1)
DROP POLICY IF EXISTS "Require Basic Plan for content templates" ON content_templates;
CREATE POLICY "Require Basic Plan for content templates" 
ON content_templates 
AS RESTRICTIVE 
FOR ALL 
USING (
  get_plan_rank((SELECT license_plan FROM workspaces WHERE id = content_templates.workspace_id)) >= 1
);

-- C. Media Reports require STANDARD (rank 2)
DROP POLICY IF EXISTS "Require Standard Plan for media reports" ON media_reports;
CREATE POLICY "Require Standard Plan for media reports" 
ON media_reports 
AS RESTRICTIVE 
FOR ALL 
USING (
  get_plan_rank((SELECT license_plan FROM workspaces WHERE id = media_reports.workspace_id)) >= 2
);

-- =========================================================================================
-- END MIGRATION
-- =========================================================================================
