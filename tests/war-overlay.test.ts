import { describe, expect, test } from 'vitest';
import { isFrontCell } from '../src/globe/overlay';
import { allianceChain, chain } from './helpers/chain';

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
