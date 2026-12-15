import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { format, parseISO, startOfMonth, endOfMonth, startOfWeek, endOfWeek, eachDayOfInterval, isSameMonth, isSameDay, addMonths, subMonths } from 'date-fns';
import { Check, ChevronLeft, ChevronRight, Clock, Repeat } from 'lucide-react';
import { RECURRENCE_OPTIONS, type TaskRecurrence } from '../../lib/taskRecurrence';

interface CustomDatePickerProps {
  value: string | null;
  onChange: (date: string | null) => void;
  children: React.ReactNode;
  align?: 'left' | 'right';
  onOpenChange?: (isOpen: boolean) => void;
  /** Optional time of day (HH:mm). The clock button only appears when onTimeChange is given. */
  time?: string | null;
  onTimeChange?: (time: string | null) => void;
  /** Optional repeat rule. The repeat button only appears when onRecurrenceChange is given. */
  recurrence?: string | null;
  onRecurrenceChange?: (rule: TaskRecurrence | null) => void;
}

export function CustomDatePickerPopover({ value, onChange, children, align = 'left', onOpenChange, time, onTimeChange, recurrence, onRecurrenceChange }: CustomDatePickerProps) {
  const [panel, setPanel] = useState<'none' | 'time' | 'repeat'>('none');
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
    const estHeight = 365 + (panel === 'none' ? 0 : panel === 'time' ? 70 : 230);
    let left = align === 'right' ? rect.right - popWidth : rect.left;
    left = Math.max(12, Math.min(left, vw - popWidth - 12));
    let top = rect.bottom + 8;
    if (top + estHeight > vh - 12 && rect.top - estHeight - 8 > 12) {
      top = rect.top - estHeight - 8;
    } else if (top + estHeight > vh - 12) {
      top = Math.max(12, vh - estHeight - 12);
    }
    setPopoverCoords({ top, left, width: popWidth });
  }, [align, panel]);

  useEffect(() => {
    if (!isOpen) setPanel('none');
  }, [isOpen]);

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
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        if (onOpenChange) onOpenChange(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      window.addEventListener('keydown', handleEscape);
      window.addEventListener('resize', updatePosition);
      window.addEventListener('scroll', updatePosition, true);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleEscape);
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
          data-escape-layer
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

          {panel === 'time' && onTimeChange && (
            <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Jam</span>
              <input
                type="time"
                value={time || ''}
                onChange={(e) => onTimeChange(e.target.value || null)}
                className="h-9 flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm outline-none focus:border-[#7C6AF2]"
              />
              {time && (
                <button type="button" onClick={() => onTimeChange(null)} className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-2">
                  Hapus
                </button>
              )}
            </div>
          )}
          {panel === 'repeat' && onRecurrenceChange && (
            <div className="px-2 py-2 border-t border-slate-100 dark:border-slate-800">
              <p className="px-2 pb-1 text-[11px] text-slate-400">
                Saat task ini selesai (status Published), task berikutnya dibuat otomatis.
              </p>
              {[{ value: null, label: 'Tidak berulang' }, ...RECURRENCE_OPTIONS].map((o) => (
                <button
                  key={o.value ?? 'none'}
                  type="button"
                  onClick={() => onRecurrenceChange(o.value as TaskRecurrence | null)}
                  className="w-full flex items-center justify-between px-3 py-1.5 rounded-md text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {o.label}
                  {(recurrence || null) === o.value && <Check size={14} className="text-[#7C6AF2]" />}
                </button>
              ))}
            </div>
          )}

          {/* Footer section */}
          <div className="p-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between">
            <div className="flex gap-2">
              {onTimeChange && (
                <button
                  type="button"
                  title="Jam"
                  aria-label="Atur jam"
                  aria-pressed={panel === 'time'}
                  onClick={() => setPanel(panel === 'time' ? 'none' : 'time')}
                  className={`p-2 rounded-md transition-colors flex items-center gap-1.5 text-xs font-semibold ${panel === 'time' || time ? 'text-[#7C6AF2] bg-[#F4F1FE] dark:bg-indigo-950/40' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                >
                  <Clock size={18} />{time ? <span className="tabular-nums">{time}</span> : null}
                </button>
              )}
              {onRecurrenceChange && (
                <button
                  type="button"
                  title="Ulangi"
                  aria-label="Atur pengulangan"
                  aria-pressed={panel === 'repeat'}
                  onClick={() => setPanel(panel === 'repeat' ? 'none' : 'repeat')}
                  className={`p-2 rounded-md transition-colors flex items-center gap-1.5 text-xs font-semibold ${panel === 'repeat' || recurrence ? 'text-[#7C6AF2] bg-[#F4F1FE] dark:bg-indigo-950/40' : 'text-slate-500 hover:text-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'}`}
                >
                  <Repeat size={18} />{recurrence ? <span>{RECURRENCE_OPTIONS.find((o) => o.value === recurrence)?.label.replace('Setiap ', '')}</span> : null}
                </button>
              )}
              {!onTimeChange && !onRecurrenceChange && <span className="w-2" />}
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
