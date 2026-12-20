import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => vi.restoreAllMocks());

test('a failed decode falls back to load, and a hard failure is not cached', async () => {
  vi.resetModules();
  let fetches = 0;
  vi.stubGlobal('fetch', vi.fn(async () => { fetches++; return { text: async () => '<svg viewBox="0 0 640 480"></svg>' }; }));
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x' }));
  let mode: 'loads' | 'fails' = 'fails';
  (HTMLImageElement.prototype as any).decode = function (this: HTMLImageElement) {
    queueMicrotask(() => (mode === 'loads' ? this.onload?.(new Event('load')) : this.onerror?.(new Event('error'))));
    return Promise.reject(new DOMException('cannot decode', 'EncodingError'));
  };
  const { getFlag } = await import('../src/globe/flags');
  await expect(getFlag('tr')).rejects.toBeTruthy();
  mode = 'loads';
  const img = await getFlag('tr');
  expect(img).toBeInstanceOf(HTMLImageElement);
  expect(fetches).toBe(2);
});
