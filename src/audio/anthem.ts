import { FANFARE_S, playCue } from './sfx';

export type AnthemCatalog = Record<string, { file: string }>;

export interface WinnerSoundDeps {
  ctx: BaseAudioContext;
  out: AudioNode;
  catalog: AnthemCatalog | null;
  fetchAudio: (url: string) => Promise<ArrayBuffer>;
  /** Longer than this and the fanfare plays instead (the anthem is not played late). */
  timeoutMs?: number;
}

const FADE_S = 0.2;

/**
 * Plays the winner's anthem clip, or the victory fanfare when there is no clip, the fetch fails or is too slow.
 * `done` resolves with the seconds of sound that play (0 when stopped before anything started).
 */
export function playWinnerSound(deps: WinnerSoundDeps, code: string): { done: Promise<number>; stop(): void } {
  const { ctx, out } = deps;
  let stopped = false;
  let gain: GainNode | null = null;
  let src: AudioBufferSourceNode | null = null;

  const fanfare = () => {
    if (stopped) return 0;
    playCue(ctx, out, { kind: 'victory' });
    return FANFARE_S;
  };

  const anthem = async (file: string): Promise<AudioBuffer> => {
    const bytes = await deps.fetchAudio(`${import.meta.env.BASE_URL}${file}`);
    return ctx.decodeAudioData(bytes);
  };

  const done = (async () => {
    const entry = deps.catalog?.[code];
    if (!entry) return fanfare();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<null>((r) => (timer = setTimeout(() => r(null), deps.timeoutMs ?? 1500)));
    const buffer = await Promise.race([anthem(entry.file).catch(() => null), timeout]);
    clearTimeout(timer);
    if (stopped) return 0;
    if (!buffer) return fanfare();
    gain = ctx.createGain();
    src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(gain).connect(out);
    src.onended = () => {
      src?.disconnect();
      gain?.disconnect();
    };
    src.start();
    return buffer.duration;
  })();

  return {
    done,
    stop() {
      stopped = true;
      if (src && gain) {
        const t = ctx.currentTime;
        gain.gain.setValueAtTime(gain.gain.value, t);
        gain.gain.linearRampToValueAtTime(0.0001, t + FADE_S);
        src.stop(t + FADE_S + 0.02);
      }
    },
  };
}
