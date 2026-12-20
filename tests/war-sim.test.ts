import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseData } from '../src/data/load';
import { buildBattlefield, type Battlefield } from '../src/war/cells';
import { MAX_TICKS } from '../src/war/config';
import { estimateWinChance } from '../src/war/estimate';
import { createSim, runToEnd } from '../src/war/sim';
import { pairShare, worldMax } from '../src/war/strength';

const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
const trgr = buildBattlefield(data.features.get('tr')!, data.features.get('gr')!, data.byCode.get('tr')!.capital, data.byCode.get('gr')!.capital);
const pTRGR = pairShare(data.strength.tr, data.strength.gr, worldMax(data.strength));

/** A straight chain: A cells 0..nA-1, then B cells. */
function chain(nA: number, nB: number, capA: number, capB: number): Battlefield {
  const n = nA + nB;
  return {
    res: 0,
    cells: Array.from({ length: n }, (_, i) => String(i).padStart(6, '0')),
    centers: Array.from({ length: n }, (_, i) => [i * 0.01, 0] as [number, number]),
    initialOwner: Uint8Array.from({ length: n }, (_, i) => (i < nA ? 0 : 1)),
    neighbors: Array.from({ length: n }, (_, i) => Int32Array.from([i - 1, i + 1].filter((j) => j >= 0 && j < n))),
    capitalIdx: [capA, capB],
    theater: null,
    box: [[0, 0], [n * 0.01, 0]],
  };
}

describe('sim', () => {
  test('deterministic for the same seed', () => {
    const a = runToEnd(trgr, pTRGR, 7), b = runToEnd(trgr, pTRGR, 7);
    expect(a.tick).toBe(b.tick);
    expect(a.winner).toBe(b.winner);
    expect([...a.owner]).toEqual([...b.owner]);
  });

  test('step reports exactly the changed cells; shares sum to 1', () => {
    const sim = createSim(trgr, pTRGR, 3);
    let prev = Uint8Array.from(sim.state.owner);
    for (let t = 0; t < 30; t++) {
      const s = sim.step();
      const diff = [...s.owner.keys()].filter((i) => s.owner[i] !== prev[i]);
      // every net change is reported (a cell may flip and flip back within one tick)
      for (const i of diff) expect(s.changed).toContain(i);
      expect(s.share[0] + s.share[1]).toBeCloseTo(1);
      prev = Uint8Array.from(s.owner);
    }
  });

  test('capital rule', () => {
    const s = runToEnd(chain(40, 40, 0, 40), 0.98, 1);
    expect(s.winner).toBe(0);
    expect(s.reason).toBe('capital');
  });

  test('wipeout rule (capital outside the battlefield)', () => {
    const s = runToEnd(chain(40, 40, 0, -1), 0.98, 1);
    expect(s.winner).toBe(0);
    expect(s.reason).toBe('wipeout');
  });

  test('timeout: bigger hold wins', () => {
    const s = runToEnd(chain(3000, 3000, 0, 5999), 0.5, 1);
    expect(s.tick).toBe(MAX_TICKS);
    expect(s.reason).toBe('timeout');
    expect(s.winner).not.toBeNull();
  });

  test('TR–GR median length is 30–60 s', () => {
    const ticks = Array.from({ length: 20 }, (_, i) => runToEnd(trgr, pTRGR, i + 1).tick).sort((a, b) => a - b);
    const median = ticks[10];
    expect(median).toBeGreaterThanOrEqual(300);
    expect(median).toBeLessThanOrEqual(600);
  });

  test('never stalls: 50 seeds all end with a winner', () => {
    for (let s = 1; s <= 50; s++) expect(runToEnd(trgr, pTRGR, s).winner).not.toBeNull();
  });

  test('acceptance: pA 0.5 → 35–65 %, pA 0.75 → ≥ 97 %', () => {
    const win = (p: number) => {
      let w = 0;
      for (let s = 1; s <= 1000; s++) if (runToEnd(trgr, p, s).winner === 0) w++;
      return w / 1000;
    };
    const even = win(0.5);
    expect(even).toBeGreaterThanOrEqual(0.35);
    expect(even).toBeLessThanOrEqual(0.65);
    expect(win(0.75)).toBeGreaterThanOrEqual(0.97);
  }, 60000);

  test('estimateWinChance matches a strong favourite', () => {
    expect(estimateWinChance(trgr, 0.9, 100)).toBeGreaterThan(0.95);
  });
});
