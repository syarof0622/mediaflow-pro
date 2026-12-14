import React from 'react';

export const PAGE_HEADER_TITLE_CLASS =
  'text-[20px] sm:text-[22px] font-bold tracking-[-0.02em] leading-[1.25] text-[#14151A] dark:text-white flex items-center gap-2.5 flex-wrap min-w-0';

export const PAGE_HEADER_SUBTITLE_CLASS =
  'text-[12.5px] sm:text-[13px] leading-[1.45] text-[#666D7C] dark:text-slate-400 mt-0.5';

export const PAGE_HEADER_BADGE_CLASS =
  'text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 tabular-nums leading-none';

interface PageHeaderProps {
  title: React.ReactNode;
  badge?: React.ReactNode;
  subtitle?: React.ReactNode;
  subtitleClassName?: string;
  actions?: React.ReactNode;
  actionsClassName?: string;
  breakpoint?: 'sm' | 'lg' | 'xl';
  className?: string;
  /** Hide title and subtitle below the sm breakpoint (the mobile top bar already shows the page name). */
  hideTextOnMobile?: boolean;
}

export function PageHeader({
  title,
  badge,
  subtitle,
  subtitleClassName = '',
  actions,
  actionsClassName,
  breakpoint = 'sm',
  className = '',
  hideTextOnMobile = true,
}: PageHeaderProps) {
  const rowLayout =
    breakpoint === 'xl'
      ? 'flex-col xl:flex-row xl:items-center justify-between gap-3 sm:gap-4'
      : breakpoint === 'lg'
        ? 'flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4'
        : 'flex-col sm:flex-row sm:items-center justify-between gap-3';

  return (
    <div className={`flex ${rowLayout} ${!actions && hideTextOnMobile ? 'max-sm:sr-only' : ''} ${className}`}>
      {/* On phones the top bar already shows the page title: keep the heading for screen readers only,
          so the space goes to the content (pass hideTextOnMobile={false} to show it). */}
      <div className={`min-w-0 ${hideTextOnMobile ? 'max-sm:sr-only' : ''}`.trim()}>
        <h1 className={PAGE_HEADER_TITLE_CLASS}>
          <span>{title}</span>
          {badge}
        </h1>
        {subtitle && (
          <p className={`${PAGE_HEADER_SUBTITLE_CLASS} ${subtitleClassName}`.trim()}>
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div
          className={`${
            actionsClassName ||
            'flex flex-wrap items-center gap-2 sm:gap-2.5 flex-shrink-0 w-full sm:w-auto'
          } page-header-actions`}
        >
          {actions}
        </div>
      )}
    </div>
  );
}

interface PageShellProps {
  title?: string | React.ReactNode;
  subtitle?: string | React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function PageShell({ title, subtitle, actions, children, className = '' }: PageShellProps) {
  return (
    <div
      className={`mobile-page-shell mobile-page-canvas h-full overflow-y-auto overscroll-contain w-full px-4 sm:px-7 pt-4 sm:pt-6 space-y-4 sm:space-y-5 pb-6 sm:pb-10 ${className}`}
    >
      {(title || actions) && (
        <div className={`${title && !actions ? 'hidden sm:flex' : 'flex'} flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4`}>
          <div className="hidden sm:block min-w-0">
            {title && <h1 className={PAGE_HEADER_TITLE_CLASS}>{title}</h1>}
            {subtitle && <p className={PAGE_HEADER_SUBTITLE_CLASS}>{subtitle}</p>}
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
