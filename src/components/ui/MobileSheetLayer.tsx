import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const PHONE_QUERY = '(max-width: 639px)';

export function useIsPhone(): boolean {
  const [isPhone, setIsPhone] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(PHONE_QUERY).matches : false,
  );
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(PHONE_QUERY);
    const onChange = () => setIsPhone(mq.matches);
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isPhone;
}

/** Attribute that outside-click handlers use to recognise taps inside a sheet rendered in the portal. */
export const MENU_SHEET_ATTR = 'data-menu-sheet';

export function isInsideMenuSheet(target: EventTarget | null): boolean {
  return target instanceof Element && !!target.closest(`[${MENU_SHEET_ATTR}]`);
}

/**
 * On phones, renders a dimmed backdrop plus its children in a portal on <body>, above the floating
 * bottom nav (which a parent stacking context would otherwise trap the menu beneath).
 * From sm up the children render inline so the menu stays anchored to its trigger.
 */
export function MobileSheetLayer({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const isPhone = useIsPhone();
  if (!isPhone) return <>{children}</>;
  return createPortal(
    <div {...{ [MENU_SHEET_ATTR]: '' }}>
      <div aria-hidden="true" className="fixed inset-0 z-[70] bg-slate-900/35 backdrop-blur-[1px]" onClick={onClose} />
      {children}
    </div>,
    document.body,
  );
}
