import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseData } from '../src/data/load';
import { buildBattlefield, type Battlefield } from '../src/war/cells';

const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
const bf = (a: string, b: string) =>
  buildBattlefield(data.features.get(a)!, data.features.get(b)!, data.byCode.get(a)!.capital, data.byCode.get(b)!.capital);

const count = (f: Battlefield, side: 0 | 1) => f.initialOwner.filter((o) => o === side).length;
const crossEdges = (f: Battlefield) => {
  let n = 0;
  f.neighbors.forEach((ns, i) => ns.forEach((j) => { if (f.initialOwner[i] !== f.initialOwner[j]) n++; }));
  return n / 2;
};
function components(f: Battlefield): number {
  const seen = new Uint8Array(f.cells.length);
  let comps = 0;
  for (let s = 0; s < f.cells.length; s++) {
    if (seen[s]) continue;
    comps++;
    const stack = [s];
    seen[s] = 1;
    while (stack.length) for (const j of f.neighbors[stack.pop()!]) if (!seen[j]) { seen[j] = 1; stack.push(j); }
  }
  return comps;
}

describe('buildBattlefield', () => {
  test('TR–GR: sensible size, both sides, shared border', () => {
    const f = bf('tr', 'gr');
    expect(f.cells.length).toBeGreaterThanOrEqual(1000);
    expect(f.cells.length).toBeLessThanOrEqual(6000);
    expect(count(f, 0)).toBeGreaterThan(count(f, 1));
    expect(count(f, 1)).toBeGreaterThan(30);
    expect(crossEdges(f)).toBeGreaterThan(0);
    expect(f.theater).toBeNull();
    expect(f.capitalIdx[0]).toBeGreaterThanOrEqual(0);
    expect(f.capitalIdx[1]).toBeGreaterThanOrEqual(0);
    expect(f.initialOwner[f.capitalIdx[0]]).toBe(0);
    expect(f.initialOwner[f.capitalIdx[1]]).toBe(1);
    expect(components(f)).toBe(1);
  });

  test('RU–VA: theater on the big side', () => {
    const f = bf('ru', 'va');
    expect(f.theater).toEqual({ side: 0 });
    const va = count(f, 1);
    expect(va).toBeGreaterThanOrEqual(30);
    expect(f.cells.length).toBeLessThanOrEqual(6000);
    const ratio = count(f, 0) / va;
    expect(ratio).toBeGreaterThanOrEqual(15);
    expect(ratio).toBeLessThanOrEqual(25);
    expect(f.capitalIdx[0]).toBe(-1);
    expect(components(f)).toBe(1);
  });

  test('TR–BR (not neighbours): landing link connects them', () => {
    const f = bf('tr', 'br');
    expect(crossEdges(f)).toBeGreaterThan(0);
    expect(components(f)).toBe(1);
  });

  test('ID–PH (islands): one connected battlefield', () => {
    expect(components(bf('id', 'ph'))).toBe(1);
  });

  test('US–CA including Alaska', () => {
    const f = bf('us', 'ca');
    expect(count(f, 0)).toBeGreaterThan(0);
    expect(components(f)).toBe(1);
    // some US cell lies in Alaska (west of −141°)
    expect(f.centers.some(([lon, lat], i) => f.initialOwner[i] === 0 && lon < -141 && lat > 55)).toBe(true);
  });

  test('deterministic', () => {
    const a = bf('tr', 'gr'), b = bf('tr', 'gr');
    expect(a.cells).toEqual(b.cells);
    expect(a.neighbors.map((n) => [...n])).toEqual(b.neighbors.map((n) => [...n]));
  });
});
