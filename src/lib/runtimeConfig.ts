export interface RuntimeConfig {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  LICENSE_SERVER_URL?: string;
  APP_ID: string;
  APP_VERSION: string;
  DISTRIBUTION_MODE: 'customer' | 'owner' | 'development';
  DATABASE_VERSION?: string;
  VERIFIED_DOMAIN?: string;
  // These URLs are public endpoints. Secrets must never be added here.
  CPANEL_UPLOAD_URL?: string;
  CPANEL_DELETE_URL?: string;
}

let runtimeConfig: RuntimeConfig | null = null;

export const getRuntimeConfig = (): RuntimeConfig | null => {
  return runtimeConfig;
};

const DEFAULT_PUBLIC_APP_ORIGIN = 'https://media.jtrends.web.id';

/**
 * Returns the canonical public HTTPS origin for user-facing share, invite,
 * and email action links. Falls back to the production web origin when running
 * inside the macOS desktop app (`mediaflow://app/`) where `window.location.origin`
 * is `"null"`.
 */
export const getPublicAppOrigin = (): string => {
  if (
    typeof window !== 'undefined' &&
    window.location.origin &&
    window.location.origin !== 'null' &&
    (window.location.protocol === 'https:' || window.location.protocol === 'http:')
  ) {
    return window.location.origin;
  }
  const uploadUrl = runtimeConfig?.CPANEL_UPLOAD_URL;
  if (uploadUrl) {
    try {
      const parsed = new URL(uploadUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return parsed.origin;
      }
    } catch {
      // Fall through to default
    }
  }
  return DEFAULT_PUBLIC_APP_ORIGIN;
};

export const getPublicAppHost = (): string => {
  try {
    return new URL(getPublicAppOrigin()).host;
  } catch {
    return 'media.jtrends.web.id';
  }
};

const pruneStaleDatabaseStorage = (activeSupabaseUrl: string) => {
  try {
    const activeRef = new URL(activeSupabaseUrl).hostname.split('.')[0];
    const localSetup = localStorage.getItem('mfp_setup_config');
    if (localSetup) {
      try {
        const parsed = JSON.parse(localSetup);
        if (parsed?.SUPABASE_URL && parsed.SUPABASE_URL !== activeSupabaseUrl) {
          localStorage.removeItem('mfp_setup_config');
        }
      } catch {
        localStorage.removeItem('mfp_setup_config');
      }
    }

    if (activeRef) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('sb-') && key.endsWith('-auth-token') && !key.startsWith(`sb-${activeRef}-`)) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach((key) => localStorage.removeItem(key));
    }
  } catch {
    // Ignore storage access errors
  }
};

export const loadRuntimeConfig = async (): Promise<boolean> => {
  try {
    const res = await fetch('/config/runtime-config.json', { cache: 'no-store' });
    if (!res.ok) throw new Error('Runtime config not found or invalid');
    const data = await res.json();
    
    // Validate required fields
    if (!data.SUPABASE_URL || !data.SUPABASE_ANON_KEY) {
       throw new Error('Missing Supabase credentials in runtime config');
    }

    pruneStaleDatabaseStorage(data.SUPABASE_URL);

    runtimeConfig = {
      SUPABASE_URL: data.SUPABASE_URL,
      SUPABASE_ANON_KEY: data.SUPABASE_ANON_KEY,
      LICENSE_SERVER_URL: data.LICENSE_SERVER_URL || '',
      APP_ID: data.APP_ID || 'mediaflow-pro',
      APP_VERSION: data.APP_VERSION || '1.0.0',
      DISTRIBUTION_MODE: data.DISTRIBUTION_MODE || 'customer',
      DATABASE_VERSION: data.DATABASE_VERSION || '1.0.0',
      VERIFIED_DOMAIN: data.VERIFIED_DOMAIN || window.location.hostname,
      CPANEL_UPLOAD_URL: data.CPANEL_UPLOAD_URL,
      CPANEL_DELETE_URL: data.CPANEL_DELETE_URL,
    };
    return true;
  } catch(e) {
    console.error("Failed to load /config/runtime-config.json", e);
    
    // Fallback 1: LocalStorage from Setup Wizard
    const localSetup = localStorage.getItem('mfp_setup_config');
    if (localSetup) {
      try {
        const data = JSON.parse(localSetup);
        runtimeConfig = {
          SUPABASE_URL: data.SUPABASE_URL,
          SUPABASE_ANON_KEY: data.SUPABASE_ANON_KEY,
          LICENSE_SERVER_URL: data.LICENSE_SERVER_URL || '',
          APP_ID: data.APP_ID || 'mediaflow-pro',
          APP_VERSION: data.APP_VERSION || '1.0.0',
          DISTRIBUTION_MODE: data.DISTRIBUTION_MODE || 'customer',
          DATABASE_VERSION: data.DATABASE_VERSION || '1.0.0',
          VERIFIED_DOMAIN: data.VERIFIED_DOMAIN || window.location.hostname,
          CPANEL_UPLOAD_URL: data.CPANEL_UPLOAD_URL,
          CPANEL_DELETE_URL: data.CPANEL_DELETE_URL,
        };
        console.debug("Loaded configuration from LocalStorage Setup Wizard");
        return true;
      } catch (parseErr) {
        console.error("Failed to parse local setup config", parseErr);
      }
    }

    // Fallback 2: Local development using vite env variables
    if (import.meta.env.DEV && import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY) {
       console.warn("Falling back to local Vite environment variables for Supabase");
       runtimeConfig = {
         SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
         SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY,
         LICENSE_SERVER_URL: import.meta.env.VITE_LICENSE_SERVER_URL || '',
         APP_ID: import.meta.env.VITE_APP_ID || 'mediaflow-pro',
         APP_VERSION: '1.0.0',
         DISTRIBUTION_MODE: 'development',
         DATABASE_VERSION: '1.0.0',
         VERIFIED_DOMAIN: 'localhost',
         CPANEL_UPLOAD_URL: import.meta.env.VITE_CPANEL_UPLOAD_URL,
         CPANEL_DELETE_URL: import.meta.env.VITE_CPANEL_DELETE_URL,
       };
       return true;
    }
    return false;
  }
};
