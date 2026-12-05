import React, { useEffect } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loadingLabel?: string;
  isLoading?: boolean;
  variant?: 'default' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  detail,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  loadingLabel,
  isLoading = false,
  variant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open || isLoading) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, isLoading, onCancel]);

  if (!open) return null;

  const isDanger = variant === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm p-4 animate-in fade-in duration-200"
      onClick={() => {
        if (!isLoading) onCancel();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div
        className="relative w-full max-w-[95vw] sm:max-w-md rounded-2xl bg-white dark:bg-slate-900 p-6 shadow-2xl border border-[#EAECEF] dark:border-slate-800 text-left overflow-hidden"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onCancel}
          disabled={isLoading}
          aria-label="Close dialog"
          className="absolute top-4 right-4 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors disabled:opacity-40 cursor-pointer"
        >
          <X size={16} />
        </button>

        <div className="flex items-start gap-3.5 pr-6">
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border ${
              isDanger
                ? 'bg-rose-50 border-rose-100 text-rose-600 dark:bg-rose-950/40 dark:border-rose-900/60 dark:text-rose-400'
                : 'bg-[#F3F1FE] border-[#E4DFFD] text-[#7C6AF2] dark:bg-indigo-950/40 dark:border-indigo-900/60 dark:text-indigo-400'
            }`}
          >
            <AlertTriangle size={20} />
          </div>

          <div className="min-w-0 flex-1">
            <h3
              id="confirm-dialog-title"
              className="text-[17px] font-bold text-[#14151A] dark:text-white leading-snug tracking-tight"
            >
              {title}
            </h3>
            <p className="text-[13.5px] text-[#666D7C] dark:text-slate-400 mt-1.5 leading-relaxed break-words [overflow-wrap:anywhere]">
              {description}
            </p>
          </div>
        </div>

        {detail && (
          <div className="mt-4 px-3.5 py-2.5 rounded-xl bg-[#F8F9FB] dark:bg-slate-800/70 border border-[#EAECEF] dark:border-slate-700/80 text-[12px] font-mono text-[#3F4451] dark:text-slate-300 break-all select-all leading-relaxed">
            {detail}
          </div>
        )}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5 mt-6 pt-4 border-t border-[#F1F3F6] dark:border-slate-800">
          <button
            type="button"
            onClick={onCancel}
            disabled={isLoading}
            className="w-full sm:w-auto sm:min-w-[104px] py-2.5 px-4 bg-[#F4F5F7] hover:bg-[#EAECEF] dark:bg-slate-800 dark:hover:bg-slate-700 text-[#3F4451] dark:text-slate-200 rounded-xl text-[13.5px] font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isLoading}
            className={`w-full sm:w-auto sm:min-w-[112px] py-2.5 px-5 text-white rounded-xl text-[13.5px] font-semibold transition-colors shadow-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer ${
              isDanger
                ? 'bg-rose-600 hover:bg-rose-700 focus:ring-2 focus:ring-rose-500 focus:ring-offset-2 dark:focus:ring-offset-slate-900'
                : 'bg-[#18181B] hover:bg-[#27272A] focus:ring-2 focus:ring-[#7C6AF2] focus:ring-offset-2 dark:focus:ring-offset-slate-900'
            }`}
          >
            {isLoading && <Loader2 size={15} className="animate-spin shrink-0" />}
            <span>{isLoading ? (loadingLabel || `${confirmLabel}...`) : confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
