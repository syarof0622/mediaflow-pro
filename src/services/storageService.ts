import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { generateSecureFileName } from '../lib/cryptoUtils';
import { getRuntimeConfig } from '../lib/runtimeConfig';

export const storageService = {
  async uploadToCpanel(file: File, folderPath?: string): Promise<string> {
    const config = getRuntimeConfig();
    if (!config?.CPANEL_UPLOAD_URL) {
      throw new Error("cPanel upload URL is not configured");
    }

    const formData = new FormData();
    formData.append('file', file);
    if (folderPath) {
      formData.append('folder_path', folderPath);
    }

    const headers: Record<string, string> = {};
    if (config?.CPANEL_UPLOAD_KEY) {
      headers['x-api-key'] = config.CPANEL_UPLOAD_KEY;
    }

    const response = await fetch(config.CPANEL_UPLOAD_URL, {
      method: 'POST',
      headers,
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Failed to upload to cPanel: ${response.statusText}`);
    }

    const data = await response.json();
    if (!data.success) {
      throw new Error(data.error || 'Unknown upload error');
    }

    return data.url;
  },

  isCpanelStorageConfigured(): boolean {
    const config = getRuntimeConfig();
    return !!config?.CPANEL_UPLOAD_URL;
  },

  isCpanelDeleteConfigured(): boolean {
    const config = getRuntimeConfig();
    return !!config?.CPANEL_DELETE_URL;
  },

  async deleteFromCpanel(pathOrUrl: string): Promise<boolean> {
    const config = getRuntimeConfig();
    if (!config?.CPANEL_DELETE_URL) return false;

    try {
      let path = pathOrUrl;
      if (pathOrUrl.startsWith('http')) {
        const urlObj = new URL(pathOrUrl);
        // Verify that the URL belongs to the cPanel domain
        if (config.CPANEL_UPLOAD_URL) {
          const cpanelDomain = new URL(config.CPANEL_UPLOAD_URL).hostname;
          if (urlObj.hostname !== cpanelDomain) {
            return false; // Skip external URLs
          }
        }
        const pathIndex = urlObj.pathname.indexOf('/storage/');
        if (pathIndex !== -1) {
          path = urlObj.pathname.substring(pathIndex + 1);
        } else {
          path = urlObj.pathname.split('/').pop() || pathOrUrl;
        }
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (config.CPANEL_UPLOAD_KEY) {
        headers['x-api-key'] = config.CPANEL_UPLOAD_KEY;
      }

      const response = await fetch(config.CPANEL_DELETE_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({ path }),
      });

      if (!response.ok) return false;
      const data = await response.json();
      return data.success === true;
    } catch (e) {
      console.error('Failed to delete from cPanel:', e);
      return false;
    }
  },

  async uploadAvatar(file: File, userId: string): Promise<string> {
    if (this.isCpanelStorageConfigured()) {
      return this.uploadToCpanel(file, `avatars/${userId}`);
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase is not configured');
    }

    const fileExt = file.name.split('.').pop() || 'tmp';
    const fileName = generateSecureFileName(userId, fileExt);
    const filePath = `avatars/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('avatars')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
    return data.publicUrl;
  },

  async uploadWorkspaceAsset(file: File, workspaceId: string): Promise<string> {
    if (this.isCpanelStorageConfigured()) {
      return this.uploadToCpanel(file, `workspaces/${workspaceId}`);
    }

    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase is not configured');
    }

    const fileExt = file.name.split('.').pop() || 'tmp';
    const fileName = generateSecureFileName('seo', fileExt);
    // The bucket is 'media-assets', and the RLS policy requires path like `workspaceId/...`
    const filePath = `${workspaceId}/assets/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from('media-assets')
      .upload(filePath, file, {
        cacheControl: '3600',
        upsert: false
      });

    if (uploadError) {
      throw uploadError;
    }

    const { data } = supabase.storage.from('media-assets').getPublicUrl(filePath);
    return data.publicUrl;
  }
};
