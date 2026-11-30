-- Migration: Add thumbnail_url column to media_assets
-- Run this in Supabase SQL Editor

ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS thumbnail_url TEXT;

COMMENT ON COLUMN public.media_assets.thumbnail_url IS 'URL of the server-generated 320px WebP thumbnail. NULL for non-image files. Original full file is stored in file_url.';
