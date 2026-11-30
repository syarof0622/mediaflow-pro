import React from 'react';

interface PageShellProps {
  title?: string | React.ReactNode;
  subtitle?: string | React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function PageShell({ title, subtitle, actions, children, className = '' }: PageShellProps) {
  return (
    <div className={`mobile-page-shell mobile-page-canvas h-full overflow-y-auto overscroll-contain w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6 lg:py-8 space-y-4 sm:space-y-6 pb-8 sm:pb-10 ${className}`}>
      {(title || actions) && (
        <div className={`${title && !actions ? 'hidden sm:flex' : 'flex'} flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4`}>
          <div className="hidden sm:block min-w-0">
            {title && <h1 className="text-xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2 min-w-0">{title}</h1>}
            {subtitle && <p className="text-sm sm:text-base text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-2">{subtitle}</p>}
          </div>
          {actions && (
            <div className="mobile-page-actions flex flex-wrap items-center gap-2 sm:gap-3">
              {actions}
            </div>
          )}
        </div>
      )}
      {children}
    </div>
  );
}
