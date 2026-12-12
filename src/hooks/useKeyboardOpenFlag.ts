import { useEffect } from 'react';

const EDITABLE = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
const NON_TEXT_INPUT_TYPES = new Set(['button', 'checkbox', 'radio', 'range', 'file', 'submit', 'reset', 'color', 'image']);

function isTextEntry(el: Element | null): boolean {
  if (!el || !(el instanceof HTMLElement) || !el.matches(EDITABLE)) return false;
  if (el instanceof HTMLInputElement && NON_TEXT_INPUT_TYPES.has(el.type)) return false;
  return true;
}

/**
 * Marks <html data-keyboard-open> while a text field has focus on a touch device, so the
 * floating mobile nav can step aside instead of covering the field being typed into.
 * Works whether the browser resizes the layout viewport (adjustResize) or only the visual one.
 */
export function useKeyboardOpenFlag() {
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const coarse = window.matchMedia('(pointer: coarse)');
    const root = document.documentElement;
    let timer: number | undefined;

    const sync = () => {
      const open = coarse.matches && isTextEntry(document.activeElement);
      if (open) root.setAttribute('data-keyboard-open', '');
      else root.removeAttribute('data-keyboard-open');
    };
    const onFocusIn = () => {
      window.clearTimeout(timer);
      sync();
    };
    // Defer so moving focus from one field to another does not flicker the nav.
    const onFocusOut = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(sync, 120);
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      root.removeAttribute('data-keyboard-open');
    };
  }, []);
}
