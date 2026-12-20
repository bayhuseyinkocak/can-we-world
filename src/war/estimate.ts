import type { Battlefield } from './cells';
import { runToEnd } from './sim';

/** Share of `runs` seeded simulations that A wins. */
export function estimateWinChance(bf: Battlefield, pA: number, runs = 200): number {
  let wins = 0;
  for (let s = 1; s <= runs; s++) if (runToEnd(bf, pA, 0x9e3779b1 ^ s).winner === 0) wins++;
  return wins / runs;
}
