import { describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { isFrontCell, memberHomeBoxes } from '../src/globe/overlay';
import { parseData } from '../src/data/load';
import { buildAllianceBattlefield } from '../src/war/cells';
import { allianceChain, chain } from './helpers/chain';

const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
const ally = (code: string) => ({ code, feature: data.features.get(code)!, capital: data.byCode.get(code)!.capital });

describe('isFrontCell', () => {
  test('allies side by side are not a front; an ally next to an enemy is', () => {
    const bf = allianceChain([3, 3, 3], [0, 0, 1]);
    const m = bf.alliance!.initialMember;
    const side = bf.alliance!.side;
    expect(isFrontCell(2, bf.neighbors, m, side)).toBe(false); // A1 | A2 border
    expect(isFrontCell(3, bf.neighbors, m, side)).toBe(false);
    expect(isFrontCell(5, bf.neighbors, m, side)).toBe(true); // A2 | B1 border
    expect(isFrontCell(6, bf.neighbors, m, side)).toBe(true);
  });

  test('on 1v1 it is the old owner comparison', () => {
    const bf = chain(3, 3);
    const old = (i: number) => [...bf.neighbors[i]].some((j) => bf.initialOwner[j] !== bf.initialOwner[i]);
    for (let i = 0; i < 6; i++) expect(isFrontCell(i, bf.neighbors, bf.initialOwner, [0, 1])).toBe(old(i));
  });
});

describe('memberHomeBoxes', () => {
  test('each member’s box spans its own cells', () => {
    const bf = allianceChain([3, 2, 4], [0, 0, 1]);
    const boxes = memberHomeBoxes(bf);
    expect(boxes.map(([[w], [e]]) => [Math.round(w * 100), Math.round(e * 100)])).toEqual([[0, 2], [3, 4], [5, 8]]);
  });

  test('France’s flag sits on mainland France, not across French Guiana', () => {
    const f = buildAllianceBattlefield([['de', 'fr'].map(ally), ['pl'].map(ally)]);
    const [[w, s], [e, n]] = memberHomeBoxes(f)[1];
    expect(w).toBeGreaterThan(-10);
    expect(e).toBeLessThan(12);
    expect(s).toBeGreaterThan(40);
    expect(n).toBeLessThan(53);
  });
});
