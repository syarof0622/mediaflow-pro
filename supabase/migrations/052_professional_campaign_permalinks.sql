-- Migration 052: Professional campaign permalinks
-- Adds stable slugs for campaigns while preserving legacy ID-based links.

ALTER TABLE public.campaigns
  ADD COLUMN IF NOT EXISTS slug TEXT;

CREATE OR REPLACE FUNCTION public.slugify_text(input_text text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  result text;
BEGIN
  result := lower(coalesce(input_text, ''));
  result := regexp_replace(result, '[^a-z0-9]+', '-', 'g');
  result := regexp_replace(result, '^-+|-+$', '', 'g');
  result := regexp_replace(result, '-{2,}', '-', 'g');
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.generate_campaign_slug(p_name text, p_campaign_id uuid DEFAULT NULL)
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  v_base text := public.slugify_text(coalesce(nullif(p_name, ''), 'campaign'));
  v_candidate text;
  v_suffix text := CASE WHEN p_campaign_id IS NULL THEN '' ELSE substr(replace(p_campaign_id::text, '-', ''), 1, 8) END;
  v_counter integer := 0;
BEGIN
  IF v_base = '' THEN
    v_base := 'campaign';
  END IF;

  v_candidate := v_base;
  LOOP
    EXIT WHEN NOT EXISTS (
      SELECT 1
      FROM public.campaigns c
      WHERE c.slug = v_candidate
        AND (p_campaign_id IS NULL OR c.id <> p_campaign_id)
    );

    IF v_suffix <> '' THEN
      v_candidate := v_base || '-' || v_suffix;
      EXIT WHEN NOT EXISTS (
        SELECT 1
        FROM public.campaigns c
        WHERE c.slug = v_candidate
          AND (p_campaign_id IS NULL OR c.id <> p_campaign_id)
      );
    END IF;

    v_counter := v_counter + 1;
    v_candidate := v_base || '-' || v_counter::text;
  END LOOP;

  RETURN v_candidate;
END;
$$;

UPDATE public.campaigns
SET slug = public.generate_campaign_slug(name, id)
WHERE slug IS NULL OR slug = '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_campaigns_slug ON public.campaigns(slug);

CREATE OR REPLACE FUNCTION public.ensure_campaign_slug()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.slug IS NULL OR NEW.slug = '' THEN
    NEW.slug := public.generate_campaign_slug(NEW.name, NEW.id);
  ELSE
    NEW.slug := public.slugify_text(NEW.slug);
    IF NEW.slug = '' THEN
      NEW.slug := public.generate_campaign_slug(NEW.name, NEW.id);
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ensure_campaign_slug ON public.campaigns;
CREATE TRIGGER trg_ensure_campaign_slug
BEFORE INSERT OR UPDATE OF name, slug ON public.campaigns
FOR EACH ROW
EXECUTE FUNCTION public.ensure_campaign_slug();

CREATE OR REPLACE FUNCTION public.get_campaign_access_context_by_permalink(p_campaign_permalink text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_campaign record;
  v_workspace record;
  v_workspace_role text;
  v_campaign_role text;
  v_accessible boolean;
BEGIN
  SELECT * INTO v_campaign
  FROM public.campaigns
  WHERE id::text = p_campaign_permalink
     OR slug = p_campaign_permalink
  LIMIT 1;

  IF v_campaign IS NULL THEN
    RETURN json_build_object('accessible', false);
  END IF;

  v_accessible := public.can_access_campaign(v_campaign.id, v_user_id);

  IF NOT v_accessible THEN
    RETURN json_build_object('accessible', false);
  END IF;

  SELECT id, name INTO v_workspace
  FROM public.workspaces
  WHERE id = v_campaign.workspace_id;

  IF v_user_id IS NOT NULL THEN
    SELECT role INTO v_workspace_role
    FROM public.workspace_members
    WHERE workspace_id = v_campaign.workspace_id
      AND user_id = v_user_id
      AND status = 'active';

    SELECT role INTO v_campaign_role
    FROM public.campaign_members
    WHERE campaign_id = v_campaign.id
      AND user_id = v_user_id;
  END IF;

  RETURN json_build_object(
    'accessible', true,
    'campaign', row_to_json(v_campaign),
    'workspace', row_to_json(v_workspace),
    'workspace_role', COALESCE(v_workspace_role, 'none'),
    'campaign_role', COALESCE(v_campaign_role, 'none'),
    'can_manage', CASE WHEN v_user_id IS NULL THEN false ELSE public.can_manage_campaign(v_campaign.id, v_user_id) END,
    'can_create_task', CASE WHEN v_user_id IS NULL THEN false ELSE public.can_create_task_in_campaign(v_campaign.id, v_user_id) END,
    'is_readonly', CASE WHEN v_user_id IS NULL THEN true ELSE NOT public.can_create_task_in_campaign(v_campaign.id, v_user_id) AND NOT public.can_manage_campaign(v_campaign.id, v_user_id) END
  );
END;
$$;
