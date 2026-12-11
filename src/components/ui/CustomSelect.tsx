import React, { useState, useRef, useEffect, useLayoutEffect, useId, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

interface ParsedOption {
  value: string;
  label: string;
  disabled?: boolean;
  group?: string;
}

function extractText(node: React.ReactNode): string {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function parseOptions(children: React.ReactNode, currentGroup?: string): ParsedOption[] {
  const result: ParsedOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment) {
      result.push(...parseOptions((child.props as { children?: React.ReactNode }).children, currentGroup));
      return;
    }
    if (child.type === 'optgroup') {
      const props = child.props as React.OptgroupHTMLAttributes<HTMLOptGroupElement> & { children?: React.ReactNode };
      result.push(...parseOptions(props.children, props.label || 'Group'));
      return;
    }
    if (child.type === 'option') {
      const props = child.props as React.OptionHTMLAttributes<HTMLOptionElement> & { children?: React.ReactNode };
      const label = extractText(props.children).trim();
      const val = props.value !== undefined ? String(props.value) : label;
      result.push({
        value: val,
        label: label || val,
        disabled: Boolean(props.disabled),
        group: currentGroup,
      });
    }
  });
  return result;
}

export interface CustomSelectProps extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  children?: React.ReactNode;
  searchable?: boolean;
  searchPlaceholder?: string;
}

export const CustomSelect: React.FC<CustomSelectProps> = ({
  value,
  defaultValue,
  onChange,
  disabled = false,
  required = false,
  searchable = false,
  searchPlaceholder = 'Search...',
  name,
  id,
  className = '',
  style,
  children,
  onClick,
  onFocus,
  onBlur,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  title,
}) => {
  const options = useMemo(() => parseOptions(children), [children]);
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(() => {
    if (defaultValue !== undefined) return String(defaultValue);
    return options[0]?.value ?? '';
  });

  const currentValue = isControlled ? String(value ?? '') : internalValue;
  const selectedOption = useMemo(
    () => options.find((o) => o.value === currentValue) || options[0],
    [options, currentValue]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties>({});
  const [placement, setPlacement] = useState<'bottom' | 'top'>('bottom');

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const typeaheadRef = useRef<{ buffer: string; timer: number | null }>({ buffer: '', timer: null });

  const visibleOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!searchable || !q) return options;
    return options.filter((opt) => opt.value !== '' && opt.label.toLowerCase().includes(q));
  }, [options, searchable, searchQuery]);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      return;
    }
    if (searchable) {
      const id = window.requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [isOpen, searchable]);

  const reactId = useId();
  const listboxId = `cs-listbox-${reactId}`;

  const hideBuiltInChevron = className.includes('no-chevron');
  const isFullWidth = /\bw-full\b/.test(className);
  const hasExplicitRightPadding = /\bpr-\d/.test(className);

  // Compute viewport-aware menu position (flips block & inline if overflowing viewport edges)
  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const gap = 6;
    const estimatedItemH = 34;
    const desiredHeight = Math.min(272, Math.max(48, options.length * estimatedItemH + 12));

    const spaceBelow = vh - rect.bottom - gap;
    const spaceAbove = rect.top - gap;
    const openUpward = spaceBelow < desiredHeight && spaceAbove > spaceBelow;

    const menuWidth = Math.min(vw - 16, Math.max(rect.width, 168));
    let left = rect.left;
    if (left + menuWidth > vw - 8) {
      left = Math.max(8, rect.right - menuWidth);
    }
    if (left < 8) left = 8;

    const maxHeight = Math.max(120, Math.min(280, (openUpward ? spaceAbove : spaceBelow) - 8));

    setPlacement(openUpward ? 'top' : 'bottom');
    setMenuStyle({
      position: 'fixed',
      left: `${Math.round(left)}px`,
      width: `${Math.round(menuWidth)}px`,
      maxHeight: `${Math.round(maxHeight)}px`,
      ...(openUpward
        ? { bottom: `${Math.round(vh - rect.top + gap)}px` }
        : { top: `${Math.round(rect.bottom + gap)}px` }),
      zIndex: 9999,
    });
  }, [options.length]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleScrollOrResize = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      updatePosition();
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };
    const handleKeyGlobal = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', handleScrollOrResize, true);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyGlobal);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize, true);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyGlobal);
    };
  }, [isOpen, updatePosition]);

  // Scroll highlighted option into view when navigating with keyboard
  useEffect(() => {
    if (!isOpen || highlightedIndex < 0 || !menuRef.current) return;
    const item = menuRef.current.querySelector<HTMLElement>(`[data-opt-idx="${highlightedIndex}"]`);
    item?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, highlightedIndex]);

  const selectOption = useCallback(
    (opt: ParsedOption) => {
      if (opt.disabled) return;
      if (!isControlled) {
        setInternalValue(opt.value);
      }
      if (onChange) {
        const syntheticEvent = {
          target: { value: opt.value, name: name || '' },
          currentTarget: { value: opt.value, name: name || '' },
        } as unknown as React.ChangeEvent<HTMLSelectElement>;
        onChange(syntheticEvent);
      }
      setIsOpen(false);
      triggerRef.current?.focus();
    },
    [isControlled, name, onChange]
  );

  const openMenu = useCallback(() => {
    if (disabled) return;
    const currentIdx = options.findIndex((o) => o.value === currentValue && !o.disabled);
    const firstEnabled = options.findIndex((o) => !o.disabled);
    setHighlightedIndex(currentIdx >= 0 ? currentIdx : firstEnabled);
    setIsOpen(true);
  }, [disabled, options, currentValue]);

  const moveHighlight = useCallback(
    (delta: number) => {
      if (options.length === 0) return;
      let next = highlightedIndex;
      for (let step = 0; step < options.length; step++) {
        next = (next + delta + options.length) % options.length;
        if (!options[next].disabled) {
          setHighlightedIndex(next);
          return;
        }
      }
    },
    [highlightedIndex, options]
  );

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen) openMenu();
      else moveHighlight(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!isOpen) openMenu();
      else moveHighlight(-1);
      return;
    }
    if (e.key === 'Home' && isOpen) {
      e.preventDefault();
      const idx = options.findIndex((o) => !o.disabled);
      if (idx >= 0) setHighlightedIndex(idx);
      return;
    }
    if (e.key === 'End' && isOpen) {
      e.preventDefault();
      for (let i = options.length - 1; i >= 0; i--) {
        if (!options[i].disabled) {
          setHighlightedIndex(i);
          break;
        }
      }
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!isOpen) {
        openMenu();
      } else if (highlightedIndex >= 0 && options[highlightedIndex]) {
        selectOption(options[highlightedIndex]);
      }
      return;
    }
    if (e.key === 'Tab' && isOpen) {
      setIsOpen(false);
      return;
    }
    // Single-character typeahead
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const ta = typeaheadRef.current;
      ta.buffer += e.key.toLowerCase();
      if (ta.timer) window.clearTimeout(ta.timer);
      ta.timer = window.setTimeout(() => {
        ta.buffer = '';
      }, 500);
      const matchIdx = options.findIndex(
        (o) => !o.disabled && o.label.toLowerCase().startsWith(ta.buffer)
      );
      if (matchIdx >= 0) {
        if (isOpen) setHighlightedIndex(matchIdx);
        else selectOption(options[matchIdx]);
      }
    }
  };

  // Group rendering tracker
  let lastGroup: string | undefined;

  const triggerEl = (
    <button
      ref={triggerRef}
      id={id}
      type="button"
      role="combobox"
      aria-haspopup="listbox"
      aria-expanded={isOpen}
      aria-controls={listboxId}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      title={title}
      disabled={disabled}
      style={style}
      onClick={(e) => {
        if (onClick) onClick(e as unknown as React.MouseEvent<HTMLSelectElement>);
        if (isOpen) setIsOpen(false);
        else openMenu();
      }}
      onFocus={(e) => {
        if (onFocus) onFocus(e as unknown as React.FocusEvent<HTMLSelectElement>);
      }}
      onBlur={(e) => {
        if (onBlur) onBlur(e as unknown as React.FocusEvent<HTMLSelectElement>);
      }}
      onKeyDown={handleTriggerKeyDown}
      className={`custom-select-trigger inline-flex items-center justify-between gap-2 min-w-0 max-w-full text-left transition-colors select-none ${
        !hideBuiltInChevron && !hasExplicitRightPadding ? 'pr-2.5' : ''
      } ${
        isOpen
          ? '!border-[#7C6AF2] shadow-[0_0_0_1px_rgba(124,106,242,0.22)]'
          : ''
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${className}`}
    >
      <span className="truncate flex-1 min-w-0">
        {selectedOption ? selectedOption.label : ''}
      </span>
      {!hideBuiltInChevron && (
        <ChevronDown
          size={14}
          className={`shrink-0 text-[#666D7C] dark:text-slate-400 transition-transform duration-150 ${
            isOpen ? 'rotate-180 text-[#7C6AF2]' : ''
          }`}
        />
      )}
    </button>
  );

  const portalEl =
    isOpen &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        ref={menuRef}
        id={listboxId}
        role="listbox"
        style={menuStyle}
        data-placement={placement}
        className="overflow-y-auto rounded-xl border border-[#EAECEF] dark:border-slate-700 bg-white dark:bg-slate-900 p-1 shadow-[0_12px_32px_rgba(20,21,26,0.14)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] animate-in fade-in zoom-in-95 duration-100"
      >
        {searchable && (
          <div className="sticky top-0 z-10 bg-white dark:bg-slate-900 p-1 pb-1.5 mb-1 border-b border-[#EAECEF] dark:border-slate-800">
            <div className="relative flex items-center">
              <Search size={13} className="absolute left-2.5 text-[#949BA8] pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHighlightedIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setHighlightedIndex((prev) =>
                      visibleOptions.length === 0 ? -1 : Math.min(visibleOptions.length - 1, prev + 1)
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlightedIndex((prev) =>
                      visibleOptions.length === 0 ? -1 : Math.max(0, prev - 1)
                    );
                  } else if (e.key === 'Enter') {
                    e.preventDefault();
                    const pick = visibleOptions[highlightedIndex >= 0 ? highlightedIndex : 0];
                    if (pick && !pick.disabled) selectOption(pick);
                  }
                }}
                placeholder={searchPlaceholder}
                className="w-full pl-7 pr-7 py-1.5 rounded-lg bg-[#F4F5F7] dark:bg-slate-800 text-[12.5px] text-[#14151A] dark:text-slate-100 placeholder:text-[#949BA8] outline-none focus:ring-1 focus:ring-[#7C6AF2]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setSearchQuery('');
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 p-0.5 text-[#949BA8] hover:text-[#14151A] dark:hover:text-white cursor-pointer"
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>
        )}
        {visibleOptions.length === 0 ? (
          <div className="px-3 py-3 text-[12px] text-[#949BA8] text-center">
            {searchQuery.trim() ? 'No matching items' : 'No options'}
          </div>
        ) : (
          visibleOptions.map((opt, idx) => {
            const isSelected = opt.value === currentValue;
            const isHighlighted = idx === highlightedIndex;
            const showGroupHeader = opt.group && opt.group !== lastGroup;
            if (opt.group) lastGroup = opt.group;

            return (
              <React.Fragment key={`${opt.value}-${idx}`}>
                {showGroupHeader && (
                  <div className="px-2.5 pt-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-[#949BA8] dark:text-slate-500">
                    {opt.group}
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  data-opt-idx={idx}
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  onMouseEnter={() => !opt.disabled && setHighlightedIndex(idx)}
                  onMouseDown={(e) => {
                    // Prevent trigger blur before click fires
                    e.preventDefault();
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    selectOption(opt);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[12.5px] text-left transition-colors ${
                    opt.disabled
                      ? 'opacity-40 cursor-not-allowed text-[#949BA8]'
                      : isSelected
                        ? 'bg-[#F4F1FE] dark:bg-indigo-950/60 text-[#7C6AF2] dark:text-indigo-300 font-semibold cursor-pointer'
                        : isHighlighted
                          ? 'bg-[#F4F5F7] dark:bg-slate-800 text-[#14151A] dark:text-white font-medium cursor-pointer'
                          : 'text-[#14151A] dark:text-slate-200 font-medium hover:bg-[#F4F5F7] dark:hover:bg-slate-800 cursor-pointer'
                  }`}
                >
                  <span className="truncate">{opt.label}</span>
                  {isSelected && <Check size={13} className="shrink-0 text-[#7C6AF2] dark:text-indigo-400" />}
                </button>
              </React.Fragment>
            );
          })
        )}
      </div>,
      document.body
    );

  if (!required && !name) {
    return (
      <>
        {triggerEl}
        {portalEl}
      </>
    );
  }

  const isFlexOne = /\bflex-1\b/.test(className);
  return (
    <div className={`relative min-w-0 max-w-full ${isFullWidth ? 'block w-full' : 'inline-block'} ${isFlexOne ? 'flex-1' : ''}`}>
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={currentValue}
          onChange={() => {}}
          className="pointer-events-none absolute inset-0 opacity-0 w-full h-full"
        />
      )}
      {name && <input type="hidden" name={name} value={currentValue} />}
      {triggerEl}
      {portalEl}
    </div>
  );
};

export default CustomSelect;
