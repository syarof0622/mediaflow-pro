import React, { useState } from 'react';
import { Key, Server, Loader2, ArrowRight } from 'lucide-react';
import { licenseClient } from '../services/licenseClient';
import { getRuntimeConfig } from '../lib/runtimeConfig';
import { getInstallId } from '../lib/installId';
import { useLicense } from '../contexts/LicenseContext';
import { useNavigate } from 'react-router-dom';

export function ActivateLicensePage() {
  const [licenseKey, setLicenseKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const config = getRuntimeConfig();
  const { validate } = useLicense();
  const navigate = useNavigate();

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!licenseKey.trim()) return;
    
    setIsLoading(true);
    setError(null);
    try {
      const res = await licenseClient.activateLicense({
        license_key: licenseKey.trim(),
        domain: window.location.hostname,
        install_id: getInstallId(),
        app_id: config?.APP_ID || 'mediaflow-pro',
        app_version: config?.APP_VERSION || '1.0.0',
        database_version: config?.DATABASE_VERSION || '1.0.0'
      });
      
      if (res.license_token) {
        localStorage.setItem('mfp_license_token', res.license_token);
        await validate();
        navigate('/');
      } else {
        throw new Error('Invalid response from server');
      }
    } catch (err: any) {
      if (err.message === 'not_configured') {
        setError('License server is not configured in your runtime config.');
      } else {
        setError(err.message || 'Failed to activate license');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F8F9FB] dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 max-w-lg w-full rounded-2xl overflow-hidden border border-[#EAECEF] dark:border-slate-800">
        <div className="p-7 border-b border-[#EAECEF] dark:border-slate-800 bg-[#F8F9FB] dark:bg-slate-900/50">
          <div className="w-12 h-12 bg-[#ECEEF2] dark:bg-indigo-900/30 text-[#7C6AF2] rounded-xl flex items-center justify-center mb-4">
            <Key size={24} />
          </div>
          <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#14151A] dark:text-white mb-1">Activate License</h1>
          <p className="text-[13px] text-[#666D7C] dark:text-slate-400">
            Enter your license key to activate this MediaFlow Pro installation.
          </p>
        </div>

        <form onSubmit={handleActivate} className="p-8 space-y-6">
          {error && (
            <div className="p-4 bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 text-sm rounded-xl border border-rose-200 dark:border-rose-800/30">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">License Key</label>
            <input 
              type="text"
              value={licenseKey}
              onChange={(e) => setLicenseKey(e.target.value)}
              placeholder="MFP-XXXX-XXXX-XXXX"
              className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl outline-none focus:ring-2 focus:ring-[#7C6AF2] text-slate-900 dark:text-white font-mono"
            />
          </div>

          <div className="bg-slate-50 dark:bg-slate-900 rounded-xl p-4 border border-slate-200 dark:border-slate-700 space-y-2">
            <div className="flex justify-between gap-3 text-xs">
              <span className="text-slate-500 shrink-0 whitespace-nowrap">Domain</span>
              <span className="font-mono text-slate-700 dark:text-slate-300 truncate min-w-0 text-right">{window.location.hostname}</span>
            </div>
            <div className="flex justify-between gap-3 text-xs">
              <span className="text-slate-500 shrink-0 whitespace-nowrap">Install ID</span>
              <span className="font-mono text-slate-700 dark:text-slate-300 truncate min-w-0 text-right" title={getInstallId()}>{getInstallId()}</span>
            </div>
            <div className="flex justify-between gap-3 text-xs">
              <span className="text-slate-500 shrink-0 whitespace-nowrap">App Version</span>
              <span className="font-mono text-slate-700 dark:text-slate-300">{config?.APP_VERSION || '1.0.0'}</span>
            </div>
          </div>

          <button 
            type="submit"
            disabled={isLoading || !licenseKey.trim()}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white py-3 rounded-[10px] font-semibold text-sm transition-colors disabled:opacity-50 cursor-pointer"
          >
            {isLoading ? <Loader2 size={18} className="animate-spin" /> : (
              <>Activate Installation <ArrowRight size={18} /></>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
