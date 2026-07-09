import React, { createContext, useContext, useEffect, useState } from 'react';
import { getInstallId } from '../lib/installId';
import { getRuntimeConfig } from '../lib/runtimeConfig';
import { useAuthStore } from '../store/authStore';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

interface LicenseDetails {
  customer_email?: string;
  license_prefix?: string;
  activated_at?: string;
  expires_at?: string;
  plan?: string;
  max_users?: number;
}

interface LicenseContextType {
  isValid: boolean | null;
  loading: boolean;
  activateLicense: (key: string) => Promise<void>;
  validate: () => Promise<void>;
  removeLicense: () => void;
  error: string | null;
  details: LicenseDetails | null;
}

const LicenseContext = createContext<LicenseContextType>({
  isValid: null,
  loading: true,
  activateLicense: async () => {},
  validate: async () => {},
  removeLicense: () => {},
  error: null,
  details: null
});

// Mengambil URL dari runtime config agar dinamis di production
export const getLicenseServerUrl = () => {
  return getRuntimeConfig()?.LICENSE_SERVER_URL || "https://license.mdrsh.web.id";
};

export const getAppId = () => {
  return getRuntimeConfig()?.APP_ID || "mediaflow-pro";
};

export const LicenseProvider = ({ children }: { children: React.ReactNode }) => {
  const workspace = useAuthStore((state) => state.workspace);
  const profile = useAuthStore((state) => state.profile);
  const isLicensedInDb = Boolean(workspace?.license_status === 'valid' && workspace?.license_plan && workspace?.license_plan !== 'Free');
  
  // [SECURITY] Localhost bypass ONLY in Vite dev mode (import.meta.env.DEV).
  // Production builds (even served on localhost) will NOT get this bypass.
  const isDevLocalhost = typeof window !== 'undefined' 
    && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    && import.meta.env.DEV;

  // [SECURITY] Do NOT trust localStorage token optimistically.
  // Initialize from DB state or dev-localhost only. Server validation runs in useEffect.
  const [isValid, setIsValid] = useState<boolean>(isDevLocalhost || isLicensedInDb);
  
  // Loading is strictly false on mount. It only becomes true during active manual activation.
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [details, setDetails] = useState<LicenseDetails | null>(
    isDevLocalhost ? { plan: 'Enterprise' } : (isLicensedInDb ? { plan: workspace?.license_plan } : null)
  );

  useEffect(() => {
    // If the active workspace changes, and we don't have a local token, 
    // instantly update the validity based on the DB state.
    if (isDevLocalhost) {
      setIsValid(true);
      setDetails({ plan: 'Enterprise' });
      return;
    }
    
    const localToken = typeof window !== 'undefined' ? localStorage.getItem('mfp_license_token') : null;
    if (!localToken) {
      const dbValid = Boolean(workspace?.license_status === 'valid' && workspace?.license_plan && workspace?.license_plan !== 'Free');
      setIsValid(dbValid);
      if (dbValid) setDetails({ plan: workspace?.license_plan });
    }
    validateLocalToken();
  }, [workspace?.id]); 

  const validateLocalToken = async () => {
    if (isDevLocalhost) {
      setIsValid(true);
      setDetails({ plan: 'Enterprise' });
      return;
    }
    
    const token = localStorage.getItem('mfp_license_token');
    const activeWorkspaceId = useAuthStore.getState().workspace?.id;
    
    // 1. If we don't have a token, we strictly rely on the DB State.
    if (!token) {
      const dbValid = Boolean(workspace?.license_status === 'valid' && workspace?.license_plan && workspace?.license_plan !== 'Free');
      
      if (dbValid) {
        setIsValid(true);
        return;
      }

      // 1b. If active workspace is invalid (e.g. a new personal workspace), check if the entire installation is licensed globally
      if (isSupabaseConfigured && supabase) {
        try {
          const { data, error } = await supabase.rpc('get_global_license_status');
          if (!error && data && data.valid) {
            setIsValid(true);
            setDetails({ plan: data.plan });
            return;
          }
        } catch (e) {
          console.error("Failed to check global license", e);
        }
      }

      setIsValid(false);
      return;
    }

    // 2. We DO have a token locally. The UI is already showing the app (optimistic).
    // Now we validate the token quietly in the background without setting loading=true.
    try {
      let data;
      let responseOk = false;

      if (isSupabaseConfigured && supabase && activeWorkspaceId) {
        // [SECURE] Validate and sync to Supabase Database securely via Edge Function
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('sync-workspace-license', {
          body: {
            license_token: token,
            domain: window.location.hostname,
            install_id: getInstallId(),
            app_id: getAppId(),
            app_version: "1.0.0",
            workspace_id: activeWorkspaceId
          }
        });
        
        if (edgeError) throw edgeError;
        data = edgeData;
        responseOk = data && data.valid !== undefined;
      } else {
        // Fallback for mock mode / no supabase
        const response = await fetch(`${getLicenseServerUrl()}/api/license/validate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            license_token: token,
            domain: window.location.hostname,
            app_id: getAppId(),
            install_id: getInstallId()
          })
        });

        data = await response.json();
        responseOk = response.ok;
      }
      
      if ((responseOk || data?.valid) && data?.valid) {
        setIsValid(true);
        setDetails({
          customer_email: data.customer_email,
          license_prefix: data.license_prefix,
          activated_at: data.activated_at,
          expires_at: data.expires_at,
          plan: data.plan,
          max_users: data.max_users
        });
      } else {
        // Token dicabut atau kedaluwarsa oleh Admin
        setIsValid(false);
        setDetails(null);
        localStorage.removeItem('mfp_license_token');
      }
    } catch (err) {
      // Fallback: Read source of truth from Database securely
      if (activeWorkspaceId && isSupabaseConfigured && supabase) {
        try {
          const { data } = await supabase
            .from('workspaces')
            .select('license_plan, license_status')
            .eq('id', activeWorkspaceId)
            .single();
            
          if (data && data.license_plan && data.license_plan !== 'Free' && data.license_status === 'valid') {
            setIsValid(true);
            setDetails({ plan: data.license_plan });
          } else {
            setIsValid(false);
          }
        } catch (e) {
          console.error("Offline DB Fallback failed", e);
          setIsValid(false);
        }
      } else {
        setIsValid(false);
      }
    }
    setLoading(false);
  };

  const removeLicense = () => {
    localStorage.removeItem('mfp_license_token');
    setIsValid(false);
    setDetails(null);
  };

  const activateLicense = async (key: string) => {
    setLoading(true);
    setError(null);
    try {
      const installId = getInstallId();
      const activeWorkspaceId = useAuthStore.getState().workspace?.id || localStorage.getItem('activeWorkspaceId');
      let data;

      if (isSupabaseConfigured && supabase && activeWorkspaceId) {
        // Secure flow: Call Edge Function to proxy request and securely update database
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('activate-workspace-license', {
          body: {
            license_key: key.trim(),
            domain: window.location.hostname,
            install_id: installId,
            app_id: getAppId(),
            app_version: "1.0.0",
            workspace_id: activeWorkspaceId
          }
        });
        
        if (edgeError) throw edgeError;
        data = edgeData;
      } else {
        // Fallback flow for mock mode / no supabase
        const response = await fetch(`${getLicenseServerUrl()}/api/license/activate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            license_key: key.trim(),
            domain: window.location.hostname,
            install_id: installId,
            app_id: getAppId(),
            app_version: "1.0.0"
          })
        });
        data = await response.json();
      }
      
      if (data && data.valid) {
        localStorage.setItem('mfp_license_token', data.license_token);
        localStorage.setItem('mfp_install_id', installId);
        setIsValid(true);
        setDetails({
          customer_email: data.customer_email,
          license_prefix: data.license_prefix,
          activated_at: data.activated_at,
          expires_at: data.expires_at,
          plan: data.plan,
          max_users: data.max_users
        });
      } else {
        setError(data?.message || data?.error || "License key invalid or already used max times.");
      }
    } catch (err: any) {
      setError("Failed to connect to License Server.");
    }
    setLoading(false);
  };

  return (
    <LicenseContext.Provider value={{ isValid, loading, activateLicense, validate: validateLocalToken, removeLicense, error, details }}>
      {children}
    </LicenseContext.Provider>
  );
};

export const useLicense = () => useContext(LicenseContext);
