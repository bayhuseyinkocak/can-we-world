import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { loadVisited, onVisitedChange, toggleVisited } from '../src/store/visited';
import { continentStats } from '../src/store/stats';
import type { CountryMeta } from '../src/types';

const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));

describe('visited store', () => {
  test('toggle on and off, persisted', async () => {
    expect(await toggleVisited('tr')).toBe(true);
    expect((await loadVisited()).has('tr')).toBe(true);
    expect(await toggleVisited('tr')).toBe(false);
    expect((await loadVisited()).has('tr')).toBe(false);
  });

  test('listeners get the current set on each change', async () => {
    const cb = vi.fn();
    const off = onVisitedChange(cb);
    await toggleVisited('de');
    expect(cb).toHaveBeenLastCalledWith(new Set(['de']));
    await toggleVisited('fr');
    expect(cb).toHaveBeenLastCalledWith(new Set(['de', 'fr']));
    off();
    await toggleVisited('fr');
    expect(cb).toHaveBeenCalledTimes(2);
  });
});

describe('continentStats', () => {
  test('counts per continent', () => {
    const s = continentStats(countries, new Set(['tr', 'de', 'fr']));
    expect(s.total).toEqual({ done: 3, all: 195 });
    expect(s.byContinent.Europe.done).toBe(2);
    expect(s.byContinent.Asia.done).toBe(1);
    const sum = Object.values(s.byContinent).reduce((a, b) => a + b.all, 0);
    expect(sum).toBe(195);
  });
});
