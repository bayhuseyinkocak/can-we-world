import { geoArea, geoBounds, geoCentroid, geoCircle, geoContains } from 'd3-geo';
import { cellToLatLng, getHexagonAreaAvg, gridDisk, latLngToCell, polygonToCells, UNITS } from 'h3-js';
import type { CountryFeature } from '../data/load';
import type { LonLat } from '../types';
import { CELL_HARD_MAX, CELL_TARGET, MAX_VISIBLE_RES, SMALL_MIN_CELLS, THEATER_FACTOR, THEATER_RATIO, TINY_DISK_K } from './config';

const EARTH_R_KM = 6371;
const MAX_RES = MAX_VISIBLE_RES;

export interface Battlefield {
  res: number;
  /** H3 indexes, sorted. */
  cells: string[];
  /** Cell centres [lon, lat], aligned with cells. */
  centers: LonLat[];
  /** 0 = A, 1 = B */
  initialOwner: Uint8Array;
  /** Neighbour cell indexes: H3 neighbours plus landing links. */
  neighbors: Int32Array[];
  /** Capital cell per side; −1 when it is outside the battlefield (theater side). */
  capitalIdx: [number, number];
  /** The side whose territory was cut down to a theater near the other country. */
  theater: { side: 0 | 1 } | null;
  /** Lon/lat box of all cells (west may exceed east across the antimeridian). */
  box: [[number, number], [number, number]];
}

type Poly = number[][][];
const polysOf = (f: CountryFeature): Poly[] => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates);
const km2 = (f: GeoJSON.GeoJsonObject) => geoArea(f as GeoJSON.Feature) * EARTH_R_KM * EARTH_R_KM;
const center = (c: string): LonLat => {
  const [lat, lng] = cellToLatLng(c);
  return [lng, lat];
};
const toVec = ([lon, lat]: LonLat): [number, number, number] => {
  const l = (lon * Math.PI) / 180, p = (lat * Math.PI) / 180;
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
};
/** Monotonic proxy for great-circle distance (1 − cos angle). */
const dist = (a: [number, number, number], b: [number, number, number]) => 1 - (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]);

/** polygonToCells, tolerating degenerate rings left by simplification: retries without holes, then gives up (empty). */
function safeCells(p: Poly, res: number): string[] {
  try {
    return polygonToCells(p, res, true);
  } catch {
    try {
      return polygonToCells([p[0]], res, true);
    } catch {
      return [];
    }
  }
}

/** All cells of a country at res; polygons too small for a cell get one cell at their centroid. */
function countryCells(f: CountryFeature, res: number): string[] {
  const out = new Set<string>();
  for (const p of polysOf(f)) {
    const cs = safeCells(p, res);
    if (cs.length) for (const c of cs) out.add(c);
    else {
      const [lon, lat] = geoCentroid({ type: 'Polygon', coordinates: p });
      out.add(latLngToCell(lat, lon, res));
    }
  }
  return [...out];
}

/** The `budget` cells of `big` nearest to `small`, grown from big's closest point. */
function theaterCells(big: CountryFeature, small: CountryFeature, res: number, budget: number): string[] {
  const target = toVec(geoCentroid(small) as LonLat);
  let nearest: LonLat = [0, 0];
  let best = Infinity;
  for (const p of polysOf(big)) for (const q of p[0]) {
    const d = dist(toVec(q as LonLat), target);
    if (d < best) { best = d; nearest = q as LonLat; }
  }
  const hexKm2 = getHexagonAreaAvg(res, UNITS.km2);
  const sv = toVec(nearest);
  const d = (c: string) => Math.min(dist(toVec(center(c)), target), dist(toVec(center(c)), sv));
  let radiusKm = Math.sqrt((budget * hexKm2) / Math.PI) * 1.5;
  const chosen: string[] = [];
  const tested = new Set<string>();
  for (let i = 0; i < 12 && chosen.length < budget; i++) {
    const circle = geoCircle().center(nearest).radius((radiusKm / EARTH_R_KM) * (180 / Math.PI)).precision(3)();
    // Nearest candidates first; the costly land test runs only until the budget is filled.
    const candidates = polygonToCells(circle.coordinates, res, true)
      .filter((c) => !tested.has(c))
      .map((c) => ({ c, d: d(c) }))
      .sort((a, b) => a.d - b.d || (a.c < b.c ? -1 : 1));
    for (const { c } of candidates) {
      if (chosen.length >= budget) break;
      tested.add(c);
      if (geoContains(big, center(c))) chosen.push(c);
    }
    radiusKm *= 2;
  }
  return chosen
    .map((c) => ({ c, d: d(c) }))
    .sort((a, b) => a.d - b.d || (a.c < b.c ? -1 : 1))
    .slice(0, budget)
    .map((x) => x.c);
}

function pickRes(areaKm2: number): number {
  let best = 0, bestScore = Infinity;
  for (let r = 0; r <= MAX_RES; r++) {
    const n = areaKm2 / getHexagonAreaAvg(r, UNITS.km2);
    if (n > CELL_HARD_MAX) break;
    const score = Math.abs(Math.log(n / CELL_TARGET));
    if (score < bestScore) { bestScore = score; best = r; }
  }
  return best;
}

export function buildBattlefield(a: CountryFeature, b: CountryFeature, capA: LonLat, capB: LonLat): Battlefield {
  const feats = [a, b] as const;
  const areas = [km2(a), km2(b)];
  const smallSide: 0 | 1 = areas[0] <= areas[1] ? 0 : 1;
  const bigSide = (1 - smallSide) as 0 | 1;
  const ratio = areas[bigSide] / areas[smallSide];
  let theaterSide: 0 | 1 | null = ratio > THEATER_RATIO ? bigSide : null;

  const targetArea = areas[smallSide] + (theaterSide === null ? areas[bigSide] : Math.min(areas[bigSide], THEATER_FACTOR * areas[smallSide]));
  let res = pickRes(targetArea);
  let smallCells = countryCells(feats[smallSide], res);
  while (smallCells.length < SMALL_MIN_CELLS && res < MAX_RES) smallCells = countryCells(feats[smallSide], ++res);
  if (smallCells.length < SMALL_MIN_CELLS) {
    // Too small to see at the finest visible resolution: a disk of cells around the country stands in for it.
    const [lon, lat] = geoCentroid(feats[smallSide]);
    smallCells = [...new Set([...smallCells, ...gridDisk(latLngToCell(lat, lon, res), TINY_DISK_K)])];
  }

  let bigCells: string[];
  let budget = 0;
  if (theaterSide === null && areas[bigSide] / getHexagonAreaAvg(res, UNITS.km2) > CELL_HARD_MAX) theaterSide = bigSide;
  if (theaterSide !== null) {
    budget = ratio > THEATER_RATIO ? THEATER_FACTOR * smallCells.length : CELL_HARD_MAX - smallCells.length;
    bigCells = theaterCells(feats[bigSide], feats[smallSide], res, Math.min(budget, CELL_HARD_MAX - smallCells.length));
  } else bigCells = countryCells(feats[bigSide], res);

  // Merge: the small side keeps contested cells (its stand-in disk may overlap the other side), then sort for determinism.
  const ownerOf = new Map<string, 0 | 1>();
  for (const c of smallCells) ownerOf.set(c, smallSide);
  for (const c of bigCells) if (!ownerOf.has(c)) ownerOf.set(c, bigSide);
  const cells = [...ownerOf.keys()].sort();
  const idx = new Map(cells.map((c, i) => [c, i]));
  const initialOwner = Uint8Array.from(cells, (c) => ownerOf.get(c)!);
  const centers = cells.map(center);
  const vecs = centers.map(toVec);

  const adj: Set<number>[] = cells.map((c, i) => new Set(gridDisk(c, 1).map((n) => idx.get(n)).filter((j): j is number => j !== undefined && j !== i)));
  const link = (i: number, j: number) => { adj[i].add(j); adj[j].add(i); };
  const nearestPair = (from: number[], to: number[]) => {
    let bi = from[0], bj = to[0], bd = Infinity;
    for (const i of from) for (const j of to) {
      const d = dist(vecs[i], vecs[j]);
      if (d < bd) { bd = d; bi = i; bj = j; }
    }
    return [bi, bj] as const;
  };
  const comps = (sameSideOnly: boolean) => {
    const comp = new Int32Array(cells.length).fill(-1);
    const list: number[][] = [];
    for (let s = 0; s < cells.length; s++) {
      if (comp[s] >= 0) continue;
      const members: number[] = [];
      const stack = [s];
      comp[s] = list.length;
      while (stack.length) {
        const i = stack.pop()!;
        members.push(i);
        for (const j of adj[i]) if (comp[j] < 0 && (!sameSideOnly || initialOwner[j] === initialOwner[i])) { comp[j] = list.length; stack.push(j); }
      }
      list.push(members);
    }
    return list;
  };

  // Landing links: every same-side component that never touches the enemy gets one link to the nearest enemy cell.
  const sideCells = [0, 1].map((s) => cells.map((_, i) => i).filter((i) => initialOwner[i] === s));
  for (const members of comps(true)) {
    const side = initialOwner[members[0]];
    const touches = members.some((i) => [...adj[i]].some((j) => initialOwner[j] !== side));
    if (!touches) link(...nearestPair(members, sideCells[1 - side]));
  }
  // Join any remaining separate groups so the whole battlefield is one graph.
  for (let all = comps(false); all.length > 1; all = comps(false)) link(...nearestPair(all[0], all.slice(1).flat()));

  const capIdx = (side: 0 | 1, cap: LonLat): number => {
    const own = sideCells[side];
    const exact = idx.get(latLngToCell(cap[1], cap[0], res));
    if (exact !== undefined && initialOwner[exact] === side) return exact;
    if (theaterSide === side) return -1;
    const v = toVec(cap);
    return own.reduce((bi, i) => (dist(vecs[i], v) < dist(vecs[bi], v) ? i : bi), own[0]);
  };

  return {
    res,
    cells,
    centers,
    initialOwner,
    neighbors: adj.map((s) => Int32Array.from([...s].sort((x, y) => x - y))),
    capitalIdx: [capIdx(0, capA), capIdx(1, capB)],
    theater: theaterSide === null ? null : { side: theaterSide },
    box: geoBounds({ type: 'MultiPoint', coordinates: centers }) as [[number, number], [number, number]],
  };
}
