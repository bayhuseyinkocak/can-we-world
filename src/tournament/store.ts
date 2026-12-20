import type { Match, Tournament } from './bracket';

export const TOURNAMENT_KEY = 'cww.tournament';
const REASONS = new Set([null, 'capital', 'wipeout', 'timeout']);

export function saveTournament(t: Tournament | null, ls: Storage = localStorage): void {
  try {
    if (t) ls.setItem(TOURNAMENT_KEY, JSON.stringify(t));
    else ls.removeItem(TOURNAMENT_KEY);
  } catch (e) {
    console.warn('Could not save the tournament', e);
  }
}

function validMatch(m: unknown, codes: Set<string>): m is Match {
  if (!m || typeof m !== 'object') return false;
  const x = m as Record<string, unknown>;
  const slot = (v: unknown) => v === null || (typeof v === 'string' && codes.has(v));
  return (
    slot(x.a) && slot(x.b) &&
    Number.isInteger(x.seed) && (x.seed as number) >= 0 && (x.seed as number) < 2 ** 32 &&
    (x.winner === null || x.winner === 0 || x.winner === 1) &&
    Number.isInteger(x.tick) && (x.tick as number) >= 0 &&
    REASONS.has(x.reason as string | null)
  );
}

/** The saved tournament, or null when there is none or it does not fit this app version and country list. */
export function loadTournament(validCodes: Set<string>, ls: Storage = localStorage): Tournament | null {
  try {
    const raw = ls.getItem(TOURNAMENT_KEY);
    if (!raw) return null;
    const t = JSON.parse(raw) as Tournament;
    if (!t || typeof t !== 'object' || t.v !== 1 || (t.size !== 8 && t.size !== 16) || !Array.isArray(t.rounds)) return null;
    let n = t.size / 2;
    if (t.rounds.length !== Math.log2(t.size)) return null;
    for (const round of t.rounds) {
      if (!Array.isArray(round) || round.length !== n || !round.every((m) => validMatch(m, validCodes))) return null;
      n /= 2;
    }
    return t;
  } catch {
    return null;
  }
}
