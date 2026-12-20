import { vi } from 'vitest';
import type { WarSound } from '../../src/audio/warSound';

/** WarSound stand-in that records calls; winner() resolves with `anthemS`. */
export function fakeSound(anthemS = 2.5) {
  let muted = false;
  const s = {
    unlock: vi.fn(() => Promise.resolve()),
    begin: vi.fn(),
    frame: vi.fn(),
    winner: vi.fn(() => Promise.resolve(anthemS)),
    end: vi.fn(),
    muted: () => muted,
    toggleMute: vi.fn(() => { muted = !muted; }),
    recordStream: () => null,
  } satisfies WarSound;
  return s;
}
