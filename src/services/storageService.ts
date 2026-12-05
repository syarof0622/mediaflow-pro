import { parseJsonResponse, readJsonResponse, HttpResponseError } from '../lib/httpResponse';
import { uploadStorageFallback, parseSupabaseFile } from './storageFallback';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getRuntimeConfig } from '../lib/runtimeConfig';

const getSafeBaseUrl = (): string =>
  window.location.origin && window.location.origin !== 'null'
    ? window.location.origin
    : window.location.href;

const isMacDesktopApp = (): boolean => window.location.protocol === 'mediaflow:';

type NativeUploadResult = {
  id: string;
  ok: boolean;
  status?: number;
  contentType?: string;
  responseText?: string;
  error?: string;
};

const pendingNativeUploads = new Map<
  string,
  { resolve: (res: NativeUploadResult) => void; reject: (err: Error) => void }
>();

if (typeof window !== 'undefined') {
  (window as any).__mfpNativeUploadCallback = (result: NativeUploadResult) => {
    const entry = pendingNativeUploads.get(result.id);
    if (!entry) return;
    pendingNativeUploads.delete(result.id);
    if (!result.ok) {
      entry.reject(new HttpResponseError(result.error || 'Gagal terhubung ke server cPanel', 0, true));
    } else {
      entry.resolve(result);
    }
  };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file lokal untuk diupload'));
    reader.readAsDataURL(file);
  });
}

export const storageService = {
  async uploadFile(file: File, workspaceId: string, resourcePath: string, onProgress?: (percent: number) => void): Promise<{ url: string; thumbnail_url: string; storagePath?: string; bucket?: string }> {
    if (this.isCpanelStorageConfigured()) {
      try {
        return await this.uploadToCpanel(file, workspaceId, resourcePath, onProgress);
      } catch (error) {
        console.error('[storageService] cPanel upload failed (Supabase fallback disabled):', error);
        const detail = error instanceof Error && error.message ? error.message : 'Unknown cPanel upload error';
        const uploadHost = (() => {
          try {
            const raw = getRuntimeConfig()?.CPANEL_UPLOAD_URL;
            return raw ? new URL(raw, getSafeBaseUrl()).hostname : 'cPanel';
          } catch {
            return 'cPanel';
          }
        })();
        const message = `Upload ke cPanel (${uploadHost}) gagal: ${detail}. File tidak diupload ke Supabase.`;
        if (error instanceof HttpResponseError) {
          throw new HttpResponseError(message, error.status, error.transportFailure);
        }
        throw new Error(message);
      }
    }
    const result = await uploadStorageFallback(file, workspaceId, resourcePath);
    onProgress?.(100);
    return result;
  },

  async deleteFile(url: string, workspaceId?: string): Promise<boolean> {
    const file = parseSupabaseFile(url);
    if (file) {
      const { error } = await supabase.storage.from(file.bucket).remove([file.path]);
      if (error) throw error;
      return true;
    }
    return this.deleteFromCpanel(url, workspaceId);
  },
  getCpanelRequestUrl(endpoint: string): string {
    const base = getSafeBaseUrl();
    const url = new URL(endpoint, base);
    if ((import.meta.env.DEV || isMacDesktopApp()) && url.origin !== window.location.origin) {
      return `/__cpanel_proxy${url.pathname}${url.search}`;
    }
    return url.toString();
  },

  getCpanelStoragePath(url: string): string | null {
    try {
      const pathname = new URL(url, getSafeBaseUrl()).pathname;
      const marker = '/storage/';
      const index = pathname.indexOf(marker);
      return index >= 0 ? pathname.slice(index + marker.length) : null;
    } catch {
      return null;
    }
  },

  async getAuthorizationHeader(): Promise<Record<string, string>> {
    if (!isSupabaseConfigured || !supabase) throw new Error('You must be signed in to manage files');
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) throw new Error('You must be signed in to manage files');
    return { Authorization: `Bearer ${session.access_token}` };
  },

  async uploadToCpanel(
    file: File, 
    workspaceId: string, 
    resourcePath: string, 
    onProgress?: (percent: number) => void
  ): Promise<{ url: string; thumbnail_url: string }> {
    const config = getRuntimeConfig();
    if (!config?.CPANEL_UPLOAD_URL) {
      throw new Error("cPanel upload URL is not configured");
    }

    const authHeaders = await this.getAuthorizationHeader();
    const folderPath = `workspaces/${workspaceId}/${resourcePath.replace(/^\/+/, '')}`;

    // In macOS WKWebView desktop app, bypass WebKit CORS & FormData scheme-handler limits via native macUpload bridge
    const macUploadHandler = (window as any).webkit?.messageHandlers?.macUpload;
    if (isMacDesktopApp() && macUploadHandler) {
      onProgress?.(15);
      const base64Data = await fileToBase64(file);
      onProgress?.(40);
      const uploadId = `up_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const nativeResult = await new Promise<NativeUploadResult>((resolve, reject) => {
        pendingNativeUploads.set(uploadId, { resolve, reject });
        macUploadHandler.postMessage({
          id: uploadId,
          url: config.CPANEL_UPLOAD_URL,
          authorization: authHeaders.Authorization || '',
          workspaceId,
          folderPath,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
        });
      });
      const data = parseJsonResponse(
        nativeResult.responseText || '',
        nativeResult.contentType || null,
        nativeResult.status || 0,
        'Upload cPanel'
      );
      if (!data.success || typeof data.url !== 'string') {
        throw new Error(data.error || 'Upload tidak menghasilkan URL file');
      }
      onProgress?.(100);
      return { url: data.url, thumbnail_url: data.thumbnail_url || data.url };
    }

    const formData = new FormData();
    formData.append('file', file);
    formData.append('workspace_id', workspaceId);
    formData.append('folder_path', folderPath);

    const uploadUrl = this.getCpanelRequestUrl(config.CPANEL_UPLOAD_URL);

    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', uploadUrl, true);

      // Set auth headers
      Object.entries(authHeaders).forEach(([key, value]) => {
        xhr.setRequestHeader(key, String(value));
      });

      // 10 minutes timeout for large files (e.g. 200MB)
      xhr.timeout = 600000;

      // Track progress
      if (xhr.upload) {
        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && onProgress) {
            const percent = Math.round((event.loaded / event.total) * 100);
            onProgress(percent);
          }
        };
      }

      xhr.onload = () => {
        try {
          const data = parseJsonResponse(xhr.responseText, xhr.getResponseHeader('Content-Type'), xhr.status, 'Upload cPanel');
          if (!data.success || typeof data.url !== 'string') throw new Error(data.error || 'Upload tidak menghasilkan URL file');
          onProgress?.(100);
          resolve({ url: data.url, thumbnail_url: data.thumbnail_url || data.url });
        } catch (error) { reject(error); }
      };

      xhr.onerror = () => {
        reject(new HttpResponseError('Gagal terhubung ke server cPanel (network/CORS/WAF error)', 0, true));
      };

      xhr.ontimeout = () => {
        reject(new HttpResponseError('Upload ke cPanel timeout. Koneksi lambat atau file terlalu besar.', 0, true));
      };

      xhr.send(formData);
    });
  },

  isCpanelStorageConfigured(): boolean {
    const config = getRuntimeConfig();
    return !!config?.CPANEL_UPLOAD_URL;
  },

  isCpanelDeleteConfigured(): boolean {
    const config = getRuntimeConfig();
    return !!config?.CPANEL_DELETE_URL;
  },

  isCpanelFileUrl(url: string | null | undefined): boolean {
    const config = getRuntimeConfig();
    if (!url || !config?.CPANEL_UPLOAD_URL) return false;
    try {
      const base = getSafeBaseUrl();
      const fileUrl = new URL(url, base);
      const uploadUrl = new URL(config.CPANEL_UPLOAD_URL, base);
      return fileUrl.hostname === uploadUrl.hostname && fileUrl.pathname.includes('/storage/');
    } catch {
      return false;
    }
  },

  async listCpanelFiles(workspaceId: string, resourcePath: string): Promise<Array<{ name: string; url: string; created_at: string; size: number }>> {
    const config = getRuntimeConfig();
    if (!config?.CPANEL_UPLOAD_URL) throw new Error('cPanel storage is not configured');

    const response = await fetch(this.getCpanelRequestUrl(config.CPANEL_UPLOAD_URL), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(await this.getAuthorizationHeader()),
      },
      body: JSON.stringify({ action: 'list', workspace_id: workspaceId, resource_path: resourcePath }),
    });
    const data = await readJsonResponse(response, 'Daftar file cPanel');
    if (!data.success || !Array.isArray(data.files)) throw new Error(data.error || 'Invalid cPanel response');
    return data.files;
  },

  async deleteFromCpanel(pathOrUrl: string, workspaceId?: string): Promise<boolean> {
    const config = getRuntimeConfig();
    if (!config?.CPANEL_DELETE_URL) return false;

    try {
      const resolvedWorkspaceId = workspaceId || (await import('../store/authStore')).useAuthStore.getState().workspace?.id;
      if (!resolvedWorkspaceId) return false;
      let path = pathOrUrl;
      if (pathOrUrl.startsWith('http')) {
        const urlObj = new URL(pathOrUrl);
        // Verify that the URL belongs to the cPanel domain
        if (config.CPANEL_UPLOAD_URL) {
          const cpanelDomain = new URL(config.CPANEL_UPLOAD_URL, getSafeBaseUrl()).hostname;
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
        'Content-Type': 'application/json',
        ...(await this.getAuthorizationHeader())
      };

      const response = await fetch(this.getCpanelRequestUrl(config.CPANEL_DELETE_URL), {
        method: 'POST',
        headers,
        body: JSON.stringify({ path, workspace_id: resolvedWorkspaceId }),
      });

      const data = await readJsonResponse(response, 'Hapus file cPanel');
      return data.success === true;
    } catch (e) {
      console.error('Failed to delete from cPanel:', e);
      return false;
    }
  },

  async uploadAvatar(file: File, userId: string, onProgress?: (percent: number) => void): Promise<string> {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) throw new Error('You must be signed in to upload an avatar');
    const workspaceId = (await import('../store/authStore')).useAuthStore.getState().workspace?.id;
    if (!workspaceId) throw new Error('No active workspace');
    const result = await this.uploadFile(file, workspaceId, `avatars/${userId}`, onProgress);
    return result.url;
  },

  async uploadWorkspaceAsset(file: File, workspaceId: string, resourcePath: string = `assets/${workspaceId}`, onProgress?: (percent: number) => void): Promise<string> {
    const result = await this.uploadFile(file, workspaceId, resourcePath, onProgress);
    return result.url;
  }
};
