import type { Battlefield } from './cells';
import { CAPITAL_SHARE, EDGE_FLOOR, K_PROGRESS, LOSE_SHARE, LUCK, MAX_TICKS, P_MAX, P_MIN, TARGET_SECONDS, TICKS_PER_SEC } from './config';
import { mulberry32 } from './rng';

export type EndReason = 'capital' | 'wipeout' | 'timeout';

export interface SimState {
  tick: number;
  owner: Uint8Array;
  /** Share of the whole battlefield held by A and B (for the HUD bar). */
  share: [number, number];
  /** Cells held relative to each side's own starting cells (drives the end rules, symmetric in size). */
  hold: [number, number];
  /** Cells whose owner changed in the last step. */
  changed: number[];
  winner: 0 | 1 | null;
  reason: EndReason | null;
}

/**
 * Deterministic war: each tick a few random front edges fight; A wins an edge with p = clamp(pA·(1+ε)), ε ∈ [−LUCK, LUCK] per tick.
 * A side loses when its capital is taken and it holds < 50 % of its own land, or it holds < 3 %; after MAX_TICKS the bigger hold wins.
 */
export function createSim(bf: Battlefield, pA: number, seed: number) {
  const rng = mulberry32(seed);
  const n = bf.cells.length;
  const owner = Uint8Array.from(bf.initialOwner);
  const initial: [number, number] = [0, 0];
  for (const o of owner) initial[o]++;
  const count: [number, number] = [initial[0], initial[1]];
  const loserCells = pA >= 0.5 ? initial[1] : initial[0];
  const edge = Math.max(Math.abs(2 * pA - 1), EDGE_FLOOR);
  const kf = Math.max(0.05, (loserCells * K_PROGRESS) / (TARGET_SECONDS * TICKS_PER_SEC * edge));

  // Front edges (i < j, owners differ), with O(1) add/remove.
  const edges: number[] = [];
  const pos = new Map<number, number>();
  const key = (i: number, j: number) => (i < j ? i * n + j : j * n + i);
  const add = (k: number) => { if (!pos.has(k)) { pos.set(k, edges.length); edges.push(k); } };
  const remove = (k: number) => {
    const at = pos.get(k);
    if (at === undefined) return;
    const last = edges.pop()!;
    if (last !== k) { edges[at] = last; pos.set(last, at); }
    pos.delete(k);
  };
  for (let i = 0; i < n; i++) for (const j of bf.neighbors[i]) if (i < j && owner[i] !== owner[j]) add(key(i, j));

  const state: SimState = { tick: 0, owner, share: [0, 0], hold: [1, 1], changed: [], winner: null, reason: null };
  const refresh = () => {
    state.share = [count[0] / n, count[1] / n];
    state.hold = [count[0] / initial[0], count[1] / initial[1]];
  };
  refresh();

  const flip = (c: number) => {
    count[owner[c]]--;
    owner[c] ^= 1;
    count[owner[c]]++;
    state.changed.push(c);
    for (const j of bf.neighbors[c]) {
      const k = key(c, j);
      if (owner[c] !== owner[j]) add(k);
      else remove(k);
    }
  };

  const judge = () => {
    for (const side of [0, 1] as const) {
      const other = (1 - side) as 0 | 1;
      if (state.hold[side] < LOSE_SHARE) return end(other, 'wipeout');
      const cap = bf.capitalIdx[side];
      if (cap >= 0 && owner[cap] !== side && state.hold[side] < CAPITAL_SHARE) return end(other, 'capital');
    }
    if (state.tick >= MAX_TICKS) end(state.hold[0] >= state.hold[1] ? 0 : 1, 'timeout');
  };
  const end = (w: 0 | 1, r: EndReason) => {
    state.winner = w;
    state.reason = r;
  };

  function step(): SimState {
    state.changed = [];
    if (state.winner !== null) return state;
    state.tick++;
    const eps = (rng() * 2 - 1) * LUCK;
    const p = Math.min(P_MAX, Math.max(P_MIN, pA * (1 + eps)));
    let k = Math.floor(kf);
    if (rng() < kf - k) k++;
    for (let c = 0; c < k && edges.length; c++) {
      const e = edges[Math.floor(rng() * edges.length)];
      const i = Math.floor(e / n), j = e % n;
      const aCell = owner[i] === 0 ? i : j;
      const bCell = aCell === i ? j : i;
      flip(rng() < p ? bCell : aCell);
    }
    refresh();
    judge();
    return state;
  }

  return { state, step };
}

export function runToEnd(bf: Battlefield, pA: number, seed: number): SimState {
  const sim = createSim(bf, pA, seed);
  while (sim.state.winner === null) sim.step();
  return sim.state;
}
