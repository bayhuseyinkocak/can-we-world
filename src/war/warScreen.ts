import { t } from '../i18n/i18n';
import { searchCountries } from '../i18n/normalize';
import type { CountryMeta, LonLat, Strength } from '../types';
import { flagUrl, h } from '../ui/dom';
import { countryName } from '../i18n/i18n';
import type { Battlefield } from './cells';
import { videoFileName, type Recorder } from '../record/recorder';
import { allianceShare, pairShare, strengthScore, worldMax } from './strength';
import type { WarSound } from '../audio/warSound';
import { createWarPlayer, type PlayerEvent } from './player';

export type WarPhase = 'select' | 'loading' | 'fight' | 'result' | 'recording';

export interface WarOverlayLike { paint(member: Uint8Array, changed: number[] | null): void; detach(): void }
export interface WarGlobe {
  onFrame(cb: (dt: number) => void): () => void;
  onAfterRender(cb: () => void): () => void;
  setFixedSize(size: { w: number; h: number } | null): void;
  onTap(cb: (ll: LonLat | null) => void): () => void;
  fitBox(box: [[number, number], [number, number]], ms?: number): Promise<void>;
  flyTo(ll: LonLat, distance: number, ms?: number): Promise<void>;
}
export interface WarDeps {
  countries: CountryMeta[];
  byCode: Map<string, CountryMeta>;
  strength: Record<string, Strength>;
  globe: WarGlobe;
  hudCanvas: HTMLCanvasElement;
  pickCountry: (ll: LonLat) => string | null;
  build: (a: string, b: string) => Battlefield;
  /** Alliance wars (maxPerSide 3): the battlefield for each side's members. */
  buildAlliance?: (sides: [string[], string[]]) => Battlefield;
  estimate: (bf: Battlefield, pA: number, scores?: number[], runs?: number, firstSeed?: number) => number;
  createOverlay: (bf: Battlefield, flags: (HTMLImageElement | null)[]) => WarOverlayLike;
  loadFlag: (code: string) => Promise<HTMLImageElement | null>;
  /** Starts a recorder for the globe canvas; null when the browser cannot record video. */
  startRecording: () => Recorder | null;
  deliver: (blob: Blob, filename: string) => Promise<'shared' | 'downloaded' | 'cancelled'>;
  sound: WarSound;
}

const yieldUi = () => new Promise<void>((r) => setTimeout(r, 0));
/**
 * Win-chance runs for an alliance war: its battlefields are up to 6000 cells, so 200 runs take seconds on a tablet.
 * They run in chunks, one per UI turn, and a chunk for picks that have since changed is never run.
 */
const ALLIANCE_RUNS = 100;
const ALLIANCE_CHUNK = 10;

/** Single war (maxPerSide 1) or alliance war (1–3 per side, at least 3 in all). */
export function mountWarScreen(deps: WarDeps, opts: { maxPerSide: 1 | 3 } = { maxPerSide: 1 }) {
  const max = worldMax(deps.strength);
  const alliance = opts.maxPerSide > 1;
  let el: HTMLElement | null = null;
  let phase: WarPhase = 'select';
  const sides: [string[], string[]] = [[], []];
  let active: 0 | 1 = 0;
  let query = '';
  let prepared: { key: string; bf: Battlefield; pA: number; chance: number; scores?: number[] } | null = null;
  let preparing = false;
  let seed = 0;
  let notice = '';
  let video: { blob: Blob; name: string } | null = null;
  const player = createWarPlayer(deps, onPlayer);

  deps.globe.onTap((ll) => {
    if (!el?.isConnected || phase !== 'select' || !ll) return;
    const code = deps.pickCountry(ll);
    if (code) choose(code);
  });

  const pairKey = () => `${sides[0].join(',')}|${sides[1].join(',')}`;
  const total = () => sides[0].length + sides[1].length;
  const ready = () =>
    alliance
      ? sides[0].length > 0 && sides[1].length > 0 && total() >= 3
      : sides[0].length === 1 && sides[1].length === 1 && sides[0][0] !== sides[1][0];

  function choose(code: string) {
    if (!alliance) {
      sides[active] = [code];
      if (!sides[0].length) active = 0;
      else if (!sides[1].length) active = 1;
    } else {
      notice = '';
      const other = (1 - active) as 0 | 1;
      if (sides[0].includes(code) || sides[1].includes(code)) notice = t('warSameCountry');
      else if (sides[active].length < opts.maxPerSide) sides[active].push(code);
      else if (sides[other].length < opts.maxPerSide) sides[other].push(code);
    }
    query = '';
    render();
    void prepare();
  }

  function remove(code: string) {
    for (const sd of sides) {
      const i = sd.indexOf(code);
      if (i >= 0) sd.splice(i, 1);
    }
    notice = '';
    render();
    void prepare();
  }

  async function prepare() {
    if (!ready() || prepared?.key === pairKey() || preparing) return;
    preparing = true;
    notice = '';
    render();
    await yieldUi();
    const key = pairKey();
    const picked: [string[], string[]] = [[...sides[0]], [...sides[1]]];
    try {
      if (alliance) {
        const bf = deps.buildAlliance!(picked);
        const scores = [...picked[0], ...picked[1]].map((c) => strengthScore(deps.strength[c], max));
        const pA = allianceShare(scores.slice(0, picked[0].length), scores.slice(picked[0].length));
        let wins = 0;
        for (let first = 1; first <= ALLIANCE_RUNS && key === pairKey(); first += ALLIANCE_CHUNK) {
          wins += deps.estimate(bf, pA, scores, ALLIANCE_CHUNK, first) * ALLIANCE_CHUNK;
          await yieldUi();
        }
        if (key === pairKey()) prepared = { key, bf, pA, chance: wins / ALLIANCE_RUNS, scores };
      } else {
        const [[a], [b]] = picked;
        const bf = deps.build(a, b);
        const pA = pairShare(deps.strength[a], deps.strength[b], max);
        const chance = deps.estimate(bf, pA);
        if (key === pairKey()) prepared = { key, bf, pA, chance };
      }
    } catch (e) {
      console.error(e);
      if (key === pairKey()) notice = t('warError');
    } finally {
      preparing = false;
    }
    render();
    if (!notice) void prepare();
  }

  function onPlayer(e: PlayerEvent) {
    if (e.type === 'fight') {
      if (phase === 'loading') phase = 'fight';
    } else if (e.type === 'result') {
      if (phase === 'fight') phase = 'result';
    } else {
      // A video that finishes after the user left or cancelled belongs to nobody.
      if (phase !== 'recording') return;
      phase = 'result';
      if (e.type === 'recorded') {
        video = { blob: e.blob, name: alliance ? videoFileName(sides[0], sides[1], new Date(), e.ext) : videoFileName(sides[0][0], sides[1][0], new Date(), e.ext) };
      } else notice = t('recUnsupported');
    }
    render();
  }

  async function start(reuseSeed = false, record = false) {
    if (!prepared || !ready()) return;
    const before = phase;
    video = null;
    notice = '';
    phase = record ? 'recording' : 'loading';
    render();
    if (!reuseSeed) seed = Date.now() >>> 0;
    const p = prepared;
    const res = await player.play(
      { a: sides[0][0], b: sides[1][0], bf: p.bf, pA: p.pA, seed, ...(alliance ? { sides: [[...sides[0]], [...sides[1]]] as [string[], string[]], scores: p.scores } : {}) },
      { record, onProgress: updateProgress },
    );
    if (res === 'unsupported') {
      phase = before;
      notice = t('recUnsupported');
      render();
    }
  }

  function updateProgress(p: number) {
    const bar = el?.querySelector<HTMLElement>('.rec-progress');
    if (bar) bar.textContent = `${t('recRecording')} ● ${Math.round(p * 100)}%`;
  }

  /** Runs inside the Share button's tap, so Chrome allows the share sheet. */
  async function shareVideo() {
    if (!video) return;
    const how = await deps.deliver(video.blob, video.name);
    if (how !== 'cancelled') notice = t(how === 'shared' ? 'recShared' : 'recSaved');
    render();
  }

  function cancelRecording() {
    player.cancelRecording();
    phase = 'result';
    render();
  }

  function stop() {
    player.stop();
    deps.hudCanvas.hidden = true;
  }

  // ---------- panel rendering ----------
  function slotCard(i: 0 | 1) {
    const code = sides[i][0] ?? null;
    const c = code ? deps.byCode.get(code)! : null;
    const info: (Node | string)[] = [];
    if (c && prepared && prepared.key === pairKey()) {
      const score = Math.round(strengthScore(deps.strength[c.code], max) * 100);
      const chance = Math.round((i === 0 ? prepared.chance : 1 - prepared.chance) * 100);
      info.push(h('span', { class: 'war-strength' }, t('warStrength', { n: score })), h('span', { class: 'war-chance' }, t('warChance', { n: chance })));
    }
    const card = h('button', { class: `war-slot${active === i ? ' active' : ''}`, type: 'button', 'data-code': code ?? undefined },
      h('span', { class: 'war-slot-label' }, t(i === 0 ? 'warSelectA' : 'warSelectB')),
      c ? h('img', { src: flagUrl(c.code), alt: '' }) : h('span', { class: 'war-slot-empty' }, '?'),
      h('strong', {}, c ? countryName(c) : t('warPick')),
      ...info,
    );
    card.addEventListener('click', () => {
      active = i;
      render();
      el?.querySelector<HTMLInputElement>('.war-search')?.focus();
    });
    return card;
  }

  function renderSelect(root: HTMLElement) {
    const input = h('input', { class: 'war-search list-search', type: 'search', placeholder: t('searchPlaceholder'), autocomplete: 'off' });
    input.value = query;
    const results = h('div', { class: 'war-results' });
    const drawResults = () => {
      const found = query.trim() ? searchCountries(query, deps.countries).slice(0, 8) : [];
      results.replaceChildren(
        ...found.map((c) => h('button', { class: 'war-result list-row', type: 'button', 'data-code': c.code }, h('img', { src: flagUrl(c.code), alt: '' }), h('span', { class: 'list-name' }, countryName(c)))),
      );
    };
    input.addEventListener('input', () => {
      query = input.value;
      drawResults();
    });
    results.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('.war-result');
      if (b?.dataset.code) choose(b.dataset.code);
    });
    drawResults();
    const same = !alliance && sides[0].length === 1 && sides[0][0] === sides[1][0];
    const startBtn = h('button', { class: 'war-start primary', type: 'button' }, preparing ? t('warLoading') : t('warStart'));
    startBtn.disabled = !ready() || preparing || prepared?.key !== pairKey();
    startBtn.addEventListener('click', () => {
      void deps.sound.unlock();
      void start();
    });
    root.replaceChildren(
      h('h2', {}, t('tabWar')),
      alliance
        ? h('div', { class: 'war-slots ally-sides' }, allySide(0), h('span', { class: 'war-vs' }, 'vs'), allySide(1))
        : h('div', { class: 'war-slots' }, slotCard(0), h('span', { class: 'war-vs' }, 'vs'), slotCard(1)),
      input,
      results,
      same ? h('p', { class: 'war-warn' }, t('warSameCountry')) : '',
      notice ? h('p', { class: 'war-notice' }, notice) : '',
      startBtn,
      alliance && !ready() ? h('p', { class: 'war-hint muted' }, t('allyNeedThree')) : '',
    );
  }

  /** Alliance side card: its members as removable chips, then the side's strength and win chance. */
  function allySide(i: 0 | 1) {
    const info: (Node | string)[] = [];
    if (prepared && prepared.key === pairKey() && sides[i].length) {
      const score = Math.round(sides[i].reduce((sum, c) => sum + strengthScore(deps.strength[c], max), 0) * 100);
      const chance = Math.round((i === 0 ? prepared.chance : 1 - prepared.chance) * 100);
      info.push(h('span', { class: 'war-strength' }, t('warStrength', { n: score })), h('span', { class: 'war-chance' }, t('warChance', { n: chance })));
    }
    const chips = sides[i].map((code) => {
      const c = deps.byCode.get(code)!;
      const x = h('button', { class: 'ally-remove', type: 'button', 'aria-label': '×' }, '×');
      x.addEventListener('click', (e) => {
        e.stopPropagation();
        remove(code);
      });
      return h('span', { class: 'ally-chip', 'data-code': code }, h('img', { src: flagUrl(code), alt: '' }), h('span', { class: 'ally-name' }, countryName(c)), x);
    });
    const card = h('div', { class: `war-slot ally-side${active === i ? ' active' : ''}`, 'data-side': String(i), role: 'button', tabindex: '0' },
      h('span', { class: 'war-slot-label' }, t(i === 0 ? 'warSelectA' : 'warSelectB')),
      ...chips,
      sides[i].length < opts.maxPerSide ? h('span', { class: 'ally-add muted' }, `+ ${t('allyAdd')}`) : '',
      ...info,
    );
    card.addEventListener('click', () => {
      active = i;
      render();
      el?.querySelector<HTMLInputElement>('.war-search')?.focus();
    });
    return card;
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

  function renderFight(root: HTMLElement) {
    const speed = h('button', { class: 'war-speed', type: 'button' }, `${t('warSpeed')} ${player.speed()}×`);
    speed.addEventListener('click', () => {
      player.cycleSpeed();
      render();
    });
    const pause = h('button', { class: 'war-pause', type: 'button' }, player.paused() ? t('warResume') : t('warPause'));
    pause.addEventListener('click', () => {
      player.togglePause();
      render();
    });
    root.replaceChildren(h('div', { class: 'war-controls' }, speed, pause, muteButton()));
  }

  function renderResult(root: HTMLElement) {
    const recBtn = h('button', { class: 'war-record primary', type: 'button' }, t('warRecord'));
    recBtn.addEventListener('click', () => {
      void deps.sound.unlock();
      void start(true, true);
    });
    const replay = h('button', { class: 'war-replay', type: 'button' }, t('warReplay'));
    replay.addEventListener('click', () => {
      void deps.sound.unlock();
      void start(true);
    });
    const again = h('button', { class: 'war-new', type: 'button' }, t('warNew'));
    again.addEventListener('click', () => {
      stop();
      phase = 'select';
      render();
    });
    const share = video ? h('button', { class: 'rec-share primary', type: 'button' }, t('recShareSave')) : '';
    if (share) share.addEventListener('click', () => void shareVideo());
    root.replaceChildren(h('div', { class: 'war-controls' }, share || recBtn, replay, again, muteButton()), notice ? h('p', { class: 'war-notice' }, notice) : '');
  }

  function renderRecording(root: HTMLElement) {
    const cancel = h('button', { class: 'rec-cancel', type: 'button' }, t('recCancel'));
    cancel.addEventListener('click', cancelRecording);
    root.replaceChildren(h('div', { class: 'war-controls' }, h('span', { class: 'rec-progress' }, `${t('recRecording')} ● 0%`), cancel));
  }

  function render() {
    if (!el) return;
    el.dataset.phase = phase;
    document.body.dataset.war = phase;
    deps.hudCanvas.hidden = phase === 'select' || phase === 'loading' || phase === 'recording';
    if (phase === 'select') renderSelect(el);
    else if (phase === 'loading') el.replaceChildren(h('p', { class: 'muted' }, t('warLoading')));
    else if (phase === 'fight') renderFight(el);
    else if (phase === 'recording') renderRecording(el);
    else renderResult(el);
  }

  return {
    mount(target: HTMLElement) {
      el = target;
      render();
    },
    /** Called when the user leaves the War tab. */
    leave() {
      stop();
      if (phase !== 'select') phase = 'select';
      delete document.body.dataset.war;
      el = null;
    },
    phase: () => phase,
    tick: () => player.state()?.tick ?? 0,
  };
}
