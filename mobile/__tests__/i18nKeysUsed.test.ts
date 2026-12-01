/**
 * Every literal translation key used in the app (t('a.b'), t(`a.b`)) must exist in en.json —
 * otherwise users see raw keys like "voice.title".
 */
import { readFileSync, readdirSync, statSync } from 'fs';
import { join } from 'path';
import en from '@/core/i18n/locales/en.json';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|ts)$/.test(f) ? [p] : [];
  });
}
const get = (o: any, k: string) => k.split('.').reduce((a, p) => (a == null ? a : a[p]), o);

describe('translation keys used in code', () => {
  const src = join(__dirname, '..', 'src');
  const used = new Map<string, string>();
  for (const f of files(src)) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/\bt\(\s*['"`]([a-zA-Z]+\.[a-zA-Z0-9_.]+)['"`]/g)) used.set(m[1], f.replace(src, 'src'));
    // keys passed around as strings, e.g. messageKey: 'errors.notFound' / new Error('errors.notFound')
    for (const m of text.matchAll(/['"`]((?:errors|confirm|extraction|followups|record|sync|alerts)\.[a-zA-Z]+)['"`]/g)) used.set(m[1], f.replace(src, 'src'));
  }

  it('finds keys to check', () => expect(used.size).toBeGreaterThan(100));

  it('every key exists in en.json', () => {
    const missing = [...used].filter(([k]) => typeof get(en, k) !== 'string').map(([k, f]) => `${k} (${f})`);
    expect(missing).toEqual([]);
  });
});
