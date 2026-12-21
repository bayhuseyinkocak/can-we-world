import type { WarSound } from '../audio/warSound';
import { countryName, t } from '../i18n/i18n';
import { searchCountries } from '../i18n/normalize';
import { CONTINENTS, type Continent, type CountryMeta, type Strength } from '../types';
import { flagUrl, h } from '../ui/dom';
import type { Battlefield } from '../war/cells';
import type { PlayerEvent, WarPlayer } from '../war/player';
import { pairShare, worldMax } from '../war/strength';
import type { WarDeps } from '../war/warScreen';
import { champion, drawBracket, nextMatch, roundKey, setResult, type Size, type Tournament } from './bracket';
import { renderBracket, revealOrder } from './bracketView';
import { drawBracketCanvas, tournamentVideoName } from './bracketCanvas';
import { continentsWithAtLeast, fillRandom, pickContinent, pickRandom, pickStrongest } from './pick';
import { resolveQuickRounds } from './quick';
import { loadTournament, saveTournament } from './store';

export interface TournamentDeps {
  countries: CountryMeta[];
  byCode: Map<string, CountryMeta>;
  strength: Record<string, Strength>;
  build: (a: string, b: string) => Battlefield;
  player: (onEvent: (e: PlayerEvent) => void) => WarPlayer;
  sound: WarSound;
  deliver: WarDeps['deliver'];
  loadFlag: WarDeps['loadFlag'];
  storage?: Storage;
  rng?: () => number;
  yieldUi?: () => Promise<void>;
  /** Milliseconds between two revealed quick matches. */
  revealMs?: number;
  confirm?: (msg: string) => boolean;
  /** The war HUD canvas: shown while a match is on screen. */
  hudCanvas?: HTMLCanvasElement;
}

export type TPhase = 'setup' | 'draw' | 'preparing' | 'bracket' | 'watch' | 'result' | 'recording';
type Source = 'manual' | 'random' | 'continent' | 'strongest';

const MAX_CACHED = 3;
const defaultYield = () => new Promise<void>((r) => setTimeout(r, 0));
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function mountTournamentScreen(deps: TournamentDeps) {
  const storage = deps.storage ?? localStorage;
  const rng = deps.rng ?? Math.random;
  const yieldUi = deps.yieldUi ?? defaultYield;
  const revealMs = deps.revealMs ?? 600;
  const max = worldMax(deps.strength);
  const validCodes = new Set(deps.countries.map((c) => c.code));
  const name = (code: string) => countryName(deps.byCode.get(code)!);
  const pA = (a: string, b: string) => pairShare(deps.strength[a], deps.strength[b], max);

  let el: HTMLElement | null = null;
  let tour: Tournament | null = loadTournament(validCodes, storage);
  let phase: TPhase = tour ? 'bracket' : 'setup';
  let size: Size = 16;
  let source: Source | null = null;
  let continent: Continent = 'Europe';
  let chosen: string[] = [];
  let query = '';
  let progress: [number, number] = [0, 0];
  let hidden = new Set<string>();
  let notice = '';
  /** Bumped when the screen is left or a new step starts: an async step that resumes with an old value gives up. */
  let run = 0;
  const fields = new Map<string, Battlefield>();
  /** The match on screen; `replay` matches never change the tournament. */
  let watching: { r: number; m: number; replay: boolean } | null = null;
  /** A decided match the user tapped, offering "Watch". */
  let sheet: { r: number; m: number } | null = null;
  let player: WarPlayer | null = null;
  const getPlayer = () => (player ??= deps.player(onPlayer));

  const OUTRO_S = 5;
  let video: { blob: Blob; name: string } | null = null;

  function onPlayer(e: PlayerEvent) {
    if (e.type === 'recorded' || e.type === 'recordFailed') {
      if (phase !== 'recording') return;
      if (e.type === 'recorded') video = { blob: e.blob, name: tournamentVideoName(champion(tour!)!, new Date(), e.ext) };
      else notice = t('recUnsupported');
      phase = 'bracket';
      render();
      return;
    }
    if (e.type !== 'result' || !watching || phase !== 'watch') return;
    if (!watching.replay) {
      tour = setResult(tour!, watching.r, watching.m, { winner: e.winner, tick: e.tick, reason: e.reason });
      saveTournament(tour, storage);
      void prebuildNext();
    }
    phase = 'result';
    render();
  }

  /** Starts a watched match, or a replay of a decided one. */
  async function startMatch(r: number, m: number, replay: boolean) {
    if (phase !== 'bracket' || !tour) return;
    void deps.sound.unlock();
    const { a, b, seed } = tour.rounds[r][m];
    sheet = null;
    notice = '';
    let bf: Battlefield;
    try {
      bf = battlefield(a!, b!);
    } catch (e) {
      console.error(e);
      notice = t('warError');
      if (!replay) {
        // Same rule as in the quick rounds, so the tournament can go on: the stronger side goes through.
        tour = setResult(tour, r, m, { winner: pA(a!, b!) >= 0.5 ? 0 : 1, tick: 0, reason: 'timeout' });
        saveTournament(tour, storage);
        void prebuildNext();
      }
      render();
      return;
    }
    const my = ++run;
    watching = { r, m, replay };
    phase = 'watch';
    render();
    const res = await getPlayer().play({ a: a!, b: b!, bf, pA: pA(a!, b!), seed });
    if (res !== 'started' && my === run && phase === 'watch') {
      phase = 'bracket';
      watching = null;
      render();
    }
  }

  /** Records the final again at 1×, then 5 s of the finished bracket. */
  async function recordFinal() {
    if (phase !== 'bracket' || !tour || !champion(tour)) return;
    void deps.sound.unlock();
    const r = tour.rounds.length - 1;
    const { a, b, seed } = tour.rounds[r][0];
    notice = '';
    let bf: Battlefield;
    try {
      bf = battlefield(a!, b!);
    } catch (e) {
      console.error(e);
      notice = t('warError');
      render();
      return;
    }
    const my = ++run;
    phase = 'recording';
    video = null;
    render();
    const codes = [...new Set(tour.rounds[0].flatMap((m) => [m.a!, m.b!]))];
    const imgs = await Promise.all(codes.map((c) => deps.loadFlag(c)));
    if (my !== run) return;
    const flags = new Map(codes.map((c, i) => [c, imgs[i]]));
    const snapshot = tour;
    const res = await getPlayer().play(
      { a: a!, b: b!, bf, pA: pA(a!, b!), seed },
      {
        record: true,
        outro: { seconds: OUTRO_S, draw: (ctx, w, hh, p) => drawBracketCanvas(ctx, w, hh, snapshot, flags, name, p) },
        onProgress: (p) => {
          const bar = el?.querySelector('.rec-progress');
          if (bar) bar.textContent = `${t('recRecording')} ● ${Math.round(p * 100)}%`;
        },
      },
    );
    if (res === 'unsupported' && my === run) {
      phase = 'bracket';
      notice = t('recUnsupported');
      render();
    }
  }

  function cancelRecording() {
    run++;
    // stop(), not just cancelRecording(): the final must not keep running on the globe behind the bracket.
    getPlayer().stop();
    phase = 'bracket';
    render();
  }

  /** Runs inside the Share button's tap, so Chrome allows the share sheet. */
  async function shareVideo() {
    if (!video) return;
    const how = await deps.deliver(video.blob, video.name);
    if (how !== 'cancelled') notice = t(how === 'shared' ? 'recShared' : 'recSaved');
    render();
  }

  function backToBracket() {
    // The player keeps running in the background so the champion's anthem can finish; the next match stops it.
    watching = null;
    phase = 'bracket';
    render();
  }

  function newTournament() {
    if (!(deps.confirm ?? ((msg: string) => globalThis.confirm(msg)))(t('tNewConfirm'))) return;
    run++;
    player?.stop();
    tour = null;
    saveTournament(null, storage);
    chosen = [];
    source = null;
    sheet = null;
    video = null;
    notice = '';
    phase = 'setup';
    render();
  }

  function battlefield(a: string, b: string): Battlefield {
    const key = `${a}|${b}`;
    let bf = fields.get(key);
    if (!bf) {
      bf = deps.build(a, b);
      fields.set(key, bf);
      while (fields.size > MAX_CACHED) fields.delete(fields.keys().next().value!);
    }
    return bf;
  }

  /** Builds the next watched pair's battlefield ahead of time (failures surface when the match starts). */
  async function prebuildNext() {
    const my = run;
    const next = tour && nextMatch(tour);
    if (!next) return;
    await yieldUi();
    if (my !== run) return;
    const { a, b } = tour!.rounds[next.r][next.m];
    try {
      battlefield(a!, b!);
    } catch (e) {
      console.error(e);
    }
  }

  // ---------- setup ----------
  function fill(src: Source) {
    source = src;
    if (src === 'random') chosen = pickRandom(deps.countries, size, rng);
    else if (src === 'strongest') chosen = pickStrongest(deps.countries, deps.strength, size);
    else if (src === 'continent') {
      const ok = continentsWithAtLeast(deps.countries, size);
      if (!ok.includes(continent)) continent = ok[0];
      chosen = pickContinent(deps.countries, continent, size, rng) ?? [];
    } else chosen = chosen.slice(0, size);
    render();
  }

  function draw() {
    if (chosen.length !== size) return;
    tour = drawBracket(chosen, rng);
    phase = 'draw';
    render();
  }

  async function confirmDraw() {
    if (phase !== 'draw' || !tour) return;
    const my = ++run;
    phase = 'preparing';
    progress = [0, 0];
    render();
    const done = await resolveQuickRounds(
      tour,
      { build: battlefield, pA, yieldUi },
      (n, total) => {
        progress = [n, total];
        const bar = el?.querySelector('.t-progress');
        if (bar) bar.textContent = t('tPreparing', { n, total });
      },
      () => my !== run,
    );
    if (!done || my !== run) return;
    tour = done;
    saveTournament(tour, storage);
    await prebuildNext();
    if (my !== run) return;
    phase = 'bracket';
    void reveal(my);
  }

  async function reveal(my: number) {
    const order = revealOrder(tour!);
    hidden = revealMs > 0 ? new Set(order) : new Set();
    render();
    for (const key of order) {
      if (!hidden.size) break;
      await sleep(revealMs);
      if (my !== run) return;
      hidden.delete(key);
      render();
    }
  }

  // ---------- rendering ----------
  function renderSetup(root: HTMLElement) {
    const sizes = h('div', { class: 't-sizes seg' },
      h('span', { class: 'muted' }, t('tSize')),
      ...([8, 16] as const).map((n) => {
        const b = h('button', { class: `t-size${size === n ? ' active' : ''}`, type: 'button', 'data-n': String(n) }, String(n));
        b.addEventListener('click', () => {
          size = n;
          if (source && source !== 'manual') fill(source);
          else fill('manual');
          if (!source || source === 'manual') source = chosen.length ? 'manual' : source;
        });
        return b;
      }));
    const srcs = h('div', { class: 't-sources seg' },
      ...(['manual', 'random', 'continent', 'strongest'] as const).map((s) => {
        const label = s === 'manual' ? t('tSrcManual') : s === 'random' ? t('tSrcRandom') : s === 'continent' ? t('tSrcContinent') : t('tSrcStrongest', { n: size });
        const b = h('button', { class: `t-src${source === s ? ' active' : ''}`, type: 'button', 'data-src': s }, label);
        b.addEventListener('click', () => {
          if (s === 'manual') chosen = [];
          fill(s);
        });
        return b;
      }));
    const extra: (Node | string)[] = [];
    if (source === 'continent') {
      const ok = new Set(continentsWithAtLeast(deps.countries, size));
      const sel = h('select', { class: 't-continent' },
        ...CONTINENTS.map((c) => {
          const o = h('option', { value: c }, t(`continent${c.replace(' ', '')}` as 'continentEurope'));
          o.disabled = !ok.has(c);
          o.selected = c === continent;
          return o;
        }));
      sel.addEventListener('change', () => {
        continent = sel.value as Continent;
        fill('continent');
      });
      extra.push(sel);
    }
    if (source === 'manual') {
      const input = h('input', { class: 't-search list-search', type: 'search', placeholder: t('searchPlaceholder'), autocomplete: 'off' });
      input.value = query;
      const results = h('div', { class: 'war-results' });
      const drawResults = () => {
        const found = query.trim() ? searchCountries(query, deps.countries).filter((c) => !chosen.includes(c.code)).slice(0, 6) : [];
        results.replaceChildren(...found.map((c) => h('button', { class: 'war-result list-row', type: 'button', 'data-code': c.code }, h('img', { src: flagUrl(c.code), alt: '' }), h('span', { class: 'list-name' }, countryName(c)))));
      };
      input.addEventListener('input', () => {
        query = input.value;
        drawResults();
      });
      results.addEventListener('click', (e) => {
        const b = (e.target as HTMLElement).closest<HTMLElement>('.war-result');
        if (!b?.dataset.code || chosen.length >= size) return;
        chosen = [...chosen, b.dataset.code];
        query = '';
        render();
        el?.querySelector<HTMLInputElement>('.t-search')?.focus();
      });
      drawResults();
      const fillBtn = h('button', { class: 't-fill', type: 'button' }, t('tFillRandom'));
      fillBtn.disabled = chosen.length >= size;
      fillBtn.addEventListener('click', () => {
        chosen = fillRandom(chosen, deps.countries, size, rng);
        render();
      });
      extra.push(input, results, fillBtn);
    }
    const chips = h('div', { class: 't-chips' },
      ...chosen.map((code) => {
        const c = h('button', { class: 't-chip', type: 'button', 'data-code': code }, h('img', { src: flagUrl(code), alt: '' }), name(code));
        c.addEventListener('click', () => {
          if (source !== 'manual') return;
          chosen = chosen.filter((x) => x !== code);
          render();
        });
        return c;
      }));
    const drawBtn = h('button', { class: 't-draw primary', type: 'button' }, t('tDraw'));
    drawBtn.disabled = chosen.length !== size;
    drawBtn.addEventListener('click', draw);
    root.replaceChildren(
      h('h2', {}, t('warModeTournament')),
      sizes,
      srcs,
      ...extra,
      h('p', { class: 'muted t-count' }, t('tChosen', { n: chosen.length, total: size })),
      chips,
      drawBtn,
    );
  }

  function renderDraw(root: HTMLElement) {
    const redraw = h('button', { class: 't-redraw', type: 'button' }, t('tRedraw'));
    redraw.addEventListener('click', draw);
    const ok = h('button', { class: 't-confirm primary', type: 'button' }, t('tConfirm'));
    ok.addEventListener('click', () => void confirmDraw());
    const back = h('button', { class: 't-back-setup', type: 'button' }, '←');
    back.addEventListener('click', () => {
      tour = null;
      phase = 'setup';
      render();
    });
    root.replaceChildren(h('h2', {}, t('warModeTournament')), h('div', { class: 'war-controls t-top-controls' }, back, redraw, ok), renderBracket(tour!, { name }));
  }

  function renderPreparing(root: HTMLElement) {
    root.replaceChildren(h('h2', {}, t('warModeTournament')), h('p', { class: 't-progress muted' }, t('tPreparing', { n: progress[0], total: progress[1] })));
  }

  function renderBracketPhase(root: HTMLElement) {
    const next = nextMatch(tour!);
    const champ = champion(tour!);
    const revealing = hidden.size > 0;
    const controls: HTMLElement[] = [];
    if (next && !revealing) {
      const b = h('button', { class: 't-next primary', type: 'button' }, t('tNext', { round: t(roundKey(tour!, next.r)) }));
      b.addEventListener('click', () => void startMatch(next.r, next.m, false));
      controls.push(b);
    }
    if (champ && video) {
      const share = h('button', { class: 'rec-share primary', type: 'button' }, t('recShareSave'));
      share.addEventListener('click', () => void shareVideo());
      controls.push(share);
    } else if (champ) {
      const rec = h('button', { class: 't-record primary', type: 'button' }, t('warRecord'));
      rec.addEventListener('click', () => void recordFinal());
      controls.push(rec);
    }
    if (!revealing) {
      const nw = h('button', { class: 't-new', type: 'button' }, t('tNew'));
      nw.addEventListener('click', newTournament);
      controls.push(nw);
    }
    const view = renderBracket(tour!, {
      name,
      hidden,
      // No replays while the reveal runs: starting one would stop it half-way.
      onMatch: revealing
        ? undefined
        : (r, m) => {
            sheet = { r, m };
            render();
          },
    });
    if (next && !revealing) view.querySelector(`.bracket-match[data-r="${next.r}"][data-m="${next.m}"]`)?.classList.add('next');
    let sheetEl: HTMLElement | string = '';
    if (sheet) {
      const { r, m } = sheet;
      const match = tour!.rounds[r][m];
      const watch = h('button', { class: 't-watch primary', type: 'button' }, t('tWatch'));
      watch.addEventListener('click', () => void startMatch(r, m, true));
      const close = h('button', { class: 't-sheet-close', type: 'button', 'aria-label': '×' }, '×');
      close.addEventListener('click', () => {
        sheet = null;
        render();
      });
      sheetEl = h('div', { class: 't-watch-sheet' },
        h('span', {}, `${t(roundKey(tour!, r))}: ${name(match.a!)} – ${name(match.b!)}`), watch, close);
    }
    // Buttons above the bracket: a 16-country bracket is taller than the panel.
    root.replaceChildren(
      h('h2', {}, champ ? t('tChampion', { name: name(champ) }) : t('warModeTournament')),
      h('div', { class: 'war-controls t-top-controls' }, ...controls),
      notice ? h('p', { class: 'war-notice' }, notice) : '',
      sheetEl,
      view,
    );
  }

  function muteButton() {
    const muted = deps.sound.muted();
    const b = h('button', { class: 'war-mute', type: 'button', 'aria-label': t(muted ? 'soundOff' : 'soundOn') }, muted ? '🔇' : '🔊');
    b.addEventListener('click', () => {
      deps.sound.toggleMute();
      render();
    });
    return b;
  }

  function renderWatch(root: HTMLElement) {
    const p = getPlayer();
    const label = h('span', { class: 't-round muted' }, t(roundKey(tour!, watching!.r)));
    if (phase === 'watch') {
      const speed = h('button', { class: 'war-speed', type: 'button' }, `${t('warSpeed')} ${p.speed()}×`);
      speed.addEventListener('click', () => {
        p.cycleSpeed();
        render();
      });
      const pause = h('button', { class: 'war-pause', type: 'button' }, p.paused() ? t('warResume') : t('warPause'));
      pause.addEventListener('click', () => {
        p.togglePause();
        render();
      });
      root.replaceChildren(h('div', { class: 'war-controls' }, label, speed, pause, muteButton()));
    } else {
      const back = h('button', { class: 't-back primary', type: 'button' }, t('tBack'));
      back.addEventListener('click', backToBracket);
      root.replaceChildren(h('div', { class: 'war-controls' }, label, back, muteButton()));
    }
  }

  function render() {
    if (!el) return;
    const warPhase = phase === 'watch' ? 'fight' : phase === 'result' || phase === 'recording' ? phase : 'select';
    el.dataset.phase = warPhase;
    el.dataset.tphase = phase;
    document.body.dataset.war = warPhase;
    if (deps.hudCanvas) deps.hudCanvas.hidden = warPhase === 'select' || warPhase === 'recording';
    if (phase === 'setup') renderSetup(el);
    else if (phase === 'draw') renderDraw(el);
    else if (phase === 'preparing') renderPreparing(el);
    else if (phase === 'watch' || phase === 'result') renderWatch(el);
    else if (phase === 'recording') {
      const cancel = h('button', { class: 'rec-cancel', type: 'button' }, t('recCancel'));
      cancel.addEventListener('click', cancelRecording);
      el.replaceChildren(h('div', { class: 'war-controls' }, h('span', { class: 'rec-progress' }, `${t('recRecording')} ● 0%`), cancel));
    }
    else renderBracketPhase(el);
  }

  return {
    mount(target: HTMLElement) {
      el = target;
      render();
    },
    /** Called when the user leaves the War tab or switches to the single war. */
    leave() {
      run++;
      player?.stop();
      if (deps.hudCanvas) deps.hudCanvas.hidden = true;
      if (phase === 'watch' || phase === 'result' || phase === 'recording') phase = 'bracket';
      watching = null;
      sheet = null;
      if (phase === 'preparing') phase = 'draw';
      if (phase === 'draw') {
        tour = null;
        phase = 'setup';
      }
      hidden = new Set();
      delete document.body.dataset.war;
      el = null;
    },
    phase: () => phase,
    tournament: () => tour,
  };
}
