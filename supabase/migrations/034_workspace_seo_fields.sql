-- Add SEO fields to workspaces table
ALTER TABLE workspaces
ADD COLUMN IF NOT EXISTS seo_title TEXT,
ADD COLUMN IF NOT EXISTS seo_description TEXT,
ADD COLUMN IF NOT EXISTS seo_favicon_url TEXT,
ADD COLUMN IF NOT EXISTS seo_og_image_url TEXT;
