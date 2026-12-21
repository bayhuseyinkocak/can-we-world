import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseData } from '../src/data/load';
import { buildAllianceBattlefield } from '../src/war/cells';
import { ALLIANCE_MAX_TICKS, MAX_TICKS, TICKS_PER_SEC } from '../src/war/config';
import { estimateWinChance } from '../src/war/estimate';
import { createSim, runToEnd } from '../src/war/sim';
import { allianceShare, strengthScore, worldMax } from '../src/war/strength';
import { allianceChain } from './helpers/chain';

const seeds = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('alliance members in the war engine', () => {
  test('a weak member is wiped out and reported once; its side loses', () => {
    const bf = allianceChain([10, 10, 10], [0, 0, 1]);
    const scores = [1, 1, 0.2];
    for (const s of seeds(20)) {
      const sim = createSim(bf, allianceShare([1, 1], [0.2]), s, scores);
      let reported = 0;
      while (sim.state.winner === null) reported += sim.step().fallen.filter((m) => m === 2).length;
      expect(sim.state.winner).toBe(0);
      expect(reported).toBe(1);
    }
  });

  test('a side lives on after one member falls; the fallen member’s cells change hands and pA is recomputed', () => {
    // A1 | B1 B2: the weak B1 sits between A1 and the strong B2.
    const bf = allianceChain([20, 5, 20], [0, 1, 1]);
    const scores = [1, 0.1, 1];
    let seen = 0;
    for (const s of seeds(40)) {
      const sim = createSim(bf, allianceShare([1], [0.1, 1]), s, scores);
      while (sim.state.winner === null) {
        const before = Uint8Array.from(sim.state.member);
        const st = sim.step();
        if (!st.fallen.includes(1)) continue;
        if (st.winner === null) seen++;
        expect(st.member.includes(1)).toBe(false);
        expect(st.alive).toEqual([true, false, true]);
        before.forEach((m, i) => {
          if (m !== 1) return;
          expect(bf.alliance!.side[st.member[i]]).toBe(0);
          expect(st.changed).toContain(i);
        });
        expect(st.pA).toBeCloseTo(allianceShare([1], [1]), 12);
        break;
      }
    }
    expect(seen).toBeGreaterThan(0);
  });

  test('without capitals on the map the war still ends', () => {
    const bf = allianceChain([10, 10, 10], [0, 1, 1], undefined, true);
    for (const s of seeds(5)) {
      const st = runToEnd(bf, 0.5, s, [1, 0.5, 0.5]);
      expect(st.winner).not.toBeNull();
      expect(st.tick).toBeLessThanOrEqual(MAX_TICKS);
    }
  });

  test('two members can fall in the same step', () => {
    // A1 (1 cell) | B1 (200 cells) | A2 (1 cell)
    const bf = allianceChain([1, 200, 1], [0, 1, 0]);
    let both = 0;
    for (const s of seeds(200)) {
      const sim = createSim(bf, 0.55, s, [0.6, 1, 0.6]);
      while (sim.state.winner === null) {
        const st = sim.step();
        if (st.fallen.length === 2) {
          both++;
          expect(st.fallen.sort()).toEqual([0, 2]);
          expect(st.winner).toBe(1);
        }
      }
    }
    expect(both).toBeGreaterThan(0);
  });

  test('a captured cell goes to the member that attacked it', () => {
    // A1 A2 | B1: only A2 touches B1.
    const bf = allianceChain([10, 10, 10], [0, 0, 1]);
    for (const s of seeds(20)) {
      const sim = createSim(bf, 0.7, s, [1, 1, 0.5]);
      let checked = false;
      while (!checked && sim.state.winner === null) {
        const st = sim.step();
        for (const i of st.changed) if (bf.alliance!.initialMember[i] === 2 && st.owner[i] === 0) {
          expect(st.member[i]).toBe(1);
          checked = true;
        }
      }
    }
  });

  test('an alliance war requires scores', () => {
    expect(() => createSim(allianceChain([5, 5, 5], [0, 0, 1]), 0.5, 1)).toThrow();
  });
});

describe('real alliance war', () => {
  const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
  const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
  const max = worldMax(data.strength);
  const ally = (code: string) => ({ code, feature: data.features.get(code)!, capital: data.byCode.get(code)!.capital });

  test('TR+AZ vs IR+IQ lasts about as long as a single war', () => {
    const bf = buildAllianceBattlefield([['tr', 'az'].map(ally), ['ir', 'iq'].map(ally)]);
    const scores = bf.alliance!.codes.map((c) => strengthScore(data.strength[c], max));
    const pA = allianceShare(scores.slice(0, 2), scores.slice(2));
    const secs = seeds(20).map((s) => {
      const st = runToEnd(bf, pA, s, scores);
      expect(st.winner).not.toBeNull();
      return st.tick / TICKS_PER_SEC;
    }).sort((a, b) => a - b);
    const median = secs[10];
    expect(median).toBeGreaterThanOrEqual(25);
    expect(median).toBeLessThanOrEqual(75);
  });
});

describe('review fixes', () => {
  const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
  const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
  const max = worldMax(data.strength);
  const ally = (code: string) => ({ code, feature: data.features.get(code)!, capital: data.byCode.get(code)!.capital });

  test('a balanced alliance war ends within a minute (I-1)', () => {
    const bf = buildAllianceBattlefield([['gb', 'fr'].map(ally), ['de', 'it'].map(ally)]);
    const scores = bf.alliance!.codes.map((c) => strengthScore(data.strength[c], max));
    const pA = allianceShare(scores.slice(0, 2), scores.slice(2));
    for (const s of seeds(5)) {
      const st = runToEnd(bf, pA, s, scores);
      expect(st.winner).not.toBeNull();
      expect(st.tick / TICKS_PER_SEC).toBeLessThanOrEqual(ALLIANCE_MAX_TICKS / TICKS_PER_SEC);
      expect(ALLIANCE_MAX_TICKS / TICKS_PER_SEC).toBeLessThanOrEqual(60);
    }
  });

  test('the win chance can be computed in chunks with the same result (I-2)', () => {
    const bf = allianceChain([20, 10, 20], [0, 0, 1]);
    const scores = [0.5, 0.2, 0.6];
    const pA = allianceShare([0.5, 0.2], [0.6]);
    const whole = estimateWinChance(bf, pA, 40, scores);
    const parts = [1, 11, 21, 31].map((first) => estimateWinChance(bf, pA, 10, scores, first));
    expect(parts.reduce((a, b) => a + b, 0) / 4).toBeCloseTo(whole, 12);
  });
});
