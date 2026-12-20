import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

// Run with `npm run test:pwa` (builds first); skipped in the plain unit run when dist/ is absent.
describe.skipIf(!existsSync('dist/manifest.webmanifest'))('built PWA', () => {
  test('manifest', () => {
    const m = JSON.parse(readFileSync('dist/manifest.webmanifest', 'utf8'));
    expect(m.name).toBe('Can We World?');
    expect(m.display).toBe('standalone');
    expect(m.orientation).toBe('any');
    const sizes = m.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(m.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
  });

  test('service worker precaches data and all 195 flags', () => {
    const sw = readFileSync('dist/sw.js', 'utf8');
    for (const f of ['data/countries.json', 'data/borders.topo.json', 'data/strength.json']) expect(sw).toContain(f);
    expect((sw.match(/flags\/[a-z]{2}\.svg/g) ?? []).length).toBe(195);
  });
});
