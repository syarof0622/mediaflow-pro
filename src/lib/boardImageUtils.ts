import { BrainstormingNode } from '../types/brainstorming';

export interface ResolvedBoardImageUrls {
  previewUrl?: string;
  fallbackUrl?: string;
  fullUrl?: string;
}

const CPANEL_STORAGE_IMAGE_RE =
  /^(.*?)(\/storage\/workspaces\/([^/]+)\/)(?!thumbnails\/).+\/([^/?#]+)\.(jpe?g|png|gif|webp)(\?.*)?$/i;

/**
 * Derives the server-generated `.webp` thumbnail URL for legacy cPanel storage uploads
 * created before `imageOriginalUrl` separation was stored on nodes.
 */
export function deriveStorageWebpThumbnailUrl(url: string): string | null {
  if (!url) return null;
  const match = url.match(CPANEL_STORAGE_IMAGE_RE);
  if (!match) return null;
  const [, prefix, workspacePrefix, , fileStem, , query = ''] = match;
  return `${prefix}${workspacePrefix}thumbnails/thumb_${fileStem}.webp${query}`;
}

/**
 * Resolves the compressed `.webp` canvas preview URL, safe fallback URL,
 * and full-resolution original URL for a brainstorming node image.
 */
export function resolveBoardImageUrls(
  data?: Pick<BrainstormingNode['data'], 'imageUrl' | 'imageOriginalUrl'>
): ResolvedBoardImageUrls {
  const rawImageUrl = data?.imageUrl?.trim();
  const rawOriginalUrl = data?.imageOriginalUrl?.trim();

  if (!rawImageUrl && !rawOriginalUrl) {
    return {};
  }

  const fullUrl = rawOriginalUrl || rawImageUrl;

  if (rawOriginalUrl && rawImageUrl) {
    return {
      previewUrl: rawImageUrl,
      fallbackUrl: rawOriginalUrl,
      fullUrl,
    };
  }

  const singleUrl = rawImageUrl || rawOriginalUrl!;
  if (/\.webp(\?|$)/i.test(singleUrl)) {
    return {
      previewUrl: singleUrl,
      fallbackUrl: fullUrl,
      fullUrl,
    };
  }

  const derivedWebp = deriveStorageWebpThumbnailUrl(singleUrl);
  if (derivedWebp) {
    return {
      previewUrl: derivedWebp,
      fallbackUrl: singleUrl,
      fullUrl: singleUrl,
    };
  }

  return {
    previewUrl: singleUrl,
    fallbackUrl: singleUrl,
    fullUrl: singleUrl,
  };
}

function buildDownloadFilename(url: string, suggestedName?: string): string {
  const urlPath = url.split('?')[0].split('#')[0];
  const urlBase = urlPath.split('/').pop() || 'image';
  const extMatch = urlBase.match(/\.([a-z0-9]{2,5})$/i);
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '';

  const cleanedTitle = (suggestedName || '')
    .trim()
    .replace(/<[^>]*>/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  if (!cleanedTitle) return urlBase;
  if (/\.[a-z0-9]{2,5}$/i.test(cleanedTitle)) return cleanedTitle;
  return `${cleanedTitle}${ext}`;
}

/**
 * Downloads the full-resolution image file directly when CORS allows blob download,
 * falling back cleanly to a browser anchor download if CORS is restricted.
 */
export async function downloadFullImage(url: string, suggestedName?: string): Promise<void> {
  if (!url) return;
  const filename = buildDownloadFilename(url, suggestedName);

  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
  } catch {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}

export interface ViewportRect {
  x: number;
  y: number;
  zoom: number;
}

/**
 * Checks whether a canvas node box intersects the visible viewport plus a buffer margin
 * so offscreen image bitmaps can be unmounted to conserve GPU and RAM.
 */
export function isBoxInViewportBounds(
  box: { x: number; y: number; w: number; h: number },
  viewport: ViewportRect,
  containerSize: { w: number; h: number },
  screenMarginPx = 380
): boolean {
  const safeZoom = Math.max(viewport.zoom || 1, 0.15);
  const marginWorld = screenMarginPx / safeZoom;
  const minX = -viewport.x / safeZoom - marginWorld;
  const minY = -viewport.y / safeZoom - marginWorld;
  const maxX = (-viewport.x + Math.max(containerSize.w, 320)) / safeZoom + marginWorld;
  const maxY = (-viewport.y + Math.max(containerSize.h, 240)) / safeZoom + marginWorld;

  return (
    box.x + box.w >= minX &&
    box.x <= maxX &&
    box.y + box.h >= minY &&
    box.y <= maxY
  );
}
