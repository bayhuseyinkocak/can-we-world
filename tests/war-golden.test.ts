import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { parseData } from '../src/data/load';
import { buildBattlefield, type Battlefield } from '../src/war/cells';
import { estimateWinChance } from '../src/war/estimate';
import { createSim } from '../src/war/sim';
import { pairShare, worldMax } from '../src/war/strength';

/**
 * Characterization tests: today's 1v1 battlefields and wars, pinned. Saved tournaments replay matches from their
 * seeds, so these must never change.
 */
const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
const max = worldMax(data.strength);
const bf = (a: string, b: string) =>
  buildBattlefield(data.features.get(a)!, data.features.get(b)!, data.byCode.get(a)!.capital, data.byCode.get(b)!.capital);
const pA = (a: string, b: string) => pairShare(data.strength[a], data.strength[b], max);

export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function fingerprint(f: Battlefield): string {
  return fnv([f.res, f.cells.join(','), [...f.initialOwner].join(''), f.neighbors.map((n) => [...n].join('.')).join(','), f.capitalIdx.join(','), JSON.stringify(f.theater)].join('|'));
}

function simFingerprint(f: Battlefield, p: number, seed: number): string {
  const sim = createSim(f, p, seed);
  const log: string[] = [];
  while (sim.state.winner === null) log.push(sim.step().changed.join('.'));
  return `${sim.state.winner}:${sim.state.reason}:${sim.state.tick}:${fnv(log.join(','))}`;
}

const PAIRS = ['tr-gr', 'ru-va', 'us-ca', 'id-ph', 'tr-br'];
const SEEDS = [1, 42, 0xdeadbeef];
const fields = Object.fromEntries(PAIRS.map((k) => { const [a, b] = k.split('-'); return [k, bf(a, b)]; }));

const EXPECTED_BF: Record<string, string> = {"tr-gr": "5920c4cf", "ru-va": "bf203b85", "us-ca": "5e51e51e", "id-ph": "f9e97501", "tr-br": "56dadbfb"};
const EXPECTED_SIM: Record<string, string> = {"tr-gr@1": "0:capital:436:122d8c9d", "tr-gr@42": "0:capital:478:67787d5c", "tr-gr@3735928559": "0:capital:438:a4f073d9", "ru-va@1": "0:capital:420:fe0297b6", "ru-va@42": "0:capital:269:eb82ddbf", "ru-va@3735928559": "0:capital:289:5409fbf6"};
const EXPECTED_CHANCE = 1;

describe('1v1 golden results', () => {
  test.each(PAIRS)('battlefield %s', (k) => {
    expect(fingerprint(fields[k])).toBe(EXPECTED_BF[k]);
  });
  test.each(['tr-gr', 'ru-va'].flatMap((k) => SEEDS.map((s) => [k, s] as const)))('war %s seed %i', (k, s) => {
    const [a, b] = k.split('-');
    expect(simFingerprint(fields[k], pA(a, b), s)).toBe(EXPECTED_SIM[`${k}@${s}`]);
  });
  test('win chance tr-gr', () => {
    expect(estimateWinChance(fields['tr-gr'], pA('tr', 'gr'))).toBe(EXPECTED_CHANCE);
  });
});
