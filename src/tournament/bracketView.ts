import { flagUrl, h } from '../ui/dom';
import { champion, isWatched, type Tournament } from './bracket';

export interface BracketViewOpts {
  name: (code: string) => string;
  /** Called when a decided match is tapped. */
  onMatch?: (r: number, m: number) => void;
  /** Matches ("r:m") drawn as undecided, for the reveal animation. */
  hidden?: Set<string>;
}

const key = (r: number, m: number) => `${r}:${m}`;

/** Who sits in each slot, given which results are shown. */
function shownSlots(t: Tournament, hidden: Set<string>) {
  const decided = (r: number, m: number) => t.rounds[r][m].winner !== null && !hidden.has(key(r, m));
  const slots: [string | null, string | null][][] = [];
  t.rounds.forEach((round, r) => {
    slots.push(
      round.map((match, m) => {
        if (r === 0) return [match.a, match.b];
        const from = (fm: number) => {
          const f = t.rounds[r - 1][fm];
          if (!decided(r - 1, fm)) return null;
          const [a, b] = slots[r - 1][fm];
          return f.winner === 0 ? a : b;
        };
        return [from(2 * m), from(2 * m + 1)];
      }),
    );
  });
  return { slots, decided };
}

export function renderBracket(t: Tournament, opts: BracketViewOpts): HTMLElement {
  const hidden = opts.hidden ?? new Set<string>();
  const { slots, decided } = shownSlots(t, hidden);
  const team = (code: string | null, cls: string) =>
    h('div', { class: `bracket-team${cls}` },
      code ? h('img', { src: flagUrl(code), alt: '' }) : h('span', { class: 'bracket-empty' }, '?'),
      h('span', { class: 'bracket-name' }, code ? opts.name(code) : '?'));
  const rounds = t.rounds.map((round, r) =>
    h('div', { class: `bracket-round${isWatched(t, r) ? ' watched' : ''}` },
      ...round.map((match, m) => {
        const done = decided(r, m);
        const [a, b] = slots[r][m];
        const el = h('div', { class: `bracket-match${done ? ' decided' : ''}`, 'data-r': String(r), 'data-m': String(m) },
          team(a, done ? (match.winner === 0 ? ' won' : ' lost') : ''),
          team(b, done ? (match.winner === 1 ? ' won' : ' lost') : ''));
        if (done && opts.onMatch) el.addEventListener('click', () => opts.onMatch!(r, m));
        return el;
      })));
  const champ = hidden.size === 0 ? champion(t) : null;
  return h('div', { class: 'bracket-scroll' },
    h('div', { class: 'bracket' }, ...rounds),
    champ ? h('div', { class: 'bracket-champion' }, h('span', { class: 'bracket-cup' }, '🏆'), h('img', { src: flagUrl(champ), alt: '' }), h('strong', {}, opts.name(champ))) : null);
}

/** Decided quick-round matches ("r:m"), in the order the reveal shows them. */
export function revealOrder(t: Tournament): string[] {
  const out: string[] = [];
  t.rounds.forEach((round, r) => {
    if (isWatched(t, r)) return;
    round.forEach((match, m) => match.winner !== null && out.push(key(r, m)));
  });
  return out;
}
