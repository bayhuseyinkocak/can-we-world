import { champion, type Tournament } from './bracket';

const COLORS = { shade: 'rgba(6,18,31,0.82)', box: 'rgba(255,255,255,0.08)', fg: '#e8eef6', muted: '#8aa0b8', accent: '#f5b942', empty: '#2a3b4f' };

export function tournamentVideoName(champ: string, date: Date, ext: string): string {
  const d = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`;
  return `can-we-world-turnuva-${champ}-${d}.${ext}`;
}

/** Who sits in each slot of a round, from the results. */
function slotsOf(t: Tournament): (string | null)[][] {
  return t.rounds.map((round) => round.flatMap((m) => [m.a, m.b]));
}

function fitText(ctx: CanvasRenderingContext2D, s: string, maxW: number): string {
  if (ctx.measureText(s).width <= maxW) return s;
  let out = s;
  while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) out = out.slice(0, -1);
  return `${out}…`;
}

/**
 * The finished bracket for the end of the champion video: every round as a column,
 * then the cup and the champion fading in with `progress` (0..1).
 */
export function drawBracketCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: Tournament,
  flags: Map<string, HTMLImageElement | null>,
  names: (code: string) => string,
  progress: number,
): void {
  ctx.save();
  ctx.fillStyle = COLORS.shade;
  ctx.fillRect(0, 0, w, h);
  const slots = slotsOf(t);
  const cols = t.rounds.length;
  const padX = w * 0.04;
  const top = h * 0.06;
  const bottom = h * 0.72;
  const colW = (w - padX * 2) / cols;
  const fw = Math.round(h * 0.034);
  const fh = Math.round(fw * 0.7);
  ctx.font = `600 ${Math.round(fh * 0.9)}px system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  slots.forEach((col, r) => {
    const x = padX + r * colW;
    const rowH = (bottom - top) / col.length;
    col.forEach((code, i) => {
      const y = top + rowH * i + (rowH - fh) / 2;
      const match = t.rounds[r][i >> 1];
      const side = i % 2;
      const lost = match.winner !== null && match.winner !== side;
      ctx.globalAlpha = lost ? 0.4 : 1;
      const img = code ? flags.get(code) ?? null : null;
      if (img) ctx.drawImage(img, x, y, fw, fh);
      else {
        ctx.fillStyle = code ? COLORS.box : COLORS.empty;
        ctx.fillRect(x, y, fw, fh);
      }
      ctx.fillStyle = COLORS.fg;
      ctx.fillText(code ? fitText(ctx, names(code), colW - fw - 24) : '?', x + fw + 10, y + fh / 2);
    });
  });
  ctx.globalAlpha = 1;
  const champ = champion(t);
  if (champ) {
    const a = Math.max(0, Math.min(1, progress * 2));
    ctx.globalAlpha = a;
    const cy = h * 0.85;
    const big = Math.round(h * 0.09);
    const cw = Math.round(big * 1.4);
    const name = names(champ);
    ctx.font = `800 ${Math.round(h * 0.055)}px system-ui, sans-serif`;
    const textW = ctx.measureText(name).width;
    const total = big + 20 + cw + 24 + textW;
    let x = (w - total) / 2;
    ctx.font = `${big}px system-ui, sans-serif`;
    ctx.fillText('🏆', x, cy);
    x += big + 20;
    const img = flags.get(champ) ?? null;
    if (img) ctx.drawImage(img, x, cy - big / 2, cw, big);
    else {
      ctx.fillStyle = COLORS.accent;
      ctx.fillRect(x, cy - big / 2, cw, big);
    }
    x += cw + 24;
    ctx.fillStyle = COLORS.accent;
    ctx.font = `800 ${Math.round(h * 0.055)}px system-ui, sans-serif`;
    ctx.fillText(name, x, cy);
  }
  ctx.restore();
}
