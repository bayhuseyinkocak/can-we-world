import type { CountryMeta } from '../types';

export function normalize(s: string): string {
  return s
    .replace(/ß/g, 'ss')
    .replace(/[İı]/g, 'i')
    .replace(/[’‘`´]/g, "'")
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();
}

const cache = new WeakMap<CountryMeta, string[]>();
function keys(c: CountryMeta): string[] {
  let k = cache.get(c);
  if (!k) {
    k = Object.values(c.names).map(normalize);
    cache.set(c, k);
  }
  return k;
}

/** Search all language names. Prefix matches first, then substring matches; original order kept within each group. */
export function searchCountries(q: string, list: CountryMeta[]): CountryMeta[] {
  const n = normalize(q);
  if (!n) return list;
  const prefix: CountryMeta[] = [];
  const inner: CountryMeta[] = [];
  for (const c of list) {
    const k = keys(c);
    if (k.some((s) => s.startsWith(n))) prefix.push(c);
    else if (k.some((s) => s.includes(n))) inner.push(c);
  }
  return [...prefix, ...inner];
}
