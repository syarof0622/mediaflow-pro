import React from 'react';
import { Lock, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function LicenseLockedPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-800 max-w-lg w-full rounded-3xl shadow-xl overflow-hidden border border-slate-200 dark:border-slate-700 text-center p-8">
        <div className="w-20 h-20 bg-rose-100 dark:bg-rose-900/30 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-6">
          <Lock size={32} />
        </div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-4">License Suspended or Invalid</h1>
        <p className="text-slate-500 dark:text-slate-400 mb-8">
          This installation of MediaFlow Pro cannot be verified with the license server. This may happen if your license expired, was revoked, or if the domain does not match.
        </p>
        
        <button type="button" 
          onClick={() => {
            localStorage.removeItem('mfp_license_token');
            navigate('/activate-license');
          }}
          className="w-full flex items-center justify-center gap-2 bg-slate-100 dark:bg-slate-900 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 py-3 rounded-xl font-bold transition-colors"
        >
          Enter New License Key <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}
