import { t } from '../i18n/i18n';
import { searchCountries } from '../i18n/normalize';
import type { CountryMeta, LonLat, Strength } from '../types';
import { flagUrl, h } from '../ui/dom';
import { countryName } from '../i18n/i18n';
import type { Battlefield } from './cells';
import { videoFileName, type Recorder } from '../record/recorder';
import { pairShare, strengthScore, worldMax } from './strength';
import type { WarSound } from '../audio/warSound';
import { createWarPlayer, type PlayerEvent } from './player';

export type WarPhase = 'select' | 'loading' | 'fight' | 'result' | 'recording';

export interface WarOverlayLike { paint(owner: Uint8Array, changed: number[] | null): void; detach(): void }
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
  estimate: (bf: Battlefield, pA: number) => number;
  createOverlay: (bf: Battlefield, flags: [HTMLImageElement | null, HTMLImageElement | null]) => WarOverlayLike;
  loadFlag: (code: string) => Promise<HTMLImageElement | null>;
  /** Starts a recorder for the globe canvas; null when the browser cannot record video. */
  startRecording: () => Recorder | null;
  deliver: (blob: Blob, filename: string) => Promise<'shared' | 'downloaded' | 'cancelled'>;
  sound: WarSound;
}

const yieldUi = () => new Promise<void>((r) => setTimeout(r, 0));

export function mountWarScreen(deps: WarDeps) {
  const max = worldMax(deps.strength);
  let el: HTMLElement | null = null;
  let phase: WarPhase = 'select';
  let slots: [string | null, string | null] = [null, null];
  let active: 0 | 1 = 0;
  let query = '';
  let prepared: { key: string; bf: Battlefield; pA: number; chance: number } | null = null;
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

  const pairKey = () => `${slots[0]}|${slots[1]}`;
  const ready = () => slots[0] !== null && slots[1] !== null && slots[0] !== slots[1];

  function choose(code: string) {
    slots[active] = code;
    if (slots[0] === null) active = 0;
    else if (slots[1] === null) active = 1;
    query = '';
    render();
    void prepare();
  }

  async function prepare() {
    if (!ready() || prepared?.key === pairKey() || preparing) return;
    preparing = true;
    notice = '';
    render();
    await yieldUi();
    const [a, b] = slots as [string, string];
    try {
      const bf = deps.build(a, b);
      const pA = pairShare(deps.strength[a], deps.strength[b], max);
      const chance = deps.estimate(bf, pA);
      if (`${a}|${b}` === pairKey()) prepared = { key: pairKey(), bf, pA, chance };
    } catch (e) {
      console.error(e);
      if (`${a}|${b}` === pairKey()) notice = t('warError');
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
        const [a, b] = slots as [string, string];
        video = { blob: e.blob, name: videoFileName(a, b, new Date(), e.ext) };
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
    const [a, b] = slots as [string, string];
    const res = await player.play({ a, b, bf: prepared.bf, pA: prepared.pA, seed }, { record, onProgress: updateProgress });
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
    const code = slots[i];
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
    const same = slots[0] !== null && slots[0] === slots[1];
    const startBtn = h('button', { class: 'war-start primary', type: 'button' }, preparing ? t('warLoading') : t('warStart'));
    startBtn.disabled = !ready() || preparing || prepared?.key !== pairKey();
    startBtn.addEventListener('click', () => {
      void deps.sound.unlock();
      void start();
    });
    root.replaceChildren(
      h('h2', {}, t('tabWar')),
      h('div', { class: 'war-slots' }, slotCard(0), h('span', { class: 'war-vs' }, 'vs'), slotCard(1)),
      input,
      results,
      same ? h('p', { class: 'war-warn' }, t('warSameCountry')) : '',
      notice ? h('p', { class: 'war-notice' }, notice) : '',
      startBtn,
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
