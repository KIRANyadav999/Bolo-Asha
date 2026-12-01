/**
 * Language configuration: the 22 Eighth Schedule languages + English.
 *
 * Three independent capabilities are tracked per language — never assume one implies another:
 *  - uiTranslation:  status of the app's own text in this language
 *  - cloudSpeech:    whether our backend's speech provider (Sarvam) is expected to transcribe it
 *  - offlineSpeech:  on-device speech recognition. Currently NOT available for any language.
 *
 * `cloudSpeech` values:
 *  - 'supported'   listed as supported by Sarvam speech-to-text at the time of writing
 *  - 'unverified'  not confirmed — the backend may reject it; the worker can still type notes
 *  - 'unsupported' known not to be supported
 * Re-verify against https://docs.sarvam.ai before release; the backend is the source of truth.
 */
export type UiTranslationStatus = 'complete' | 'pending_professional_translation';
export type CloudSpeechSupport = 'supported' | 'unverified' | 'unsupported';

export interface LanguageConfig {
  code: string; // app locale code (ISO 639-1 / 639-2)
  englishName: string;
  nativeName: string;
  script: string;
  rtl: boolean;
  /** BCP-47 style code expected by Sarvam APIs (sent to our backend, which calls Sarvam). */
  sarvamCode: string;
  uiTranslation: UiTranslationStatus;
  cloudSpeech: CloudSpeechSupport;
  offlineSpeech: false;
  /** Script may not render on older Android devices without an extra font. */
  fontWarning?: boolean;
}

const P: UiTranslationStatus = 'pending_professional_translation';

export const LANGUAGES: LanguageConfig[] = [
  { code: 'te', englishName: 'Telugu', nativeName: 'తెలుగు', script: 'Telugu', rtl: false, sarvamCode: 'te-IN', uiTranslation: 'complete', cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'hi', englishName: 'Hindi', nativeName: 'हिन्दी', script: 'Devanagari', rtl: false, sarvamCode: 'hi-IN', uiTranslation: 'complete', cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'en', englishName: 'English', nativeName: 'English', script: 'Latin', rtl: false, sarvamCode: 'en-IN', uiTranslation: 'complete', cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'as', englishName: 'Assamese', nativeName: 'অসমীয়া', script: 'Bengali-Assamese', rtl: false, sarvamCode: 'as-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'bn', englishName: 'Bengali', nativeName: 'বাংলা', script: 'Bengali', rtl: false, sarvamCode: 'bn-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'brx', englishName: 'Bodo', nativeName: 'बड़ो', script: 'Devanagari', rtl: false, sarvamCode: 'brx-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'doi', englishName: 'Dogri', nativeName: 'डोगरी', script: 'Devanagari', rtl: false, sarvamCode: 'doi-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'gu', englishName: 'Gujarati', nativeName: 'ગુજરાતી', script: 'Gujarati', rtl: false, sarvamCode: 'gu-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'kn', englishName: 'Kannada', nativeName: 'ಕನ್ನಡ', script: 'Kannada', rtl: false, sarvamCode: 'kn-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'ks', englishName: 'Kashmiri', nativeName: 'کٲشُر', script: 'Perso-Arabic', rtl: true, sarvamCode: 'ks-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'kok', englishName: 'Konkani', nativeName: 'कोंकणी', script: 'Devanagari', rtl: false, sarvamCode: 'kok-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'mai', englishName: 'Maithili', nativeName: 'मैथिली', script: 'Devanagari', rtl: false, sarvamCode: 'mai-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'ml', englishName: 'Malayalam', nativeName: 'മലയാളം', script: 'Malayalam', rtl: false, sarvamCode: 'ml-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'mni', englishName: 'Manipuri', nativeName: 'ꯃꯤꯇꯩꯂꯣꯟ', script: 'Meitei Mayek', rtl: false, sarvamCode: 'mni-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false, fontWarning: true },
  { code: 'mr', englishName: 'Marathi', nativeName: 'मराठी', script: 'Devanagari', rtl: false, sarvamCode: 'mr-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'ne', englishName: 'Nepali', nativeName: 'नेपाली', script: 'Devanagari', rtl: false, sarvamCode: 'ne-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'or', englishName: 'Odia', nativeName: 'ଓଡ଼ିଆ', script: 'Odia', rtl: false, sarvamCode: 'od-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'pa', englishName: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', script: 'Gurmukhi', rtl: false, sarvamCode: 'pa-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'sa', englishName: 'Sanskrit', nativeName: 'संस्कृतम्', script: 'Devanagari', rtl: false, sarvamCode: 'sa-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'sat', englishName: 'Santali', nativeName: 'ᱥᱟᱱᱛᱟᱲᱤ', script: 'Ol Chiki', rtl: false, sarvamCode: 'sat-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false, fontWarning: true },
  { code: 'sd', englishName: 'Sindhi', nativeName: 'سنڌي', script: 'Perso-Arabic', rtl: true, sarvamCode: 'sd-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
  { code: 'ta', englishName: 'Tamil', nativeName: 'தமிழ்', script: 'Tamil', rtl: false, sarvamCode: 'ta-IN', uiTranslation: P, cloudSpeech: 'supported', offlineSpeech: false },
  { code: 'ur', englishName: 'Urdu', nativeName: 'اردو', script: 'Perso-Arabic', rtl: true, sarvamCode: 'ur-IN', uiTranslation: P, cloudSpeech: 'unverified', offlineSpeech: false },
];

export const DEFAULT_LANGUAGE = 'en';

export function getLanguage(code: string | null | undefined): LanguageConfig {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES.find((l) => l.code === DEFAULT_LANGUAGE)!;
}

/** Transcription modes passed through to the backend speech provider. */
export const TRANSCRIPTION_MODES = ['transcribe', 'codemix', 'translate', 'verbatim', 'translit'] as const;
export type TranscriptionMode = (typeof TRANSCRIPTION_MODES)[number];
