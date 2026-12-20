import { describe, expect, test } from 'vitest';
import { champion, drawBracket, isWatched, nextMatch, roundKey, setResult, type Tournament } from '../src/tournament/bracket';
import { mulberry32 } from '../src/war/rng';

const codes16 = ['tr', 'gr', 'de', 'fr', 'us', 'ru', 'cn', 'jp', 'br', 'ar', 'eg', 'ng', 'in', 'pk', 'au', 'ca'];
const codes8 = codes16.slice(0, 8);
const res = (winner: 0 | 1) => ({ winner, tick: 100, reason: 'capital' as const });

describe('drawBracket', () => {
  test('16 codes give rounds of 8, 4, 2, 1 with every code once in round 0', () => {
    const t = drawBracket(codes16, mulberry32(1));
    expect(t.v).toBe(1);
    expect(t.size).toBe(16);
    expect(t.rounds.map((r) => r.length)).toEqual([8, 4, 2, 1]);
    const first = t.rounds[0].flatMap((m) => [m.a, m.b]);
    expect([...first].sort()).toEqual([...codes16].sort());
    for (const r of t.rounds.slice(1)) for (const m of r) expect([m.a, m.b]).toEqual([null, null]);
    for (const r of t.rounds) for (const m of r) expect(m.winner).toBeNull();
    const seeds = t.rounds.flat().map((m) => m.seed);
    expect(new Set(seeds).size).toBe(15);
    for (const s of seeds) expect(Number.isInteger(s) && s >= 0 && s < 2 ** 32).toBe(true);
  });

  test('the same rng seed gives the same draw, another seed a different one', () => {
    const order = (t: Tournament) => t.rounds[0].flatMap((m) => [m.a, m.b]).join();
    expect(order(drawBracket(codes16, mulberry32(5)))).toBe(order(drawBracket(codes16, mulberry32(5))));
    expect(order(drawBracket(codes16, mulberry32(5)))).not.toBe(order(drawBracket(codes16, mulberry32(6))));
  });

  test('rejects wrong counts and duplicates', () => {
    expect(() => drawBracket(codes16.slice(0, 7), mulberry32(1))).toThrow();
    expect(() => drawBracket([...codes16.slice(0, 15), 'tr'], mulberry32(1))).toThrow();
    expect(() => drawBracket([...codes16, ...codes16.map((c) => c + 'x')], mulberry32(1))).toThrow();
  });
});

test('isWatched marks the semifinals and the final', () => {
  const t16 = drawBracket(codes16, mulberry32(1));
  expect([0, 1, 2, 3].map((r) => isWatched(t16, r))).toEqual([false, false, true, true]);
  const t8 = drawBracket(codes8, mulberry32(1));
  expect([0, 1, 2].map((r) => isWatched(t8, r))).toEqual([false, true, true]);
});

test('setResult moves the winner into the right slot of the next round without mutating the input', () => {
  const t = drawBracket(codes16, mulberry32(1));
  const before = JSON.stringify(t);
  const t1 = setResult(t, 0, 3, res(1));
  expect(t1.rounds[0][3].winner).toBe(1);
  expect(t1.rounds[0][3].tick).toBe(100);
  expect(t1.rounds[1][1].b).toBe(t.rounds[0][3].b);
  const t2 = setResult(t1, 0, 2, res(0));
  expect(t2.rounds[1][1].a).toBe(t.rounds[0][2].a);
  expect(JSON.stringify(t)).toBe(before);
});

test('nextMatch goes in round order, champion appears after the final', () => {
  let t = drawBracket(codes8, mulberry32(2));
  expect(nextMatch(t)).toEqual({ r: 0, m: 0 });
  for (let m = 0; m < 4; m++) t = setResult(t, 0, m, res(0));
  expect(nextMatch(t)).toEqual({ r: 1, m: 0 });
  expect(champion(t)).toBeNull();
  t = setResult(t, 1, 0, res(1));
  t = setResult(t, 1, 1, res(0));
  expect(nextMatch(t)).toEqual({ r: 2, m: 0 });
  t = setResult(t, 2, 0, res(1));
  expect(nextMatch(t)).toBeNull();
  expect(champion(t)).toBe(t.rounds[2][0].b);
});

test('roundKey names the rounds', () => {
  const t16 = drawBracket(codes16, mulberry32(1));
  expect([0, 1, 2, 3].map((r) => roundKey(t16, r))).toEqual(['tRound16', 'tQuarter', 'tSemi', 'tFinal']);
  const t8 = drawBracket(codes8, mulberry32(1));
  expect([0, 1, 2].map((r) => roundKey(t8, r))).toEqual(['tQuarter', 'tSemi', 'tFinal']);
});
