export interface HudState {
  flags: [HTMLImageElement | null, HTMLImageElement | null];
  names: [string, string];
  share: [number, number];
  phase: 'fight' | 'result';
  winner?: 0 | 1;
  /** Text under the winner, e.g. "Capital captured · 42 s". */
  detail?: string;
  /** Headline for the result, e.g. "Türkiye wins!". */
  headline?: string;
  seconds: number;
  /** 0..1 progress of the result animation. */
  resultT?: number;
  /** Alliance wars: each side's member flags, drawn in place of the single flag. */
  allies?: [AllyChip[], AllyChip[]];
  /** A short message under the top bar (e.g. "Azerbaijan fell!"); `t` runs 0..1 over its life. */
  banner?: { text: string; t: number };
}

export interface AllyChip { flag: HTMLImageElement | null; alive: boolean }

const COLORS = { panel: 'rgba(6,18,31,0.78)', fg: '#e8eef6', muted: '#8aa0b8', a: '#ff6b5b', b: '#5ba8ff', accent: '#f5b942' };

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function flag(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, w: number, h: number, color: string) {
  ctx.save();
  roundRect(ctx, x, y, w, h, h * 0.12);
  ctx.clip();
  if (img) ctx.drawImage(img, x, y, w, h);
  else {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** Draws the war HUD. The same function draws the on-screen HUD and the video frames. */
export function drawHud(ctx: CanvasRenderingContext2D, w: number, h: number, hud: HudState) {
  const u = Math.min(w, h) / 100;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${2.6 * u}px system-ui, -apple-system, Roboto, sans-serif`;

  // Top bar: flags, names, territory bar.
  const barW = Math.min(w - 4 * u, 92 * u);
  const x0 = (w - barW) / 2;
  const y0 = 2.5 * u;
  const fh = 5 * u, fw = fh * (4 / 3);
  roundRect(ctx, x0, y0, barW, 11 * u, 2 * u);
  ctx.fillStyle = COLORS.panel;
  ctx.fill();
  let nameL = x0 + 2.5 * u + fw, nameR = x0 + barW - 2.5 * u - fw;
  if (hud.allies) {
    const cw = fw * 0.8, ch = fh * 0.8, gap = 0.5 * u, cy = y0 + 1.2 * u + (fh - ch) / 2;
    const chip = (c: AllyChip, x: number, color: string) => {
      ctx.save();
      if (!c.alive) ctx.globalAlpha = 0.35;
      flag(ctx, c.flag, x, cy, cw, ch, color);
      if (!c.alive) {
        roundRect(ctx, x, cy, cw, ch, ch * 0.12);
        ctx.fillStyle = 'rgba(120,120,120,0.6)';
        ctx.fill();
      }
      ctx.restore();
    };
    hud.allies[0].forEach((c, k) => chip(c, x0 + 1.5 * u + k * (cw + gap), COLORS.a));
    hud.allies[1].forEach((c, k) => chip(c, x0 + barW - 1.5 * u - cw - k * (cw + gap), COLORS.b));
    nameL = x0 + 2.5 * u + hud.allies[0].length * (cw + gap) - gap;
    nameR = x0 + barW - 2.5 * u - hud.allies[1].length * (cw + gap) + gap;
  } else {
    flag(ctx, hud.flags[0], x0 + 1.5 * u, y0 + 1.2 * u, fw, fh, COLORS.a);
    flag(ctx, hud.flags[1], x0 + barW - 1.5 * u - fw, y0 + 1.2 * u, fw, fh, COLORS.b);
  }
  ctx.fillStyle = COLORS.fg;
  ctx.textAlign = 'left';
  ctx.fillText(hud.names[0], nameL, y0 + 3.7 * u);
  ctx.textAlign = 'right';
  ctx.fillText(hud.names[1], nameR, y0 + 3.7 * u);
  ctx.textAlign = 'center';
  ctx.fillStyle = COLORS.muted;
  ctx.font = `500 ${2.2 * u}px system-ui, -apple-system, Roboto, sans-serif`;
  ctx.fillText(`${Math.floor(hud.seconds)} s`, w / 2, y0 + 3.7 * u);

  const by = y0 + 7.4 * u, bh = 2.4 * u, bx = x0 + 1.5 * u, bw = barW - 3 * u;
  const split = bw * hud.share[0];
  roundRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = COLORS.a;
  ctx.fillRect(bx, by, split, bh);
  ctx.fillStyle = COLORS.b;
  ctx.fillRect(bx + split, by, bw - split, bh);
  ctx.restore();
  ctx.font = `700 ${1.8 * u}px system-ui, -apple-system, Roboto, sans-serif`;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.fillText(`${Math.round(hud.share[0] * 100)}%`, bx + u, by + bh / 2);
  ctx.textAlign = 'right';
  ctx.fillText(`${Math.round(hud.share[1] * 100)}%`, bx + bw - u, by + bh / 2);

  if (hud.banner) {
    const bt = hud.banner.t;
    const alpha = bt < 0.1 ? bt / 0.1 : bt > 0.8 ? Math.max(0, (1 - bt) / 0.2) : 1;
    const bw2 = Math.min(w - 8 * u, 50 * u), bh2 = 6 * u, byy = y0 + 13 * u;
    ctx.save();
    ctx.globalAlpha = alpha;
    roundRect(ctx, (w - bw2) / 2, byy, bw2, bh2, 1.5 * u);
    ctx.fillStyle = COLORS.panel;
    ctx.fill();
    ctx.fillStyle = COLORS.accent;
    ctx.textAlign = 'center';
    ctx.font = `700 ${2.6 * u}px system-ui, -apple-system, Roboto, sans-serif`;
    ctx.fillText(hud.banner.text, w / 2, byy + bh2 / 2);
    ctx.restore();
  }

  // Result banner.
  if (hud.phase === 'result' && hud.winner !== undefined) {
    const t = Math.min(1, hud.resultT ?? 1);
    const e = 1 - (1 - t) ** 3;
    ctx.globalAlpha = e;
    const cw = Math.min(w - 8 * u, 60 * u), ch = 30 * u;
    const cx = (w - cw) / 2, cy = h / 2 - ch / 2 + (1 - e) * 4 * u;
    roundRect(ctx, cx, cy, cw, ch, 3 * u);
    ctx.fillStyle = COLORS.panel;
    ctx.fill();
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 0.4 * u;
    ctx.stroke();
    const wh = 11 * u * (0.85 + 0.15 * e), ww = wh * (4 / 3);
    flag(ctx, hud.flags[hud.winner], w / 2 - ww / 2, cy + 3 * u, ww, wh, hud.winner === 0 ? COLORS.a : COLORS.b);
    ctx.textAlign = 'center';
    ctx.fillStyle = COLORS.fg;
    ctx.font = `800 ${4.2 * u}px system-ui, -apple-system, Roboto, sans-serif`;
    ctx.fillText(hud.headline ?? '', w / 2, cy + 19 * u);
    ctx.fillStyle = COLORS.muted;
    ctx.font = `500 ${2.4 * u}px system-ui, -apple-system, Roboto, sans-serif`;
    ctx.fillText(hud.detail ?? '', w / 2, cy + 25 * u);
  }
  ctx.restore();
}
