import { geoArea, geoBounds, geoCentroid } from 'd3-geo';
import { cellToLatLng, getHexagonAreaAvg, getResolution, gridDisk, latLngToCell, polygonToCells, UNITS } from 'h3-js';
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
  /** Alliance wars only: the members (side A's first, in picked order, then side B's). */
  alliance?: AllianceInfo;
}

export interface AllianceInfo {
  codes: string[];
  /** Side (0 = A, 1 = B) per member. */
  side: Uint8Array;
  /** Capital cell per member; −1 when it is outside the battlefield. */
  capital: Int32Array;
  /** Starting member per cell. */
  initialMember: Uint8Array;
  /** Members cut down to the part nearest the enemy. */
  cropped: boolean[];
}

export interface AllyInput { code: string; feature: CountryFeature; capital: LonLat }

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

/**
 * The `budget` cells of `big` nearest to `small`. Big's polygons are taken nearest-first until they hold enough
 * cells, so a far, huge mainland is only hexed when the nearer islands are too small (e.g. Kiribati vs USA → Hawaii, then mainland).
 */
function theaterCells(big: CountryFeature, targets: [number, number, number][], res: number, budget: number): string[] {
  const near = (v: [number, number, number]) => Math.min(...targets.map((t) => dist(v, t)));
  const polys = polysOf(big)
    .map((p) => ({ p, d: Math.min(...p[0].map((q) => near(toVec(q as LonLat)))) }))
    .sort((a, b) => a.d - b.d);
  const found = new Set<string>();
  for (const { p } of polys) {
    for (const c of safeCells(p, res)) found.add(c);
    if (found.size >= budget) break;
  }
  return [...found]
    .map((c) => ({ c, d: near(toVec(center(c))) }))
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
    bigCells = theaterCells(feats[bigSide], [toVec(geoCentroid(feats[smallSide]) as LonLat)], res, Math.min(budget, CELL_HARD_MAX - smallCells.length));
  } else bigCells = countryCells(feats[bigSide], res);

  const asm = assemble(
    [
      { cells: smallCells, member: smallSide },
      { cells: bigCells, member: bigSide },
    ],
    Uint8Array.of(0, 1),
    [capA, capB],
    [theaterSide === 0, theaterSide === 1],
  );
  return {
    ...asm.base,
    capitalIdx: [asm.capital[0], asm.capital[1]],
    theater: theaterSide === null ? null : { side: theaterSide },
  };
}

interface Claim { cells: string[]; member: number }

/**
 * Builds the graph from each member's cells. Claims are merged in order and a contested cell stays with the first
 * claim; then landing links connect every same-side group to the nearest enemy cell, and remaining groups are joined.
 */
function assemble(claims: Claim[], sideOf: Uint8Array, capitals: LonLat[], cropped: boolean[]) {
  const memberOf = new Map<string, number>();
  for (const { cells: cs, member } of claims) for (const c of cs) if (!memberOf.has(c)) memberOf.set(c, member);
  const cells = [...memberOf.keys()].sort();
  const idx = new Map(cells.map((c, i) => [c, i]));
  const initialMember = Uint8Array.from(cells, (c) => memberOf.get(c)!);
  const initialOwner = Uint8Array.from(initialMember, (m) => sideOf[m]);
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

  const res = cells.length ? getResolution(cells[0]) : 0;
  const capIdx = (m: number, cap: LonLat): number => {
    const own = cells.map((_, i) => i).filter((i) => initialMember[i] === m);
    const exact = idx.get(latLngToCell(cap[1], cap[0], res));
    if (exact !== undefined && initialMember[exact] === m) return exact;
    if (cropped[m]) return -1;
    const v = toVec(cap);
    return own.reduce((bi, i) => (dist(vecs[i], v) < dist(vecs[bi], v) ? i : bi), own[0]);
  };

  return {
    base: {
      res,
      cells,
      centers,
      initialOwner,
      neighbors: adj.map((s) => Int32Array.from([...s].sort((x, y) => x - y))),
      box: geoBounds({ type: 'MultiPoint', coordinates: centers }) as [[number, number], [number, number]],
    },
    initialMember,
    capital: Int32Array.from(capitals, (cap, m) => capIdx(m, cap)),
  };
}

/**
 * A war of 1–3 countries per side (≥ 3 in all). The resolution is the one the smallest member would get against an
 * equal opponent; every other member is cut to its cells nearest the enemy when it would not fit its share of the cap.
 */
export function buildAllianceBattlefield(sides: [AllyInput[], AllyInput[]]): Battlefield {
  const members = [...sides[0], ...sides[1]];
  if (new Set(members.map((m) => m.code)).size !== members.length) throw new Error('alliance: duplicate country');
  if (sides.some((s) => s.length < 1 || s.length > 3) || members.length < 3) throw new Error('alliance: 1–3 per side, ≥3 in total');
  const sideOf = Uint8Array.from(members, (_, m) => (m < sides[0].length ? 0 : 1));
  const areas = members.map((m) => km2(m.feature));
  const order = members.map((_, m) => m).sort((x, y) => areas[x] - areas[y] || x - y);
  const smallest = order[0];

  let res = pickRes(2 * areas[smallest]);
  let smallCells = countryCells(members[smallest].feature, res);
  while (smallCells.length < SMALL_MIN_CELLS && res < MAX_RES) smallCells = countryCells(members[smallest].feature, ++res);

  const enemyTargets = [0, 1].map((s) =>
    members.filter((_, m) => sideOf[m] !== s).map((m) => toVec(geoCentroid(m.feature) as LonLat)),
  );
  // Shares of the cell cap, smallest members first: a member that fits takes what it needs and leaves the rest to
  // the bigger ones, so no member is cut unless the cap really runs out.
  const hexKm2 = getHexagonAreaAvg(res, UNITS.km2);
  const cropped = members.map(() => false);
  const memberCells: string[][] = members.map(() => []);
  memberCells[smallest] = smallCells;
  let left = CELL_HARD_MAX - smallCells.length;
  const rest = order.slice(1);
  rest.forEach((m, k) => {
    const share = Math.floor(left / (rest.length - k));
    let cs = areas[m] / hexKm2 > 2 * share ? null : countryCells(members[m].feature, res);
    if (!cs || cs.length > share) {
      cropped[m] = true;
      cs = theaterCells(members[m].feature, enemyTargets[sideOf[m]], res, share);
    }
    memberCells[m] = cs;
    left -= cs.length;
  });
  // Too small to see at the finest visible resolution: a disk of cells around the country stands in for it.
  memberCells.forEach((cs, m) => {
    if (cs.length >= SMALL_MIN_CELLS) return;
    const [lon, lat] = geoCentroid(members[m].feature);
    memberCells[m] = [...new Set([...cs, ...gridDisk(latLngToCell(lat, lon, res), TINY_DISK_K)])];
  });

  const asm = assemble(
    order.map((m) => ({ cells: memberCells[m], member: m })),
    sideOf,
    members.map((m) => m.capital),
    cropped,
  );
  members.forEach((mem, m) => {
    if (!asm.initialMember.includes(m)) throw new Error(`alliance: ${mem.code} has no cells`);
  });
  const firstCropped = cropped.indexOf(true);
  return {
    ...asm.base,
    capitalIdx: [asm.capital[0], asm.capital[sides[0].length]],
    theater: firstCropped < 0 ? null : { side: sideOf[firstCropped] as 0 | 1 },
    alliance: { codes: members.map((m) => m.code), side: sideOf, capital: asm.capital, initialMember: asm.initialMember, cropped },
  };
}
