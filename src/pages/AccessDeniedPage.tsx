import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldOff, Home } from 'lucide-react';

export function AccessDeniedPage() {
  const navigate = useNavigate();
  
  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-slate-950 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 max-w-md w-full rounded-2xl border border-[#EAECEF] dark:border-slate-800 p-8 text-center">
        <div className="w-16 h-16 bg-[#FEE2E2] dark:bg-rose-900/30 text-[#DC2626] rounded-2xl flex items-center justify-center mx-auto mb-5">
          <ShieldOff size={30} strokeWidth={1.75} />
        </div>
        
        <h1 className="text-[20px] font-bold tracking-[-0.02em] text-[#14151A] dark:text-white mb-2.5">
          Access Denied
        </h1>
        <p className="text-[13px] text-[#666D7C] dark:text-slate-400 mb-7 leading-relaxed">
          You do not have permission to view this page. 
          If you believe this is a mistake, contact your workspace administrator.
        </p>
        
        <button type="button"
          onClick={() => navigate('/dashboard')}
          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-3 px-6 bg-[#18181B] hover:bg-[#27272A] dark:bg-[#7C6AF2] text-white font-semibold text-sm rounded-[10px] transition-colors cursor-pointer"
        >
          <Home size={18} />
          Go to Dashboard
        </button>
      </div>
    </div>
  );
}
