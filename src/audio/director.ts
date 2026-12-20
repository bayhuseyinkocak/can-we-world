import type { Battlefield } from '../war/cells';
import type { SimState } from '../war/sim';

export type Cue = { kind: 'tick' | 'boom' | 'bugle' | 'victory'; side?: 0 | 1 };

const TICK_GAP_S = 1 / 6;
const BOOM_GAP_S = 1.5;
const FIRST_BOOM_S = 0.5;
const EPS = 1e-9;

/**
 * Turns each frame's war events into sound cues. Rate limits use wall-clock seconds,
 * so 2× and 4× speed never sound denser than 1×.
 */
export function createDirector(bf: Battlefield) {
  let startS: number | null = null;
  let lastTick = -Infinity;
  let lastBoom = -Infinity;
  let fallen: [boolean, boolean] = [false, false];
  let won = false;

  return {
    frame(state: SimState, changedThisFrame: number, nowS: number): Cue[] {
      const cues: Cue[] = [];
      if (startS === null) startS = nowS;
      if (changedThisFrame > 0) {
        if (nowS - lastTick >= TICK_GAP_S - EPS) {
          cues.push({ kind: 'tick' });
          lastTick = nowS;
        }
        if (nowS - startS >= FIRST_BOOM_S - EPS && nowS - lastBoom >= BOOM_GAP_S - EPS) {
          cues.push({ kind: 'boom' });
          lastBoom = nowS;
        }
      }
      for (const side of [0, 1] as const) {
        const cap = bf.capitalIdx[side];
        if (!fallen[side] && cap >= 0 && state.owner[cap] !== side) {
          fallen[side] = true;
          cues.push({ kind: 'bugle', side });
        }
      }
      if (!won && state.winner !== null) {
        won = true;
        cues.push({ kind: 'victory', side: state.winner });
      }
      return cues;
    },
    reset() {
      startS = null;
      lastTick = -Infinity;
      lastBoom = -Infinity;
      fallen = [false, false];
      won = false;
    },
  };
}
