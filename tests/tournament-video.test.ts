import { beforeEach, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { drawBracket, setResult, type Tournament } from '../src/tournament/bracket';
import { drawBracketCanvas, tournamentVideoName } from '../src/tournament/bracketCanvas';
import { mulberry32 } from '../src/war/rng';
import { harness, tick, toBracket } from './helpers/tournament';

beforeEach(() => setLang('en'));

test('video file name', () => {
  expect(tournamentVideoName('tr', new Date(2026, 11, 20), 'mp4')).toBe('can-we-world-turnuva-tr-20261220.mp4');
});

function fakeCtx() {
  const calls: Record<string, unknown[][]> = {};
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'measureText') return (s: string) => ({ width: s.length * 10 });
      return (...args: unknown[]) => { (calls[prop] ??= []).push(args); };
    },
    set(target, prop: string, v) { target[prop] = v; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

function finished(): Tournament {
  let t = drawBracket(['tr', 'gr', 'de', 'fr', 'us', 'ru', 'cn', 'jp'], mulberry32(3));
  for (let m = 0; m < 4; m++) t = setResult(t, 0, m, { winner: 0, tick: 1, reason: 'capital' });
  for (let m = 0; m < 2; m++) t = setResult(t, 1, m, { winner: 1, tick: 1, reason: 'capital' });
  return setResult(t, 2, 0, { winner: 0, tick: 1, reason: 'capital' });
}

test('the bracket frame draws every flag and the champion', () => {
  const t = finished();
  const img = {} as HTMLImageElement;
  const flags = new Map(t.rounds[0].flatMap((m) => [m.a!, m.b!]).map((c) => [c, img]));
  const { ctx, calls } = fakeCtx();
  drawBracketCanvas(ctx, 1920, 1080, t, flags, (c) => c.toUpperCase(), 1);
  // 8 + 4 + 2 slots, plus the champion's flag
  expect(calls.drawImage).toHaveLength(15);
  const champ = t.rounds[2][0].a!;
  expect(calls.fillText.some((a) => String(a[0]).includes(champ.toUpperCase()))).toBe(true);
  const empty = fakeCtx();
  drawBracketCanvas(empty.ctx, 1920, 1080, t, new Map(), (c) => c, 1);
  expect(empty.calls.drawImage).toBeUndefined();
});

test('Save video records the final with a 5 s bracket outro and shares it with the tournament name', async () => {
  const draws: number[] = [];
  const rec = {
    canvas: document.createElement('canvas'),
    ext: 'mp4' as const,
    frame: vi.fn((_hud: unknown, over?: (c: CanvasRenderingContext2D, w: number, h: number) => void) => over && draws.push(1)),
    stop: vi.fn(() => Promise.resolve(new Blob(['v']))),
    cancel: vi.fn(),
  };
  const h = harness();
  h.startRecording.mockReturnValue(rec);
  await toBracket(h);
  for (let i = 0; i < 4 && h.q('.t-next'); i++) {
    await h.click('.t-next');
    await h.playOut('watch');
    await h.click('.t-back');
  }
  await h.click('.t-record');
  expect(h.screen.phase()).toBe('recording');
  expect(h.q('.rec-progress')).not.toBeNull();
  for (let i = 0; i < 6000 && h.screen.phase() === 'recording'; i++) {
    h.frames(1);
    h.g.after?.();
    await Promise.resolve();
  }
  await tick();
  expect(h.screen.phase()).toBe('bracket');
  expect(draws.length).toBeGreaterThanOrEqual(45); // ≥ 4.5 s of outro frames at 10 fps
  await h.click('.rec-share');
  const champ = h.screen.tournament()!.rounds[2][0];
  const code = champ.winner === 0 ? champ.a : champ.b;
  expect(h.deps.deliver).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(new RegExp(`^can-we-world-turnuva-${code}-\\d{8}\\.mp4$`)));
});

test('cancelling the champion recording stops the final on the globe (review I-3)', async () => {
  const rec = { canvas: document.createElement('canvas'), ext: 'mp4' as const, frame: vi.fn(), stop: vi.fn(() => Promise.resolve(new Blob(['v']))), cancel: vi.fn() };
  const h = harness();
  h.startRecording.mockReturnValue(rec);
  await toBracket(h);
  for (let i = 0; i < 4 && h.q('.t-next'); i++) {
    await h.click('.t-next');
    await h.playOut('watch');
    await h.click('.t-back');
  }
  await h.click('.t-record');
  h.frames(5);
  await h.click('.rec-cancel');
  expect(h.screen.phase()).toBe('bracket');
  expect(rec.cancel).toHaveBeenCalled();
  expect(h.g.frames.size).toBe(0);
  expect(h.overlay.detach).toHaveBeenCalled();
});
