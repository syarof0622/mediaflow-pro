import { useEffect } from 'react';
import { Workspace } from '../types';

export function useWorkspaceSEO(workspace: any) {
  useEffect(() => {
    if (!workspace) return;

    // 1. Update Document Title
    const title = workspace.seo_title || `${workspace.name} | MediaFlow Pro`;
    document.title = title;

    // 2. Update Meta Description
    let metaDescription = document.querySelector('meta[name="description"]');
    if (!metaDescription) {
      metaDescription = document.createElement('meta');
      metaDescription.setAttribute('name', 'description');
      document.head.appendChild(metaDescription);
    }
    metaDescription.setAttribute('content', workspace.seo_description || `Workspace for ${workspace.name}`);

    const isSafeUrl = (raw: unknown): string | null => {
      if (typeof raw !== 'string' || !raw.trim()) return null;
      try {
        const base = window.location.origin && window.location.origin !== 'null' ? window.location.origin : window.location.href;
        const parsed = new URL(raw.trim(), base);
        if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
      } catch {
        return null;
      }
      return null;
    };

    // 3. Update Favicon
    const safeFavicon = isSafeUrl(workspace.seo_favicon_url);
    if (safeFavicon) {
      let linkIcon = document.querySelector('link[rel="icon"]');
      if (!linkIcon) {
        linkIcon = document.createElement('link');
        linkIcon.setAttribute('rel', 'icon');
        document.head.appendChild(linkIcon);
      }
      linkIcon.setAttribute('href', safeFavicon);
    }

    // 4. Update OG Image
    const safeOgImage = isSafeUrl(workspace.seo_og_image_url);
    if (safeOgImage) {
      let metaOgImage = document.querySelector('meta[property="og:image"]');
      if (!metaOgImage) {
        metaOgImage = document.createElement('meta');
        metaOgImage.setAttribute('property', 'og:image');
        document.head.appendChild(metaOgImage);
      }
      metaOgImage.setAttribute('content', safeOgImage);
    }
  }, [workspace]);
}
