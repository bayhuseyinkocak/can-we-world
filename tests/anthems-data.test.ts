import { existsSync, readFileSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';

// Only public domain / CC0: clips end up in shared videos, where CC BY(-SA) attribution and share-alike can't be honoured.
const ALLOWED = (l: string) => l === 'Public domain' || l === 'CC0';
const un: string[] = JSON.parse(readFileSync('public/data/countries.json', 'utf8')).map((c: { code: string }) => c.code);

test('anthem catalog: valid entries, allowed licenses, small AAC clips, good coverage', () => {
  const cat: Record<string, { file: string; title: string; source: string; license: string; artist: string }> = JSON.parse(
    readFileSync('public/data/anthems.json', 'utf8'),
  );
  for (const [code, e] of Object.entries(cat)) {
    expect(un).toContain(code);
    expect(ALLOWED(e.license), `${code}: ${e.license}`).toBe(true);
    expect(e.file).toBe(`anthems/${code}.m4a`);
    expect(e.source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    const p = `public/${e.file}`;
    expect(existsSync(p), p).toBe(true);
    expect(statSync(p).size).toBeLessThanOrEqual(220 * 1024);
    expect(readFileSync(p).subarray(4, 8).toString('latin1')).toBe('ftyp');
  }
  expect(Object.keys(cat).length).toBeGreaterThanOrEqual(180);
  for (const c of ['tr', 'de', 'fr', 'us', 'gr', 'es', 'ua', 'gb', 'ru', 'cl', 'vn']) expect(cat[c], c).toBeTruthy();
});

import { execFileSync, spawnSync } from 'node:child_process';

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

test.skipIf(!hasFfmpeg)('no anthem clip starts with more than 0.5 s of silence', () => {
  const cat = JSON.parse(readFileSync('public/data/anthems.json', 'utf8')) as Record<string, { file: string }>;
  const late: string[] = [];
  for (const [code, e] of Object.entries(cat)) {
    const log = spawnSync('ffmpeg', ['-i', `public/${e.file}`, '-af', 'silencedetect=n=-40dB:d=0.5', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    const start = /silence_start: (-?[\d.e-]+)/.exec(log);
    if (start && Number(start[1]) < 0.05) late.push(code);
  }
  expect(late).toEqual([]);
}, 120000);
