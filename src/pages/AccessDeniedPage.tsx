import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldOff, Home } from 'lucide-react';

export function AccessDeniedPage() {
  const navigate = useNavigate();
  
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-800 max-w-md w-full rounded-3xl shadow-xl border border-slate-100 dark:border-slate-700 p-10 text-center">
        <div className="w-20 h-20 bg-rose-100 dark:bg-rose-900/30 text-rose-500 rounded-2xl flex items-center justify-center mx-auto mb-6 shadow-inner">
          <ShieldOff size={36} strokeWidth={1.5} />
        </div>
        
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white mb-3">
          Access Denied
        </h1>
        <p className="text-slate-500 dark:text-slate-400 mb-8 leading-relaxed">
          You do not have permission to view this page. 
          If you believe this is a mistake, contact your workspace administrator.
        </p>
        
        <button type="button"
          onClick={() => navigate('/dashboard')}
          className="w-full inline-flex items-center justify-center gap-2 py-3 px-6 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-md transition-all active:scale-[0.98]"
        >
          <Home size={18} />
          Go to Dashboard
        </button>
      </div>
    </div>
  );
}
