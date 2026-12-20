/** Background war music: a 100 BPM drum + bass loop in A minor, scheduled with a short lookahead. */
const BPM = 100;
const STEP_S = 60 / BPM / 4;
const LOOKAHEAD_S = 0.1;
const TIMER_MS = 25;
const LEVEL = 0.25;
const KICK = new Set([0, 6, 8]);
const SNARE = new Set([4, 12]);
const BASS: Record<number, number> = { 0: 110, 3: 110, 8: 87.31, 11: 98, 14: 82.41 };

export function startMusic(ctx: BaseAudioContext, out: AudioNode): { stop(fadeS?: number): void } {
  const bus = ctx.createGain();
  bus.gain.value = LEVEL;
  bus.connect(out);
  let step = 0;
  let next = ctx.currentTime + 0.05;

  const cleanup = (src: AudioScheduledSourceNode, nodes: AudioNode[]) => {
    src.onended = () => [src, ...nodes].forEach((n) => n.disconnect());
  };
  const env = (t: number, peak: number, decay: number) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    return g;
  };
  const kick = (t: number) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    const g = env(t, 0.9, 0.25);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + 0.3);
    cleanup(o, [g]);
  };
  const snare = (t: number) => {
    const len = Math.floor(ctx.sampleRate * 0.15);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1500;
    const g = env(t, 0.35, 0.12);
    src.connect(f).connect(g).connect(bus);
    src.start(t);
    src.stop(t + 0.15);
    cleanup(src, [f, g]);
  };
  const bass = (t: number, hz: number) => {
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = hz;
    const g = env(t, 0.6, STEP_S * 2.5);
    o.connect(g).connect(bus);
    o.start(t);
    o.stop(t + STEP_S * 3);
    cleanup(o, [g]);
  };

  const timer = setInterval(() => {
    // After a stall (backgrounded tab, blocked main thread) skip the missed steps instead of playing them all at once.
    if (next < ctx.currentTime) next = ctx.currentTime + 0.02;
    while (next < ctx.currentTime + LOOKAHEAD_S) {
      const s = step % 16;
      if (KICK.has(s)) kick(next);
      if (SNARE.has(s)) snare(next);
      if (BASS[s]) bass(next, BASS[s]);
      next += STEP_S;
      step++;
    }
  }, TIMER_MS);

  return {
    stop(fadeS = 0.6) {
      clearInterval(timer);
      const t = ctx.currentTime;
      bus.gain.setValueAtTime(bus.gain.value, t);
      bus.gain.linearRampToValueAtTime(0.0001, t + fadeS);
      setTimeout(() => bus.disconnect(), (fadeS + 0.5) * 1000);
    },
  };
}
