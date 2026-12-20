import { beforeEach, expect, test, vi } from 'vitest';

const musicStop = vi.fn();
const anthemStop = vi.fn();
vi.mock('../src/audio/music', () => ({ startMusic: vi.fn(() => ({ stop: musicStop })) }));
vi.mock('../src/audio/anthem', () => ({ playWinnerSound: vi.fn(() => ({ done: Promise.resolve(12), stop: anthemStop })) }));
vi.mock('../src/audio/sfx', () => ({ playCue: vi.fn() }));

const { createWarSound } = await import('../src/audio/warSound');
const { playCue } = await import('../src/audio/sfx');

const engine = () => ({ ctx: {}, out: {}, settings: { on: true, volume: 0.8 }, unlock: vi.fn(), setSettings: vi.fn(), recordStream: () => null }) as any;
const bf = { capitalIdx: [-1, -1], initialOwner: Uint8Array.from([0, 1]) } as any;

beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
});

test('end() stops the music and the anthem', async () => {
  const s = createWarSound(engine(), async () => ({ tr: { file: 'anthems/tr.m4a' } }), async () => new ArrayBuffer(1));
  s.begin(bf);
  expect(await s.winner('tr')).toBe(12);
  expect(musicStop).toHaveBeenCalled();
  s.end();
  expect(anthemStop).toHaveBeenCalled();
});

test('frame plays director cues except victory (the anthem handles that)', () => {
  const s = createWarSound(engine(), async () => null, async () => new ArrayBuffer(1));
  s.begin(bf);
  s.frame({ owner: Uint8Array.from([0, 0]), winner: 0 } as any, 1, 0);
  const kinds = vi.mocked(playCue).mock.calls.map((c) => c[2].kind);
  expect(kinds).toContain('tick');
  expect(kinds).not.toContain('victory');
});

test('toggleMute flips and saves the setting', () => {
  const e = engine();
  const s = createWarSound(e, async () => null, async () => new ArrayBuffer(1));
  s.toggleMute();
  expect(e.setSettings).toHaveBeenCalledWith({ on: false, volume: 0.8 });
  expect(JSON.parse(localStorage.getItem('cww.sound')!)).toEqual({ on: false, volume: 0.8 });
});

test('a winner sound still waiting for the catalog never plays over the next war (review I-1)', async () => {
  const { playWinnerSound } = await import('../src/audio/anthem');
  let release!: (c: Record<string, { file: string }>) => void;
  const s = createWarSound(engine(), () => new Promise((r) => (release = r)), async () => new ArrayBuffer(1));
  s.begin(bf);
  const late = s.winner('tr');
  s.begin(bf); // Replay starts before the catalog arrives
  release({ tr: { file: 'anthems/tr.m4a' } });
  expect(await late).toBe(0);
  expect(playWinnerSound).not.toHaveBeenCalled();
});
