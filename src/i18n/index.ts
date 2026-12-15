import { loadDictionary } from './dictionary';
import { startDomTranslator } from './domTranslator';
import { getLanguage } from './language';
import { installLocalePatches } from './locale';

export { getLanguage, setLanguage, tr, LANGUAGES, getLocaleTag } from './language';
export type { Language } from './language';
export { translateString } from './domTranslator';

/** Call once before the first render: loads the dictionary of the chosen language and starts translating the page. */
export async function startI18n(): Promise<void> {
  // 'off' is an internal switch for the e2e suite: the texts stay exactly as written in the code.
  try {
    if (localStorage.getItem('mfp_language') === 'off') return;
  } catch {
    /* storage unavailable */
  }
  const language = getLanguage();
  document.documentElement.lang = language;
  installLocalePatches();
  try {
    const dictionary = await loadDictionary(language);
    startDomTranslator(dictionary);
  } catch (err) {
    console.error('Language files failed to load:', err);
  }
}
