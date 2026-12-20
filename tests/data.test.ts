import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';
import type { Topology } from 'topojson-specification';
import { feature } from 'topojson-client';
import { geoArea } from 'd3-geo';
import type { CountryMeta, Strength } from '../src/types';

const read = (p: string) => JSON.parse(readFileSync(resolve('public/data', p), 'utf8'));
const countries: CountryMeta[] = read('countries.json');
const strength: Record<string, Strength> = read('strength.json');
const topo: Topology = read('borders.topo.json');

describe('generated data', () => {
  test('195 countries, expected members present', () => {
    expect(countries).toHaveLength(195);
    const codes = new Set(countries.map((c) => c.code));
    for (const c of ['tr', 'de', 'va', 'ps', 'ru', 'fj', 'id']) expect(codes.has(c), c).toBe(true);
    expect(codes.has('tw')).toBe(false);
  });

  test('names in three languages', () => {
    for (const c of countries) for (const l of ['en', 'de', 'tr'] as const) expect(c.names[l], `${c.code}.${l}`).toBeTruthy();
    expect(countries.find((c) => c.code === 'tr')!.names.tr).toBe('Türkiye');
    expect(countries.find((c) => c.code === 'de')!.names.de).toBe('Deutschland');
  });

  test('capitals are valid lon/lat', () => {
    for (const c of countries) {
      expect(Math.abs(c.capital[0]), c.code).toBeLessThanOrEqual(180);
      expect(Math.abs(c.capital[1]), c.code).toBeLessThanOrEqual(90);
    }
  });

  test('strength for every country, finite and positive', () => {
    expect(Object.keys(strength)).toHaveLength(195);
    for (const [code, s] of Object.entries(strength)) {
      for (const k of ['pop', 'gdp', 'mil'] as const) {
        expect(Number.isFinite(s[k]), `${code}.${k}`).toBe(true);
        expect(s[k], `${code}.${k}`).toBeGreaterThan(0);
      }
    }
    expect(strength.kp.estimated).toContain('gdp');
    expect(strength.va.estimated).toEqual(['pop', 'gdp', 'mil']);
  });

  test('topojson has 195 geometries, no ring wider than 180°', () => {
    const fc = feature(topo, topo.objects.countries) as unknown as GeoJSON.FeatureCollection;
    expect(fc.features).toHaveLength(195);
    for (const f of fc.features) {
      const g = f.geometry as GeoJSON.Polygon | GeoJSON.MultiPolygon;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      for (const p of polys) for (const ring of p) {
        const lons = ring.map((q) => q[0]);
        expect(Math.max(...lons) - Math.min(...lons), String(f.id)).toBeLessThanOrEqual(180);
      }
    }
  });

  test('no country collapses to zero area (tiny states survive simplification)', () => {
    const fc = feature(topo, topo.objects.countries) as unknown as GeoJSON.FeatureCollection;
    for (const f of fc.features) expect(geoArea(f), String(f.id)).toBeGreaterThan(0);
    const va = fc.features.find((f) => f.id === 'va')!;
    expect(geoArea(va) * 6371 * 6371).toBeGreaterThan(0.2);
  });

  test('195 flag svgs', () => {
    const dir = resolve('public/flags');
    expect(existsSync(dir)).toBe(true);
    const files = readdirSync(dir).filter((f) => f.endsWith('.svg'));
    expect(files).toHaveLength(195);
  });
});
