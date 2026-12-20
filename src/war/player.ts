import { countryName, t } from '../i18n/i18n';
import type { CountryMeta, LonLat } from '../types';
import type { WarSound } from '../audio/warSound';
import { VIDEO_H, VIDEO_W, type Recorder } from '../record/recorder';
import type { Battlefield } from './cells';
import { TICKS_PER_SEC } from './config';
import { drawHud, type HudState } from './hud';
import { createSim, runToEnd, type EndReason, type SimState } from './sim';
import type { WarDeps, WarGlobe } from './warScreen';

const SPEEDS = [1, 2, 4] as const;
export const RESULT_ANIM_S = 3;
const WIDE_DEG = 90;
const CAMERA_SWAP_S = 4;
/** A recording never runs longer than this after the winner (anthem clips are ≤ 12.5 s). */
const MAX_TAIL_S = 13;

export interface PlayerDeps {
  byCode: Map<string, CountryMeta>;
  globe: WarGlobe;
  hudCanvas: HTMLCanvasElement;
  createOverlay: WarDeps['createOverlay'];
  loadFlag: WarDeps['loadFlag'];
  /** Starts a recorder for the globe canvas; null when the browser cannot record video. */
  startRecording: () => Recorder | null;
  sound: WarSound;
}

export interface PlayMatch { a: string; b: string; bf: Battlefield; pA: number; seed: number }

/** Extra seconds at the end of a recording, drawn over the globe instead of the HUD. `t` runs 0..1. */
export interface Outro { seconds: number; draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void }

export type PlayerEvent =
  | { type: 'fight' }
  | { type: 'result'; winner: 0 | 1; tick: number; reason: EndReason }
  | { type: 'recorded'; blob: Blob; ext: 'mp4' | 'webm' }
  | { type: 'recordFailed' };

export type WarPlayer = ReturnType<typeof createWarPlayer>;

/** Plays one war on the globe: overlay, frame loop, sound, HUD, camera and (optionally) the video recording. */
export function createWarPlayer(deps: PlayerDeps, onEvent: (e: PlayerEvent) => void) {
  let match: PlayMatch | null = null;
  let sim: ReturnType<typeof createSim> | null = null;
  let overlay: ReturnType<WarDeps['createOverlay']> | null = null;
  let flags: [HTMLImageElement | null, HTMLImageElement | null] = [null, null];
  let speedIdx = 0;
  let paused = false;
  let acc = 0;
  let resultT = 0;
  let camT = 0;
  let camSide = 0;
  let offFrame: (() => void) | null = null;
  let offAfter: (() => void) | null = null;
  let rec: Recorder | null = null;
  let outro: Outro | null = null;
  let outroT = 0;
  let recTotalS = 1;
  let finishing = false;
  let onProgress: ((p: number) => void) | null = null;
  /** Bumped by play()/stop(): an async step that resumes with an old value gives up. */
  let run = 0;
  let announced = false;
  /** Seconds the result stays after the winner: the result animation, or the anthem when it is longer. */
  let tailS = RESULT_ANIM_S;

  async function play(m: PlayMatch, opts: { record?: boolean; outro?: Outro | null; onProgress?: (p: number) => void } = {}): Promise<'started' | 'unsupported' | 'superseded'> {
    let r: Recorder | null = null;
    if (opts.record) {
      r = deps.startRecording();
      if (!r) return 'unsupported';
    }
    stop();
    const my = run;
    match = m;
    if (r) {
      rec = r;
      outro = opts.outro ?? null;
      outroT = 0;
      finishing = false;
      onProgress = opts.onProgress ?? null;
      deps.globe.setFixedSize({ w: VIDEO_W, h: VIDEO_H });
      r.canvas.className = 'rec-preview';
      // Below the app UI (same stacking context as the globe), so the progress and cancel controls stay on top.
      const host = deps.hudCanvas.parentElement ?? document.body;
      host.insertBefore(r.canvas, deps.hudCanvas);
    }
    flags = (await Promise.all([deps.loadFlag(m.a), deps.loadFlag(m.b)])) as [HTMLImageElement | null, HTMLImageElement | null];
    if (my !== run) return 'superseded';
    overlay = deps.createOverlay(m.bf, flags);
    sim = createSim(m.bf, m.pA, m.seed);
    announced = false;
    tailS = RESULT_ANIM_S;
    // runToEnd blocks the main thread for a moment: start the music after it.
    if (rec) recTotalS = runToEnd(m.bf, m.pA, m.seed).tick / TICKS_PER_SEC + RESULT_ANIM_S;
    deps.sound.begin(m.bf);
    acc = 0;
    resultT = 0;
    camT = 0;
    paused = false;
    await deps.globe.fitBox(m.bf.box);
    if (my !== run) return 'superseded';
    offFrame = deps.globe.onFrame(frame);
    offAfter = deps.globe.onAfterRender(afterRender);
    onEvent({ type: 'fight' });
    return 'started';
  }

  function afterRender() {
    if (!rec || !sim) return;
    if (outro && sim.state.winner !== null && resultT >= tailS) {
      const o = outro;
      const p = Math.min(1, outroT / o.seconds);
      rec.frame(null, (ctx, w, h) => o.draw(ctx, w, h, p));
    } else rec.frame(hudState(sim.state));
  }

  function frame(dt: number) {
    if (!sim || !match) return;
    if (sim.state.winner === null) {
      if (paused && !rec) return drawHudFrame();
      acc += dt * TICKS_PER_SEC * (rec ? 1 : SPEEDS[speedIdx]);
      const changed: number[] = [];
      while (acc >= 1 && sim.state.winner === null) {
        acc -= 1;
        changed.push(...sim.step().changed);
      }
      if (changed.length) overlay?.paint(sim.state.owner, changed);
      deps.sound.frame(sim.state, changed.length, performance.now() / 1000);
      if (sim.state.winner !== null && !announced) announceWinner(sim.state);
      swingCamera(dt);
    } else if (rec && resultT >= tailS) outroT += dt;
    else resultT += dt;
    if (rec) {
      onProgress?.(recordProgress());
      const outroS = outro?.seconds ?? 0;
      if (sim.state.winner !== null && resultT >= tailS && outroT >= outroS && !finishing) void finishRecording();
    } else drawHudFrame();
  }

  function announceWinner(s: SimState) {
    announced = true;
    const my = run;
    const warS = s.tick / TICKS_PER_SEC;
    const side = s.winner!;
    onEvent({ type: 'result', winner: side, tick: s.tick, reason: s.reason! });
    void deps.sound.winner(side === 0 ? match!.a : match!.b).then((sec) => {
      if (my !== run) return;
      tailS = Math.min(MAX_TAIL_S, Math.max(RESULT_ANIM_S, sec + 0.5));
      if (rec) recTotalS = warS + tailS;
    });
  }

  function endRecording() {
    deps.globe.setFixedSize(null);
    rec?.canvas.remove();
    rec = null;
    outro = null;
    onProgress = null;
    resultT = RESULT_ANIM_S;
  }

  async function finishRecording() {
    finishing = true;
    const r = rec!;
    endRecording();
    try {
      onEvent({ type: 'recorded', blob: await r.stop(), ext: r.ext });
    } catch (e) {
      console.error(e);
      onEvent({ type: 'recordFailed' });
    }
  }

  function cancelRecording() {
    deps.sound.end();
    rec?.cancel();
    endRecording();
  }

  function recordProgress(): number {
    if (!sim) return 0;
    const outroS = outro?.seconds ?? 0;
    return Math.min(1, (sim.state.tick / TICKS_PER_SEC + resultT + outroT) / (recTotalS + outroS));
  }

  /** On very wide battlefields the camera alternates between the two sides. */
  function swingCamera(dt: number) {
    const [[w], [e]] = match!.bf.box;
    const span = w > e ? e - w + 360 : e - w;
    if (span < WIDE_DEG) return;
    camT += dt;
    if (camT < CAMERA_SWAP_S) return;
    camT = 0;
    camSide ^= 1;
    void deps.globe.flyTo(sideCenter(camSide as 0 | 1), 1.8, 1500);
  }

  function sideCenter(side: 0 | 1): LonLat {
    const bf = match!.bf;
    const cap = bf.capitalIdx[side];
    if (cap >= 0) return bf.centers[cap];
    const i = bf.initialOwner.indexOf(side);
    return bf.centers[Math.max(0, i)];
  }

  function hudState(s: SimState): HudState {
    const names: [string, string] = [countryName(deps.byCode.get(match!.a)!), countryName(deps.byCode.get(match!.b)!)];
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
    run++;
    deps.sound.end();
    if (rec) {
      rec.cancel();
      endRecording();
    }
    offFrame?.();
    offFrame = null;
    offAfter?.();
    offAfter = null;
    overlay?.detach();
    overlay = null;
    sim = null;
    deps.hudCanvas.getContext?.('2d')?.clearRect(0, 0, deps.hudCanvas.width, deps.hudCanvas.height);
  }

  return {
    play,
    stop,
    cancelRecording,
    state: () => sim?.state ?? null,
    speed: () => SPEEDS[speedIdx],
    cycleSpeed() {
      speedIdx = (speedIdx + 1) % SPEEDS.length;
    },
    paused: () => paused,
    togglePause() {
      paused = !paused;
    },
    recording: () => rec !== null,
    recordProgress,
  };
}
