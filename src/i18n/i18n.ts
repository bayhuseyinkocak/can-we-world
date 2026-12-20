import { LANGS, type CountryMeta, type Lang } from '../types';
import { de } from './de';
import { en, type Dict } from './en';
import { tr } from './tr';

const DICTS: Record<Lang, Dict> = { en, de, tr };
const KEY = 'cww.lang';
let current: Lang | null = null;
const listeners = new Set<(l: Lang) => void>();

export function detectLang(navLangs: readonly string[]): Lang {
  for (const l of navLangs) {
    const base = l.toLowerCase().split('-')[0] as Lang;
    if (LANGS.includes(base)) return base;
  }
  return 'en';
}

export function getLang(): Lang {
  if (current) return current;
  const stored = globalThis.localStorage?.getItem(KEY) as Lang | null;
  current = stored && LANGS.includes(stored) ? stored : detectLang(globalThis.navigator?.languages ?? []);
  return current;
}

export function setLang(l: Lang): void {
  current = l;
  globalThis.localStorage?.setItem(KEY, l);
  document.documentElement.lang = l;
  for (const cb of listeners) cb(l);
}

export function onLangChange(cb: (l: Lang) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function t(key: keyof Dict, vars?: Record<string, string | number>): string {
  let s = DICTS[getLang()][key];
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export function countryName(c: CountryMeta): string {
  return c.names[getLang()];
}
