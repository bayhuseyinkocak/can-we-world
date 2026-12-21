import { describe, expect, test } from 'vitest';
import { drawHud, type HudState } from '../src/war/hud';
import { de } from '../src/i18n/de';
import { en } from '../src/i18n/en';
import { tr } from '../src/i18n/tr';
import { fnv } from './helpers/fingerprint';

/** A 2D context that logs every call and property set. */
function recordingCtx() {
  const log: string[] = [];
  const alphaAtDraw = new Map<unknown, number>();
  const state: Record<string, unknown> = { globalAlpha: 1 };
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get(_, k) {
      if (k in state) return state[k as string];
      return (...args: unknown[]) => {
        log.push(`${String(k)}(${args.map((a) => (typeof a === 'object' && a ? (a as { id?: string }).id ?? 'obj' : String(typeof a === 'number' ? Math.round(a * 100) / 100 : a))).join(',')})`);
        if (k === 'drawImage') alphaAtDraw.set(args[0], state.globalAlpha as number);
      };
    },
    set(_, k, v) {
      state[k as string] = v;
      log.push(`${String(k)}=${v}`);
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, log, alphaAtDraw };
}

const img = (id: string) => ({ id, naturalWidth: 640, naturalHeight: 480 }) as unknown as HTMLImageElement;
const base: HudState = { flags: [img('tr'), img('gr')], names: ['Türkiye', 'Greece'], share: [0.6, 0.4], phase: 'fight', seconds: 12 };

describe('drawHud', () => {
  test('1v1 draws exactly as before', () => {
    const r = recordingCtx();
    drawHud(r.ctx, 1280, 720, base);
    const res = recordingCtx();
    drawHud(res.ctx, 1280, 720, { ...base, phase: 'result', winner: 0, headline: 'Türkiye wins!', detail: 'x', resultT: 0.5 });
    expect([fnv(r.log.join('\n')), fnv(res.log.join('\n'))]).toEqual(EXPECTED_1V1);
  });

  test('alliances show every member flag; a fallen member is faded', () => {
    const r = recordingCtx();
    const az = img('az');
    drawHud(r.ctx, 1280, 720, { ...base, names: ['Türkiye +1', 'Iran'], allies: [[{ flag: img('tr'), alive: true }, { flag: az, alive: false }], [{ flag: img('ir'), alive: true }]] });
    const drawn = r.log.filter((l) => l.startsWith('drawImage(')).map((l) => l.slice(10, 12));
    expect(drawn).toEqual(['tr', 'az', 'ir']);
    expect(r.alphaAtDraw.get(az)).toBe(0.35);
  });

  test('a banner shows its text', () => {
    const r = recordingCtx();
    drawHud(r.ctx, 1280, 720, { ...base, banner: { text: 'Azerbaijan fell!', t: 0.5 } });
    expect(r.log.some((l) => l.startsWith('fillText(Azerbaijan fell!'))).toBe(true);
  });

  test('every alliance text exists in every language', () => {
    for (const k of ['warModeAlliance', 'allyAdd', 'allyNeedThree', 'allyFell', 'allyWins', 'allyTeam'] as const) {
      for (const dict of [en, de, tr] as Record<string, string>[]) expect(dict[k], k).toBeTruthy();
    }
  });
});

const EXPECTED_1V1: [string, string] = ['6223df87', '55b127a8'];
