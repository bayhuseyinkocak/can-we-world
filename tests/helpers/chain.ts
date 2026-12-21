import type { Battlefield } from '../../src/war/cells';
import type { LonLat } from '../../src/types';

/** A line of cells: A holds the first nA, B the rest; capitals at both ends. */
export function chain(nA: number, nB: number): Battlefield {
  const n = nA + nB;
  return {
    res: 0,
    cells: Array.from({ length: n }, (_, i) => String(i).padStart(6, '0')),
    centers: Array.from({ length: n }, (_, i) => [i * 0.01, 0] as LonLat),
    initialOwner: Uint8Array.from({ length: n }, (_, i) => (i < nA ? 0 : 1)),
    neighbors: Array.from({ length: n }, (_, i) => Int32Array.from([i - 1, i + 1].filter((j) => j >= 0 && j < n))),
    capitalIdx: [0, n - 1],
    theater: null,
    box: [[0, 0], [1, 1]],
  };
}

/**
 * A line of alliance members, laid out in the given order (`sizes[m]` cells each, on `sides[m]`).
 * Each member's capital is its first cell, or −1 everywhere with `noCapitals`.
 */
export function allianceChain(sizes: number[], sides: (0 | 1)[], codes = sizes.map((_, m) => `m${m}`), noCapitals = false): Battlefield {
  const n = sizes.reduce((a, b) => a + b, 0);
  const initialMember = new Uint8Array(n);
  const capital = new Int32Array(sizes.length);
  let at = 0;
  sizes.forEach((s, m) => {
    capital[m] = noCapitals ? -1 : at;
    initialMember.fill(m, at, at + s);
    at += s;
  });
  const side = Uint8Array.from(sides);
  const firstOf = (s: 0 | 1) => sides.indexOf(s);
  return {
    res: 0,
    cells: Array.from({ length: n }, (_, i) => String(i).padStart(6, '0')),
    centers: Array.from({ length: n }, (_, i) => [i * 0.01, 0] as LonLat),
    initialOwner: Uint8Array.from(initialMember, (m) => side[m]),
    neighbors: Array.from({ length: n }, (_, i) => Int32Array.from([i - 1, i + 1].filter((j) => j >= 0 && j < n))),
    capitalIdx: [capital[firstOf(0)], capital[firstOf(1)]],
    theater: null,
    box: [[0, 0], [1, 1]],
    alliance: { codes, side, capital, initialMember, cropped: sizes.map(() => false) },
  };
}
