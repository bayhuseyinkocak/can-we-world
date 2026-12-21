import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseData } from '../src/data/load';
import { buildAllianceBattlefield, buildBattlefield, type AllyInput, type Battlefield } from '../src/war/cells';
import { CELL_HARD_MAX } from '../src/war/config';
import { fingerprint } from './helpers/fingerprint';

const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
const ally = (code: string): AllyInput => ({ code, feature: data.features.get(code)!, capital: data.byCode.get(code)!.capital });
const alliance = (a: string[], b: string[]) => buildAllianceBattlefield([a.map(ally), b.map(ally)]);
const bf = (a: string, b: string) =>
  buildBattlefield(data.features.get(a)!, data.features.get(b)!, data.byCode.get(a)!.capital, data.byCode.get(b)!.capital);

const cellsOf = (f: Battlefield, m: number) => f.alliance!.initialMember.filter((x) => x === m).length;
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

describe('buildAllianceBattlefield', () => {
  const tzii = alliance(['tr', 'az'], ['ir', 'iq']);

  test('TR+AZ vs IR+IQ: Azerbaijan stays as big as in a war with an equal neighbour', () => {
    const azAlone = bf('az', 'ge').initialOwner.filter((o) => o === 0).length;
    expect(cellsOf(tzii, 1)).toBeGreaterThanOrEqual(0.5 * azAlone);
    expect(tzii.cells.length).toBeLessThanOrEqual(CELL_HARD_MAX);
    expect(tzii.alliance!.codes).toEqual(['tr', 'az', 'ir', 'iq']);
    expect([...tzii.alliance!.side]).toEqual([0, 0, 1, 1]);
    expect(tzii.alliance!.cropped).toEqual([true, false, true, false]);
    for (let m = 0; m < 4; m++) expect(cellsOf(tzii, m)).toBeGreaterThanOrEqual(30);
    expect(components(tzii)).toBe(1);
    // initialOwner agrees with the member's side
    tzii.alliance!.initialMember.forEach((m, i) => expect(tzii.initialOwner[i]).toBe(tzii.alliance!.side[m]));
  });

  test('DE+FR vs PL: similar sizes, whole mainlands, every capital on the map', () => {
    const f = alliance(['de', 'fr'], ['pl']);
    expect(f.alliance!.cropped).toEqual([false, false, false]);
    expect(f.theater).toBeNull();
    for (let m = 0; m < 3; m++) {
      const cap = f.alliance!.capital[m];
      expect(cap).toBeGreaterThanOrEqual(0);
      expect(f.alliance!.initialMember[cap]).toBe(m);
    }
    expect(f.capitalIdx).toEqual([f.alliance!.capital[0], f.alliance!.capital[2]]);
  });

  test('RU+BY vs UA: Russia is cut to the part near Ukraine', () => {
    const f = alliance(['ru', 'by'], ['ua']);
    expect(f.alliance!.cropped[0]).toBe(true);
    expect(f.cells.length).toBeLessThanOrEqual(CELL_HARD_MAX);
    // Only the west: no Russian cell east of the Urals.
    expect(f.centers.some(([lon], i) => f.alliance!.initialMember[i] === 0 && lon > 60)).toBe(false);
    const cap = f.alliance!.capital[0];
    if (cap >= 0) expect(f.alliance!.initialMember[cap]).toBe(0);
    expect(f.theater).toEqual({ side: 0 });
  });

  test('TR+JP vs GR: an ally far from every enemy is linked in', () => {
    const f = alliance(['tr', 'jp'], ['gr']);
    expect(components(f)).toBe(1);
    const jpTouchesEnemy = f.alliance!.initialMember.some((m, i) => m === 1 && [...f.neighbors[i]].some((j) => f.initialOwner[j] === 1));
    expect(jpTouchesEnemy).toBe(true);
  });

  test('rejects duplicates and wrong sizes', () => {
    expect(() => alliance(['tr', 'az'], ['tr'])).toThrow('alliance: duplicate country');
    expect(() => alliance(['tr'], ['gr'])).toThrow('alliance: 1–3 per side, ≥3 in total');
    expect(() => alliance(['tr', 'az', 'ge', 'am'], ['gr'])).toThrow('alliance: 1–3 per side, ≥3 in total');
    expect(() => alliance(['tr', 'az'], [])).toThrow('alliance: 1–3 per side, ≥3 in total');
  });

  test('deterministic', () => {
    expect(fingerprint(alliance(['tr', 'az'], ['ir', 'iq']))).toBe(fingerprint(tzii));
  });
});
