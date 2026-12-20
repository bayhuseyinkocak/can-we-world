import type { Battlefield } from '../war/cells';
import { runToEnd } from '../war/sim';
import { isWatched, setResult, type Tournament } from './bracket';

export interface QuickDeps {
  build(a: string, b: string): Battlefield;
  /** A's share of the pair's strength. */
  pA(a: string, b: string): number;
  yieldUi?: () => Promise<void>;
}

const defaultYield = () => new Promise<void>((r) => setTimeout(r, 0));

/**
 * Decides every match of the rounds before the semifinals with the same simulation as a watched war.
 * Yields to the UI before each match; returns null when `cancelled()` turns true.
 */
export async function resolveQuickRounds(
  t: Tournament,
  deps: QuickDeps,
  onProgress: (done: number, total: number) => void,
  cancelled: () => boolean,
): Promise<Tournament | null> {
  const yieldUi = deps.yieldUi ?? defaultYield;
  const quick = t.rounds.findIndex((_, r) => isWatched(t, r));
  const total = t.rounds.slice(0, quick).reduce((n, r) => n + r.length, 0);
  let done = 0;
  onProgress(0, total);
  for (let r = 0; r < quick; r++) {
    for (let m = 0; m < t.rounds[r].length; m++) {
      await yieldUi();
      if (cancelled()) return null;
      const { a, b, seed } = t.rounds[r][m];
      const pA = deps.pA(a!, b!);
      let result;
      try {
        const end = runToEnd(deps.build(a!, b!), pA, seed);
        result = { winner: end.winner!, tick: end.tick, reason: end.reason! };
      } catch (e) {
        console.error(e);
        result = { winner: (pA >= 0.5 ? 0 : 1) as 0 | 1, tick: 0, reason: 'timeout' as const };
      }
      t = setResult(t, r, m, result);
      onProgress(++done, total);
    }
  }
  return cancelled() ? null : t;
}
