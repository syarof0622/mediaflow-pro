import { useState, useEffect, useRef } from 'react';
import { parseSupabaseFile, refreshStorageUrl } from '../services/storageFallback';

// In-memory cache for resolved signed URLs: url -> { resolvedUrl, expiresAt }
const signedUrlCache = new Map<string, { resolvedUrl: string; expiresAt: number }>();
const CACHE_TTL_MS = 50 * 60 * 1000; // 50 minutes (Supabase signed URLs default to 60 mins)

/**
 * Hook to resolve and refresh storage URLs.
 * - For public/external/blob/data URLs: returns immediately.
 * - For private Supabase storage URLs: signs them and caches the result.
 * - Handles errors gracefully by falling back to the original URL.
 */
export function useStorageUrl(rawUrl: string | null | undefined): string {
  const [resolvedUrl, setResolvedUrl] = useState<string>(() => {
    if (!rawUrl) return '';
    if (rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) return rawUrl;

    const cached = signedUrlCache.get(rawUrl);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.resolvedUrl;
    }
    return rawUrl;
  });

  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!rawUrl) {
      setResolvedUrl('');
      return;
    }

    // Direct URLs (blobs, data URLs) don't need transformation
    if (rawUrl.startsWith('blob:') || rawUrl.startsWith('data:')) {
      setResolvedUrl(rawUrl);
      return;
    }

    // Check in-memory cache first
    const cached = signedUrlCache.get(rawUrl);
    if (cached && cached.expiresAt > Date.now()) {
      setResolvedUrl(cached.resolvedUrl);
      return;
    }

    const supabaseFile = parseSupabaseFile(rawUrl);
    // Avatars or non-Supabase URLs are public or directly accessible
    if (!supabaseFile || supabaseFile.bucket === 'avatars') {
      setResolvedUrl(rawUrl);
      return;
    }

    let isCancelled = false;

    refreshStorageUrl(rawUrl)
      .then((signedUrl) => {
        if (isCancelled || !isMountedRef.current) return;
        signedUrlCache.set(rawUrl, {
          resolvedUrl: signedUrl,
          expiresAt: Date.now() + CACHE_TTL_MS,
        });
        setResolvedUrl(signedUrl);
      })
      .catch((err) => {
        // Fall back gracefully to the original URL without crashing the UI
        console.debug('Failed to refresh signed storage URL, falling back to original:', err);
        if (!isCancelled && isMountedRef.current) {
          setResolvedUrl(rawUrl);
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [rawUrl]);

  return resolvedUrl;
}
