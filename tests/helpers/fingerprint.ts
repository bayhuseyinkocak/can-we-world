import type { Battlefield } from '../../src/war/cells';

export function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function fingerprint(f: Battlefield): string {
  return fnv([f.res, f.cells.join(','), [...f.initialOwner].join(''), f.neighbors.map((n) => [...n].join('.')).join(','), f.capitalIdx.join(','), JSON.stringify(f.theater)].join('|'));
}
