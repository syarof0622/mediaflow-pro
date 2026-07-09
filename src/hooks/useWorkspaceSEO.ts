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

    // 3. Update Favicon
    if (workspace.seo_favicon_url) {
      let linkIcon = document.querySelector('link[rel="icon"]');
      if (!linkIcon) {
        linkIcon = document.createElement('link');
        linkIcon.setAttribute('rel', 'icon');
        document.head.appendChild(linkIcon);
      }
      linkIcon.setAttribute('href', workspace.seo_favicon_url);
    }

    // 4. Update OG Image
    if (workspace.seo_og_image_url) {
      let metaOgImage = document.querySelector('meta[property="og:image"]');
      if (!metaOgImage) {
        metaOgImage = document.createElement('meta');
        metaOgImage.setAttribute('property', 'og:image');
        document.head.appendChild(metaOgImage);
      }
      metaOgImage.setAttribute('content', workspace.seo_og_image_url);
    }
  }, [workspace]);
}
