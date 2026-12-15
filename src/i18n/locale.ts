import { getLocaleTag } from './language';
import { translateString } from './domTranslator';

/**
 * Dates and numbers: code asks for 'en-US' or 'id-ID' explicitly in many places. While the app runs in one
 * language, those calls follow the chosen language instead.
 */
function isAppLocale(locales: unknown): boolean {
  if (locales === undefined || locales === null) return true;
  const first = Array.isArray(locales) ? locales[0] : locales;
  return typeof first === 'string' && /^(en|id)(-[A-Za-z]+)?$/.test(first);
}

export function installLocalePatches(): void {
  const w = window as unknown as { __mfpLocalePatched?: boolean };
  if (w.__mfpLocalePatched) return;
  w.__mfpLocalePatched = true;

  const dateProto = Date.prototype as unknown as Record<string, (...a: unknown[]) => string>;
  for (const name of ['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString']) {
    const original = dateProto[name];
    dateProto[name] = function (this: Date, locales?: unknown, options?: unknown) {
      return original.call(this, isAppLocale(locales) ? getLocaleTag() : locales, options);
    };
  }
  const numberProto = Number.prototype as unknown as Record<string, (...a: unknown[]) => string>;
  const originalNumber = numberProto.toLocaleString;
  numberProto.toLocaleString = function (this: number, locales?: unknown, options?: unknown) {
    return originalNumber.call(this, isAppLocale(locales) ? getLocaleTag() : locales, options);
  };

  const wrapCtor = <T extends object>(name: 'DateTimeFormat' | 'NumberFormat' | 'RelativeTimeFormat' | 'ListFormat'): void => {
    const Original = (Intl as unknown as Record<string, new (...a: unknown[]) => T>)[name];
    if (!Original) return;
    const Patched = function (this: unknown, locales?: unknown, options?: unknown) {
      return new Original(isAppLocale(locales) ? getLocaleTag() : locales, options);
    } as unknown as typeof Original;
    Patched.prototype = (Original as unknown as { prototype: object }).prototype;
    (Patched as unknown as { supportedLocalesOf: unknown }).supportedLocalesOf = (Original as unknown as { supportedLocalesOf: unknown }).supportedLocalesOf;
    (Intl as unknown as Record<string, unknown>)[name] = Patched;
  };
  wrapCtor('DateTimeFormat');
  wrapCtor('NumberFormat');
  wrapCtor('RelativeTimeFormat');
  wrapCtor('ListFormat');

  // Native dialogs are not part of the page, so the DOM translator never sees them.
  const nativeAlert = window.alert.bind(window);
  const nativeConfirm = window.confirm.bind(window);
  const nativePrompt = window.prompt.bind(window);
  window.alert = (message?: unknown) => nativeAlert(typeof message === 'string' ? translateString(message) : message);
  window.confirm = (message?: string) => nativeConfirm(typeof message === 'string' ? translateString(message) : message);
  window.prompt = (message?: string, def?: string) => nativePrompt(typeof message === 'string' ? translateString(message) : message, def);
}
