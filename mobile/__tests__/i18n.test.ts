import { LANGUAGES, getLanguage } from '@/core/i18n/languages';
import { RESOURCES } from '@/core/i18n/resources';

const flatten = (obj: any, prefix = ''): string[] =>
  Object.entries(obj).flatMap(([k, v]) =>
    k === '_meta' ? [] : v && typeof v === 'object' ? flatten(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
const en = flatten(RESOURCES.en).sort();

describe('i18n configuration', () => {
  it('has 22 Eighth Schedule languages plus English', () => {
    expect(LANGUAGES).toHaveLength(23);
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(23);
  });

  it('has a translation file for every language', () => {
    for (const l of LANGUAGES) expect(RESOURCES[l.code]).toBeDefined();
  });

  it.each(['hi', 'te'])('%s has every English key and no extras', (code) => {
    expect(flatten(RESOURCES[code]).sort()).toEqual(en);
  });

  it.each(['hi', 'te'])('%s keeps every {{placeholder}} used in English', (code) => {
    const get = (o: any, k: string) => k.split('.').reduce((a, p) => a?.[p], o);
    for (const key of en) {
      const ph = (String(get(RESOURCES.en, key)).match(/{{\w+}}/g) ?? []).sort();
      const tr = (String(get(RESOURCES[code], key)).match(/{{\w+}}/g) ?? []).sort();
      expect({ key, ph: tr }).toEqual({ key, ph });
    }
  });

  it('marks pending languages and only claims completeness for en/hi/te', () => {
    const complete = LANGUAGES.filter((l) => l.uiTranslation === 'complete').map((l) => l.code).sort();
    expect(complete).toEqual(['en', 'hi', 'te']);
    for (const l of LANGUAGES) {
      expect((RESOURCES[l.code] as any)._meta.status).toBe(l.uiTranslation);
    }
  });

  it('flags right-to-left scripts (Urdu, Kashmiri, Sindhi)', () => {
    expect(getLanguage('ur').rtl).toBe(true);
    expect(LANGUAGES.filter((l) => l.rtl).map((l) => l.code).sort()).toEqual(['ks', 'sd', 'ur']);
  });

  it('never claims offline speech recognition', () => {
    expect(LANGUAGES.every((l) => l.offlineSpeech === false)).toBe(true);
  });

  it('maps Odia to the Sarvam code od-IN and falls back to English for unknown codes', () => {
    expect(getLanguage('or').sarvamCode).toBe('od-IN');
    expect(getLanguage('xx').code).toBe('en');
  });
});
