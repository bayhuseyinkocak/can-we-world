import { beforeEach, describe, expect, test, vi } from 'vitest';
import { setLang } from '../src/i18n/i18n';
import { TOURNAMENT_KEY } from '../src/tournament/store';
import { chain } from './helpers/chain';
import { harness, strength, tick, toBracket } from './helpers/tournament';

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

describe('review fixes', () => {
  test('matches cannot be opened while the reveal is running, so it always finishes (review I-1)', async () => {
    const h = harness({ revealMs: 5 });
    await h.click('.t-size[data-n="16"]');
    await h.click('.t-src[data-src="random"]');
    await h.click('.t-draw');
    await h.click('.t-confirm');
    for (let i = 0; i < 20 && h.screen.phase() !== 'bracket'; i++) await tick();
    await new Promise((r) => setTimeout(r, 12));
    const decided = h.q('.bracket-match.decided');
    expect(decided).not.toBeNull();
    decided!.click();
    await tick();
    expect(h.q('.t-watch')).toBeNull();
    await new Promise((r) => setTimeout(r, 120));
    expect(h.el.querySelectorAll('.bracket-match.decided')).toHaveLength(12);
    expect(h.q('.t-next')).not.toBeNull();
  });

  test('a watched match whose battlefield cannot be built goes to the stronger side (review I-2)', async () => {
    const h = harness();
    await toBracket(h);
    const t = h.screen.tournament()!;
    h.screen.leave();
    const h2 = harness({ build: vi.fn(() => { throw new Error('no battlefield'); }), storage: h.storage });
    await h2.click('.t-next');
    expect(h2.q('.war-notice')!.textContent).toBe('Could not prepare this war. Try another pair.');
    const semi = h2.screen.tournament()!.rounds[1][0];
    const { pairShare, worldMax } = await import('../src/war/strength');
    const pA = pairShare(strength[semi.a!], strength[semi.b!], worldMax(strength));
    expect(semi.winner).toBe(pA >= 0.5 ? 0 : 1);
    expect(semi.reason).toBe('timeout');
    expect(semi.tick).toBe(0);
    expect(JSON.parse(h.storage.getItem(TOURNAMENT_KEY)!).rounds[1][0].winner).toBe(semi.winner);
    expect(t.rounds[1][0].winner).toBeNull();
  });

  test('the draw screen puts its buttons above the bracket (review minor 6)', async () => {
    const h = harness();
    await h.click('.t-size[data-n="16"]');
    await h.click('.t-src[data-src="random"]');
    await h.click('.t-draw');
    const confirm = h.q('.t-confirm')!;
    const bracket = h.q('.bracket-scroll')!;
    expect(confirm.compareDocumentPosition(bracket) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
