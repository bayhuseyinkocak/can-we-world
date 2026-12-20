import { CONTINENTS, type Continent, type CountryMeta, type Strength } from '../types';
import { strengthScore, worldMax } from '../war/strength';

/** n random distinct codes from `codes` (partial Fisher–Yates). */
function sample(codes: string[], n: number, rng: () => number): string[] {
  const a = [...codes];
  const k = Math.min(n, a.length);
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rng() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
}

export function pickRandom(pool: CountryMeta[], n: number, rng: () => number): string[] {
  return sample(pool.map((c) => c.code), n, rng);
}

/** n random countries of one continent; null when the continent has fewer than n. */
export function pickContinent(pool: CountryMeta[], continent: Continent, n: number, rng: () => number): string[] | null {
  const codes = pool.filter((c) => c.continent === continent).map((c) => c.code);
  return codes.length < n ? null : sample(codes, n, rng);
}

/** Top n by strength score (ties by code). */
export function pickStrongest(pool: CountryMeta[], strength: Record<string, Strength>, n: number): string[] {
  const max = worldMax(strength);
  return pool
    .filter((c) => strength[c.code])
    .map((c) => ({ code: c.code, s: strengthScore(strength[c.code], max) }))
    .sort((x, y) => y.s - x.s || x.code.localeCompare(y.code))
    .slice(0, n)
    .map((x) => x.code);
}

/** Keeps `chosen` first, in order, and appends distinct random countries up to n. */
export function fillRandom(chosen: string[], pool: CountryMeta[], n: number, rng: () => number): string[] {
  const have = new Set(chosen);
  const rest = pool.map((c) => c.code).filter((c) => !have.has(c));
  return [...chosen.slice(0, n), ...sample(rest, Math.max(0, n - chosen.length), rng)];
}

export function continentsWithAtLeast(pool: CountryMeta[], n: number): Continent[] {
  return CONTINENTS.filter((k) => pool.filter((c) => c.continent === k).length >= n);
}
