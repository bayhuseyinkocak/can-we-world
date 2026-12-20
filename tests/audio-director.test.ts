import { expect, test } from 'vitest';
import { createDirector, type Cue } from '../src/audio/director';
import type { Battlefield } from '../src/war/cells';
import type { SimState } from '../src/war/sim';

const bf = { capitalIdx: [0, 3], initialOwner: Uint8Array.from([0, 0, 1, 1]) } as unknown as Battlefield;
const state = (owner: number[], winner: 0 | 1 | null = null) => ({ owner: Uint8Array.from(owner), winner } as unknown as SimState);
const count = (cues: Cue[], kind: Cue['kind']) => cues.filter((c) => c.kind === kind).length;

function run(d: ReturnType<typeof createDirector>, seconds: number, fps = 60, s = state([0, 0, 1, 1])) {
  const out: Cue[] = [];
  for (let i = 0; i < seconds * fps; i++) out.push(...d.frame(s, 3, i / fps));
  return out;
}

test('ticks are capped at 6 per second', () => {
  expect(count(run(createDirector(bf), 1), 'tick')).toBe(6);
});

test('limits follow wall-clock time, not war ticks (same at 4× speed)', () => {
  const d = createDirector(bf);
  const out: Cue[] = [];
  for (let i = 0; i < 240; i++) out.push(...d.frame(state([0, 0, 1, 1]), 40, i / 60));
  expect(count(out, 'tick')).toBeLessThanOrEqual(24);
});

test('booms: first after 0.5 s, then at most one per 1.5 s', () => {
  const n = count(run(createDirector(bf), 10), 'boom');
  expect(n).toBeGreaterThanOrEqual(6);
  expect(n).toBeLessThanOrEqual(7);
});

test('no cues when nothing changed', () => {
  const d = createDirector(bf);
  expect(d.frame(state([0, 0, 1, 1]), 0, 1)).toEqual([]);
});

test('bugle once per fallen capital', () => {
  const d = createDirector(bf);
  const a = d.frame(state([0, 0, 1, 0]), 1, 0);
  expect(a).toContainEqual({ kind: 'bugle', side: 1 });
  const b = d.frame(state([0, 0, 1, 0]), 1, 0.5);
  expect(count(b, 'bugle')).toBe(0);
  const c = d.frame(state([1, 0, 1, 0]), 1, 1);
  expect(c).toContainEqual({ kind: 'bugle', side: 0 });
});

test('victory exactly once; reset re-arms bugle and victory', () => {
  const d = createDirector(bf);
  const won = state([0, 0, 0, 0], 0);
  const first = d.frame(won, 2, 0);
  expect(first).toContainEqual({ kind: 'victory', side: 0 });
  expect(count(d.frame(won, 0, 1), 'victory')).toBe(0);
  d.reset();
  const again = d.frame(won, 2, 5);
  expect(again).toContainEqual({ kind: 'victory', side: 0 });
  expect(again).toContainEqual({ kind: 'bugle', side: 1 });
});
