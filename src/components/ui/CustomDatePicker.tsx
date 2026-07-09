import React, { useState, useRef, useEffect } from 'react';
import { format, parseISO, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths } from 'date-fns';
import { ChevronLeft, ChevronRight, Clock, Repeat, X } from 'lucide-react';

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
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen && value) {
      setCurrentMonth(parseISO(value));
    }
  }, [isOpen, value]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        if (onOpenChange) onOpenChange(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onOpenChange]);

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

      {isOpen && (
        <div className={`absolute top-full ${align === 'right' ? 'right-0' : 'left-0'} mt-2 bg-white dark:bg-slate-900 rounded-xl shadow-2xl border border-slate-200 dark:border-slate-700 w-80 z-[100] overflow-hidden text-slate-800 dark:text-slate-200`}>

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
                      ${isSelected ? '!bg-indigo-600 text-white font-bold ring-2 ring-indigo-200 dark:ring-indigo-900 shadow-sm' : ''}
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
        </div>
      )}
    </div>
  );
}
