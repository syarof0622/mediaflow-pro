import React, { useEffect } from 'react';
import { useAppStore } from '../../store/appStore';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export function ToastContainer() {
  const { toast, hideToast } = useAppStore();

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        hideToast();
      }, 4000);
      return () => clearTimeout(timer);
    }
  }, [toast, hideToast]);

  if (!toast) return null;

  const getStyleAndIcon = () => {
    switch (toast.type) {
      case 'error':
        return {
          bgClass: 'bg-rose-600 dark:bg-rose-700 text-white',
          icon: <AlertCircle className="w-5 h-5 flex-shrink-0" />,
        };
      case 'info':
        return {
          bgClass: 'bg-blue-600 dark:bg-blue-700 text-white',
          icon: <Info className="w-5 h-5 flex-shrink-0" />,
        };
      case 'success':
      default:
        return {
          bgClass: 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900',
          icon: <CheckCircle2 className="w-5 h-5 text-emerald-400 dark:text-emerald-600 flex-shrink-0" />,
        };
    }
  };

  const { bgClass, icon } = getStyleAndIcon();

  return (
    <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] sm:bottom-8 left-1/2 -translate-x-1/2 z-[9999] w-[calc(100%-2rem)] sm:w-auto sm:min-w-[350px] sm:max-w-md animate-in fade-in slide-in-from-bottom-6 duration-300">
      <div className={`flex items-center justify-between gap-3 px-5 py-4 rounded-2xl shadow-2xl border border-white/10 dark:border-black/10 backdrop-blur-md font-semibold text-sm ${bgClass}`}>
        <div className="flex items-center gap-2.5">
          {icon}
          <p className="leading-snug">{toast.message}</p>
        </div>
        <button type="button" 
          onClick={hideToast} 
          className="p-1 hover:bg-white/10 rounded-lg transition-colors ml-2 cursor-pointer opacity-70 hover:opacity-100"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
