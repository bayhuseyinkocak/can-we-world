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
