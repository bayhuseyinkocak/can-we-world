import { beforeEach, expect, test, vi } from 'vitest';
import { drawBracket, setResult } from '../src/tournament/bracket';
import { loadTournament, saveTournament, TOURNAMENT_KEY } from '../src/tournament/store';
import { mulberry32 } from '../src/war/rng';

const codes = ['tr', 'gr', 'de', 'fr', 'us', 'ru', 'cn', 'jp'];
const valid = new Set(codes);
const sample = () => setResult(drawBracket(codes, mulberry32(4)), 0, 1, { winner: 1, tick: 321, reason: 'wipeout' });

beforeEach(() => localStorage.clear());

test('save then load gives the same tournament; saving null removes it', () => {
  const t = sample();
  saveTournament(t);
  expect(loadTournament(valid)).toEqual(t);
  saveTournament(null);
  expect(localStorage.getItem(TOURNAMENT_KEY)).toBeNull();
  expect(loadTournament(valid)).toBeNull();
});

test.each([
  ['corrupt JSON', () => '{not json'],
  ['wrong version', () => JSON.stringify({ ...sample(), v: 2 })],
  ['wrong size', () => JSON.stringify({ ...sample(), size: 12 })],
  ['wrong match count', () => { const t = sample(); t.rounds[0].pop(); return JSON.stringify(t); }],
  ['unknown country', () => { const t = sample(); t.rounds[0][0].a = 'zz'; return JSON.stringify(t); }],
  ['bad winner', () => { const t = sample(); (t.rounds[0][0] as { winner: unknown }).winner = 5; return JSON.stringify(t); }],
  ['bad seed', () => { const t = sample(); t.rounds[0][0].seed = -1; return JSON.stringify(t); }],
  ['not an object', () => '42'],
])('a bad saved tournament (%s) loads as null', (_, raw) => {
  localStorage.setItem(TOURNAMENT_KEY, raw());
  expect(loadTournament(valid)).toBeNull();
});

test('a full storage does not throw', () => {
  const ls = { setItem: vi.fn(() => { throw new DOMException('full', 'QuotaExceededError'); }), removeItem: vi.fn() } as unknown as Storage;
  expect(() => saveTournament(sample(), ls)).not.toThrow();
});
