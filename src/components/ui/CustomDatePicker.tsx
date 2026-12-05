import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths } from 'date-fns';
import { ChevronLeft, ChevronRight, Clock, Repeat } from 'lucide-react';

interface CustomDatePickerProps {
  value: string | null;
  onChange: (date: string | null) => void;
  children: React.ReactNode;
  align?: 'left' | 'right';
  onOpenChange?: (isOpen: boolean) => void;
}

export function CustomDatePickerPopover({ value, onChange, children, align = 'left', onOpenChange }: CustomDatePickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(value ? parseISO(value) : new Date());
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number; width: number }>({ top: 0, left: 12, width: 320 });
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const updatePosition = useCallback(() => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popWidth = Math.min(320, vw - 24);
    const estHeight = 365;
    let left = align === 'right' ? rect.right - popWidth : rect.left;
    left = Math.max(12, Math.min(left, vw - popWidth - 12));
    let top = rect.bottom + 8;
    if (top + estHeight > vh - 12 && rect.top - estHeight - 8 > 12) {
      top = rect.top - estHeight - 8;
    } else if (top + estHeight > vh - 12) {
      top = Math.max(12, vh - estHeight - 12);
    }
    setPopoverCoords({ top, left, width: popWidth });
  }, [align]);

  useEffect(() => {
    if (isOpen && value) {
      setCurrentMonth(parseISO(value));
    }
    if (isOpen) {
      updatePosition();
    }
  }, [isOpen, value, updatePosition]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setIsOpen(false);
        if (onOpenChange) onOpenChange(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('resize', updatePosition);
      window.addEventListener('scroll', updatePosition, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen, onOpenChange, updatePosition]);

  const handleDateClick = (day: Date) => {
    // Use local date string format to prevent UTC timezone shifts
    onChange(format(day, 'yyyy-MM-dd'));
    setIsOpen(false);
    if (onOpenChange) onOpenChange(false);
  };

  const handleClear = () => {
    onChange(null);
    setIsOpen(false);
    if (onOpenChange) onOpenChange(false);
  };

  const selectedDate = value ? parseISO(value) : null;
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 1 }); // Monday start
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const dateFormat = "d";
  const days = eachDayOfInterval({ start: startDate, end: endDate });

  const weekDays = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

  return (
    <div className="relative inline-block" ref={containerRef}>
      <div onClick={() => {
        const next = !isOpen;
        setIsOpen(next);
        if (onOpenChange) onOpenChange(next);
      }} className="inline-block">
        {children}
      </div>

      {isOpen && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          style={{ top: popoverCoords.top, left: popoverCoords.left, width: popoverCoords.width }}
          className="fixed bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 z-[150] overflow-hidden text-slate-800 dark:text-slate-200 max-h-[calc(100dvh-24px)] overflow-y-auto"
        >

          <div className="p-4">
            <div className="flex items-center justify-between mb-4">
              <button
                type="button"
                onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}
                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors text-slate-500"
              >
                <ChevronLeft size={20} />
              </button>
              <h3 className="font-semibold text-[15px]">
                {format(currentMonth, 'MMMM yyyy')}
              </h3>
              <button
                type="button"
                onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}
                className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors text-slate-500"
              >
                <ChevronRight size={20} />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center mb-2">
              {weekDays.map((day, i) => (
                <div key={i} className="text-xs font-semibold text-slate-400 py-1">
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-y-1 gap-x-1 text-center">
              {days.map((day, i) => {
                const isSelected = selectedDate ? isSameDay(day, selectedDate) : false;
                const isCurrentMonth = isSameMonth(day, currentMonth);

                return (
                  <button
                    type="button"
                    key={i}
                    onClick={() => handleDateClick(day)}
                    className={`
                      w-8 h-8 mx-auto rounded-full flex items-center justify-center text-sm transition-all
                      ${!isCurrentMonth ? 'text-slate-300 dark:text-slate-600' : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}
                      ${isSelected ? '!bg-[#7C6AF2] text-white font-bold ring-2 ring-indigo-200 dark:ring-indigo-900 shadow-sm' : ''}
                    `}
                  >
                    {format(day, dateFormat)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Footer section */}
          <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between">
            <div className="flex gap-2">
              <button type="button" className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors">
                <Clock size={18} />
              </button>
              <button type="button" className="p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-md transition-colors">
                <Repeat size={18} />
              </button>
            </div>
            <button
              type="button"
              onClick={handleClear}
              className="text-sm font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 px-3 py-1.5"
            >
              Clear
            </button>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
