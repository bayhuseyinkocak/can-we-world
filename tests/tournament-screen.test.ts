import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { TOURNAMENT_KEY } from '../src/tournament/store';
import { mountTournamentScreen, type TournamentDeps } from '../src/tournament/tournamentScreen';
import { createWarPlayer } from '../src/war/player';
import { mulberry32 } from '../src/war/rng';
import type { CountryMeta, Strength } from '../src/types';
import { chain } from './helpers/chain';
import { fakeSound } from './helpers/fakeSound';

const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
const strength: Record<string, Strength> = JSON.parse(readFileSync('public/data/strength.json', 'utf8'));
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
  const startRecording = vi.fn(() => null as never);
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

beforeEach(() => setLang('en'));

describe('tournament setup and quick rounds', () => {
  test('random 8 fills the list and enables Draw', async () => {
    const h = harness();
    expect(h.screen.phase()).toBe('setup');
    expect(h.q('.t-draw')!.disabled).toBe(true);
    await h.click('.t-size[data-n="8"]');
    await h.click('.t-src[data-src="random"]');
    expect(h.el.querySelectorAll('.t-chip')).toHaveLength(8);
    expect(h.q('.t-draw')!.disabled).toBe(false);
  });

  test('continents too small for 16 are disabled, but not for 8', async () => {
    const h = harness();
    await h.click('.t-size[data-n="16"]');
    await h.click('.t-src[data-src="continent"]');
    const opt = (v: string) => h.el.querySelector<HTMLOptionElement>(`.t-continent option[value="${v}"]`)!;
    expect(opt('South America').disabled).toBe(true);
    expect(opt('Oceania').disabled).toBe(true);
    expect(opt('Europe').disabled).toBe(false);
    await h.click('.t-size[data-n="8"]');
    expect(opt('South America').disabled).toBe(false);
  });

  test('strongest picks the top countries', async () => {
    const h = harness();
    await h.click('.t-size[data-n="8"]');
    await h.click('.t-src[data-src="strongest"]');
    expect(h.el.querySelectorAll('.t-chip')).toHaveLength(8);
    expect(h.q('.t-src[data-src="strongest"]')!.textContent).toContain('8');
  });

  test('manual choice: search adds a chip, Draw waits for a full list, fill completes it', async () => {
    const h = harness();
    await h.click('.t-size[data-n="8"]');
    await h.click('.t-src[data-src="manual"]');
    for (const [query, code] of [['turk', 'tr'], ['greece', 'gr'], ['germ', 'de']]) {
      const input = h.q<HTMLInputElement>('.t-search')!;
      input.value = query;
      input.dispatchEvent(new Event('input'));
      await h.click(`.war-result[data-code="${code}"]`);
    }
    expect(h.el.querySelectorAll('.t-chip')).toHaveLength(3);
    expect(h.q('.t-draw')!.disabled).toBe(true);
    await h.click('.t-fill');
    expect(h.el.querySelectorAll('.t-chip')).toHaveLength(8);
    expect(h.q('.t-draw')!.disabled).toBe(false);
  });

  test('Draw shows the bracket, Redraw changes it', async () => {
    const h = harness();
    await h.click('.t-size[data-n="8"]');
    await h.click('.t-src[data-src="random"]');
    await h.click('.t-draw');
    expect(h.screen.phase()).toBe('draw');
    expect(h.el.querySelectorAll('.bracket-match')).toHaveLength(7);
    const order = () => [...h.el.querySelectorAll('.bracket-round:first-child img')].map((i) => i.getAttribute('src')).join();
    const before = order();
    await h.click('.t-redraw');
    expect(order()).not.toBe(before);
  });

  test('Confirm resolves the quick rounds, saves and offers the first semifinal', async () => {
    setLang('tr');
    const h = harness();
    await toBracket(h);
    expect(h.screen.phase()).toBe('bracket');
    const t = h.screen.tournament()!;
    expect(t.rounds[0].every((m) => m.winner !== null)).toBe(true);
    expect(h.storage.getItem(TOURNAMENT_KEY)).not.toBeNull();
    expect(h.q('.t-next')!.textContent).toBe('Sıradaki: Yarı final');
  });

  test('a double tap on Confirm resolves only once (review focus 3)', async () => {
    const h = harness();
    await h.click('.t-size[data-n="8"]');
    await h.click('.t-src[data-src="random"]');
    await h.click('.t-draw');
    const confirm = h.q('.t-confirm')!;
    confirm.click();
    confirm.click();
    for (let i = 0; i < 20 && h.screen.phase() !== 'bracket'; i++) await tick();
    expect(h.deps.build).toHaveBeenCalledTimes(5);
  });

  test('leaving while preparing cancels: nothing is saved and setup comes back', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const h = harness({ yieldUi: () => gate });
    await h.click('.t-size[data-n="8"]');
    await h.click('.t-src[data-src="random"]');
    await h.click('.t-draw');
    h.q('.t-confirm')!.click();
    await tick();
    expect(h.screen.phase()).toBe('preparing');
    h.screen.leave();
    release();
    await tick();
    await tick();
    expect(h.storage.getItem(TOURNAMENT_KEY)).toBeNull();
    h.screen.mount(h.el);
    expect(h.screen.phase()).toBe('setup');
  });
});

import { runToEnd } from '../src/war/sim';
import { setResult } from '../src/tournament/bracket';

/** Plays every remaining watched match through to the champion. */
async function playAll(h: ReturnType<typeof harness>) {
  for (let i = 0; i < 4 && h.q('.t-next'); i++) {
    await h.click('.t-next');
    await h.playOut('watch');
    await h.click('.t-back');
  }
}

describe('tournament watching, replay and champion', () => {
  test('Next plays the semifinal like runToEnd with its seed, then Back shows the bracket', async () => {
    const h = harness();
    await toBracket(h);
    const semi = h.screen.tournament()!.rounds[1][0];
    await h.click('.t-next');
    expect(h.sound.unlock).toHaveBeenCalled();
    expect(h.screen.phase()).toBe('watch');
    await h.playOut('watch');
    expect(h.screen.phase()).toBe('result');
    const got = h.screen.tournament()!.rounds[1][0];
    const want = runToEnd(chain(20, 20), (await import('../src/war/strength')).pairShare(strength[semi.a!], strength[semi.b!], (await import('../src/war/strength')).worldMax(strength)), semi.seed);
    expect(got.winner).toBe(want.winner);
    expect(got.tick).toBe(want.tick);
    expect(JSON.parse(h.storage.getItem(TOURNAMENT_KEY)!).rounds[1][0].winner).toBe(want.winner);
    await h.click('.t-back');
    expect(h.screen.phase()).toBe('bracket');
    expect(h.screen.tournament()!.rounds[2][0].a).toBe(want.winner === 0 ? semi.a : semi.b);
    expect(h.q('.t-next')!.textContent).toBe('Next: Semifinal');
  });

  test('a double tap on Next starts one match (review focus 3)', async () => {
    const h = harness();
    await toBracket(h);
    h.createOverlay.mockClear();
    const next = h.q('.t-next')!;
    next.click();
    next.click();
    await tick();
    await tick();
    expect(h.createOverlay).toHaveBeenCalledTimes(1);
  });

  test('leaving mid-match stops the sound and the match restarts from the bracket (review focus 1)', async () => {
    const h = harness();
    await toBracket(h);
    const before = JSON.stringify(h.screen.tournament());
    await h.click('.t-next');
    h.frames(20);
    h.screen.leave();
    expect(h.sound.end).toHaveBeenCalled();
    expect(h.g.frames.size).toBe(0);
    h.screen.mount(h.el);
    expect(h.screen.phase()).toBe('bracket');
    expect(JSON.stringify(h.screen.tournament())).toBe(before);
    await h.click('.t-next');
    expect(h.screen.phase()).toBe('watch');
    expect(h.g.frames.size).toBe(1);
  });

  test('a battlefield that cannot be built shows the error and stays on the bracket (review focus 4)', async () => {
    const h = harness();
    await toBracket(h);
    (h.deps.build as ReturnType<typeof vi.fn>).mockImplementation(() => { throw new Error('no battlefield'); });
    const t = h.screen.tournament()!;
    // Force a pair that is not cached yet.
    h.screen.leave();
    const h2 = harness({ build: vi.fn(() => { throw new Error('no battlefield'); }), storage: h.storage });
    expect(h2.screen.phase()).toBe('bracket');
    expect(h2.screen.tournament()).toEqual(t);
    await h2.click('.t-next');
    expect(h2.screen.phase()).toBe('bracket');
    expect(h2.q('.war-notice')!.textContent).toBe('Could not prepare this war. Try another pair.');
  });

  test('a decided quick match can be replayed without changing the tournament', async () => {
    const h = harness();
    await toBracket(h);
    const saved = h.storage.getItem(TOURNAMENT_KEY);
    await h.click('.bracket-match.decided[data-r="0"][data-m="0"]');
    expect(h.q('.t-watch')).not.toBeNull();
    await h.click('.t-watch');
    expect(h.screen.phase()).toBe('watch');
    await h.playOut('watch');
    expect(h.screen.phase()).toBe('result');
    await h.click('.t-back');
    expect(h.screen.phase()).toBe('bracket');
    expect(h.storage.getItem(TOURNAMENT_KEY)).toBe(saved);
  });

  test('after the final the champion, Save video and New tournament appear', async () => {
    const h = harness();
    await toBracket(h);
    await playAll(h);
    const champ = h.screen.tournament()!.rounds[2][0];
    const code = champ.winner === 0 ? champ.a : champ.b;
    expect(h.q('.bracket-champion')).not.toBeNull();
    expect(h.q('.t-record')).not.toBeNull();
    expect(h.q('.t-new')).not.toBeNull();
    expect(h.q('.t-next')).toBeNull();
    expect(h.sound.winner).toHaveBeenLastCalledWith(code);
  });

  test('New tournament asks first; no keeps it, yes clears it', async () => {
    const h = harness();
    await toBracket(h);
    await playAll(h);
    (h.deps.confirm as ReturnType<typeof vi.fn>).mockReturnValueOnce(false);
    await h.click('.t-new');
    expect(h.screen.phase()).toBe('bracket');
    expect(h.storage.getItem(TOURNAMENT_KEY)).not.toBeNull();
    await h.click('.t-new');
    expect(h.screen.phase()).toBe('setup');
    expect(h.storage.getItem(TOURNAMENT_KEY)).toBeNull();
    expect(h.deps.confirm).toHaveBeenCalledTimes(2);
  });

  test('a saved tournament resumes on the bracket, and a language change keeps it', async () => {
    const h = harness();
    await toBracket(h);
    let t = h.screen.tournament()!;
    t = setResult(t, 1, 0, { winner: 0, tick: 10, reason: 'capital' });
    h.storage.setItem(TOURNAMENT_KEY, JSON.stringify(t));
    const h2 = harness({ storage: h.storage });
    expect(h2.screen.phase()).toBe('bracket');
    expect(h2.q('.bracket-match.next[data-r="1"][data-m="1"]')).not.toBeNull();
    setLang('de');
    h2.screen.mount(h2.el);
    expect(h2.screen.phase()).toBe('bracket');
    expect(h2.q('.t-next')!.textContent).toBe('Weiter: Halbfinale');
  });
});
