export interface RuntimeConfig {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  LICENSE_SERVER_URL?: string;
  APP_ID: string;
  APP_VERSION: string;
  DISTRIBUTION_MODE: 'customer' | 'owner' | 'development';
  DATABASE_VERSION?: string;
  VERIFIED_DOMAIN?: string;
  // [SECURITY] LICENSE_ENFORCEMENT removed — enforcement is always on.
  // It was previously a client-side toggle that could be set to false
  // in runtime-config.json to bypass all license checks.
  CPANEL_UPLOAD_URL?: string;
  CPANEL_UPLOAD_KEY?: string;
  CPANEL_DELETE_URL?: string;
}

let runtimeConfig: RuntimeConfig | null = null;

export const getRuntimeConfig = (): RuntimeConfig | null => {
  return runtimeConfig;
};

export const loadRuntimeConfig = async (): Promise<boolean> => {
  try {
    const res = await fetch('/config/runtime-config.json');
    if (!res.ok) throw new Error('Runtime config not found or invalid');
    const data = await res.json();
    
    // Validate required fields
    if (!data.SUPABASE_URL || !data.SUPABASE_ANON_KEY) {
       throw new Error('Missing Supabase credentials in runtime config');
    }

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
      CPANEL_UPLOAD_KEY: data.CPANEL_UPLOAD_KEY,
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
          CPANEL_UPLOAD_KEY: data.CPANEL_UPLOAD_KEY,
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
         CPANEL_UPLOAD_KEY: import.meta.env.VITE_CPANEL_UPLOAD_KEY,
         CPANEL_DELETE_URL: import.meta.env.VITE_CPANEL_DELETE_URL,
       };
       return true;
    }
    return false;
  }
};
