import { CONTINENTS, type Continent, type CountryMeta } from '../types';

export interface Progress { done: number; all: number }

export function continentStats(countries: CountryMeta[], visited: Set<string>): { total: Progress; byContinent: Record<Continent, Progress> } {
  const byContinent = Object.fromEntries(CONTINENTS.map((c) => [c, { done: 0, all: 0 }])) as Record<Continent, Progress>;
  const total = { done: 0, all: 0 };
  for (const c of countries) {
    const v = visited.has(c.code) ? 1 : 0;
    byContinent[c.continent].all++;
    byContinent[c.continent].done += v;
    total.all++;
    total.done += v;
  }
  return { total, byContinent };
}
