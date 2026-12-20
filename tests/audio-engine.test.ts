import { beforeEach, expect, test } from 'vitest';
import { AudioEngine } from '../src/audio/engine';
import { loadSoundSettings, saveSoundSettings } from '../src/audio/settings';

/** Minimal AudioContext stand-in that records gains and connections. */
export function fakeAudioContext() {
  const gains: { gain: { value: number }; connections: unknown[] }[] = [];
  const stream = { id: 'rec-stream', getAudioTracks: () => [{ kind: 'audio' }] };
  const node = () => ({ connections: [] as unknown[], connect(n: unknown) { this.connections.push(n); return n; }, disconnect() {} });
  const ctx = {
    currentTime: 0,
    state: 'suspended',
    destination: { name: 'speakers' },
    resumed: 0,
    resume() { this.resumed++; this.state = 'running'; return Promise.resolve(); },
    createGain() {
      const g = { ...node(), gain: { value: 1, setTargetAtTime(v: number) { g.gain.value = v; }, setValueAtTime(v: number) { g.gain.value = v; } } } as any;
      gains.push(g as any);
      return g;
    },
    createMediaStreamDestination() { return { ...node(), stream }; },
  };
  return { ctx, gains, stream };
}

beforeEach(() => localStorage.clear());

test('defaults when storage is empty or broken', () => {
  expect(loadSoundSettings()).toEqual({ on: true, volume: 0.8 });
  localStorage.setItem('cww.sound', '{nope');
  expect(loadSoundSettings()).toEqual({ on: true, volume: 0.8 });
});

test('settings round-trip and volume is clamped', () => {
  saveSoundSettings({ on: false, volume: 0.3 });
  expect(loadSoundSettings()).toEqual({ on: false, volume: 0.3 });
  saveSoundSettings({ on: true, volume: 7 });
  expect(loadSoundSettings().volume).toBe(1);
});

test('speaker bus follows mute/volume, recording bus stays at full level', async () => {
  const f = fakeAudioContext();
  let made = 0;
  const e = new AudioEngine(() => { made++; return f.ctx as unknown as AudioContext; });
  expect(e.ctx).toBeNull();
  expect(e.recordStream()).toBeNull();
  await e.unlock();
  await e.unlock();
  expect(made).toBe(1);
  expect(f.ctx.resumed).toBeGreaterThan(0);
  const [, speaker, recBus] = f.gains;
  expect(speaker.gain.value).toBeCloseTo(0.8);
  expect(recBus.gain.value).toBe(1);
  e.setSettings({ on: false, volume: 0.8 });
  expect(speaker.gain.value).toBe(0);
  expect(recBus.gain.value).toBe(1);
  expect(e.recordStream()).toBe(f.stream);
  expect(e.out).toBe(f.gains[0]);
});

test('sound is suspended while the page is hidden and resumed when it comes back (review I-2)', async () => {
  const f = fakeAudioContext();
  const suspended: number[] = [];
  (f.ctx as any).suspend = () => { suspended.push(1); f.ctx.state = 'suspended'; return Promise.resolve(); };
  const e = new AudioEngine(() => f.ctx as unknown as AudioContext);
  await e.unlock();
  const resumedBefore = f.ctx.resumed;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(suspended.length).toBe(1);
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
  document.dispatchEvent(new Event('visibilitychange'));
  await Promise.resolve();
  expect(f.ctx.resumed).toBe(resumedBefore + 1);
});
