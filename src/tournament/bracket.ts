import type { EndReason } from '../war/sim';

export type Size = 8 | 16;

export interface Match {
  a: string | null;
  b: string | null;
  /** Seed of this match's war: watching or replaying it always gives the same result. */
  seed: number;
  winner: 0 | 1 | null;
  tick: number;
  reason: EndReason | null;
}

/** Knockout bracket. rounds[0] is the first round, the last round is the final. */
export interface Tournament {
  v: 1;
  size: Size;
  rounds: Match[][];
}

export interface MatchResult {
  winner: 0 | 1;
  tick: number;
  reason: EndReason;
}

/** Random draw (no seeding) of 8 or 16 distinct country codes. */
export function drawBracket(codes: string[], rng: () => number): Tournament {
  if ((codes.length !== 8 && codes.length !== 16) || new Set(codes).size !== codes.length) {
    throw new Error(`A tournament needs 8 or 16 distinct countries, got ${codes.length}`);
  }
  const order = [...codes];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const used = new Set<number>();
  const seed = () => {
    let s: number;
    do s = (rng() * 2 ** 32) >>> 0;
    while (used.has(s));
    used.add(s);
    return s;
  };
  const match = (a: string | null, b: string | null): Match => ({ a, b, seed: seed(), winner: null, tick: 0, reason: null });
  const rounds: Match[][] = [];
  rounds.push(Array.from({ length: order.length / 2 }, (_, m) => match(order[2 * m], order[2 * m + 1])));
  for (let n = order.length / 4; n >= 1; n /= 2) rounds.push(Array.from({ length: n }, () => match(null, null)));
  return { v: 1, size: codes.length as Size, rounds };
}

/** The semifinals and the final are watched; earlier rounds are decided quickly. */
export function isWatched(t: Tournament, r: number): boolean {
  return r >= t.rounds.length - 2;
}

/** Records a match result and moves the winner into the next round. Returns a new tournament. */
export function setResult(t: Tournament, r: number, m: number, res: MatchResult): Tournament {
  const rounds = t.rounds.map((round) => round.map((x) => ({ ...x })));
  const match = rounds[r][m];
  match.winner = res.winner;
  match.tick = res.tick;
  match.reason = res.reason;
  const next = rounds[r + 1]?.[m >> 1];
  if (next) next[m % 2 === 0 ? 'a' : 'b'] = res.winner === 0 ? match.a : match.b;
  return { ...t, rounds };
}

/** The first undecided match whose two countries are known, in round order. */
export function nextMatch(t: Tournament): { r: number; m: number } | null {
  for (let r = 0; r < t.rounds.length; r++) {
    const m = t.rounds[r].findIndex((x) => x.winner === null && x.a !== null && x.b !== null);
    if (m >= 0) return { r, m };
  }
  return null;
}

export function champion(t: Tournament): string | null {
  const final = t.rounds[t.rounds.length - 1][0];
  return final.winner === null ? null : final.winner === 0 ? final.a : final.b;
}

export function roundKey(t: Tournament, r: number): 'tRound16' | 'tQuarter' | 'tSemi' | 'tFinal' {
  const fromEnd = t.rounds.length - 1 - r;
  return (['tFinal', 'tSemi', 'tQuarter', 'tRound16'] as const)[fromEnd];
}
