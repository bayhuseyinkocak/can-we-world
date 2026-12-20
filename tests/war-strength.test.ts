import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { mulberry32 } from '../src/war/rng';
import { pairShare, strengthScore, worldMax } from '../src/war/strength';
import type { Strength } from '../src/types';

const strength: Record<string, Strength> = JSON.parse(readFileSync('public/data/strength.json', 'utf8'));
const max = worldMax(strength);

describe('mulberry32', () => {
  test('same seed, same sequence; different seed differs', () => {
    const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43);
    const sa = [a(), a(), a(), a(), a()];
    expect([b(), b(), b(), b(), b()]).toEqual(sa);
    expect([c(), c(), c(), c(), c()]).not.toEqual(sa);
    for (const x of sa) expect(x >= 0 && x < 1).toBe(true);
  });
});

describe('strength', () => {
  test('pair shares make sense', () => {
    expect(pairShare(strength.us, strength.lu, max)).toBeGreaterThan(0.9);
    const trgr = pairShare(strength.tr, strength.gr, max);
    expect(trgr).toBeGreaterThan(0.3);
    expect(trgr).toBeLessThan(0.8);
    expect(pairShare(strength.de, strength.de, max)).toBe(0.5);
  });
  test('every country has a finite positive score', () => {
    for (const [code, s] of Object.entries(strength)) {
      const v = strengthScore(s, max);
      expect(Number.isFinite(v) && v > 0, code).toBe(true);
    }
  });
});
