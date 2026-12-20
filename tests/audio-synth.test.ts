import { afterEach, expect, test, vi } from 'vitest';
import { startMusic } from '../src/audio/music';
import { playCue } from '../src/audio/sfx';

/** Fake BaseAudioContext that tracks every node it creates. */
function fakeCtx() {
  const nodes: any[] = [];
  const param = () => ({ value: 0, setValueAtTime() { return this; }, linearRampToValueAtTime() { return this; }, exponentialRampToValueAtTime() { return this; }, setTargetAtTime() { return this; } });
  const mk = (extra: object = {}) => {
    const n: any = { connected: [] as unknown[], disconnected: false, onended: null, connect(x: unknown) { n.connected.push(x); return x; }, disconnect() { n.disconnected = true; }, start() {}, stop() {}, ...extra };
    nodes.push(n);
    return n;
  };
  const ctx: any = {
    currentTime: 0,
    sampleRate: 44100,
    createGain: () => mk({ gain: param() }),
    createOscillator: () => mk({ frequency: param(), detune: param(), type: 'sine' }),
    createBiquadFilter: () => mk({ frequency: param(), Q: param(), gain: param(), type: 'lowpass' }),
    createBufferSource: () => mk({ buffer: null, playbackRate: param() }),
    createBuffer: (_c: number, len: number) => ({ length: len, getChannelData: () => new Float32Array(len) }),
  };
  return { ctx, nodes };
}
const out = { name: 'out' } as unknown as AudioNode;

afterEach(() => vi.useRealTimers());

test.each(['tick', 'boom', 'bugle', 'victory'] as const)('%s creates sources wired to out and cleans up', (kind) => {
  const { ctx, nodes } = fakeCtx();
  playCue(ctx, out, { kind, side: 0 });
  const sources = nodes.filter((n) => 'start' in n && ('frequency' in n && 'detune' in n || 'buffer' in n));
  expect(sources.length).toBeGreaterThan(0);
  expect(nodes.some((n) => n.connected.includes(out))).toBe(true);
  for (const s of sources) s.onended?.();
  expect(nodes.every((n) => n.disconnected)).toBe(true);
});

test('music schedules notes and stop() ends the scheduler', () => {
  vi.useFakeTimers();
  const { ctx, nodes } = fakeCtx();
  const m = startMusic(ctx, out);
  for (let i = 0; i < 80; i++) {
    ctx.currentTime += 0.025; // the clock advances with real time
    vi.advanceTimersByTime(25);
  }
  const made = nodes.length;
  expect(made).toBeGreaterThan(5);
  m.stop();
  ctx.currentTime = 10;
  vi.advanceTimersByTime(5000);
  expect(nodes.length).toBeLessThanOrEqual(made + 1);
});

test('after a stall the music skips missed steps instead of firing them all at once (review I-2)', () => {
  vi.useFakeTimers();
  const { ctx, nodes } = fakeCtx();
  startMusic(ctx, out);
  vi.advanceTimersByTime(100);
  ctx.currentTime = 30; // 30 s with no timer callbacks (backgrounded tab / blocked main thread)
  const before = nodes.length;
  vi.advanceTimersByTime(25);
  // One lookahead window holds at most ~1 step (kick + snare + bass ≈ 3 voices of ≤ 3 nodes each).
  expect(nodes.length - before).toBeLessThanOrEqual(10);
});
