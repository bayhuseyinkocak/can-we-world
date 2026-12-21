import { drawHud, type HudState } from '../war/hud';

export const VIDEO_W = 1920;
export const VIDEO_H = 1080;
const FPS = 30;
const BITRATE = 6_000_000;
const MIMES = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
const MIMES_AUDIO = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus', ...MIMES];
const AUDIO_BITRATE = 128_000;

export interface Recorder {
  /** The 1920×1080 canvas being recorded (also shown on screen while recording). */
  canvas: HTMLCanvasElement;
  ext: 'mp4' | 'webm';
  /** Call right after the globe rendered: copies the frame and draws the HUD (when given) and `over` on top. */
  frame(hud: HudState | null, over?: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void;
  stop(): Promise<Blob>;
  cancel(): void;
}

export function pickMime(isSupported: (t: string) => boolean, withAudio = false): { mime: string; ext: 'mp4' | 'webm' } | null {
  for (const mime of withAudio ? MIMES_AUDIO : MIMES) if (isSupported(mime)) return { mime, ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm' };
  return null;
}

export function videoFileName(a: string | string[], b: string | string[], date: Date, ext: string): string {
  const side = (x: string | string[]) => (Array.isArray(x) ? x.join('-') : x);
  const d = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  return `can-we-world_${side(a)}-vs-${side(b)}_${d}.${ext}`;
}

/** Records the globe canvas plus HUD (and the war sound, when given) into a fixed-size video. Null when this browser cannot record. */
export function createRecorder(source: HTMLCanvasElement, audio: MediaStream | null = null): Recorder | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const audioTracks = audio?.getAudioTracks() ?? [];
  const picked = pickMime((t) => MediaRecorder.isTypeSupported(t), audioTracks.length > 0);
  if (!picked) return null;
  const canvas = document.createElement('canvas');
  canvas.width = VIDEO_W;
  canvas.height = VIDEO_H;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#06121f';
  ctx.fillRect(0, 0, VIDEO_W, VIDEO_H);
  const stream = canvas.captureStream(FPS);
  for (const t of audioTracks) stream.addTrack(t);
  const rec = new MediaRecorder(stream, { mimeType: picked.mime, videoBitsPerSecond: BITRATE, audioBitsPerSecond: AUDIO_BITRATE });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start(1000);
  // Stop only the canvas track: the audio track belongs to the sound engine and is reused next time.
  const end = () => stream.getTracks().forEach((t) => t.kind === 'video' && t.stop());
  return {
    canvas,
    ext: picked.ext,
    frame(hud, over) {
      ctx.drawImage(source, 0, 0, VIDEO_W, VIDEO_H);
      if (hud) drawHud(ctx, VIDEO_W, VIDEO_H, hud);
      over?.(ctx, VIDEO_W, VIDEO_H);
    },
    stop() {
      return new Promise((resolve) => {
        rec.onstop = () => {
          end();
          resolve(new Blob(chunks, { type: picked.mime.split(';')[0] }));
        };
        rec.stop();
      });
    },
    cancel() {
      rec.onstop = end;
      if (rec.state !== 'inactive') rec.stop();
    },
  };
}

/** Opens the share sheet with the video when the browser can share files, otherwise downloads it. Must run inside a tap (Chrome needs user activation for share). */
export async function deliver(blob: Blob, filename: string, nav: Navigator = navigator): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: blob.type });
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file] });
      return 'shared';
    } catch (e) {
      // The user closed the share sheet: keep the video so they can try again.
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
