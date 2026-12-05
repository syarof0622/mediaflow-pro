import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export type PageSizeOption = number | 'all';

interface PaginationBarProps {
  totalItems: number;
  currentPage: number;
  pageSize: PageSizeOption;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: PageSizeOption) => void;
  pageSizeOptions?: PageSizeOption[];
  itemLabel?: string;
  className?: string;
}

/**
 * Shared client-side pagination bar matching Media Flow Pro card/table styling.
 */
export function PaginationBar({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 25, 50, 'all'],
  itemLabel = 'item',
  className = '',
}: PaginationBarProps) {
  if (totalItems === 0) return null;

  const numericSize = pageSize === 'all' ? Math.max(totalItems, 1) : Math.max(1, pageSize);
  const totalPages = pageSize === 'all' ? 1 : Math.max(1, Math.ceil(totalItems / numericSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const minOption = Math.min(
    ...pageSizeOptions.filter((opt): opt is number => typeof opt === 'number'),
    numericSize,
  );

  // Only hide completely if list fits within the smallest option and no custom control is needed.
  if (totalItems <= minOption && pageSize !== 'all' && totalPages <= 1) {
    return null;
  }

  const startIdx = pageSize === 'all' ? 1 : (safePage - 1) * numericSize + 1;
  const endIdx = pageSize === 'all' ? totalItems : Math.min(safePage * numericSize, totalItems);

  const pageNumbers: (number | 'ellipsis-left' | 'ellipsis-right')[] = [];
  if (totalPages <= 5) {
    for (let i = 1; i <= totalPages; i++) pageNumbers.push(i);
  } else {
    pageNumbers.push(1);
    if (safePage > 3) pageNumbers.push('ellipsis-left');
    for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) {
      pageNumbers.push(i);
    }
    if (safePage < totalPages - 2) pageNumbers.push('ellipsis-right');
    pageNumbers.push(totalPages);
  }

  return (
    <div
      className={`pt-3 mt-1 border-t border-[#EAECEF] dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2 text-[#666D7C] dark:text-slate-400">
        <span>
          Menampilkan{' '}
          <strong className="text-[#14151A] dark:text-white tabular-nums">
            {pageSize === 'all' ? `semua ${totalItems}` : `${startIdx}–${endIdx} dari ${totalItems}`}
          </strong>{' '}
          {itemLabel}
        </span>

        {onPageSizeChange && pageSizeOptions.length > 1 && totalItems > minOption && (
          <div className="inline-flex items-center gap-1 ml-1">
            {pageSizeOptions.map((opt) => {
              const active = pageSize === opt;
              return (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={() => {
                    onPageSizeChange(opt);
                    onPageChange(1);
                  }}
                  className={`h-6 px-2 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#F4F1FE] text-[#7C6AF2] dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'bg-[#F4F5F7] dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:text-[#14151A] dark:hover:text-white'
                  }`}
                >
                  {opt === 'all' ? 'Semua' : opt}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(Math.max(1, safePage - 1))}
            disabled={safePage <= 1}
            aria-label="Halaman sebelumnya"
            className="h-7 px-2 rounded-md border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] disabled:opacity-40 flex items-center gap-0.5 cursor-pointer disabled:cursor-default"
          >
            <ChevronLeft size={13} />
            <span className="hidden sm:inline">Prev</span>
          </button>

          {pageNumbers.map((entry) =>
            typeof entry === 'string' ? (
              <span key={entry} className="px-1 text-[11px] text-[#949BA8] select-none">
                ...
              </span>
            ) : (
              <button
                key={entry}
                type="button"
                onClick={() => onPageChange(entry)}
                className={`min-w-[28px] h-7 px-1.5 rounded-md text-[11px] font-semibold tabular-nums transition-colors cursor-pointer ${
                  safePage === entry
                    ? 'bg-[#18181B] dark:bg-[#7C6AF2] text-white'
                    : 'border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#666D7C] dark:text-slate-300 hover:bg-[#F4F5F7]'
                }`}
              >
                {entry}
              </button>
            ),
          )}

          <button
            type="button"
            onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
            disabled={safePage >= totalPages}
            aria-label="Halaman berikutnya"
            className="h-7 px-2 rounded-md border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-800 text-[11px] font-semibold text-[#14151A] dark:text-white hover:bg-[#F4F5F7] disabled:opacity-40 flex items-center gap-0.5 cursor-pointer disabled:cursor-default"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight size={13} />
          </button>
        </div>
      )}
    </div>
  );
}

export function slicePaginated<T>(items: T[], currentPage: number, pageSize: PageSizeOption): T[] {
  if (pageSize === 'all') return items;
  const size = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  return items.slice((safePage - 1) * size, safePage * size);
}
