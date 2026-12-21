import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { mountWarScreen, type WarDeps } from '../src/war/warScreen';
import { runToEnd } from '../src/war/sim';
import { strengthScore, worldMax } from '../src/war/strength';
import type { CountryMeta, Strength } from '../src/types';
import { allianceChain } from './helpers/chain';
import { fakeSound } from './helpers/fakeSound';

const countries: CountryMeta[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8'));
const strength: Record<string, Strength> = JSON.parse(readFileSync('public/data/strength.json', 'utf8'));
const tick = () => new Promise((r) => setTimeout(r, 0));

function harness() {
  setLang('en');
  document.body.innerHTML = '<div id="panel"></div><canvas id="hud"></canvas>';
  const el = document.getElementById('panel')!;
  const h = { frames: new Set<(dt: number) => void>(), fitResolve: [] as (() => void)[], results: [] as unknown[] };
  const buildAlliance = vi.fn((sides: [string[], string[]]) =>
    allianceChain([...sides[0], ...sides[1]].map(() => 10), [...sides[0].map(() => 0 as const), ...sides[1].map(() => 1 as const)], [...sides[0], ...sides[1]]));
  const estimate = vi.fn((..._args: unknown[]) => 0.6);
  const deps: WarDeps = {
    countries, byCode: new Map(countries.map((c) => [c.code, c])), strength,
    globe: {
      onFrame: (cb) => { h.frames.add(cb); return () => h.frames.delete(cb); },
      onAfterRender: () => () => {},
      onTap: () => () => {},
      fitBox: () => new Promise<void>((r) => h.fitResolve.push(r)),
      flyTo: () => Promise.resolve(),
      setFixedSize: () => {},
    },
    hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
    pickCountry: () => null,
    build: () => { throw new Error('single build used'); },
    buildAlliance,
    estimate,
    createOverlay: () => ({ paint: vi.fn(), detach: vi.fn() }),
    loadFlag: () => Promise.resolve(null),
    startRecording: () => null,
    deliver: vi.fn(() => Promise.resolve('downloaded' as const)),
    sound: fakeSound(),
  };
  const war = mountWarScreen(deps, { maxPerSide: 3 });
  war.mount(el);
  const side = (s: 0 | 1) => el.querySelector<HTMLElement>(`.ally-side[data-side="${s}"]`)!;
  const add = async (s: 0 | 1, q: string, code: string) => {
    side(s).click();
    const i = el.querySelector<HTMLInputElement>('.war-search')!;
    i.value = q;
    i.dispatchEvent(new Event('input'));
    el.querySelector<HTMLElement>(`.war-result[data-code="${code}"]`)!.click();
    // Wait until preparing (10 estimate chunks, one per UI turn) has settled.
    await vi.waitFor(() => expect(el.querySelector('.war-start')!.textContent).not.toBe('Preparing the battlefield…'), { timeout: 2000 });
    await tick();
  };
  const chips = (s: 0 | 1) => [...side(s).querySelectorAll<HTMLElement>('.ally-chip')].map((c) => c.dataset.code);
  const start = () => el.querySelector<HTMLButtonElement>('.war-start')!;
  return { el, war, deps, h, add, chips, start, buildAlliance, estimate };
}

describe('alliance selection', () => {
  test('two on one side and one on the other enables Start after preparing', async () => {
    const t = harness();
    await t.add(0, 'turk', 'tr');
    await t.add(0, 'azer', 'az');
    expect(t.start().disabled).toBe(true);
    expect(t.el.textContent).toContain('Put at least 3 countries');
    await t.add(1, 'iran', 'ir');
    expect(t.chips(0)).toEqual(['tr', 'az']);
    expect(t.chips(1)).toEqual(['ir']);
    expect(t.buildAlliance).toHaveBeenLastCalledWith([['tr', 'az'], ['ir']]);
    expect(t.start().disabled).toBe(false);
    expect(t.el.querySelector('.ally-side[data-side="0"] .war-chance')!.textContent).toContain('60');
  });

  test('a full side passes the pick to the other side; both full refuses it', async () => {
    const t = harness();
    for (const [q, c] of [['turk', 'tr'], ['azer', 'az'], ['georgia', 'ge'], ['iran', 'ir']]) await t.add(0, q, c);
    expect(t.chips(0)).toEqual(['tr', 'az', 'ge']);
    expect(t.chips(1)).toEqual(['ir']);
    for (const [q, c] of [['iraq', 'iq'], ['syria', 'sy'], ['greece', 'gr']]) await t.add(1, q, c);
    expect(t.chips(1)).toEqual(['ir', 'iq', 'sy']);
    expect(t.chips(0)).toEqual(['tr', 'az', 'ge']);
  });

  test('a country already in the war cannot be added again; × removes a country', async () => {
    const t = harness();
    await t.add(0, 'turk', 'tr');
    await t.add(1, 'turk', 'tr');
    expect(t.chips(1)).toEqual([]);
    expect(t.el.querySelector('.war-warn, .war-notice')).not.toBeNull();
    await t.add(0, 'azer', 'az');
    t.el.querySelector<HTMLElement>('.ally-chip[data-code="tr"] .ally-remove')!.click();
    expect(t.chips(0)).toEqual(['az']);
  });

  test('changing the picks while the chance is computed drops the stale chunks (review I-2)', async () => {
    const t = harness();
    await t.add(0, 'turk', 'tr');
    await t.add(0, 'azer', 'az');
    // Pick the 3rd and 4th countries without waiting: the 4th lands while the first estimate is still running.
    t.el.querySelector<HTMLElement>('.ally-side[data-side="1"]')!.click();
    for (const [q, c] of [['iran', 'ir'], ['iraq', 'iq']]) {
      const i = t.el.querySelector<HTMLInputElement>('.war-search')!;
      i.value = q;
      i.dispatchEvent(new Event('input'));
      t.el.querySelector<HTMLElement>(`.war-result[data-code="${c}"]`)!.click();
      await tick();
      await tick();
    }
    await new Promise((r) => setTimeout(r, 50));
    const firstKey = t.estimate.mock.calls.filter((c) => (c[0] as { alliance: { codes: string[] } }).alliance.codes.length === 3).length;
    expect(firstKey).toBeGreaterThan(0);
    expect(firstKey).toBeLessThan(10);
    expect(t.start().disabled).toBe(false);
    expect(t.estimate.mock.calls.filter((c) => (c[0] as { alliance: { codes: string[] } }).alliance.codes.length === 4)).toHaveLength(10);
  });

  test('one against one is not an alliance war', async () => {
    const t = harness();
    await t.add(0, 'turk', 'tr');
    await t.add(1, 'greece', 'gr');
    expect(t.start().disabled).toBe(true);
    expect(t.el.textContent).toContain('Put at least 3 countries');
    expect(t.buildAlliance).not.toHaveBeenCalled();
  });

  test('Start plays the alliance with every member’s score; leaving keeps the picks', async () => {
    const t = harness();
    await t.add(0, 'turk', 'tr');
    await t.add(0, 'azer', 'az');
    await t.add(1, 'iran', 'ir');
    const max = worldMax(strength);
    const scores = ['tr', 'az', 'ir'].map((c) => strengthScore(strength[c], max));
    // 100 runs in 10 chunks of 10, one per UI turn (review I-2)
    expect(t.estimate.mock.calls.map((c) => [c[2], c[3], c[4]])).toEqual(Array.from({ length: 10 }, (_, k) => [scores, 10, 1 + 10 * k]));
    const now = vi.spyOn(Date, 'now').mockReturnValue(12345);
    t.start().click();
    now.mockRestore();
    await tick();
    t.h.fitResolve.splice(0).forEach((r) => r());
    await tick();
    expect(t.war.phase()).toBe('fight');
    const bf = t.buildAlliance.mock.results.at(-1)!.value;
    const pA = (scores[0] + scores[1]) / (scores[0] + scores[1] + scores[2]);
    for (let i = 0; i < 4000 && t.war.phase() === 'fight'; i++) for (const f of [...t.h.frames]) f(0.1);
    expect(t.war.phase()).toBe('result');
    expect(t.war.tick()).toBe(runToEnd(bf, pA, 12345, scores).tick);
    t.war.leave();
    t.war.mount(t.el);
    expect(t.war.phase()).toBe('select');
    expect(t.chips(0)).toEqual(['tr', 'az']);
    expect(t.chips(1)).toEqual(['ir']);
  });
});
