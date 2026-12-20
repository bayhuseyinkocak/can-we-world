import { loadSoundSettings, type SoundSettings } from './settings';

/**
 * One AudioContext with two buses fed by `out`:
 *  - speaker: follows mute/volume → speakers
 *  - recBus: always full level → MediaStream for the video recorder
 * The context is created on the first unlock() (which must run inside a user tap).
 */
export class AudioEngine {
  settings: SoundSettings;
  private c: AudioContext | null = null;
  private master: GainNode | null = null;
  private speaker: GainNode | null = null;
  private rec: MediaStreamAudioDestinationNode | null = null;

  constructor(private make: () => AudioContext = () => new AudioContext()) {
    this.settings = loadSoundSettings();
  }

  get ctx() {
    return this.c;
  }

  get out(): AudioNode | null {
    return this.master;
  }

  async unlock(): Promise<void> {
    if (!this.c) {
      const c = this.make();
      const master = c.createGain();
      const speaker = c.createGain();
      const recBus = c.createGain();
      recBus.gain.value = 1;
      const rec = c.createMediaStreamDestination();
      master.connect(speaker).connect(c.destination);
      master.connect(recBus).connect(rec);
      this.c = c;
      this.master = master;
      this.speaker = speaker;
      this.rec = rec;
      this.applyGain(true);
      this.watchVisibility();
    }
    if (this.c.state !== 'running') await this.c.resume();
  }

  /** Silence everything while the app is in the background (the war is paused there too); resume on return. */
  private watchVisibility() {
    if (typeof document === 'undefined') return;
    document.addEventListener('visibilitychange', () => {
      const c = this.c;
      if (!c) return;
      if (document.hidden) void c.suspend?.();
      else if (c.state !== 'running') void c.resume();
    });
  }

  recordStream(): MediaStream | null {
    return this.rec?.stream ?? null;
  }

  setSettings(s: SoundSettings) {
    this.settings = { ...s };
    this.applyGain(false);
  }

  private applyGain(instant: boolean) {
    if (!this.speaker || !this.c) return;
    const v = this.settings.on ? this.settings.volume : 0;
    if (instant) this.speaker.gain.value = v;
    else this.speaker.gain.setTargetAtTime(v, this.c.currentTime, 0.02);
  }
}
