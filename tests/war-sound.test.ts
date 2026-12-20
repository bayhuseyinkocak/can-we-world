import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import type { CountryMeta, LonLat, Strength } from '../src/types';
import type { Battlefield } from '../src/war/cells';
import { mountWarScreen, type WarDeps } from '../src/war/warScreen';
import { fakeSound } from './helpers/fakeSound';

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

function harness(sound = fakeSound(), over: Partial<WarDeps> = {}) {
  setLang('en');
  document.body.innerHTML = '<div id="panel"></div><canvas id="hud"></canvas>';
  const el = document.getElementById('panel')!;
  const h = { frame: null as ((dt: number) => void) | null, after: null as (() => void) | null };
  const deps: WarDeps = {
    countries, byCode: new Map(countries.map((c) => [c.code, c])), strength,
    globe: {
      onFrame: (cb) => { h.frame = cb; return () => { if (h.frame === cb) h.frame = null; }; },
      onAfterRender: (cb) => { h.after = cb; return () => { if (h.after === cb) h.after = null; }; },
      onTap: () => () => {},
      fitBox: () => Promise.resolve(),
      flyTo: () => Promise.resolve(),
      setFixedSize: () => {},
    },
    hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
    pickCountry: () => null,
    build: () => chain(20),
    estimate: () => 0.9,
    createOverlay: () => ({ paint: vi.fn(), detach: vi.fn() }),
    loadFlag: () => Promise.resolve(null),
    startRecording: () => null,
    deliver: vi.fn(() => Promise.resolve('downloaded' as const)),
    sound,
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
  const begin = async () => {
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    el.querySelector<HTMLButtonElement>('.war-start')!.click();
    await tick();
    await tick();
  };
  return { el, war, sound, h, begin };
}

describe('war screen sound', () => {
  test('Start unlocks audio, then begins; frames feed the director; the winner is announced once', async () => {
    const { war, sound, h, begin } = harness();
    await begin();
    expect(sound.unlock).toHaveBeenCalled();
    expect(sound.unlock.mock.invocationCallOrder[0]).toBeLessThan(sound.begin.mock.invocationCallOrder[0]);
    for (let i = 0; i < 3000 && war.phase() !== 'result'; i++) h.frame?.(0.1);
    expect(sound.frame).toHaveBeenCalled();
    h.frame?.(0.1);
    h.frame?.(0.1);
    expect(sound.winner).toHaveBeenCalledTimes(1);
    expect(sound.winner).toHaveBeenCalledWith('tr');
  });

  test('leaving the tab mid-fight ends the sound', async () => {
    const { war, sound, h, begin } = harness();
    await begin();
    h.frame?.(0.1);
    war.leave();
    expect(sound.end).toHaveBeenCalled();
  });

  test('mute button toggles and relabels', async () => {
    const { el, sound, begin } = harness();
    await begin();
    const btn = () => el.querySelector<HTMLButtonElement>('.war-mute')!;
    expect(btn().getAttribute('aria-label')).toBe('Sound on');
    btn().click();
    expect(sound.toggleMute).toHaveBeenCalled();
    expect(btn().getAttribute('aria-label')).toBe('Sound off');
  });

  test('recording keeps going until the anthem has played', async () => {
    const rec = { canvas: document.createElement('canvas'), ext: 'mp4' as const, frame: vi.fn(), stop: vi.fn(() => Promise.resolve(new Blob(['v']))), cancel: vi.fn() };
    const { el, war, h, begin } = harness(fakeSound(12), { startRecording: () => rec });
    await begin();
    for (let i = 0; i < 3000 && war.phase() !== 'result'; i++) h.frame?.(0.1);
    el.querySelector<HTMLButtonElement>('.war-record')!.click();
    await tick();
    await tick();
    // run the replay until the winner, then count seconds after it
    let after = 0;
    for (let i = 0; i < 5000 && war.phase() === 'recording'; i++) {
      const before = war.tick();
      h.frame?.(0.1);
      await Promise.resolve();
      if (war.tick() === before) after += 0.1;
    }
    expect(war.phase()).toBe('result');
    expect(after).toBeGreaterThanOrEqual(12.4);
    expect(after).toBeLessThan(13.3);
  });
});
