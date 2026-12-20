import { fakeSound } from './helpers/fakeSound';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import type { Battlefield } from '../src/war/cells';
import { mountWarScreen, type WarDeps } from '../src/war/warScreen';
import type { CountryMeta, LonLat, Strength } from '../src/types';

const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
const strength: Record<string, Strength> = JSON.parse(readFileSync('public/data/strength.json', 'utf8'));

function chain(nA: number, nB: number): Battlefield {
  const n = nA + nB;
  return {
    res: 0,
    cells: Array.from({ length: n }, (_, i) => String(i).padStart(6, '0')),
    centers: Array.from({ length: n }, (_, i) => [i * 0.01, 0] as LonLat),
    initialOwner: Uint8Array.from({ length: n }, (_, i) => (i < nA ? 0 : 1)),
    neighbors: Array.from({ length: n }, (_, i) => Int32Array.from([i - 1, i + 1].filter((j) => j >= 0 && j < n))),
    capitalIdx: [0, n - 1],
    theater: null,
    box: [[0, 0], [1, 1]],
  };
}

function setup() {
  document.body.innerHTML = '<div id="panel"></div><canvas id="hud"></canvas>';
  const el = document.getElementById('panel')!;
  let frame: ((dt: number) => void) | null = null;
  let tap: ((ll: LonLat | null) => void) | null = null;
  const overlay = { paint: vi.fn(), detach: vi.fn() };
  const toggleVisited = vi.fn();
  const deps: WarDeps = {
    countries,
    byCode: new Map(countries.map((c) => [c.code, c])),
    strength,
    globe: {
      onFrame: (cb) => { frame = cb; return () => { frame = null; }; },
      onTap: (cb) => { tap = cb; return () => { tap = null; }; },
      onAfterRender: () => () => {},
      setFixedSize: () => {},
      fitBox: () => Promise.resolve(),
      flyTo: () => Promise.resolve(),
    },
    hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
    pickCountry: (ll) => (ll[0] > 30 ? 'tr' : 'gr'),
    build: () => chain(30, 30),
    estimate: () => 0.73,
    createOverlay: () => overlay,
    loadFlag: () => Promise.resolve(null),
    startRecording: () => null,
    deliver: vi.fn(),
    sound: fakeSound(),
  };
  const war = mountWarScreen(deps);
  war.mount(el);
  const pick = async (slot: 0 | 1, query: string, code: string) => {
    el.querySelectorAll<HTMLElement>('.war-slot')[slot].click();
    const input = el.querySelector<HTMLInputElement>('.war-search')!;
    input.value = query;
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLElement>(`.war-result[data-code="${code}"]`)!.click();
    await new Promise((r) => setTimeout(r, 0));
  };
  const runFrames = (n: number, dt = 0.1) => { for (let i = 0; i < n; i++) frame?.(dt); };
  return { el, war, deps, overlay, pick, runFrames, tapAt: (ll: LonLat) => tap?.(ll), toggleVisited };
}

const startBtn = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.war-start')!;

beforeEach(() => {
  localStorage.clear();
  setLang('en');
});

describe('war screen', () => {
  test('start is disabled until two different countries are chosen', async () => {
    const { el, pick } = setup();
    expect(startBtn(el).disabled).toBe(true);
    await pick(0, 'turk', 'tr');
    expect(startBtn(el).disabled).toBe(true);
    await pick(1, 'turk', 'tr');
    expect(startBtn(el).disabled).toBe(true);
    expect(el.textContent).toContain('Choose two different countries');
    await pick(1, 'greece', 'gr');
    expect(startBtn(el).disabled).toBe(false);
  });

  test('shows strength and estimated chance once both are chosen', async () => {
    const { el, pick } = setup();
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    await new Promise((r) => setTimeout(r, 20));
    expect(el.textContent).toContain('≈ 73% to win');
    expect(el.textContent).toMatch(/Strength \d+/);
  });

  test('tapping the globe fills the active slot, not the visited list', async () => {
    const { el, tapAt, toggleVisited } = setup();
    tapAt([32, 39]);
    await new Promise((r) => setTimeout(r, 0));
    expect(el.querySelectorAll('.war-slot')[0].getAttribute('data-code')).toBe('tr');
    expect(toggleVisited).not.toHaveBeenCalled();
  });

  test('select → loading → fight → result, with result buttons', async () => {
    const { el, war, pick, runFrames } = setup();
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    await new Promise((r) => setTimeout(r, 20));
    startBtn(el).click();
    expect(war.phase()).toBe('loading');
    await new Promise((r) => setTimeout(r, 0));
    expect(war.phase()).toBe('fight');
    runFrames(2000);
    expect(war.phase()).toBe('result');
    for (const cls of ['.war-record', '.war-replay', '.war-new']) expect(el.querySelector(cls)).not.toBeNull();
  });

  test('speed cycles and pause stops the simulation', async () => {
    const { el, war, pick, runFrames } = setup();
    await pick(0, 'turk', 'tr');
    await pick(1, 'greece', 'gr');
    await new Promise((r) => setTimeout(r, 20));
    startBtn(el).click();
    await new Promise((r) => setTimeout(r, 0));
    const speed = el.querySelector<HTMLButtonElement>('.war-speed')!;
    expect(speed.textContent).toContain('1×');
    speed.click();
    expect(el.querySelector('.war-speed')!.textContent).toContain('2×');
    el.querySelector<HTMLButtonElement>('.war-speed')!.click();
    expect(el.querySelector('.war-speed')!.textContent).toContain('4×');
    el.querySelector<HTMLButtonElement>('.war-speed')!.click();
    expect(el.querySelector('.war-speed')!.textContent).toContain('1×');
    el.querySelector<HTMLButtonElement>('.war-pause')!.click();
    const t0 = war.tick();
    runFrames(20);
    expect(war.tick()).toBe(t0);
  });
});
