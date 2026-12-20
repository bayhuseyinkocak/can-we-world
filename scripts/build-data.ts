/**
 * Build-time data preparation. Downloads Natural Earth + World Bank data into .cache/
 * and writes public/data/{countries.json,borders.topo.json,strength.json} and public/flags/*.svg.
 * Run with: npm run data
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { geoArea, geoCentroid } from 'd3-geo';
import { topology } from 'topojson-server';
import { presimplify, quantile, simplify } from 'topojson-simplify';
import type { Continent, CountryMeta, Strength } from '../src/types';
import { UN_MEMBERS } from './un-members';
import { MANUAL } from './manual-values';

const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const CACHE = resolve('.cache');
const OUT = resolve('public/data');
const MAX_TOPO_BYTES = 1.5 * 1024 * 1024;
const TINY_KM2 = 2500;

type Feature = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, Record<string, any>>;

async function cached(name: string, url: string): Promise<any> {
  mkdirSync(CACHE, { recursive: true });
  const file = resolve(CACHE, name);
  if (!existsSync(file)) {
    console.log(`download ${url}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    writeFileSync(file, await res.text());
  }
  return JSON.parse(readFileSync(file, 'utf8'));
}

function isoA2(p: Record<string, any>): string {
  const v = p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2;
  return String(v).toLowerCase();
}

function continentOf(p: Record<string, any>): Continent {
  const c = p.CONTINENT as string;
  if (['Africa', 'Asia', 'Europe', 'North America', 'South America', 'Oceania'].includes(c)) return c as Continent;
  const r = p.REGION_UN as string;
  if (r === 'Americas') return 'North America';
  if (['Africa', 'Asia', 'Europe', 'Oceania'].includes(r)) return r as Continent;
  throw new Error(`no continent for ${p.NAME_EN} (${c}/${r})`);
}

async function wbIndicator(id: string): Promise<Map<string, number>> {
  const json = await cached(`wb-${id}.json`, `https://api.worldbank.org/v2/country/all/indicator/${id}?format=json&per_page=20000&mrnev=1`);
  const out = new Map<string, number>();
  for (const row of json[1] ?? []) if (row.value != null && row.countryiso3code) out.set(row.countryiso3code, Number(row.value));
  return out;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
}

async function main() {
  const wanted = new Set(UN_MEMBERS);
  const ne50 = await cached('ne_50m_admin_0_countries.geojson', NE + 'ne_50m_admin_0_countries.geojson');
  const byCode = new Map<string, Feature>();
  for (const f of ne50.features as Feature[]) {
    const code = isoA2(f.properties);
    if (wanted.has(code) && !byCode.has(code)) byCode.set(code, f);
  }
  const missing = UN_MEMBERS.filter((c) => !byCode.has(c));
  if (missing.length) {
    console.log(`not in 1:50m, taking from 1:10m: ${missing.join(' ')}`);
    const ne10 = await cached('ne_10m_admin_0_countries.geojson', NE + 'ne_10m_admin_0_countries.geojson');
    for (const f of ne10.features as Feature[]) {
      const code = isoA2(f.properties);
      if (missing.includes(code) && !byCode.has(code)) byCode.set(code, f);
    }
  }
  const stillMissing = UN_MEMBERS.filter((c) => !byCode.has(c));
  if (stillMissing.length) throw new Error(`missing countries: ${stillMissing.join(' ')}`);

  const places = await cached('ne_50m_populated_places.geojson', NE + 'ne_50m_populated_places.geojson');
  const capitals = new Map<string, [number, number]>();
  for (const f of places.features) {
    const p = f.properties;
    if (p.FEATURECLA === 'Admin-0 capital' && !capitals.has(p.ADM0_A3)) capitals.set(p.ADM0_A3, f.geometry.coordinates);
  }

  const codes = [...UN_MEMBERS].sort();
  const countries: CountryMeta[] = codes.map((code) => {
    const f = byCode.get(code)!;
    const p = f.properties;
    const cap = capitals.get(p.ADM0_A3) ?? (geoCentroid(f) as [number, number]);
    return {
      code,
      names: { en: p.NAME_EN, de: p.NAME_DE, tr: p.NAME_TR },
      continent: continentOf(p),
      capital: [Math.round(cap[0] * 1e4) / 1e4, Math.round(cap[1] * 1e4) / 1e4],
    };
  });

  // Borders
  const fc: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: codes.map((code) => ({ type: 'Feature', id: code, properties: {}, geometry: byCode.get(code)!.geometry })),
  };
  const topo = presimplify(topology({ countries: fc }, 1e6) as any);
  // Tiny states (Vatican, Monaco, …) would collapse to a point: give their arcs infinite weight so simplify keeps them.
  const arcsOf = (g: any): number[] => (g.type === 'Polygon' ? g.arcs.flat() : g.arcs.flat(2)).map((i: number) => (i < 0 ? ~i : i));
  const protectedCodes: string[] = [];
  for (const g of (topo.objects.countries as any).geometries) {
    if (geoArea(byCode.get(g.id)!) * 6371 * 6371 < TINY_KM2) {
      protectedCodes.push(g.id);
      for (const a of arcsOf(g)) for (const pt of topo.arcs[a]) (pt as number[])[2] = Infinity;
    }
  }
  console.log(`protected from simplification: ${protectedCodes.join(' ')}`);
  let q = 0.2;
  let text = '';
  for (;;) {
    text = JSON.stringify(simplify(topo, quantile(topo, q)));
    if (text.length <= MAX_TOPO_BYTES || q > 0.95) break;
    q += 0.05;
  }
  console.log(`topojson ${(text.length / 1024).toFixed(0)} KB (quantile ${q.toFixed(2)})`);

  // Strength
  const [pop, gdp, mil] = await Promise.all(['SP.POP.TOTL', 'NY.GDP.MKTP.CD', 'MS.MIL.XPND.CD'].map(wbIndicator));
  const strength: Record<string, Strength> = {};
  const iso3 = (code: string) => {
    const p = byCode.get(code)!.properties;
    return p.ISO_A3_EH && p.ISO_A3_EH !== '-99' ? p.ISO_A3_EH : p.ISO_A3;
  };
  for (const code of codes) {
    const i3 = iso3(code);
    const s: Strength = { pop: pop.get(i3) ?? NaN, gdp: gdp.get(i3) ?? NaN, mil: mil.get(i3) ?? NaN, estimated: [] };
    for (const k of ['pop', 'gdp'] as const) {
      if (!(s[k] > 0)) {
        const v = MANUAL[code]?.[k];
        if (!v) throw new Error(`no ${k} for ${code} (${i3}); add it to scripts/manual-values.ts`);
        s[k] = v;
        s.estimated.push(k);
      }
    }
    strength[code] = s;
  }
  const ratiosByContinent = new Map<Continent, number[]>();
  for (const c of countries) {
    const s = strength[c.code];
    if (s.mil > 0 && !s.estimated.includes('gdp')) {
      const arr = ratiosByContinent.get(c.continent) ?? [];
      arr.push(s.mil / s.gdp);
      ratiosByContinent.set(c.continent, arr);
    }
  }
  for (const c of countries) {
    const s = strength[c.code];
    if (!(s.mil > 0)) {
      s.mil = Math.round(median(ratiosByContinent.get(c.continent)!) * s.gdp);
      s.estimated.push('mil');
    }
  }
  const est = countries.filter((c) => strength[c.code].estimated.length).map((c) => `${c.code}[${strength[c.code].estimated.join(',')}]`);
  console.log(`estimated: ${est.join(' ')}`);

  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, 'countries.json'), JSON.stringify(countries));
  writeFileSync(resolve(OUT, 'strength.json'), JSON.stringify(strength));
  writeFileSync(resolve(OUT, 'borders.topo.json'), text);

  const flagsOut = resolve('public/flags');
  mkdirSync(flagsOut, { recursive: true });
  for (const code of codes) copyFileSync(resolve('node_modules/flag-icons/flags/4x3', `${code}.svg`), resolve(flagsOut, `${code}.svg`));
  console.log(`wrote ${countries.length} countries`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
