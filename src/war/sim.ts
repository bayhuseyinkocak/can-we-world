import type { Battlefield } from './cells';
import { ALLIANCE_MAX_TICKS, CAPITAL_SHARE, EDGE_FLOOR, K_PROGRESS, LOSE_SHARE, LUCK, MAX_TICKS, P_MAX, P_MIN, TARGET_SECONDS, TICKS_PER_SEC } from './config';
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
  /** Member holding each cell (alliance wars; on 1v1 the same as owner). */
  member: Uint8Array;
  alive: boolean[];
  /** Members that fell in the last step. */
  fallen: number[];
  /** A's current win probability per conflict, before luck. */
  pA: number;
}

/**
 * Deterministic war: each tick a few random front edges fight; A wins an edge with p = clamp(pA·(1+ε)), ε ∈ [−LUCK, LUCK] per tick.
 * Each member (on 1v1: each side) falls when its capital is taken and it holds < 50 % of its starting cells, or it holds < 3 %;
 * a side loses when all its members have fallen. After MAX_TICKS (alliance wars: ALLIANCE_MAX_TICKS) the bigger hold wins.
 * In alliance wars a fallen member's cells go to the enemy, and pA is recomputed from the standing members' `scores`.
 */
export function createSim(bf: Battlefield, pA: number, seed: number, scores?: number[]) {
  if (bf.alliance && (!scores || scores.length !== bf.alliance.codes.length)) throw new Error('alliance war needs a score per member');
  const rng = mulberry32(seed);
  const n = bf.cells.length;
  const owner = Uint8Array.from(bf.initialOwner);
  const member = Uint8Array.from(bf.alliance?.initialMember ?? bf.initialOwner);
  const sideOf: ArrayLike<number> = bf.alliance?.side ?? [0, 1];
  const capitalOf: ArrayLike<number> = bf.alliance?.capital ?? bf.capitalIdx;
  const members = sideOf.length;
  const initialM = new Array<number>(members).fill(0);
  for (const m of member) initialM[m]++;
  const countM = [...initialM];
  const maxTicks = bf.alliance ? ALLIANCE_MAX_TICKS : MAX_TICKS;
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

  const state: SimState = {
    tick: 0, owner, share: [0, 0], hold: [1, 1], changed: [], winner: null, reason: null,
    member, alive: new Array<boolean>(members).fill(true), fallen: [], pA,
  };
  const refresh = () => {
    state.share = [count[0] / n, count[1] / n];
    state.hold = [count[0] / initial[0], count[1] / initial[1]];
  };
  refresh();

  /** Hands cell c to member m (always on the other side). */
  const flip = (c: number, m: number) => {
    count[owner[c]]--;
    countM[member[c]]--;
    owner[c] ^= 1;
    member[c] = m;
    count[owner[c]]++;
    countM[m]++;
    state.changed.push(c);
    for (const j of bf.neighbors[c]) {
      const k = key(c, j);
      if (owner[c] !== owner[j]) add(k);
      else remove(k);
    }
  };

  const judge = () => {
    for (let m = 0; m < members; m++) {
      if (!state.alive[m]) continue;
      const side = sideOf[m];
      const hold = countM[m] / initialM[m];
      const cap = capitalOf[m];
      const reason: EndReason | null =
        hold < LOSE_SHARE ? 'wipeout' : cap >= 0 && owner[cap] !== side && hold < CAPITAL_SHARE ? 'capital' : null;
      if (!reason) continue;
      state.alive[m] = false;
      state.fallen.push(m);
      if (!state.alive.some((a, k) => a && sideOf[k] === side)) return end((1 - side) as 0 | 1, reason);
      handOver(m);
    }
    if (state.fallen.length && scores) {
      const sum = [0, 0];
      scores.forEach((sc, k) => { if (state.alive[k]) sum[sideOf[k]] += sc; });
      state.pA = sum[0] / (sum[0] + sum[1]);
    }
    if (state.tick >= maxTicks) end(state.hold[0] >= state.hold[1] ? 0 : 1, 'timeout');
  };
  /** A fallen member's cells go to the standing enemy that took most of its land (else the biggest standing enemy). */
  const handOver = (f: number) => {
    const enemy = (k: number) => state.alive[k] && sideOf[k] !== sideOf[f];
    const took = new Array<number>(members).fill(0);
    const initialMember = bf.alliance!.initialMember;
    for (let i = 0; i < n; i++) if (initialMember[i] === f && enemy(member[i])) took[member[i]]++;
    let to = -1;
    for (let k = 0; k < members; k++) if (enemy(k) && (to < 0 || took[k] > took[to])) to = k;
    if (took[to] === 0) for (let k = 0; k < members; k++) if (enemy(k) && countM[k] > countM[to]) to = k;
    for (let i = 0; i < n; i++) if (member[i] === f) flip(i, to);
    refresh();
  };
  const end = (w: 0 | 1, r: EndReason) => {
    state.winner = w;
    state.reason = r;
  };

  function step(): SimState {
    state.changed = [];
    state.fallen = [];
    if (state.winner !== null) return state;
    state.tick++;
    const eps = (rng() * 2 - 1) * LUCK;
    const p = Math.min(P_MAX, Math.max(P_MIN, state.pA * (1 + eps)));
    let k = Math.floor(kf);
    if (rng() < kf - k) k++;
    for (let c = 0; c < k && edges.length; c++) {
      const e = edges[Math.floor(rng() * edges.length)];
      const i = Math.floor(e / n), j = e % n;
      const aCell = owner[i] === 0 ? i : j;
      const bCell = aCell === i ? j : i;
      if (rng() < p) flip(bCell, member[aCell]);
      else flip(aCell, member[bCell]);
    }
    refresh();
    judge();
    return state;
  }

  return { state, step };
}

export function runToEnd(bf: Battlefield, pA: number, seed: number, scores?: number[]): SimState {
  const sim = createSim(bf, pA, seed, scores);
  while (sim.state.winner === null) sim.step();
  return sim.state;
}
