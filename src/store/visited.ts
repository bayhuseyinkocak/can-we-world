import { get, set } from 'idb-keyval';

interface Entry { code: string; at: string }
const KEY = 'visited';
const listeners = new Set<(codes: Set<string>) => void>();
let queue: Promise<unknown> = Promise.resolve();

async function read(): Promise<Entry[]> {
  return ((await get(KEY)) as Entry[] | undefined) ?? [];
}

export async function loadVisited(): Promise<Set<string>> {
  await queue;
  return new Set((await read()).map((e) => e.code));
}

/** Flips a country's visited state and returns the new state. Calls are serialized. */
export function toggleVisited(code: string): Promise<boolean> {
  const run = queue.then(async () => {
    const entries = await read();
    const i = entries.findIndex((e) => e.code === code);
    if (i >= 0) entries.splice(i, 1);
    else entries.push({ code, at: new Date().toISOString() });
    await set(KEY, entries);
    const codes = new Set(entries.map((e) => e.code));
    for (const cb of listeners) cb(codes);
    return i < 0;
  });
  queue = run.catch(() => undefined);
  return run;
}

export function onVisitedChange(cb: (codes: Set<string>) => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
