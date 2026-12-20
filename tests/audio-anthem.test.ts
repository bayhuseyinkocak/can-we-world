import { afterEach, expect, test, vi } from 'vitest';
import { playWinnerSound } from '../src/audio/anthem';
import { FANFARE_S } from '../src/audio/sfx';

function fakeCtx() {
  const started: { buffer: unknown }[] = [];
  const oscillators: unknown[] = [];
  const param = () => ({ value: 1, setValueAtTime() { return this; }, linearRampToValueAtTime() { return this; }, exponentialRampToValueAtTime() { return this; }, setTargetAtTime() { return this; } });
  const node = (extra: object = {}): any => ({ connect(x: unknown) { return x; }, disconnect() {}, start() {}, stop() {}, onended: null, ...extra });
  const ctx: any = {
    currentTime: 0,
    sampleRate: 44100,
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createOscillator: () => { const o = node({ frequency: param(), detune: param() }); oscillators.push(o); return o; },
    createBuffer: (_c: number, n: number) => ({ length: n, getChannelData: () => new Float32Array(n) }),
    createBufferSource: () => { const s = node({ buffer: null }); s.start = () => started.push(s); return s; },
    decodeAudioData: async (ab: ArrayBuffer) => ({ duration: 12.4, length: ab.byteLength }),
  };
  return { ctx, started, oscillators };
}
const out = {} as AudioNode;
const catalog = { tr: { file: 'anthems/tr.m4a' } };
const fanfarePlayed = (f: ReturnType<typeof fakeCtx>) => f.oscillators.length > 0;

afterEach(() => vi.useRealTimers());

test('plays the decoded anthem and reports its length', async () => {
  const f = fakeCtx();
  const p = playWinnerSound({ ctx: f.ctx, out, catalog, fetchAudio: async () => new ArrayBuffer(8) }, 'tr');
  expect(await p.done).toBeCloseTo(12.4);
  expect(f.started.some((s) => (s.buffer as { duration?: number })?.duration === 12.4)).toBe(true);
  expect(fanfarePlayed(f)).toBe(false);
});

test('no catalog entry → fanfare', async () => {
  const f = fakeCtx();
  expect(await playWinnerSound({ ctx: f.ctx, out, catalog, fetchAudio: async () => new ArrayBuffer(8) }, 'zz').done).toBe(FANFARE_S);
  expect(fanfarePlayed(f)).toBe(true);
});

test('fetch error → fanfare', async () => {
  const f = fakeCtx();
  expect(await playWinnerSound({ ctx: f.ctx, out, catalog, fetchAudio: () => Promise.reject(new Error('offline')) }, 'tr').done).toBe(FANFARE_S);
});

test('slow fetch → fanfare, and the late anthem never starts', async () => {
  vi.useFakeTimers();
  const f = fakeCtx();
  let resolve!: (b: ArrayBuffer) => void;
  const p = playWinnerSound({ ctx: f.ctx, out, catalog, timeoutMs: 1500, fetchAudio: () => new Promise((r) => (resolve = r)) }, 'tr');
  await vi.advanceTimersByTimeAsync(1600);
  expect(await p.done).toBe(FANFARE_S);
  resolve(new ArrayBuffer(8));
  await vi.advanceTimersByTimeAsync(10);
  expect(f.started.some((s) => (s.buffer as { duration?: number })?.duration === 12.4)).toBe(false);
});

test('stop() before the anthem arrives → nothing starts', async () => {
  const f = fakeCtx();
  let resolve!: (b: ArrayBuffer) => void;
  const p = playWinnerSound({ ctx: f.ctx, out, catalog, fetchAudio: () => new Promise((r) => (resolve = r)) }, 'tr');
  p.stop();
  resolve(new ArrayBuffer(8));
  await p.done;
  expect(f.started.length).toBe(0);
  expect(fanfarePlayed(f)).toBe(false);
});
