import { feature } from 'topojson-client';
import type { Topology } from 'topojson-specification';
import type { CountryMeta, Strength } from '../types';

export type CountryFeature = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon>;
export interface AppData {
  countries: CountryMeta[];
  byCode: Map<string, CountryMeta>;
  features: Map<string, CountryFeature>;
  strength: Record<string, Strength>;
}

const base = import.meta.env.BASE_URL;
let cache: Promise<AppData> | null = null;

async function json<T>(path: string): Promise<T> {
  const res = await fetch(`${base}data/${path}`);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json() as Promise<T>;
}

export function parseData(countries: CountryMeta[], topo: Topology, strength: Record<string, Strength>): AppData {
  const fc = feature(topo, topo.objects.countries) as unknown as GeoJSON.FeatureCollection<GeoJSON.Polygon | GeoJSON.MultiPolygon>;
  const features = new Map<string, CountryFeature>();
  for (const f of fc.features) features.set(String(f.id), f);
  return { countries, byCode: new Map(countries.map((c) => [c.code, c])), features, strength };
}

export function loadData(): Promise<AppData> {
  cache ??= Promise.all([json<CountryMeta[]>('countries.json'), json<Topology>('borders.topo.json'), json<Record<string, Strength>>('strength.json')]).then(
    ([c, t, s]) => parseData(c, t, s),
  );
  return cache;
}
