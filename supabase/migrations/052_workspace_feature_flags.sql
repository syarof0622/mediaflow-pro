-- =========================================================================================
-- MIGRATION: 052_workspace_feature_flags.sql
-- PURPOSE: Add feature_flags column to workspaces for phased module rollout
-- =========================================================================================

ALTER TABLE workspaces 
  ADD COLUMN IF NOT EXISTS feature_flags JSONB DEFAULT '{}'::jsonb;
