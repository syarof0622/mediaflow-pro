import React from 'react';
import { Lock, ArrowRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function LicenseLockedPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 max-w-lg w-full rounded-2xl overflow-hidden border border-[#EAECEF] dark:border-slate-800 text-center p-8">
        <div className="w-16 h-16 bg-[#FEE2E2] dark:bg-rose-900/30 text-[#DC2626] rounded-2xl flex items-center justify-center mx-auto mb-5">
          <Lock size={28} />
        </div>
        <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#14151A] dark:text-white mb-3">License Suspended or Invalid</h1>
        <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-7">
          This installation of MediaFlow Pro cannot be verified with the license server. This may happen if your license expired, was revoked, or if the domain does not match.
        </p>
        
        <button type="button" 
          onClick={() => {
            localStorage.removeItem('mfp_license_token');
            navigate('/activate-license');
          }}
          className="w-full min-h-[44px] flex items-center justify-center gap-2 bg-[#18181B] hover:bg-[#27272A] dark:bg-slate-800 text-white py-3 rounded-[10px] font-semibold text-sm transition-colors cursor-pointer"
        >
          Enter New License Key <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}
