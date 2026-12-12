import React from 'react';

interface StatTileProps {
  label: string;
  value: React.ReactNode;
  /** Short caption next to the value, e.g. "2 overdue". */
  hint?: React.ReactNode;
  hintClassName?: string;
  icon?: React.ReactNode;
  valueClassName?: string;
  /** Compact tiles are for 3-up strips: smaller on phones, same as regular tiles from sm up. */
  compact?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * The one summary-number tile used across pages: label on top, number below, optional hint on the right.
 * Same radius, padding, type sizes and minimum height everywhere so pages line up.
 */
export function StatTile({
  label,
  value,
  hint,
  hintClassName = 'text-[#666D7C] dark:text-slate-400',
  icon,
  valueClassName = 'text-[#14151A] dark:text-white',
  compact = false,
  onClick,
  className = '',
}: StatTileProps) {
  const Tag: any = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`bg-white dark:bg-slate-900 border border-[#EAECEF] dark:border-slate-800 rounded-2xl flex flex-col justify-between min-w-0 text-left ${
        compact ? 'p-3 sm:p-5 min-h-[76px] sm:min-h-[108px]' : 'p-4 sm:p-5 min-h-[100px] sm:min-h-[108px]'
      } ${onClick ? 'cursor-pointer hover:border-[#D5D9E2] transition-colors' : ''} ${className}`.trim()}
    >
      <div className="flex items-center justify-between gap-2">
        <span className={`${compact ? 'text-[11px] sm:text-[12px]' : 'text-[12px]'} font-medium text-[#666D7C] dark:text-slate-400 ${compact ? 'leading-tight sm:truncate' : 'truncate'}`}>{label}</span>
        {icon && <span className="text-[#949BA8] shrink-0">{icon}</span>}
      </div>
      <div className={`flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 ${compact ? 'mt-2 sm:mt-3' : 'mt-3'}`}>
        <span className={`${compact ? 'text-[20px] sm:text-[26px]' : 'text-[24px] sm:text-[26px]'} font-bold tracking-tight tabular-nums leading-none ${valueClassName}`}>{value}</span>
        {hint && <span className={`text-[11px] font-semibold leading-tight ${compact ? 'hidden sm:inline' : ''} ${hintClassName}`}>{hint}</span>}
      </div>
    </Tag>
  );
}
