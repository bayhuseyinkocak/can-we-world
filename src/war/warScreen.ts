import { countryName, t } from '../i18n/i18n';
import { searchCountries } from '../i18n/normalize';
import type { CountryMeta, LonLat, Strength } from '../types';
import { flagUrl, h } from '../ui/dom';
import type { Battlefield } from './cells';
import { TICKS_PER_SEC } from './config';
import { drawHud, type HudState } from './hud';
import { createSim, type SimState } from './sim';
import { pairShare, strengthScore, worldMax } from './strength';

export type WarPhase = 'select' | 'loading' | 'fight' | 'result';
const SPEEDS = [1, 2, 4] as const;
const RESULT_ANIM_S = 3;
const WIDE_DEG = 90;
const CAMERA_SWAP_S = 4;

export interface WarOverlayLike { paint(owner: Uint8Array, changed: number[] | null): void; detach(): void }
export interface WarGlobe {
  onFrame(cb: (dt: number) => void): () => void;
  onTap(cb: (ll: LonLat | null) => void): () => void;
  fitBox(box: [[number, number], [number, number]], ms?: number): Promise<void>;
  flyTo(ll: LonLat, distance: number, ms?: number): Promise<void>;
}
export interface WarSetup { bf: Battlefield; pA: number; seed: number; codes: [string, string] }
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
  onRecord: (setup: WarSetup) => void;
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
  let speedIdx = 0;
  let paused = false;
  let sim: ReturnType<typeof createSim> | null = null;
  let seed = 0;
  let overlay: WarOverlayLike | null = null;
  let flags: [HTMLImageElement | null, HTMLImageElement | null] = [null, null];
  let acc = 0;
  let resultT = 0;
  let camT = 0;
  let camSide = 0;
  let offFrame: (() => void) | null = null;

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
    render();
    await yieldUi();
    const [a, b] = slots as [string, string];
    const bf = deps.build(a, b);
    const pA = pairShare(deps.strength[a], deps.strength[b], max);
    const chance = deps.estimate(bf, pA);
    preparing = false;
    if (`${a}|${b}` === pairKey()) prepared = { key: pairKey(), bf, pA, chance };
    render();
    void prepare();
  }

  async function start(reuseSeed = false) {
    if (!prepared || !ready()) return;
    phase = 'loading';
    render();
    if (!reuseSeed) seed = Date.now() >>> 0;
    const [a, b] = slots as [string, string];
    flags = await Promise.all([deps.loadFlag(a), deps.loadFlag(b)]) as [HTMLImageElement | null, HTMLImageElement | null];
    overlay?.detach();
    overlay = deps.createOverlay(prepared.bf, flags);
    sim = createSim(prepared.bf, prepared.pA, seed);
    acc = 0;
    resultT = 0;
    camT = 0;
    paused = false;
    await deps.globe.fitBox(prepared.bf.box);
    phase = 'fight';
    render();
    offFrame?.();
    offFrame = deps.globe.onFrame(frame);
  }

  function frame(dt: number) {
    if (!sim || !prepared) return;
    if (phase === 'fight' && !paused) {
      acc += dt * TICKS_PER_SEC * SPEEDS[speedIdx];
      const changed: number[] = [];
      while (acc >= 1 && sim.state.winner === null) {
        acc -= 1;
        changed.push(...sim.step().changed);
      }
      if (changed.length) overlay?.paint(sim.state.owner, changed);
      if (sim.state.winner !== null) {
        phase = 'result';
        render();
      }
      swingCamera(dt);
    } else if (phase === 'result') {
      resultT += dt;
    }
    drawHudFrame();
  }

  /** On very wide battlefields the camera alternates between the two sides. */
  function swingCamera(dt: number) {
    const [[w], [e]] = prepared!.bf.box;
    const span = w > e ? e - w + 360 : e - w;
    if (span < WIDE_DEG) return;
    camT += dt;
    if (camT < CAMERA_SWAP_S) return;
    camT = 0;
    camSide ^= 1;
    void deps.globe.flyTo(sideCenter(camSide as 0 | 1), 1.8, 1500);
  }

  function sideCenter(side: 0 | 1): LonLat {
    const bf = prepared!.bf;
    const cap = bf.capitalIdx[side];
    if (cap >= 0) return bf.centers[cap];
    const i = bf.initialOwner.indexOf(side);
    return bf.centers[Math.max(0, i)];
  }

  function hudState(s: SimState): HudState {
    const [a, b] = slots as [string, string];
    const names: [string, string] = [countryName(deps.byCode.get(a)!), countryName(deps.byCode.get(b)!)];
    const reasonKey = s.reason === 'capital' ? 'warReasonCapital' : s.reason === 'wipeout' ? 'warReasonWipeout' : 'warReasonTimeout';
    return {
      flags,
      names,
      share: s.share,
      phase: s.winner === null ? 'fight' : 'result',
      winner: s.winner ?? undefined,
      headline: s.winner === null ? undefined : t('warWins', { name: names[s.winner] }),
      detail: s.winner === null ? undefined : `${t(reasonKey)} · ${t('warDuration', { n: Math.floor(s.tick / TICKS_PER_SEC) })}`,
      seconds: s.tick / TICKS_PER_SEC,
      resultT: resultT / RESULT_ANIM_S,
    };
  }

  function drawHudFrame() {
    const c = deps.hudCanvas;
    const ctx = c.getContext?.('2d');
    if (!ctx || !sim) return;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
    const w = c.clientWidth, hh = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(hh * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, hh);
    drawHud(ctx, w, hh, hudState(sim.state));
  }

  function stop() {
    offFrame?.();
    offFrame = null;
    overlay?.detach();
    overlay = null;
    sim = null;
    deps.hudCanvas.getContext?.('2d')?.clearRect(0, 0, deps.hudCanvas.width, deps.hudCanvas.height);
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
    startBtn.addEventListener('click', () => void start());
    root.replaceChildren(
      h('h2', {}, t('tabWar')),
      h('div', { class: 'war-slots' }, slotCard(0), h('span', { class: 'war-vs' }, 'vs'), slotCard(1)),
      input,
      results,
      same ? h('p', { class: 'war-warn' }, t('warSameCountry')) : '',
      startBtn,
    );
  }

  function renderFight(root: HTMLElement) {
    const speed = h('button', { class: 'war-speed', type: 'button' }, `${t('warSpeed')} ${SPEEDS[speedIdx]}×`);
    speed.addEventListener('click', () => {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
      render();
    });
    const pause = h('button', { class: 'war-pause', type: 'button' }, paused ? t('warResume') : t('warPause'));
    pause.addEventListener('click', () => {
      paused = !paused;
      render();
    });
    root.replaceChildren(h('div', { class: 'war-controls' }, speed, pause));
  }

  function renderResult(root: HTMLElement) {
    const rec = h('button', { class: 'war-record primary', type: 'button' }, t('warRecord'));
    rec.addEventListener('click', () => prepared && deps.onRecord({ bf: prepared.bf, pA: prepared.pA, seed, codes: slots as [string, string] }));
    const replay = h('button', { class: 'war-replay', type: 'button' }, t('warReplay'));
    replay.addEventListener('click', () => void start(true));
    const again = h('button', { class: 'war-new', type: 'button' }, t('warNew'));
    again.addEventListener('click', () => {
      stop();
      phase = 'select';
      render();
    });
    root.replaceChildren(h('div', { class: 'war-controls' }, rec, replay, again));
  }

  function render() {
    if (!el) return;
    el.dataset.phase = phase;
    document.body.dataset.war = phase;
    deps.hudCanvas.hidden = phase === 'select' || phase === 'loading';
    if (phase === 'select') renderSelect(el);
    else if (phase === 'loading') el.replaceChildren(h('p', { class: 'muted' }, t('warLoading')));
    else if (phase === 'fight') renderFight(el);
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
    tick: () => sim?.state.tick ?? 0,
  };
}
