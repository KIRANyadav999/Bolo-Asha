/**
 * i18n bootstrap. i18next with English fallback. Missing keys in a language marked
 * "pending_professional_translation" fall back to English and the UI shows a banner.
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { DEFAULT_LANGUAGE, getLanguage, LANGUAGES } from './languages';
import { RESOURCES } from './resources';

const resources = Object.fromEntries(
  LANGUAGES.map((l) => [l.code, { translation: RESOURCES[l.code] ?? {} }]),
);

export const missingKeys = new Set<string>();

if (!i18n.isInitialized) {
  i18n.use(initReactI18next).init({
    resources,
    lng: DEFAULT_LANGUAGE,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
    saveMissing: true,
    missingKeyHandler: (lngs, _ns, key) => {
      // Recorded for the translation report; never shown as a raw key because English is the fallback.
      missingKeys.add(`${lngs.join(',')}:${key}`);
    },
  });
}

// Always (re)load every language's strings. With Fast Refresh this module re-runs without a full
// restart; without this, strings added during development show up as raw keys (e.g. "voice.title").
for (const [lng, bundle] of Object.entries(resources)) {
  i18n.addResourceBundle(lng, 'translation', bundle.translation, true, true);
}

export function setAppLanguage(code: string) {
  const lang = getLanguage(code);
  return i18n.changeLanguage(lang.code);
}

export function isRTL(code: string): boolean {
  return getLanguage(code).rtl;
}

export default i18n;
