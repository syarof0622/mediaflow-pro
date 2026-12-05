import { describe, expect, it } from 'vitest';
import {
  deriveStorageWebpThumbnailUrl,
  isBoxInViewportBounds,
  resolveBoardImageUrls,
} from '../lib/boardImageUtils';

describe('boardImageUtils', () => {
  it('derives server thumb_*.webp URL for legacy cPanel brainstorming uploads', () => {
    const legacy =
      'https://cloud.jtrends.web.id/storage/workspaces/ws-123/brainstorming/board-1/hero_170000.png';
    expect(deriveStorageWebpThumbnailUrl(legacy)).toBe(
      'https://cloud.jtrends.web.id/storage/workspaces/ws-123/thumbnails/thumb_hero_170000.webp'
    );
  });

  it('uses explicit compressed WebP preview and keeps full original URL when both exist', () => {
    const resolved = resolveBoardImageUrls({
      imageUrl: 'https://cloud.jtrends.web.id/storage/workspaces/ws-1/brainstorming/b1/previews/poster.webp',
      imageOriginalUrl: 'https://cloud.jtrends.web.id/storage/workspaces/ws-1/brainstorming/b1/poster_full.png',
    });

    expect(resolved.previewUrl).toBe(
      'https://cloud.jtrends.web.id/storage/workspaces/ws-1/brainstorming/b1/previews/poster.webp'
    );
    expect(resolved.fallbackUrl).toBe(
      'https://cloud.jtrends.web.id/storage/workspaces/ws-1/brainstorming/b1/poster_full.png'
    );
    expect(resolved.fullUrl).toBe(
      'https://cloud.jtrends.web.id/storage/workspaces/ws-1/brainstorming/b1/poster_full.png'
    );
  });

  it('resolves legacy cPanel JPG/PNG URLs to compressed WebP preview while preserving fullUrl for download', () => {
    const legacyUrl =
      'https://cloud.jtrends.web.id/storage/workspaces/ws-99/brainstorming/b-2/banner_999.jpg';
    const resolved = resolveBoardImageUrls({ imageUrl: legacyUrl });

    expect(resolved.previewUrl).toBe(
      'https://cloud.jtrends.web.id/storage/workspaces/ws-99/thumbnails/thumb_banner_999.webp'
    );
    expect(resolved.fallbackUrl).toBe(legacyUrl);
    expect(resolved.fullUrl).toBe(legacyUrl);
  });

  it('detects visible vs far offscreen nodes for image memory culling', () => {
    const vp = { x: 0, y: 0, zoom: 1 };
    const screen = { w: 1200, h: 800 };

    expect(isBoxInViewportBounds({ x: 100, y: 100, w: 240, h: 200 }, vp, screen)).toBe(true);
    expect(isBoxInViewportBounds({ x: 4000, y: 100, w: 240, h: 200 }, vp, screen)).toBe(false);
    expect(isBoxInViewportBounds({ x: -1200, y: 100, w: 240, h: 200 }, vp, screen)).toBe(false);
  });
});
