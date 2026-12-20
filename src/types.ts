export type Lang = 'en' | 'de' | 'tr';
export const LANGS: readonly Lang[] = ['en', 'de', 'tr'];
export type Continent = 'Africa' | 'Asia' | 'Europe' | 'North America' | 'South America' | 'Oceania';
export const CONTINENTS: readonly Continent[] = ['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'];
export type LonLat = [number, number];

export interface CountryMeta {
  /** ISO 3166-1 alpha-2, lower case */
  code: string;
  names: Record<Lang, string>;
  continent: Continent;
  capital: LonLat;
}

export interface Strength {
  pop: number;
  gdp: number;
  mil: number;
  estimated: ('pop' | 'gdp' | 'mil')[];
}
