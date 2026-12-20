# Can We World? — Tournament mode (v1.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the War tab, the user can start an 8- or 16-country knockout tournament: the early rounds are decided in seconds, the semifinals and the final are watched on the globe, and the champion gets a cup, an anthem and a video.

**Architecture:**
- **Bracket logic.** Pure modules hold the bracket model, the participant pickers and saving. Quick rounds are resolved with the existing `runToEnd`; each match has its own seed, so a watched or replayed match always ends the same way.
- **War player.** The playback half of `warScreen.ts` moves into `src/war/player.ts`: start a match, frame loop, sound, HUD, camera, recording. Both the single-war screen and the tournament screen use it. The single-war screen's behaviour and its tests stay unchanged.
- **Tournament screen.** A new screen, `src/tournament/tournamentScreen.ts`, drives setup → draw → preparing → bracket → watch → champion. A small `warTab.ts` switches between "Single war" and "Tournament".

**Tech Stack:** TypeScript, DOM, Canvas 2D (bracket in the video), existing three.js globe, Web Audio (`WarSound`), MediaRecorder, Vitest/jsdom.

**Spec:** docs/superpowers/specs/2026-12-20-turnuva-design.md

## Global Constraints
- **Size and order:** 8 or 16 countries, knockout only.
  - Quick rounds are every round before the semifinals: for 16, the round of 16 and the quarterfinals; for 8, the quarterfinals.
  - The semifinals and the final are watched.
- **Pairings and pool:** the draw is random with no seeding. "Redraw" works only before the first match. The pool is all 195 countries in `countries.json`.
- **Participant sources:** manual (with "Fill the rest randomly"), Random, Continent, Strongest.
  - Continent picks random countries from one continent. A continent with fewer countries than the size is disabled; for 16 that is South America (12) and Oceania (14).
  - Strongest takes the top N by `strengthScore`.
- **Quick rounds:**
  - They are all computed after the draw is confirmed, behind a "Preparing…" screen with a progress bar. Yield to the UI between matches; no Web Worker.
  - The reveal then animates one match every ~0.6 s.
  - Tournament mode never runs `estimateWinChance` and shows no win chances.
- **Between watched matches:**
  - After each watched match the bracket comes back and the winner's flag moves forward.
  - "Next match" starts the next one; it never auto-starts.
  - The next pair's battlefield is built as soon as that pair is known.
- **Interrupted match:** leaving the tab, a language change or closing the app restarts the interrupted watched match from tick 0 with the same seed.
- **Saved state:** localStorage `cww.tournament` holds the draw, the decided results and the seeds. Starting a new tournament while one exists asks for confirmation.
- **Replay:** any decided match can be replayed at any time. A replay does not advance or change the tournament and returns to the same bracket.
- **Video:**
  - "Save video" replays the final at 1× from its seed, then the anthem tail, then 5 s of the finished bracket with the cup. The anthem keeps playing over the bracket until it ends.
  - File name: `can-we-world-turnuva-<champion code>-<YYYYMMDD>.<ext>`.
- **Unchanged:** strength data and luck (±10 %) are used as they are. The single-war mode behaves exactly as before.
- **Strings and commits:** UI strings in en/de/tr. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. **Leaving the War tab or changing language mid-watch.**
   - The player stops and the sound ends.
   - On return, the bracket shows and "Next match" restarts that match.
   - Nothing is stuck in "watch", and there is no second frame loop. → test in Task 8.
2. **A bad saved tournament** (corrupt JSON, wrong version, unknown country code, wrong shape): the screen opens on setup, and the app does not crash. → test in Task 3.
3. **Fast double taps on "Draw", "Confirm" or "Next match":**
   - only one resolve or one match runs at a time;
   - a superseded async step gives up (run token). → tests in Tasks 7 and 8.
4. **A pair whose battlefield build throws:**
   - in quick rounds, the stronger side (higher `pA`) wins, with reason `timeout` and tick 0;
   - watching or replaying that match shows the `warError` notice instead of hanging. → tests in Tasks 4 and 8.
5. **A 16-country bracket on a 412 px wide portrait screen:**
   - the bracket scrolls horizontally inside the panel;
   - its buttons stay above the host badge (`--host-badge`). → test in Task 6 plus browser check in Task 11.

---

### Task 1: Bracket model

**Files:**
- Create: `src/tournament/bracket.ts`
- Test: `tests/tournament-bracket.test.ts`

**Interfaces:**
- Consumes: `EndReason` from `src/war/sim.ts`.
- Produces:
  - `type Size = 8 | 16`
  - `interface Match { a: string | null; b: string | null; seed: number; winner: 0 | 1 | null; tick: number; reason: EndReason | null }`
  - `interface Tournament { v: 1; size: Size; rounds: Match[][] }` (round 0 first; the last round is the final)
  - `drawBracket(codes: string[], rng: () => number): Tournament`
  - `isWatched(t: Tournament, r: number): boolean`
  - `setResult(t: Tournament, r: number, m: number, res: { winner: 0 | 1; tick: number; reason: EndReason }): Tournament`
  - `nextMatch(t: Tournament): { r: number; m: number } | null`
  - `champion(t: Tournament): string | null`
  - `roundKey(t: Tournament, r: number): 'tRound16' | 'tQuarter' | 'tSemi' | 'tFinal'`

- [ ] **Step 1: Write the failing tests**
  - `drawBracket(16 codes, mulberry32(1))`:
    - gives 4 rounds of 8, 4, 2 and 1 matches;
    - round 0 holds each code exactly once;
    - later rounds have `a === b === null`;
    - every `winner === null`;
    - the 15 seeds are distinct uint32 values.
  - The same rng seed gives the same draw, and a different seed gives a different order.
  - `drawBracket` throws for 7 codes, for 16 codes with a duplicate, and for 32 codes.
  - `isWatched`:
    - for 16: false for r 0–1, true for r 2–3;
    - for 8: false for r 0, true for r 1–2.
  - `setResult(t, 0, 3, {winner: 1, …})`:
    - puts `rounds[0][3].b` into `rounds[1][1].b` (odd m → slot b);
    - `m = 2` with winner 0 puts `a` into `rounds[1][1].a`;
    - the input `t` is not mutated.
  - `nextMatch`:
    - returns `{r: 0, m: 0}` on a fresh draw;
    - after all of round 0 is decided, returns `{r: 1, m: 0}`;
    - returns null when the final is decided.
  - `champion` is null until the final is decided, then the winner's code.
  - `roundKey` for 16: tRound16, tQuarter, tSemi, tFinal. For 8: tQuarter, tSemi, tFinal.
- [ ] **Step 2: Run `npx vitest run tests/tournament-bracket.test.ts`** — Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/tournament/bracket.ts`.**
  - Shuffle with Fisher–Yates using `rng`.
  - Seeds: `(rng() * 2 ** 32) >>> 0`, re-drawn on collision.
  - `setResult` deep-copies the rounds it touches.
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tournament): bracket model`.

### Task 2: Participant pickers

**Files:**
- Create: `src/tournament/pick.ts`
- Test: `tests/tournament-pick.test.ts`

**Interfaces:**
- Consumes: `CountryMeta`, `Continent`, `Strength` from `src/types.ts`; `strengthScore`, `worldMax` from `src/war/strength.ts`.
- Produces:
  - `pickRandom(pool: CountryMeta[], n: number, rng: () => number): string[]`
  - `pickContinent(pool: CountryMeta[], continent: Continent, n: number, rng: () => number): string[] | null` (null when the continent has fewer than n)
  - `pickStrongest(pool: CountryMeta[], strength: Record<string, Strength>, n: number): string[]` (score descending, ties by code ascending)
  - `fillRandom(chosen: string[], pool: CountryMeta[], n: number, rng: () => number): string[]` (keeps `chosen` first, in order, then appends distinct random codes up to n)
  - `continentsWithAtLeast(pool: CountryMeta[], n: number): Continent[]`

- [ ] **Step 1: Write the failing tests.** They use the real `public/data/countries.json` and `strength.json`.
  - `pickRandom(pool, 16, rng)` gives 16 distinct codes from the pool.
  - `pickContinent(pool, 'Europe', 16, rng)` gives only European codes.
  - `pickContinent(pool, 'South America', 16, rng)` is null.
  - `continentsWithAtLeast(pool, 16)` equals `['Africa', 'Asia', 'Europe', 'North America']`.
  - `continentsWithAtLeast(pool, 8)` has all 6.
  - `pickStrongest(pool, strength, 8)` is sorted by `strengthScore` descending, and its first code is the global maximum.
  - `fillRandom(['tr', 'gr'], pool, 8, rng)` starts with `tr`, `gr` and has 8 distinct codes.
  - `fillRandom` with 8 chosen codes and n = 8 returns them unchanged.
- [ ] **Step 2: Run `npx vitest run tests/tournament-pick.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Implement `src/tournament/pick.ts`.**
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tournament): participant pickers`.

### Task 3: Saving and loading

**Files:**
- Create: `src/tournament/store.ts`
- Test: `tests/tournament-store.test.ts`

**Interfaces:**
- Consumes: `Tournament` (Task 1).
- Produces:
  - `TOURNAMENT_KEY = 'cww.tournament'`
  - `saveTournament(t: Tournament | null, ls?: Storage): void` (null removes the key)
  - `loadTournament(validCodes: Set<string>, ls?: Storage): Tournament | null`

- [ ] **Step 1: Write the failing tests.**
  - A save → load round trip gives a deep-equal tournament.
  - Saving null removes the key.
  - `loadTournament` returns null, and never throws, for each of these:
    - a missing key;
    - `'{not json'`;
    - `v: 2`;
    - `size: 12`;
    - a round 0 with the wrong match count;
    - a code not in `validCodes` (review focus 2);
    - `winner: 5`.
  - `localStorage.setItem` throwing a `QuotaExceededError` does not escape `saveTournament`.
- [ ] **Step 2: Run `npx vitest run tests/tournament-store.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Implement `src/tournament/store.ts`.** Validate shape, size, round lengths (size/2, size/4, …, 1), codes, winner ∈ {null, 0, 1} and uint32 seeds.
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tournament): save and restore`.

### Task 4: Resolving the quick rounds

**Files:**
- Create: `src/tournament/quick.ts`
- Test: `tests/tournament-quick.test.ts`

**Interfaces:**
- Consumes:
  - `Tournament`, `setResult`, `isWatched` (Task 1);
  - `runToEnd` from `src/war/sim.ts`;
  - `Battlefield` from `src/war/cells.ts`.
- Produces:
  - `interface QuickDeps { build(a: string, b: string): Battlefield; pA(a: string, b: string): number; yieldUi?: () => Promise<void> }`
  - `resolveQuickRounds(t: Tournament, deps: QuickDeps, onProgress: (done: number, total: number) => void, cancelled: () => boolean): Promise<Tournament | null>`
    - Resolves every match of every non-watched round, in round order.
    - Returns the updated tournament, or null when `cancelled()` turns true between matches.

- [ ] **Step 1: Write the failing tests.** Use the `chain(nA, nB)` battlefield helper from `tests/war-screen.test.ts`; move it to `tests/helpers/chain.ts`.
  - For 16 codes:
    - the result has rounds 0–1 decided;
    - each match's `winner` and `tick` equal `runToEnd(bf, pA, match.seed)`;
    - round 2 (the semifinals) has both slots filled;
    - `onProgress` is called with totals of 12, and its last call is `(12, 12)`.
  - For 8 codes, the total is 4.
  - `yieldUi` is awaited once per match.
  - `cancelled()` turning true after the 3rd match → resolves null.
  - A `build` that throws for one pair: that match goes to the higher `pA` side with `reason: 'timeout'` and `tick: 0`, and the rest still resolve (review focus 4).
- [ ] **Step 2: Run `npx vitest run tests/tournament-quick.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Implement `src/tournament/quick.ts`.** `yieldUi` defaults to `() => new Promise(r => setTimeout(r, 0))`.
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tournament): resolve quick rounds`.

### Task 5: Extract the war player

**Files:**
- Create: `src/war/player.ts`
- Modify: `src/war/warScreen.ts` (uses the player; keeps selection, panels, video naming and sharing)
- Test: `tests/war-player.test.ts`. The existing `tests/war-screen.test.ts`, `fixes.test.ts`, `war-sound.test.ts` and `recorder.test.ts` must pass unchanged, apart from the `chain` import from Task 4.

**Interfaces:**
- Consumes: `WarGlobe`, `WarOverlayLike` (stay exported from `warScreen.ts`); `WarSound`; `Recorder`; `drawHud`/`HudState`; `createSim`/`runToEnd`.
- Produces (in `src/war/player.ts`):
  - `interface PlayerDeps { byCode: Map<string, CountryMeta>; globe: WarGlobe; hudCanvas: HTMLCanvasElement; createOverlay: WarDeps['createOverlay']; loadFlag: WarDeps['loadFlag']; startRecording: () => Recorder | null; sound: WarSound }`
  - `interface PlayMatch { a: string; b: string; bf: Battlefield; pA: number; seed: number }`
  - `interface Outro { seconds: number; draw(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void }` (t is 0..1 over the outro)
  - `type PlayerEvent = { type: 'fight' } | { type: 'result'; winner: 0 | 1; tick: number; reason: EndReason } | { type: 'recorded'; blob: Blob; ext: 'mp4' | 'webm' } | { type: 'recordFailed' }`
  - `createWarPlayer(deps: PlayerDeps, onEvent: (e: PlayerEvent) => void)`, which returns:
    - `play(m: PlayMatch, opts?: { record?: boolean; outro?: Outro | null }): Promise<'started' | 'unsupported' | 'superseded'>`
    - `stop(): void`
    - `state(): SimState | null`
    - `speed(): 1 | 2 | 4`
    - `cycleSpeed(): void`
    - `paused(): boolean`
    - `togglePause(): void`
    - `recording(): boolean`
    - `recordProgress(): number` (0..1)
  - `stop()` bumps the run token, ends the sound, cancels a recording and detaches overlay, frame and after-render listeners.
  - The outro is only used when recording: after the result tail, the recorder keeps going for `outro.seconds`, and each frame calls `outro.draw` over the globe instead of the HUD.
- `WarDeps` and `mountWarScreen`'s return value do not change. `mountWarScreen` builds its player from its own deps.

- [ ] **Step 1: Write the failing tests** in `tests/war-player.test.ts`, with the fake globe/overlay from the war-screen harness and `fakeSound()`.
  - `play()` resolves `'started'` and emits `fight`. Driving `frame(0.1)` emits one `result` whose `winner` and `tick` equal `runToEnd(bf, pA, seed)`.
  - `cycleSpeed()` steps 1 → 2 → 4 → 1.
  - While paused, frames do not advance `state().tick`.
  - A second `play()` before the first's `fitBox` resolves → the first returns `'superseded'` and only one frame listener is attached.
  - `stop()` → `sound.end` called, overlay `detach` called, and later frames do nothing.
  - `play(m, {record: true})` with `startRecording` returning null → `'unsupported'`.
  - With a fake recorder and `outro: {seconds: 5, draw}`:
    - `draw` is called with t rising to ≥ 0.99;
    - `recorded` is emitted only after war + tail + 5 s of frames.
- [ ] **Step 2: Run `npx vitest run tests/war-player.test.ts`** — Expected: FAIL, module not found.
- [ ] **Step 3: Implement `src/war/player.ts`, moving the existing code from `warScreen.ts`:**
  - start, frame, announceWinner, updateProgress, swingCamera, sideCenter, hudState, drawHudFrame, stop;
  - the recording start/finish/cancel;
  - the `RESULT_ANIM_S`/`MAX_TAIL_S` tail logic.
  - `warScreen.ts` maps player events to its phases: `fight` → 'fight', `result` → 'result', `recorded` → video plus 'result'.
- [ ] **Step 4: Run `npx vitest run`** — Expected: all suites PASS, including the unchanged war-screen, fixes, war-sound and recorder tests.
- [ ] **Step 5: Commit** `refactor(war): extract war player`.

### Task 6: Bracket view

**Files:**
- Create: `src/tournament/bracketView.ts`
- Modify: `src/ui/styles.css`
- Test: `tests/tournament-view.test.ts`

**Interfaces:**
- Consumes: `Tournament`, `champion` (Task 1); `flagUrl`, `h` from `src/ui/dom.ts`.
- Produces:
  - `renderBracket(t: Tournament, opts: { name: (code: string) => string; onMatch?: (r: number, m: number) => void; hidden?: Set<string> }): HTMLElement`
    - Structure:
      - `.bracket-scroll > .bracket`;
      - one `.bracket-round` column per round;
      - each match is `.bracket-match[data-r][data-m]`, with the class `decided` when it has a winner;
      - each match has two `.bracket-team` rows (flag `img` + name, or an empty `?` slot); the winning row gets `.won` and the losing row `.lost`.
    - When there is a champion: `.bracket-champion` with 🏆, the flag and the name.
    - `hidden` holds keys `"r:m"` drawn as undecided (used by the reveal).
    - Tapping a `.decided` match calls `onMatch(r, m)`.
  - `revealOrder(t: Tournament): string[]` (keys `"r:m"` of decided non-watched matches, in round order)

- [ ] **Step 1: Write the failing tests.**
  - A 16-country draw renders 4 `.bracket-round` and 15 `.bracket-match`.
  - After `setResult(0, 0, winner 1)`:
    - match `0:0` has `.decided`, its second team has `.won` and its first has `.lost`;
    - `1:0`'s first team shows that country's name.
  - With `hidden: new Set(['0:0'])`, match `0:0` is not `.decided` and `1:0`'s slot shows `?`.
  - Clicking a decided match calls `onMatch(0, 0)`. Clicking an undecided one does not.
  - `.bracket-champion` appears only when the final is decided.
  - `revealOrder` of a quick-resolved 16 draw has 12 keys, starting `0:0`, with `1:0` after `0:7`.
  - Review focus 5: `styles.css` gives `.bracket-scroll` `overflow-x: auto`, and the tournament panel's bottom uses `var(--host-badge`.
- [ ] **Step 2: Run `npx vitest run tests/tournament-view.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Implement `bracketView.ts` and the CSS.**
  - Columns sit side by side, and matches are vertically centred between their feeders.
  - The 16 bracket scrolls horizontally on narrow screens.
  - Flags are 28×20.
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tournament): bracket view`.

### Task 7: Tournament screen — setup, draw, preparing, reveal

**Files:**
- Create: `src/tournament/tournamentScreen.ts`
- Modify: `src/i18n/en.ts`, `de.ts`, `tr.ts` (new keys below), `src/ui/styles.css`
- Test: `tests/tournament-screen.test.ts`

**Interfaces:**
- Consumes: Tasks 1–6.
- Produces:
  - `interface TournamentDeps { countries: CountryMeta[]; byCode: Map<string, CountryMeta>; strength: Record<string, Strength>; build: (a: string, b: string) => Battlefield; player: (onEvent: (e: PlayerEvent) => void) => ReturnType<typeof createWarPlayer>; sound: WarSound; deliver: WarDeps['deliver']; loadFlag: WarDeps['loadFlag']; storage?: Storage; rng?: () => number; yieldUi?: () => Promise<void>; revealMs?: number; confirm?: (msg: string) => boolean }`
  - `type TPhase = 'setup' | 'draw' | 'preparing' | 'bracket' | 'watch' | 'result' | 'recording'`
  - `mountTournamentScreen(deps: TournamentDeps): { mount(el: HTMLElement): void; leave(): void; phase(): TPhase; tournament(): Tournament | null }`
  - Sets `document.body.dataset.war` to `'select'` in setup, draw, preparing and bracket. In watch it uses `'fight'`, `'result'` or `'recording'`, so the existing HUD CSS applies.
- New i18n keys (en / de / tr):

  | Key | en | de | tr |
  |---|---|---|---|
  | `warModeSingle` | Single war | Einzelkrieg | Tek savaş |
  | `warModeTournament` | Tournament | Turnier | Turnuva |
  | `tSize` | Countries | Länder | Ülke sayısı |
  | `tSrcManual` | Choose | Auswählen | Seç |
  | `tSrcRandom` | Random | Zufällig | Rastgele |
  | `tSrcContinent` | Continent | Kontinent | Kıta |
  | `tSrcStrongest` | Strongest {n} | Stärkste {n} | En güçlü {n} |
  | `tFillRandom` | Fill the rest randomly | Rest zufällig auffüllen | Kalanı rastgele doldur |
  | `tChosen` | {n} / {total} chosen | {n} / {total} gewählt | {n} / {total} seçildi |
  | `tDraw` | Draw | Auslosen | Kura çek |
  | `tRedraw` | Redraw | Neu auslosen | Yeniden kura |
  | `tConfirm` | Start tournament | Turnier starten | Turnuvayı başlat |
  | `tPreparing` | Preparing… {n} / {total} | Wird vorbereitet… {n} / {total} | Hazırlanıyor… {n} / {total} |
  | `tRound16` | Round of 16 | Achtelfinale | Son 16 |
  | `tQuarter` | Quarterfinal | Viertelfinale | Çeyrek final |
  | `tSemi` | Semifinal | Halbfinale | Yarı final |
  | `tFinal` | Final | Finale | Final |
  | `tNext` | Next: {round} | Weiter: {round} | Sıradaki: {round} |
  | `tBack` | Back to bracket | Zurück zum Turnierbaum | Ağaca dön |
  | `tWatch` | Watch | Ansehen | İzle |
  | `tChampion` | Champion: {name} | Sieger: {name} | Şampiyon: {name} |
  | `tNew` | New tournament | Neues Turnier | Yeni turnuva |
  | `tNewConfirm` | Start a new tournament? The current one will be lost. | Neues Turnier starten? Das aktuelle geht verloren. | Yeni turnuva başlasın mı? Mevcut turnuva silinecek. |

- [ ] **Step 1: Write the failing tests.** The harness is like `war-screen.test.ts`, with `build: () => chain(30, 30)`, `yieldUi` resolving immediately, `revealMs: 0`, `rng: mulberry32(7)` and an in-memory `Storage`.
  - The initial phase is 'setup'.
  - `.t-size[data-n="8"]` selects 8.
  - `.t-src[data-src="random"]` fills 8 chosen codes (`.t-chip` × 8) and enables `.t-draw`.
  - Continent source:
    - for 16, the `.t-continent` options for South America and Oceania are `disabled`;
    - for 8 they are enabled.
  - Manual source:
    - search and tap `.war-result` adds a chip;
    - with 3 chosen, `.t-draw` is disabled;
    - `.t-fill` makes 8.
  - `.t-draw` → phase 'draw', showing a bracket with 7 matches. `.t-redraw` changes round 0's order (rng).
  - `.t-confirm` → 'preparing', with `.t-progress` text updating, then 'bracket'.
    - `tournament()` has its quick rounds decided.
    - The storage `cww.tournament` is set.
    - `.t-next` reads "Sıradaki: Yarı final" under `setLang('tr')`.
  - Review focus 3: tapping `.t-confirm` twice quickly runs `build` exactly 5 times for 8 (4 quick matches + the first semifinal), not 10.
  - `leave()` during 'preparing' cancels: no tournament is saved, and a later mount shows setup.
  - Tournament mode never calls an `estimate` function (`TournamentDeps` has none).
- [ ] **Step 2: Run `npx vitest run tests/tournament-screen.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Implement the setup/draw/preparing/bracket parts of `tournamentScreen.ts`, plus the i18n keys and the CSS.**
  - Use a run token like `warScreen`'s `run`.
  - The reveal adds the keys from `revealOrder` one every `revealMs` (default 600) by re-rendering with a shrinking `hidden` set.
  - After quick rounds resolve, build the first semifinal's battlefield (cached by `"a|b"`, keep at most 3).
- [ ] **Step 4: Run the test** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(tournament): setup, draw and quick rounds`.

### Task 8: Tournament screen — watching, replay, champion, resume

**Files:**
- Modify: `src/tournament/tournamentScreen.ts`, `src/ui/styles.css`
- Test: `tests/tournament-screen.test.ts` (extend)

**Interfaces:**
- Consumes: the player from Task 5 (via `deps.player`), and Task 7's screen.
- Produces: behaviour only. The controls are:
  - watch: `.war-speed`, `.war-pause`, `.war-mute` (same classes as the single war);
  - result: `.t-back`;
  - bracket sheet: `.t-watch`;
  - champion: `.t-record`, `.rec-share`, `.t-new`.

- [ ] **Step 1: Write the failing tests.** They use the real `createWarPlayer` with the fake globe.
  - `.t-next` → `sound.unlock` called → phase 'watch'. Driving frames → 'result'.
    - `tournament()` now has semifinal 1 decided.
    - Its winner/tick equal `runToEnd` with that match's seed.
    - Storage is updated.
  - `.t-back` → 'bracket'. The winner appears in the final slot, and `.t-next` reads the second semifinal.
  - Review focus 3: double-tapping `.t-next` starts one match (`createOverlay` called once).
  - Review focus 1, interrupted watch:
    - `leave()` mid-watch → `sound.end` called, and phase 'bracket' on the next mount;
    - the tournament is unchanged;
    - `.t-next` replays from tick 0, and the result matches the earlier `runToEnd`.
  - Review focus 4: with `build` throwing for the semifinal pair, `.t-next` shows a `.war-notice` with `t('warError')` and stays in 'bracket'.
  - Replay:
    - tapping a decided quick match shows `.t-watch`;
    - `.t-watch` plays it ('watch' → 'result' → `.t-back` → 'bracket');
    - the saved tournament is byte-identical before and after.
  - After the final:
    - `.bracket-champion` is shown and `champion()` is set;
    - `.t-record` and `.t-new` are shown;
    - `sound.winner` was called with the champion's code.
  - `.t-new` calls `confirm`:
    - false keeps the tournament;
    - true clears storage and shows setup.
  - Resume: a mount with a saved tournament (from storage) opens at 'bracket' with the right `.t-next`.
  - A language change (`war.mount(el)` again) keeps the phase and the tournament.
- [ ] **Step 2: Run `npx vitest run tests/tournament-screen.test.ts`** — Expected: the new tests FAIL.
- [ ] **Step 3: Implement watching, replay, the champion view, `.t-new` and resume.**
  - Build the next watched pair's battlefield right after the `result` event that fills it, before the user taps `.t-back`. Yield first.
  - `leave()` stops the player and returns to 'bracket' (or 'setup' when there is no tournament).
- [ ] **Step 4: Run `npx vitest run`** — Expected: all PASS.
- [ ] **Step 5: Commit** `feat(tournament): watch matches, replay and champion`.

### Task 9: Champion video

**Files:**
- Modify: `src/record/recorder.ts`, `src/tournament/tournamentScreen.ts`
- Create: `src/tournament/bracketCanvas.ts`
- Test: `tests/recorder.test.ts` (extend), `tests/tournament-video.test.ts`

**Interfaces:**
- Consumes: `Outro`, `play(m, {record, outro})` (Task 5).
- Produces:
  - `Recorder.frame(hud: HudState | null, over?: (ctx: CanvasRenderingContext2D, w: number, h: number) => void): void`. A null HUD draws no HUD; `over` is drawn after the globe copy.
  - `tournamentVideoName(champion: string, date: Date, ext: string): string`, giving `can-we-world-turnuva-<code>-<YYYYMMDD>.<ext>`.
  - `drawBracketCanvas(ctx: CanvasRenderingContext2D, w: number, h: number, t: Tournament, flags: Map<string, HTMLImageElement | null>, names: (code: string) => string, progress: number): void`
    - Dark panel over the globe, the whole bracket with flags, the cup and the champion's name in the centre.
    - The champion block fades in with `progress`.

- [ ] **Step 1: Write the failing tests.**
  - `tournamentVideoName('tr', new Date(2026, 11, 20), 'mp4') === 'can-we-world-turnuva-tr-20261220.mp4'`.
  - In the recorder test:
    - `frame(null, over)` calls `over` with (ctx, 1920, 1080) and does not call `drawHud`;
    - `frame(hud)` behaves as before.
  - `drawBracketCanvas` on a fake 2D context calls `drawImage` once per known flag in the bracket (31 slots for 16, flags missing → coloured box) and `fillText` with the champion's name.
  - In the tournament video test, `.t-record` after the final:
    - plays the final with `record: true` and an outro of 5 s;
    - on `recorded`, shows `.rec-share`;
    - `.rec-share` calls `deliver` with the name from `tournamentVideoName`.
- [ ] **Step 2: Run `npx vitest run tests/recorder.test.ts tests/tournament-video.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Implement the recorder change, `bracketCanvas.ts` and the record/share flow.** Load the flags for all 16 (or 8) codes before starting the recording.
- [ ] **Step 4: Run `npx vitest run`** — Expected: all PASS.
- [ ] **Step 5: Commit** `feat(tournament): champion video`.

### Task 10: War tab mode switch and wiring

**Files:**
- Create: `src/war/warTab.ts`
- Modify: `src/main.ts`, `src/ui/styles.css`
- Test: `tests/war-tab.test.ts`

**Interfaces:**
- Consumes: `mountWarScreen` (unchanged API), `mountTournamentScreen` (Task 7).
- Produces:
  - `WAR_MODE_KEY = 'cww.warMode'`
  - `mountWarTab(single: { mount(el: HTMLElement): void; leave(): void }, tournament: { mount(el: HTMLElement): void; leave(): void }, storage?: Storage): { mount(el: HTMLElement): void; leave(): void; mode(): 'single' | 'tournament' }`
    - Renders a `.war-mode` segmented control (`button[data-mode]`) and a `.war-mode-body` where the active screen mounts.
    - Switching calls `leave()` on the old screen and saves the mode.
    - CSS hides `.war-mode` when `body[data-war]` is not `select`.
  - In `main.ts`:
    - `mountWar` uses `warTab.mount`, and `onTabChange` calls `warTab.leave()`;
    - the tournament gets `player: (on) => createWarPlayer({...same deps as the single war}, on)`;
    - `window.__war` stays the single screen and `window.__tournament` is added.

- [ ] **Step 1: Write the failing tests.**
  - The default mode is 'single', and the single screen is mounted into `.war-mode-body`.
  - Tapping `[data-mode="tournament"]` calls `single.leave`, mounts the tournament and stores `'tournament'`.
  - A new `mountWarTab` with that storage starts in 'tournament'.
  - `leave()` calls the active screen's `leave` only.
  - `styles.css` contains a rule hiding `.war-mode` outside `body[data-war="select"]`.
- [ ] **Step 2: Run `npx vitest run tests/war-tab.test.ts`** — Expected: FAIL.
- [ ] **Step 3: Implement `warTab.ts`, the `main.ts` wiring and the CSS.**
- [ ] **Step 4: Run `npx tsc --noEmit -p . && npx vitest run`** — Expected: no type errors, all PASS.
- [ ] **Step 5: Commit** `feat(tournament): war tab mode switch`.

### Task 11: Release

**Files:** none new (fixes only, each with a test).

- [ ] **Step 1: Run `npx tsc --noEmit -p . && npx vitest run && npm run test:pwa`** — Expected: no errors, all PASS, no build warnings.
- [ ] **Step 2: Browser check on the dev server (`preview_start`, pane shown), at 412×915 and at desktop width.** Run a 16-country Random tournament:
  - preparing shows progress;
  - the reveal animates;
  - the semifinal plays with sound;
  - leaving to the Globe tab mid-semifinal and coming back shows the bracket;
  - the final plays and the champion appears;
  - "Save video" produces an MP4 with sound whose last 5 s show the bracket;
  - the bracket scrolls horizontally at 412 px, and buttons sit above the host badge.
  - The single-war mode still runs a TR–GR war to the result.
- [ ] **Step 3: Final whole-branch review, then merge into main.** Merging needs the user's OK.
- [ ] **Step 4: Deploy and push.**
  - Run `npx -y netlify-cli deploy --build --prod`. Expected: "Deploy is live!".
  - Run `git push origin main`, using git with the personal account and never the `gh` CLI.
- [ ] **Step 5: Give the user the tablet checklist:**
  - a 16 tournament, start to champion;
  - leave mid-match and resume;
  - replay a quick match;
  - save and share the champion video;
  - close and reopen the app mid-tournament.
