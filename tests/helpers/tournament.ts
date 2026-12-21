import { readFileSync } from 'node:fs';
import { vi } from 'vitest';
import { mountTournamentScreen, type TournamentDeps } from '../../src/tournament/tournamentScreen';
import { createWarPlayer } from '../../src/war/player';
import { mulberry32 } from '../../src/war/rng';
import type { CountryMeta, Strength } from '../../src/types';
import type { Recorder } from '../../src/record/recorder';
import { chain } from './chain';
import { fakeSound } from './fakeSound';

export const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
export const strength: Record<string, Strength> = JSON.parse(readFileSync('public/data/strength.json', 'utf8'));
export const tick = () => new Promise((r) => setTimeout(r, 0));

export function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

export function harness(over: Partial<TournamentDeps> = {}) {
  document.body.innerHTML = '<div id="panel"></div><canvas id="hud"></canvas>';
  const el = document.getElementById('panel')!;
  const g = { frames: new Set<(dt: number) => void>(), after: null as (() => void) | null };
  const overlay = { paint: vi.fn(), detach: vi.fn() };
  const sound = fakeSound();
  const createOverlay = vi.fn(() => overlay);
  const startRecording = vi.fn((): Recorder | null => null);
  const playerDeps = {
    byCode: new Map(countries.map((c) => [c.code, c])),
    globe: {
      onFrame: (cb: (dt: number) => void) => { g.frames.add(cb); return () => g.frames.delete(cb); },
      onAfterRender: (cb: () => void) => { g.after = cb; return () => { g.after = null; }; },
      setFixedSize: vi.fn(),
      onTap: () => () => {},
      fitBox: () => Promise.resolve(),
      flyTo: () => Promise.resolve(),
    },
    hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
    createOverlay,
    loadFlag: () => Promise.resolve(null),
    startRecording: () => startRecording(),
    sound,
  };
  const storage = memoryStorage();
  const deps: TournamentDeps = {
    countries,
    byCode: playerDeps.byCode,
    strength,
    build: vi.fn(() => chain(20, 20)),
    player: (on) => createWarPlayer(playerDeps, on),
    sound,
    deliver: vi.fn(() => Promise.resolve('downloaded' as const)),
    loadFlag: () => Promise.resolve(null),
    storage,
    rng: mulberry32(7),
    yieldUi: () => Promise.resolve(),
    revealMs: 0,
    confirm: vi.fn(() => true),
    ...over,
  };
  const screen = mountTournamentScreen(deps);
  screen.mount(el);
  const q = <T extends HTMLElement = HTMLButtonElement>(sel: string) => el.querySelector<T>(sel);
  const click = async (sel: string) => { q(sel)!.click(); await tick(); await tick(); };
  const frames = (n: number, dt = 0.1) => { for (let i = 0; i < n; i++) for (const f of [...g.frames]) f(dt); };
  /** Runs frames until the phase changes away from `from`. */
  const playOut = async (from = 'watch') => { for (let i = 0; i < 5000 && screen.phase() === from; i++) { frames(1); g.after?.(); } await tick(); };
  return { el, screen, deps, storage, sound, overlay, createOverlay, startRecording, g, q, click, frames, playOut };
}

/** From setup to the bracket with a random 8-country tournament. */
export async function toBracket(h: ReturnType<typeof harness>) {
  await h.click('.t-size[data-n="8"]');
  await h.click('.t-src[data-src="random"]');
  await h.click('.t-draw');
  await h.click('.t-confirm');
  for (let i = 0; i < 20 && h.screen.phase() !== 'bracket'; i++) await tick();
}

