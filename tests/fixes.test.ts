import { fakeSound } from './helpers/fakeSound';
import { describe, expect, test } from 'vitest';
import { CameraTween } from '../src/globe/tween';

describe('CameraTween (review fix 1)', () => {
  test('cancel resolves the pending flight', async () => {
    const tw = new CameraTween<number>();
    const p = tw.start(1);
    tw.cancel();
    await expect(Promise.race([p.then(() => 'done'), new Promise((r) => setTimeout(() => r('stuck'), 50))])).resolves.toBe('done');
  });
  test('starting a new flight resolves the previous one', async () => {
    const tw = new CameraTween<number>();
    const p1 = tw.start(1);
    tw.start(2);
    await expect(Promise.race([p1.then(() => 'done'), new Promise((r) => setTimeout(() => r('stuck'), 50))])).resolves.toBe('done');
    expect(tw.current).toBe(2);
  });
  test('finish resolves and clears', async () => {
    const tw = new CameraTween<number>();
    const p = tw.start(5);
    tw.finish();
    await p;
    expect(tw.current).toBeNull();
  });
});

import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { deliver } from '../src/record/recorder';
import type { Battlefield } from '../src/war/cells';
import { mountWarScreen, type WarDeps } from '../src/war/warScreen';
import type { CountryMeta, LonLat, Strength } from '../src/types';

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
const tick = () => new Promise((r) => setTimeout(r, 0));

function harness(over: Partial<WarDeps> = {}) {
  setLang('en');
  document.body.innerHTML = '<div id="panel"></div><canvas id="hud"></canvas>';
  const el = document.getElementById('panel')!;
  const h = {
    frame: null as ((dt: number) => void) | null,
    after: null as (() => void) | null,
    fitResolve: [] as (() => void)[],
    overlays: [] as { paint: ReturnType<typeof vi.fn>; detach: ReturnType<typeof vi.fn> }[],
  };
  const deps: WarDeps = {
    countries, byCode: new Map(countries.map((c) => [c.code, c])), strength,
    globe: {
      onFrame: (cb) => { h.frame = cb; return () => { if (h.frame === cb) h.frame = null; }; },
      onAfterRender: (cb) => { h.after = cb; return () => { if (h.after === cb) h.after = null; }; },
      onTap: () => () => {},
      fitBox: () => new Promise<void>((r) => h.fitResolve.push(r)),
      flyTo: () => Promise.resolve(),
      setFixedSize: () => {},
    },
    hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
    pickCountry: () => null,
    build: () => chain(20),
    estimate: () => 0.9,
    createOverlay: () => { const o = { paint: vi.fn(), detach: vi.fn() }; h.overlays.push(o); return o; },
    loadFlag: () => Promise.resolve(null),
    startRecording: () => null,
    deliver: vi.fn(() => Promise.resolve('downloaded' as const)),
    sound: fakeSound(),
    ...over,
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
  return { el, war, deps, h, pick };
}

describe('war screen async safety (review fixes 2, 5)', () => {
  test('leaving the tab while the camera flies in does not resurrect the war', async () => {
    const { el, war, h, pick } = harness();
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    el.querySelector<HTMLButtonElement>('.war-start')!.click();
    await tick();
    expect(war.phase()).toBe('loading');
    war.leave();
    h.fitResolve.forEach((r) => r());
    await tick();
    expect(war.phase()).toBe('select');
    expect(h.frame).toBeNull();
    expect(h.overlays.every((o) => o.detach.mock.calls.length > 0)).toBe(true);
  });

  test('a failing battlefield build does not leave Start stuck', async () => {
    let fail = true;
    const { el, pick } = harness({ build: () => { if (fail) throw new Error('h3'); return chain(10); } });
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    await new Promise((r) => setTimeout(r, 20));
    expect(el.querySelector('.war-notice')?.textContent).toBeTruthy();
    fail = false;
    await pick(1, 'bulgar', 'bg');
    await new Promise((r) => setTimeout(r, 20));
    expect(el.querySelector<HTMLButtonElement>('.war-start')!.disabled).toBe(false);
  });
});

describe('sharing needs a tap (review fix 3)', () => {
  test('deliver reports a closed share sheet as cancelled', async () => {
    const err = Object.assign(new Error('closed'), { name: 'AbortError' });
    const r = await deliver(new Blob(['x']), 'a.mp4', { canShare: () => true, share: () => Promise.reject(err) } as unknown as Navigator);
    expect(r).toBe('cancelled');
  });

  test('after recording, the video is delivered only from the Share button tap', async () => {
    const rec = { canvas: document.createElement('canvas'), ext: 'mp4' as const, frame: vi.fn(), stop: vi.fn(() => Promise.resolve(new Blob(['v']))), cancel: vi.fn() };
    const { el, war, deps, h, pick } = harness({ startRecording: () => rec });
    const fly = async () => { await tick(); h.fitResolve.splice(0).forEach((r) => r()); await tick(); };
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    el.querySelector<HTMLButtonElement>('.war-start')!.click();
    await fly();
    for (let i = 0; i < 3000 && war.phase() !== 'result'; i++) h.frame?.(0.1);
    el.querySelector<HTMLButtonElement>('.war-record')!.click();
    await fly();
    for (let i = 0; i < 3000 && war.phase() === 'recording'; i++) { h.frame?.(0.1); h.after?.(); await Promise.resolve(); }
    await tick();
    expect(deps.deliver).not.toHaveBeenCalled();
    el.querySelector<HTMLButtonElement>('.rec-share')!.click();
    await tick();
    expect(deps.deliver).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/^can-we-world_tr-vs-gr_\d{8}\.mp4$/));
  });
});

import { parseData } from '../src/data/load';
import { buildBattlefield } from '../src/war/cells';

describe('battlefield build time (review fix 4)', () => {
  const read = (p: string) => JSON.parse(readFileSync(`public/data/${p}`, 'utf8'));
  const data = parseData(read('countries.json'), read('borders.topo.json'), read('strength.json'));
  test.each([['ki', 'us'], ['mh', 'us'], ['ws', 'us'], ['tv', 'ru'], ['va', 'ru']])('%s–%s builds in under 2 s', (a, b) => {
    const t0 = performance.now();
    const bf = buildBattlefield(data.features.get(a)!, data.features.get(b)!, data.byCode.get(a)!.capital, data.byCode.get(b)!.capital);
    expect(performance.now() - t0).toBeLessThan(2000);
    expect(bf.theater?.side).toBe(1);
    const big = bf.initialOwner.filter((o) => o === 1).length;
    const small = bf.cells.length - big;
    expect(big / small).toBeGreaterThanOrEqual(15);
  }, 60000);
});

import { pickTextureSize } from '../src/globe/worldTexture';

describe('texture size (review fix 6)', () => {
  test('touch devices use 4096; desktops with big GPUs 8192', () => {
    expect(pickTextureSize(16384, true)).toBe(4096);
    expect(pickTextureSize(16384, false)).toBe(8192);
    expect(pickTextureSize(4096, false)).toBe(4096);
  });
});

describe('tournament review fixes for the single war', () => {
  test('a video that finishes after leaving the tab does not reopen the result', async () => {
    let finish!: (b: Blob) => void;
    const rec = { canvas: document.createElement('canvas'), ext: 'mp4' as const, frame: vi.fn(), stop: vi.fn(() => new Promise<Blob>((r) => (finish = r))), cancel: vi.fn() };
    const { el, war, h, pick } = harness({ startRecording: () => rec });
    const fly = async () => { await tick(); h.fitResolve.splice(0).forEach((r) => r()); await tick(); };
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    el.querySelector<HTMLButtonElement>('.war-start')!.click();
    await fly();
    for (let i = 0; i < 3000 && war.phase() !== 'result'; i++) h.frame?.(0.1);
    el.querySelector<HTMLButtonElement>('.war-record')!.click();
    await fly();
    for (let i = 0; i < 3000 && !rec.stop.mock.calls.length; i++) { h.frame?.(0.1); h.after?.(); await Promise.resolve(); }
    expect(rec.stop).toHaveBeenCalled();
    war.leave();
    finish(new Blob(['v']));
    await tick();
    war.mount(el);
    expect(war.phase()).toBe('select');
    expect(el.querySelector('.rec-share')).toBeNull();
  });
});
