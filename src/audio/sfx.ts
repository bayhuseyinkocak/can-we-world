import type { Cue } from './director';

type Ctx = BaseAudioContext;
type Src = AudioScheduledSourceNode;

/** Wires a set of nodes; when every source has ended, all of them are disconnected. */
function voice(sources: Src[], nodes: AudioNode[]) {
  let left = sources.length;
  for (const s of sources) {
    s.onended = () => {
      if (--left > 0) return;
      for (const n of [...sources, ...nodes]) n.disconnect();
    };
  }
}

function noise(ctx: Ctx, seconds: number): AudioBufferSourceNode {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  return src;
}

function envelope(ctx: Ctx, peak: number, attack: number, decay: number, t: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return g;
}

function filtered(ctx: Ctx, type: BiquadFilterType, freq: number, q = 1): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  return f;
}

/** Short bright click: one cell changes hands. */
function tick(ctx: Ctx, out: AudioNode, t: number) {
  const src = noise(ctx, 0.03);
  const f = filtered(ctx, 'bandpass', 2400 + Math.random() * 800, 4);
  const g = envelope(ctx, 0.35, 0.002, 0.03, t);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + 0.04);
  voice([src], [f, g]);
}

/** Distant artillery: low noise thump. */
function boom(ctx: Ctx, out: AudioNode, t: number) {
  const src = noise(ctx, 0.9);
  const f = filtered(ctx, 'lowpass', 120, 0.7);
  const g = envelope(ctx, 2.2, 0.01, 0.8, t);
  src.connect(f).connect(g).connect(out);
  src.start(t);
  src.stop(t + 0.9);
  voice([src], [f, g]);
}

/** Brass-like notes: sawtooth through a lowpass. */
function brass(ctx: Ctx, out: AudioNode, notes: [hz: number, at: number, len: number][], t: number, level: number) {
  const f = filtered(ctx, 'lowpass', 1800, 0.8);
  const bus = ctx.createGain();
  bus.gain.value = level;
  f.connect(bus).connect(out);
  const sources: Src[] = [];
  const nodes: AudioNode[] = [f, bus];
  for (const [hz, at, len] of notes) {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = hz;
    const g = envelope(ctx, 0.5, 0.03, len, t + at);
    o.connect(g).connect(f);
    o.start(t + at);
    o.stop(t + at + len + 0.05);
    sources.push(o);
    nodes.push(g);
  }
  voice(sources, nodes);
}

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, G4 = 392;

export function playCue(ctx: Ctx, out: AudioNode, cue: Cue, when = ctx.currentTime) {
  switch (cue.kind) {
    case 'tick':
      return tick(ctx, out, when);
    case 'boom':
      return boom(ctx, out, when);
    case 'bugle':
      return brass(ctx, out, [[G4, 0, 0.25], [C5, 0.3, 0.25], [E5, 0.6, 0.6]], when, 0.5);
    case 'victory':
      return brass(
        ctx,
        out,
        [[C5, 0, 0.15], [E5, 0.16, 0.15], [G5, 0.32, 0.15], [C6, 0.48, 0.3], [C5, 0.85, 1.5], [E5, 0.85, 1.5], [G5, 0.85, 1.5]],
        when,
        0.45,
      );
  }
}

/** Seconds the victory fanfare lasts (used when no anthem plays). */
export const FANFARE_S = 2.5;
