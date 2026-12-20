import { expect, test, vi } from 'vitest';
import { drawBracket } from '../src/tournament/bracket';
import { resolveQuickRounds, type QuickDeps } from '../src/tournament/quick';
import { mulberry32 } from '../src/war/rng';
import { runToEnd } from '../src/war/sim';
import { chain } from './helpers/chain';

const codes16 = ['tr', 'gr', 'de', 'fr', 'us', 'ru', 'cn', 'jp', 'br', 'ar', 'eg', 'ng', 'in', 'pk', 'au', 'ca'];
const pA = (a: string, b: string) => (a < b ? 0.6 : 0.4);
const deps = (over: Partial<QuickDeps> = {}): QuickDeps => ({ build: () => chain(20, 20), pA, yieldUi: () => Promise.resolve(), ...over });

test('16: rounds 0-1 are decided exactly as runToEnd with each match seed, semifinals are filled', async () => {
  const t = drawBracket(codes16, mulberry32(11));
  const progress: [number, number][] = [];
  const out = (await resolveQuickRounds(t, deps(), (d, n) => progress.push([d, n]), () => false))!;
  for (const r of [0, 1]) {
    for (const m of out.rounds[r]) {
      const want = runToEnd(chain(20, 20), pA(m.a!, m.b!), m.seed);
      expect(m.winner).toBe(want.winner);
      expect(m.tick).toBe(want.tick);
      expect(m.reason).toBe(want.reason);
    }
  }
  for (const m of out.rounds[2]) expect(m.a && m.b).toBeTruthy();
  expect(out.rounds[2].every((m) => m.winner === null)).toBe(true);
  expect(progress.every(([, n]) => n === 12)).toBe(true);
  expect(progress.at(-1)).toEqual([12, 12]);
});

test('8: four quick matches, one yield each', async () => {
  const yieldUi = vi.fn(() => Promise.resolve());
  const t = drawBracket(codes16.slice(0, 8), mulberry32(2));
  let total = 0;
  const out = await resolveQuickRounds(t, deps({ yieldUi }), (_, n) => (total = n), () => false);
  expect(total).toBe(4);
  expect(yieldUi).toHaveBeenCalledTimes(4);
  expect(out!.rounds[1].every((m) => m.a && m.b && m.winner === null)).toBe(true);
});

test('cancelling between matches gives null', async () => {
  let done = 0;
  const out = await resolveQuickRounds(drawBracket(codes16, mulberry32(3)), deps(), (d) => (done = d), () => done >= 3);
  expect(out).toBeNull();
  expect(done).toBe(3);
});

test('a pair whose battlefield cannot be built goes to the stronger side and the rest still resolve', async () => {
  const t = drawBracket(codes16.slice(0, 8), mulberry32(5));
  const bad = t.rounds[0][1];
  const build = (a: string, b: string) => {
    if (a === bad.a && b === bad.b) throw new Error('no battlefield');
    return chain(20, 20);
  };
  const out = (await resolveQuickRounds(t, deps({ build }), () => {}, () => false))!;
  const m = out.rounds[0][1];
  expect(m.winner).toBe(pA(bad.a!, bad.b!) >= 0.5 ? 0 : 1);
  expect(m.reason).toBe('timeout');
  expect(m.tick).toBe(0);
  expect(out.rounds[0].every((x) => x.winner !== null)).toBe(true);
});
