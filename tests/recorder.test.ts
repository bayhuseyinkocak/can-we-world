import { fakeSound } from './helpers/fakeSound';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { deliver, pickMime, videoFileName } from '../src/record/recorder';
import type { Battlefield } from '../src/war/cells';
import { mountWarScreen, type WarDeps } from '../src/war/warScreen';
import type { CountryMeta, LonLat, Strength } from '../src/types';

describe('pickMime', () => {
  test('prefers mp4, falls back to webm, null when nothing works', () => {
    expect(pickMime(() => true)).toEqual({ mime: 'video/mp4;codecs=avc1.640028', ext: 'mp4' });
    expect(pickMime((t) => t.startsWith('video/webm'))).toEqual({ mime: 'video/webm;codecs=vp9', ext: 'webm' });
    expect(pickMime(() => false)).toBeNull();
  });
});

describe('videoFileName', () => {
  test('format', () => {
    expect(videoFileName('tr', 'gr', new Date(2026, 11, 20), 'mp4')).toBe('can-we-world_tr-vs-gr_20261220.mp4');
    expect(videoFileName(['tr', 'az'], ['ir'], new Date(2026, 11, 21), 'mp4')).toBe('can-we-world_tr-az-vs-ir_20261221.mp4');
  });
});

describe('deliver', () => {
  afterEach(() => vi.restoreAllMocks());
  test('downloads when sharing files is not possible', async () => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:x');
    (URL as any).revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const r = await deliver(new Blob(['x']), 'a.mp4', { canShare: () => false } as unknown as Navigator);
    expect(r).toBe('downloaded');
    expect(click).toHaveBeenCalled();
  });
  test('shares when possible', async () => {
    const share = vi.fn(() => Promise.resolve());
    const r = await deliver(new Blob(['x']), 'a.mp4', { canShare: () => true, share } as unknown as Navigator);
    expect(r).toBe('shared');
    expect(share).toHaveBeenCalled();
  });
});

describe('recording from the war screen', () => {
  const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
  const strength: Record<string, Strength> = JSON.parse(readFileSync('public/data/strength.json', 'utf8'));
  const chain = (n: number): Battlefield => ({
    res: 0,
    cells: Array.from({ length: 2 * n }, (_, i) => String(i).padStart(6, '0')),
    centers: Array.from({ length: 2 * n }, (_, i) => [i * 0.01, 0] as LonLat),
    initialOwner: Uint8Array.from({ length: 2 * n }, (_, i) => (i < n ? 0 : 1)),
    neighbors: Array.from({ length: 2 * n }, (_, i) => Int32Array.from([i - 1, i + 1].filter((j) => j >= 0 && j < 2 * n))),
    capitalIdx: [0, 2 * n - 1],
    theater: null,
    box: [[0, 0], [1, 1]],
  });
  beforeEach(() => setLang('en'));

  test('locks 1920×1080 for the whole recording, then delivers the video', async () => {
    document.body.innerHTML = '<div id="panel"></div><canvas id="hud"></canvas>';
    const el = document.getElementById('panel')!;
    let frame = null as ((dt: number) => void) | null;
    let after = null as (() => void) | null;
    const fixed: ({ w: number; h: number } | null)[] = [];
    const rec = { canvas: document.createElement('canvas'), ext: 'mp4' as const, frame: vi.fn(), stop: vi.fn(() => Promise.resolve(new Blob(['v']))), cancel: vi.fn() };
    const delivered = vi.fn(() => Promise.resolve('downloaded' as const));
    const deps: WarDeps = {
      countries, byCode: new Map(countries.map((c) => [c.code, c])), strength,
      globe: {
        onFrame: (cb) => { frame = cb; return () => { frame = null; }; },
        onAfterRender: (cb) => { after = cb; return () => { after = null; }; },
        onTap: () => () => {},
        fitBox: () => Promise.resolve(),
        flyTo: () => Promise.resolve(),
        setFixedSize: (s) => { fixed.push(s); },
      },
      hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
      pickCountry: () => null,
      build: () => chain(20),
      estimate: () => 0.9,
      createOverlay: () => ({ paint: vi.fn(), detach: vi.fn() }),
      loadFlag: () => Promise.resolve(null),
      startRecording: () => rec,
      deliver: delivered,
      sound: fakeSound(),
    };
    const war = mountWarScreen(deps);
    war.mount(el);
    const pick = async (slot: number, q: string, code: string) => {
      el.querySelectorAll<HTMLElement>('.war-slot')[slot].click();
      const i = el.querySelector<HTMLInputElement>('.war-search')!;
      i.value = q;
      i.dispatchEvent(new Event('input'));
      el.querySelector<HTMLElement>(`.war-result[data-code="${code}"]`)!.click();
      await new Promise((r) => setTimeout(r, 20));
    };
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    el.querySelector<HTMLButtonElement>('.war-start')!.click();
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 3000 && war.phase() !== 'result'; i++) { frame?.(0.1); after?.(); }
    el.querySelector<HTMLButtonElement>('.war-record')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(war.phase()).toBe('recording');
    expect(fixed).toEqual([{ w: 1920, h: 1080 }]);
    window.dispatchEvent(new Event('resize'));
    for (let i = 0; i < 3000 && war.phase() === 'recording'; i++) { frame?.(0.1); after?.(); await Promise.resolve(); }
    await new Promise((r) => setTimeout(r, 0));
    expect(rec.frame).toHaveBeenCalled();
    expect(rec.stop).toHaveBeenCalled();
    expect(fixed).toEqual([{ w: 1920, h: 1080 }, null]);
    expect(delivered).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('.rec-share')!.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(delivered).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^can-we-world_tr-vs-gr_\d{8}\.(mp4|webm)$/));
    expect(war.phase()).toBe('result');
  });
});

describe('recording with sound', () => {
  test('pickMime prefers audio codecs when there is sound', () => {
    expect(pickMime(() => true, true)).toEqual({ mime: 'video/mp4;codecs=avc1.640028,mp4a.40.2', ext: 'mp4' });
    expect(pickMime((t) => t.startsWith('video/webm'), true)).toEqual({ mime: 'video/webm;codecs=vp9,opus', ext: 'webm' });
  });

  test('createRecorder adds the audio tracks to the recorded stream', async () => {
    const { createRecorder } = await import('../src/record/recorder');
    const added: unknown[] = [];
    const canvasStream = { addTrack: (t: unknown) => added.push(t), getTracks: () => [] };
    const proto = HTMLCanvasElement.prototype as any;
    proto.captureStream = () => canvasStream;
    proto.getContext = () => ({ fillRect() {}, drawImage() {}, set fillStyle(_v: string) {} });
    let recorded: unknown = null;
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = 'recording';
      constructor(s: unknown, public opts: { mimeType: string }) { recorded = s; }
      start() {}
      stop() {}
    }
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    const track = { kind: 'audio' };
    const r = createRecorder(document.createElement('canvas'), { getAudioTracks: () => [track] } as unknown as MediaStream);
    expect(r).not.toBeNull();
    expect(recorded).toBe(canvasStream);
    expect(added).toEqual([track]);
    vi.unstubAllGlobals();
  });
});

describe('recorder frame overlay', () => {
  test('frame(null, over) draws the globe and the overlay but no HUD', async () => {
    vi.resetModules();
    const drawHud = vi.fn();
    vi.doMock('../src/war/hud', () => ({ drawHud }));
    const { createRecorder } = await import('../src/record/recorder');
    const proto = HTMLCanvasElement.prototype as any;
    proto.captureStream = () => ({ addTrack() {}, getTracks: () => [] });
    const drawImage = vi.fn();
    proto.getContext = () => ({ fillRect() {}, drawImage, set fillStyle(_v: string) {} });
    vi.stubGlobal('MediaRecorder', class { static isTypeSupported = () => true; state = 'recording'; start() {} stop() {} });
    const r = createRecorder(document.createElement('canvas'))!;
    const over = vi.fn();
    r.frame(null, over);
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(over).toHaveBeenCalledWith(expect.anything(), 1920, 1080);
    expect(drawHud).not.toHaveBeenCalled();
    r.frame({} as never);
    expect(drawHud).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
    vi.doUnmock('../src/war/hud');
  });
});
