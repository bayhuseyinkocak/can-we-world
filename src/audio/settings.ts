export type SoundSettings = { on: boolean; volume: number };

const KEY = 'cww.sound';
const DEFAULTS: SoundSettings = { on: true, volume: 0.8 };
const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function loadSoundSettings(): SoundSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (raw && typeof raw.on === 'boolean' && typeof raw.volume === 'number') return { on: raw.on, volume: clamp(raw.volume) };
  } catch {
    /* fall through to defaults */
  }
  return { ...DEFAULTS };
}

export function saveSoundSettings(s: SoundSettings): void {
  localStorage.setItem(KEY, JSON.stringify({ on: s.on, volume: clamp(s.volume) }));
}
