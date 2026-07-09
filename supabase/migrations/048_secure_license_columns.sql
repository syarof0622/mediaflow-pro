-- =========================================================================================
-- MIGRATION: 048_secure_license_columns.sql
-- PURPOSE: Prevent authenticated users from modifying their own license_plan and license_status
-- =========================================================================================

CREATE OR REPLACE FUNCTION public.protect_license_columns()
RETURNS TRIGGER AS $$
BEGIN
  -- Check if the license columns are being modified
  IF (NEW.license_plan IS DISTINCT FROM OLD.license_plan OR 
      NEW.license_status IS DISTINCT FROM OLD.license_status) THEN
    
    -- If the role is a normal authenticated or anon user (from PostgREST)
    IF current_setting('request.jwt.claim.role', true) IN ('authenticated', 'anon') THEN
      -- Silently revert the license columns to their original values
      -- This allows the rest of the UPDATE (e.g. workspace name change) to succeed
      NEW.license_plan = OLD.license_plan;
      NEW.license_status = OLD.license_status;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Drop trigger if exists to allow re-running
DROP TRIGGER IF EXISTS enforce_license_security ON public.workspaces;

CREATE TRIGGER enforce_license_security
BEFORE UPDATE ON public.workspaces
FOR EACH ROW
EXECUTE FUNCTION public.protect_license_columns();
