-- Add customizable dot color and workflow category to campaign sections
ALTER TABLE public.sections
  ADD COLUMN IF NOT EXISTS color TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT;
