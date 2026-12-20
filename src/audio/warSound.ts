import type { Battlefield } from '../war/cells';
import type { SimState } from '../war/sim';
import { playWinnerSound, type AnthemCatalog } from './anthem';
import { createDirector } from './director';
import type { AudioEngine } from './engine';
import { startMusic } from './music';
import { saveSoundSettings } from './settings';
import { playCue } from './sfx';

/** What the war screen needs from the sound system (kept small so the screen stays testable without Web Audio). */
export interface WarSound {
  /** Must be called inside a user tap. */
  unlock(): Promise<void>;
  /** A war (or its replay) starts: reset cues and start the music. */
  begin(bf: Battlefield): void;
  frame(state: SimState, changed: number, nowS: number): void;
  /** Stops the music and plays the winner's anthem or the fanfare; resolves with its length in seconds. */
  winner(code: string): Promise<number>;
  /** Stop everything (tab left, new war, cancel). */
  end(): void;
  muted(): boolean;
  toggleMute(): void;
  recordStream(): MediaStream | null;
}

const CATALOG_WAIT_MS = 1000;

export function createWarSound(
  engine: AudioEngine,
  loadCatalog: () => Promise<AnthemCatalog | null>,
  fetchAudio: (url: string) => Promise<ArrayBuffer>,
): WarSound {
  let director: ReturnType<typeof createDirector> | null = null;
  let music: { stop(fadeS?: number): void } | null = null;
  let anthem: { stop(): void } | null = null;
  let catalog: Promise<AnthemCatalog | null> | null = null;
  /** Bumped by begin()/end(): a winner() that resumes with an older value stays silent. */
  let gen = 0;
  const getCatalog = () => (catalog ??= loadCatalog().catch(() => ((catalog = null), null)));

  const end = () => {
    gen++;
    music?.stop(0.3);
    music = null;
    anthem?.stop();
    anthem = null;
    director = null;
  };

  return {
    unlock: () => engine.unlock(),
    begin(bf) {
      end();
      director = createDirector(bf);
      void getCatalog();
      const { ctx, out } = engine;
      if (ctx && out) music = startMusic(ctx, out);
    },
    frame(state, changed, nowS) {
      const { ctx, out } = engine;
      if (!director || !ctx || !out) return;
      for (const cue of director.frame(state, changed, nowS)) if (cue.kind !== 'victory') playCue(ctx, out, cue);
    },
    async winner(code) {
      const my = gen;
      music?.stop(0.4);
      music = null;
      const { ctx, out } = engine;
      if (!ctx || !out) return 0;
      const cat = await Promise.race([getCatalog(), new Promise<null>((r) => setTimeout(() => r(null), CATALOG_WAIT_MS))]);
      if (my !== gen || !director) return 0;
      const w = playWinnerSound({ ctx, out, catalog: cat, fetchAudio }, code);
      anthem = w;
      return w.done;
    },
    end,
    muted: () => !engine.settings.on,
    toggleMute() {
      const s = { ...engine.settings, on: !engine.settings.on };
      engine.setSettings(s);
      saveSoundSettings(s);
    },
    recordStream: () => engine.recordStream(),
  };
}
