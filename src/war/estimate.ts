import type { Battlefield } from './cells';
import { runToEnd } from './sim';

/** Share of `runs` seeded simulations that A wins (seeds firstSeed .. firstSeed + runs − 1, so it can be run in chunks). */
export function estimateWinChance(bf: Battlefield, pA: number, runs = 200, scores?: number[], firstSeed = 1): number {
  let wins = 0;
  for (let s = firstSeed; s < firstSeed + runs; s++) if (runToEnd(bf, pA, 0x9e3779b1 ^ s, scores).winner === 0) wins++;
  return wins / runs;
}
