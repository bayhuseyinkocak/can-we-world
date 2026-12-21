/** War tuning constants (design §6.6). */
export const W_MIL = 0.5;
export const W_GDP = 0.3;
export const W_POP = 0.2;
export const LUCK = 0.1;
export const P_MIN = 0.02;
export const P_MAX = 0.98;
export const TICKS_PER_SEC = 10;
export const TARGET_SECONDS = 45;
export const MAX_TICKS = 1200;
/**
 * Alliance wars end by timeout sooner: on balanced sides every member has to fall on its own, which almost never
 * happens before MAX_TICKS, so a balanced 2v2 or 3v3 would always run two minutes.
 */
export const ALLIANCE_MAX_TICKS = 600;
export const CELL_MIN = 1500;
export const CELL_MAX = 3000;
/** H3 resolutions step ×7 in area, so the band above is a target: pick the resolution closest to its geometric mean, never above the hard cap. */
export const CELL_TARGET = Math.sqrt(CELL_MIN * CELL_MAX);
export const CELL_HARD_MAX = 6000;
export const SMALL_MIN_CELLS = 30;
export const THEATER_RATIO = 50;
export const THEATER_FACTOR = 20;
export const LOSE_SHARE = 0.03;
export const CAPITAL_SHARE = 0.5;
/**
 * Conflicts per tick = expected loser's cells · K_PROGRESS / (TARGET_SECONDS · TICKS_PER_SEC · max(|2pA − 1|, EDGE_FLOOR)),
 * so lopsided and close wars both last about TARGET_SECONDS. The fractional part is resolved by chance.
 */
export const K_PROGRESS = 0.8;
export const EDGE_FLOOR = 0.15;
/** Finest H3 resolution used (~9 km cells): finer cells would be invisible on the globe. */
export const MAX_VISIBLE_RES = 5;
/** Tiny countries below SMALL_MIN_CELLS at MAX_VISIBLE_RES become a disk of this radius (k-ring) around their centre. */
export const TINY_DISK_K = 3;
