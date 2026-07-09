import React, { useState } from 'react';
import { useLicense } from '../contexts/LicenseContext';

export default function LicenseGuard({ children }: { children: React.ReactNode }) {
  const { isValid, loading, activateLicense, error } = useLicense();
  const [key, setKey] = useState('');

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-900">
        <div className="text-slate-400 font-mono">Verifying License...</div>
      </div>
    );
  }

  if (isValid === false) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
        <div className="max-w-md w-full bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-2xl">
          <h2 className="text-2xl font-bold text-white mb-2">Activate MediaFlow Pro</h2>
          <p className="text-slate-400 text-sm mb-6">
            Please enter your license key to continue using this application.
          </p>
          
          {error && (
            <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 p-3 rounded-lg text-sm mb-6">
              {error}
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); activateLicense(key); }} className="space-y-4">
            <div>
              <label className="text-slate-300 text-sm font-medium mb-1 block">License Key</label>
              <input 
                type="text" 
                required
                placeholder="MFP-XXXX-XXXX-XXXX"
                className="w-full bg-slate-950 border border-slate-800 text-white rounded-lg p-3 outline-none focus:border-indigo-500"
                value={key}
                onChange={(e) => setKey(e.target.value)}
              />
            </div>
            <button 
              type="submit" 
              className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-medium py-3 rounded-lg transition-colors"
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
