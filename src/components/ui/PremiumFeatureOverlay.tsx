import React from 'react';
import { Lock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface PremiumFeatureOverlayProps {
  isLocked: boolean;
  title: string;
  description: string;
  buttonText?: string;
  children: React.ReactNode;
}

export function PremiumFeatureOverlay({
  isLocked,
  title,
  description,
  buttonText = "Upgrade Now",
  children
}: PremiumFeatureOverlayProps) {
  const navigate = useNavigate();

  if (!isLocked) {
    return <>{children}</>;
  }

  return (
    <div className="relative w-full h-full min-h-[400px] overflow-hidden flex-1 rounded-xl">
      {/* Background Content (Real component but blurred & disabled) */}
      <div className="absolute inset-0 opacity-40 grayscale blur-[6px] pointer-events-none select-none transition-all duration-500">
        {children}
      </div>
      
      {/* Centered Modal */}
      <div className="absolute inset-0 flex items-center justify-center z-10 p-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl shadow-2xl max-w-md w-full p-8 text-center border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-300">
          <div className="w-14 h-14 bg-amber-100 dark:bg-amber-900/30 rounded-2xl flex items-center justify-center mx-auto mb-6 text-amber-600 dark:text-amber-400 shadow-sm border border-[#FED7AA] dark:border-amber-800/50">
            <Lock size={28} />
          </div>
          
          <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-3 leading-tight">
            {title}
          </h3>
          
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-8 leading-relaxed">
            {description}
          </p>
          
          <button type="button" 
            onClick={() => navigate('/admin/upgrade-center')}
            className="px-6 py-2.5 bg-[#e8a96c] hover:bg-[#d6985a] text-slate-900 dark:text-slate-950 font-semibold rounded-lg transition-all shadow-sm flex items-center justify-center gap-2 mx-auto"
          >
            {buttonText}
          </button>
        </div>
      </div>
    </div>
  );
}
