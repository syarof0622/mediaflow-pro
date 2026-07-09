-- Migration 046: Global License Check RPC
-- Make get_global_license_status SECURITY DEFINER to allow new users to check 
-- if the installation is globally licensed regardless of their workspace membership.

CREATE OR REPLACE FUNCTION public.get_global_license_status()
RETURNS json
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  valid_plan text;
BEGIN
  -- Look for ANY valid workspace license in the installation
  SELECT license_plan INTO valid_plan
  FROM public.workspaces
  WHERE license_status = 'valid'
  LIMIT 1;

  IF valid_plan IS NOT NULL THEN
    RETURN json_build_object('valid', true, 'plan', valid_plan);
  ELSE
    RETURN json_build_object('valid', false);
  END IF;
END;
$$ LANGUAGE plpgsql;
