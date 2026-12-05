import React, { useState } from 'react';
import { useLicense } from '../contexts/LicenseContext';

export default function LicenseGuard({ children }: { children: React.ReactNode }) {
  const { isValid, loading, activateLicense, error } = useLicense();
  const [key, setKey] = useState('');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FB] dark:bg-slate-950">
        <div className="text-[#666D7C] text-sm font-medium">Verifying license...</div>
      </div>
    );
  }

  if (isValid === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8F9FB] dark:bg-slate-950 p-4">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 p-7 rounded-2xl">
          <h2 className="text-xl font-bold text-[#14151A] dark:text-white mb-1.5">Activate MediaFlow Pro</h2>
          <p className="text-[#666D7C] dark:text-slate-400 text-[13px] mb-6">
            Please enter your license key to continue using this workspace.
          </p>
          
          {error && (
            <div className="bg-[#FEE2E2] text-[#DC2626] p-3 rounded-xl text-xs font-medium mb-5">
              {error}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); activateLicense(key); }} className="space-y-4">
            <div>
              <label className="text-[#14151A] dark:text-slate-200 text-xs font-semibold mb-1.5 block">License Key</label>
              <input 
                type="text" 
                required
                placeholder="MFP-XXXX-XXXX-XXXX"
                className="w-full bg-[#F8F9FB] dark:bg-slate-950 border border-[#EAECEF] dark:border-slate-800 text-[#14151A] dark:text-white rounded-[10px] px-3.5 py-2.5 text-sm outline-none focus:border-[#7C6AF2]"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </div>
            <button 
              type="submit" 
              className="w-full bg-[#18181B] hover:bg-[#27272A] text-white font-semibold text-sm py-2.5 rounded-[10px] transition-colors cursor-pointer"
            >
              Activate Now
            </button>
          </form>
        </div>
      </div>
    );
  }

  // Jika isValid === true, tampilkan aplikasi utamanya
  return <>{children}</>;
}
