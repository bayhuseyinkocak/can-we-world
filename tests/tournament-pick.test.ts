import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { continentsWithAtLeast, fillRandom, pickContinent, pickRandom, pickStrongest } from '../src/tournament/pick';
import { mulberry32 } from '../src/war/rng';
import { strengthScore, worldMax } from '../src/war/strength';
import type { CountryMeta, Strength } from '../src/types';

const pool: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
const strength: Record<string, Strength> = JSON.parse(readFileSync('public/data/strength.json', 'utf8'));
const byCode = new Map(pool.map((c) => [c.code, c]));

test('pickRandom gives n distinct codes from the pool', () => {
  const got = pickRandom(pool, 16, mulberry32(3));
  expect(got).toHaveLength(16);
  expect(new Set(got).size).toBe(16);
  for (const c of got) expect(byCode.has(c)).toBe(true);
});

test('pickContinent picks only that continent, null when it is too small', () => {
  const eu = pickContinent(pool, 'Europe', 16, mulberry32(3))!;
  expect(eu).toHaveLength(16);
  for (const c of eu) expect(byCode.get(c)!.continent).toBe('Europe');
  expect(pickContinent(pool, 'South America', 16, mulberry32(3))).toBeNull();
  expect(pickContinent(pool, 'South America', 8, mulberry32(3))).toHaveLength(8);
});

test('continentsWithAtLeast leaves out South America and Oceania for 16', () => {
  expect(continentsWithAtLeast(pool, 16)).toEqual(['Africa', 'Asia', 'Europe', 'North America']);
  expect(continentsWithAtLeast(pool, 8)).toHaveLength(6);
});

test('pickStrongest takes the top n by strength score', () => {
  const max = worldMax(strength);
  const score = (c: string) => strengthScore(strength[c], max);
  const got = pickStrongest(pool, strength, 8);
  expect(got).toHaveLength(8);
  for (let i = 1; i < got.length; i++) expect(score(got[i - 1])).toBeGreaterThanOrEqual(score(got[i]));
  const best = Math.max(...pool.map((c) => score(c.code)));
  expect(score(got[0])).toBe(best);
});

test('fillRandom keeps the chosen countries first and fills up with distinct ones', () => {
  const got = fillRandom(['tr', 'gr'], pool, 8, mulberry32(9));
  expect(got.slice(0, 2)).toEqual(['tr', 'gr']);
  expect(new Set(got).size).toBe(8);
  const full = ['tr', 'gr', 'de', 'fr', 'us', 'ru', 'cn', 'jp'];
  expect(fillRandom(full, pool, 8, mulberry32(9))).toEqual(full);
});
