import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { createWarPlayer, type PlayerDeps, type PlayerEvent, type PlayMatch } from '../src/war/player';
import { runToEnd } from '../src/war/sim';
import type { CountryMeta } from '../src/types';
import { allianceChain, chain } from './helpers/chain';
import { allianceShare } from '../src/war/strength';
import type { HudState } from '../src/war/hud';
import { fakeSound } from './helpers/fakeSound';

const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
const tick = () => new Promise((r) => setTimeout(r, 0));

function harness(over: Partial<PlayerDeps> = {}) {
  document.body.innerHTML = '<canvas id="hud"></canvas>';
  const h = { frames: new Set<(dt: number) => void>(), after: null as (() => void) | null, fitResolve: [] as (() => void)[] };
  const overlay = { paint: vi.fn(), detach: vi.fn() };
  const deps: PlayerDeps = {
    byCode: new Map(countries.map((c) => [c.code, c])),
    globe: {
      onFrame: (cb) => { h.frames.add(cb); return () => h.frames.delete(cb); },
      onAfterRender: (cb) => { h.after = cb; return () => { h.after = null; }; },
      setFixedSize: vi.fn(),
      onTap: () => () => {},
      fitBox: () => new Promise<void>((r) => h.fitResolve.push(r)),
      flyTo: () => Promise.resolve(),
    },
    hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
    createOverlay: vi.fn(() => overlay),
    loadFlag: () => Promise.resolve(null),
    startRecording: () => null,
    sound: fakeSound(),
    ...over,
  };
  const events: PlayerEvent[] = [];
  const player = createWarPlayer(deps, (e) => events.push(e));
  const frame = (n: number, dt = 0.1) => { for (let i = 0; i < n; i++) for (const f of [...h.frames]) f(dt); };
  const fly = async () => { await tick(); h.fitResolve.splice(0).forEach((r) => r()); await tick(); };
  return { h, deps, overlay, events, player, frame, fly };
}

const match: PlayMatch = { a: 'tr', b: 'gr', bf: chain(30, 30), pA: 0.6, seed: 1234 };

test('a played match ends exactly like runToEnd with its seed', async () => {
  const { player, events, frame, fly } = harness();
  const p = player.play(match);
  await fly();
  expect(await p).toBe('started');
  expect(events[0]).toEqual({ type: 'fight' });
  frame(3000);
  const want = runToEnd(match.bf, match.pA, match.seed);
  const results = events.filter((e) => e.type === 'result');
  expect(results).toEqual([{ type: 'result', winner: want.winner, tick: want.tick, reason: want.reason }]);
});

test('speed cycles 1, 2, 4 and pause freezes the war', async () => {
  const { player, frame, fly } = harness();
  void player.play(match);
  await fly();
  expect(player.speed()).toBe(1);
  player.cycleSpeed();
  expect(player.speed()).toBe(2);
  player.cycleSpeed();
  expect(player.speed()).toBe(4);
  player.cycleSpeed();
  expect(player.speed()).toBe(1);
  player.togglePause();
  expect(player.paused()).toBe(true);
  frame(10);
  expect(player.state()!.tick).toBe(0);
});

test('a second play() supersedes the first and only one frame loop runs', async () => {
  const { player, h, fly } = harness();
  const first = player.play(match);
  await tick();
  const second = player.play({ ...match, seed: 99 });
  await fly();
  expect(await first).toBe('superseded');
  expect(await second).toBe('started');
  expect(h.frames.size).toBe(1);
});

test('stop() ends the sound, detaches the overlay and later frames do nothing', async () => {
  const { player, deps, overlay, h, fly } = harness();
  void player.play(match);
  await fly();
  player.stop();
  expect(deps.sound.end).toHaveBeenCalled();
  expect(overlay.detach).toHaveBeenCalled();
  expect(h.frames.size).toBe(0);
  expect(player.state()).toBeNull();
});

test('recording without browser support reports unsupported', async () => {
  const { player } = harness();
  expect(await player.play(match, { record: true })).toBe('unsupported');
});

test('a recording with an outro draws it to the end and only then delivers the video', async () => {
  const rec = { canvas: document.createElement('canvas'), ext: 'mp4' as const, frame: vi.fn((_hud: unknown, over?: (c: CanvasRenderingContext2D, w: number, h: number) => void) => over?.({} as CanvasRenderingContext2D, 1920, 1080)), stop: vi.fn(() => Promise.resolve(new Blob(['v']))), cancel: vi.fn() };
  const draw = vi.fn();
  const { player, events, h, fly } = harness({ startRecording: () => rec });
  void player.play(match, { record: true, outro: { seconds: 5, draw } });
  await fly();
  const warS = runToEnd(match.bf, match.pA, match.seed).tick / 10;
  let t = 0;
  let recordedAt = -1;
  for (let i = 0; i < 4000 && recordedAt < 0; i++) {
    for (const f of [...h.frames]) f(0.1);
    h.after?.();
    t += 0.1;
    await Promise.resolve();
    if (events.some((e) => e.type === 'recorded')) recordedAt = t;
  }
  await tick();
  expect(events.some((e) => e.type === 'recorded')).toBe(true);
  // war + result tail (≥ 3 s, the fake anthem is 2.5 s) + 5 s outro
  expect(recordedAt).toBeGreaterThanOrEqual(warS + 3 + 5 - 0.2);
  const ts = draw.mock.calls.map((c) => c[3] as number);
  expect(Math.max(...ts)).toBeGreaterThanOrEqual(0.99);
  expect(rec.frame).toHaveBeenCalledWith(null, expect.any(Function));
});

describe('alliance matches', () => {
  // tr (30) | az (10) | ir (30): Azerbaijan sits on the front, Iran is far stronger.
  const bf = allianceChain([30, 10, 30], [0, 0, 1], ['tr', 'az', 'ir']);
  const scores = [0.2, 0.1, 1];
  const am: PlayMatch = { a: 'tr', b: 'ir', bf, pA: allianceShare([0.2, 0.1], [1]), seed: 99, sides: [['tr', 'az'], ['ir']], scores };

  test('ends exactly like runToEnd with its scores, and the strongest standing winner plays its anthem', async () => {
    const { player, events, frame, fly, deps, overlay } = harness();
    void player.play(am);
    await fly();
    expect(deps.createOverlay).toHaveBeenCalledWith(bf, [null, null, null]);
    frame(4000);
    const want = runToEnd(bf, am.pA, am.seed, scores);
    expect(events.filter((e) => e.type === 'result')).toEqual([{ type: 'result', winner: want.winner, tick: want.tick, reason: want.reason }]);
    const alive = bf.alliance!.codes.map((c, m) => ({ c, m })).filter(({ m }) => want.alive[m] && bf.alliance!.side[m] === want.winner);
    const best = alive.sort((x, y) => scores[y.m] - scores[x.m])[0].c;
    expect(deps.sound.winner).toHaveBeenCalledWith(best);
    expect(overlay.paint.mock.calls.at(-1)![0]).toEqual(want.member);
  });

  test('the HUD shows every member, and a fall banner names the fallen member', async () => {
    const huds: HudState[] = [];
    const rec = { canvas: document.createElement('canvas'), ext: 'mp4' as const, frame: vi.fn((hud: HudState | null) => { if (hud) huds.push(hud); }), stop: vi.fn(() => Promise.resolve(new Blob(['v']))), cancel: vi.fn() };
    const { player, h, fly } = harness({ startRecording: () => rec });
    void player.play(am, { record: true });
    await fly();
    for (let i = 0; i < 4000 && !rec.stop.mock.calls.length; i++) {
      for (const f of [...h.frames]) f(0.1);
      h.after?.();
      await Promise.resolve();
    }
    expect(huds[0].allies!.map((s) => s.length)).toEqual([2, 1]);
    expect(huds[0].names).toEqual(['Turkey +1', 'Iran']);
    expect(huds.some((x) => x.banner?.text === 'Azerbaijan fell!')).toBe(true);
    expect(huds.find((x) => x.banner)!.allies![0][1].alive).toBe(false);
  });
});
