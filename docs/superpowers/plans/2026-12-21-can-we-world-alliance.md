# Can We World? — Alliance war (v1.3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the War tab, a third mode "Alliance" lets the user put 1–3 countries on each side (at least 3 in total) and watch them fight. Members fall one by one, and the side that loses all its members loses the war.

**Architecture:**
- **Battlefield.** `cells.ts` gets `buildAllianceBattlefield`. It shares the merge, graph and capital code with `buildBattlefield`, which stays byte-for-byte the same for 1v1. `Battlefield` gains an optional `alliance` block: members, their sides, their capitals, and each cell's starting member.
- **Engine.** `createSim` keeps the two-sided owner array and the same random draws. On top of that it tracks which member holds each cell, drops fallen members, hands their cells over and recomputes `pA` from the members still standing. Without `bf.alliance`, the result is identical to today's.
- **Screen.** `mountWarScreen` takes `{ maxPerSide: 1 | 3 }`. Single war is `maxPerSide: 1` and is unchanged. The alliance screen is a second instance with `maxPerSide: 3`. The player, overlay, HUD and video name learn about members.

**Tech Stack:** TypeScript, h3-js, d3-geo, three.js overlay (Canvas 2D texture), Web Audio (`WarSound`), MediaRecorder, Vitest/jsdom.

**Spec:** docs/superpowers/specs/2026-12-21-ittifak-design.md

## Global Constraints
- **Sides:** 1–3 countries per side. Sides may be unequal. At least 3 countries in total. No country twice, on either side.
- **Member falls**, by today's single-war rule, applied per member. `held` is the cells the member holds now, captured ones included; `initial` is its starting cells.
  - It falls when its capital cell is held by the other side and `held / initial < CAPITAL_SHARE` (0.5).
  - It also falls when `held / initial < LOSE_SHARE` (0.03).
  - A member whose capital is off the battlefield (capital index −1) falls only by the 0.03 rule.
- **War end:** a side loses when all its members have fallen. The reason is the reason of its last member's fall. After `MAX_TICKS`, the side with the bigger hold (`count / initial`, per side) wins, as today.
- **Strength:** a member's score is `strengthScore(strength[code], worldMax)`. A side's strength is the sum of its standing members' scores. `pA = ΣA / (ΣA + ΣB)`, recomputed whenever a member falls. The luck factor (±10 %, `LUCK`) is unchanged.
- **Conflicts per tick (`kf`):** computed once at the start from the initial `pA` and the expected loser side's cells, as today.
- **Captured cell:** it goes to the member that holds the attacking cell of that front edge.
- **Fallen member's cells:** each cell it still holds goes to the standing enemy member that holds the most of the fallen member's starting cells. Ties go to the lower member index. If the enemy holds none of them, they go to the standing enemy member with the most cells.
- **"Only near the front" (user choice B):**
  - The resolution is picked as if the smallest member fought an equal-size opponent: `pickRes(2 × area of the smallest member)`. Then the existing `SMALL_MIN_CELLS` loop and tiny-disk fallback apply to every member.
  - Every other member gets at most `floor((CELL_HARD_MAX − smallest member's cells) / (members − 1))` cells.
  - A member that has more cells than its budget is cropped to its cells nearest to the enemy side (the nearest centroid of any enemy member). It uses the existing `theaterCells` logic.
  - A cropped member's capital is −1 when its capital cell is not in its cells.
- **Overlaps:** members are merged smallest-area first, and a contested cell stays with the first one that claimed it.
- **Determinism and 1v1:** for any 1v1, `buildBattlefield` and `createSim` / `runToEnd` / `estimateWinChance` must produce exactly what they produce today: same cells, same owners, same neighbours, same capitals, same per-tick changed cells, same winner, tick and reason. Saved tournaments depend on this.
- **Map paint:** every member's flag is fitted to the whole battlefield box, the same as today's two flags. The gold front line is drawn only between cells on different sides, never between allies.
- **HUD:**
  - Each side shows up to 3 member flags. A fallen member's flag is drawn at 35 % opacity with a grey veil.
  - The side label is the first member's name, plus ` +N` when there are more members.
  - When a member falls, a banner shows `allyFell` ("{name} fell!") for 2.5 s.
  - The result headline is `allyWins` ("{name} and allies win!") for a multi-member winner. A single-member side uses `warWins`. The result flag is the strongest standing member of the winning side.
- **Anthem:** the strongest standing member of the winning side plays its anthem.
- **Video name:** `can-we-world_<a1>-<a2>-vs-<b1>_<YYYYMMDD>.<ext>`, with members joined by `-` in the order they were picked. 1v1 names are unchanged.
- **UI:** the mode switch becomes Single war / Tournament / Alliance. The `cww.warMode` value `'alliance'` is remembered. Languages: en/de/tr.
- **Not in scope:** alliance presets, resume after leaving, alliance in tournaments, more than 2 sides.

## Review Focus
1. **1v1 drift.** Any change to the random draw order, the judge order (side 0 then side 1, wipeout before capital) or the battlefield merge silently changes saved tournaments. → golden tests in Task 1 must stay green in every later task.
2. **A side whose members are all cropped with off-map capitals** (for example US + CA vs a tiny country). Members fall only by wipeout, and the war still ends by `MAX_TICKS`. → test in Task 3.
3. **A member's last cells taken in the same tick as its ally's.** Two falls in one step: both are reported in `state.fallen`, the side ends once, and the transfer does not flip a cell twice. → test in Task 3.
4. **Allies that touch no enemy** (for example TR + JP vs GR). Every member is reachable through landing links, and the battlefield is one connected graph. → test in Task 2.
5. **Preparing a 6-country war on the tablet.** Building it plus 200 estimate runs must not freeze the screen for long. Measure in Task 7; if the build plus estimate takes over 1.5 s in Node, the alliance screen uses 100 runs. → measured and recorded in Task 7.

---

### Task 1: Pin today's 1v1 results

**Files:**
- Create: `tests/war-golden.test.ts`

**Interfaces:**
- Produces: `fingerprint(bf: Battlefield): string` and `simFingerprint(bf, pA, seed): string`, local to the test file. Every later task runs this file.

- [ ] **Step 1: Write the characterization tests.** `fingerprint` hashes (FNV-1a 32-bit over a joined string) `cells`, `initialOwner`, every `neighbors` list, `capitalIdx`, `theater` and `res`. `simFingerprint` runs `createSim` to the end and hashes `winner`, `reason`, `tick` and every step's `changed` list. Pairs: `tr-gr`, `ru-va`, `us-ca`, `id-ph`, `tr-br`. Seeds: 1, 42, 0xdeadbeef, run on `tr-gr` and `ru-va` with their real `pairShare`. Also `estimateWinChance(trgr, pTRGR)`. Run once and paste the printed values as literal expectations.
- [ ] **Step 2: Run `npx vitest run tests/war-golden.test.ts`.** Expected: PASS. This is a characterization test: it pins today's output, so it passes on unchanged code. Check that it is not vacuous by changing one seed and seeing it fail, then revert.
- [ ] **Step 3: Commit** `test(war): pin 1v1 battlefield and sim results`.

### Task 2: Alliance battlefield

**Files:**
- Modify: `src/war/cells.ts`
- Test: `tests/war-alliance-cells.test.ts`

**Interfaces:**
- Produces:
  - `export interface AllyInput { code: string; feature: CountryFeature; capital: LonLat }`
  - `export interface AllianceInfo { codes: string[]; side: Uint8Array; capital: Int32Array; initialMember: Uint8Array; cropped: boolean[] }`. Member index order: side A members in picked order, then side B members. `side[m]` is 0 or 1; `capital[m]` is a cell index or −1; `initialMember[cell]` is a member index.
  - `Battlefield.alliance?: AllianceInfo`. It is absent on 1v1 battlefields.
  - `export function buildAllianceBattlefield(sides: [AllyInput[], AllyInput[]]): Battlefield`.
    - `capitalIdx[s]` is the capital of side `s`'s first member (used by the camera and the bugle).
    - `theater` is `{ side }` of the first cropped member, or null.
    - It throws `Error('alliance: duplicate country')`, `Error('alliance: 1–3 per side, ≥3 in total')`, or `Error('alliance: <code> has no cells')`.
- Consumes: Task 1's golden test file (must stay green).

- [ ] **Step 1: Write failing tests** (real data, the same loader as `war-cells.test.ts`):
  - `TR+AZ vs IR+IQ`:
    - AZ cells ≥ 0.5 × AZ cells in `bf('az','ge')`;
    - total cells ≤ 6000;
    - TR, IR and IQ are cropped;
    - every member has ≥ 30 cells;
    - the graph is one connected component;
    - `alliance.side` is `[0,0,1,1]`.
  - `DE+FR vs PL`: no member is cropped; every capital ≥ 0.
  - `RU+BY vs UA`: RU is cropped; RU's cells ≤ the budget formula; RU's capital is −1 or a RU cell.
  - `TR+JP vs GR`: one connected component, and JP cells touch a link to an enemy cell.
  - Errors: `tr` on both sides throws "duplicate"; `[[tr],[gr]]` throws "1–3 per side, ≥3 in total"; 4 on a side throws the same.
  - Deterministic: two builds give the same fingerprint (copy the helper from Task 1).
- [ ] **Step 2: Run `npx vitest run tests/war-alliance-cells.test.ts`.** Expected: FAIL, `buildAllianceBattlefield` is not exported.
- [ ] **Step 3: Implement.**
  - Extract the code after the cell lists are known (merge with "first claim wins", sort, adjacency, landing links, joining components, capital lookup, box) into one internal `assemble(groups, …)`. `buildBattlefield` calls it with its two groups in today's order (small side first). Generalize `theaterCells` to take a list of target centroids; with one target it is the same computation.
  - `buildAllianceBattlefield` follows the "Only near the front" rules in Global Constraints. Landing links stay per same-side component.
- [ ] **Step 4: Run `npx vitest run tests/war-alliance-cells.test.ts tests/war-cells.test.ts tests/war-golden.test.ts`.** Expected: all PASS.
- [ ] **Step 5: Commit** `feat(war): alliance battlefield`.

### Task 3: Members in the engine

**Files:**
- Modify: `src/war/sim.ts`, `src/war/estimate.ts`, `src/war/strength.ts`
- Test: `tests/war-alliance-sim.test.ts`, plus `tests/helpers/chain.ts` (add `allianceChain`)

**Interfaces:**
- Produces:
  - `createSim(bf, pA, seed, scores?: number[])`. `scores[m]` is member `m`'s strength score; it is required when `bf.alliance` is set.
  - `SimState` gains:
    - `member: Uint8Array`, the current member per cell (equals `owner` on 1v1);
    - `alive: boolean[]`;
    - `fallen: number[]`, the members that fell in the last step;
    - `pA: number`, the current pA.
  - `runToEnd(bf, pA, seed, scores?)` and `estimateWinChance(bf, pA, runs = 200, scores?)`.
  - `allianceShare(scoresA: number[], scoresB: number[]): number` in `strength.ts`.
  - Test helper `allianceChain(sizes: number[], sides: (0|1)[]): Battlefield`: a line of members, laid out in the given order, with capitals at each member's first cell.
- Consumes: `AllianceInfo` from Task 2.

- [ ] **Step 1: Write failing tests** on `allianceChain`:
  - Member wipeout: in `A1 A2 | B1`, with `pA` 0.9 and seeds 1..20, B1 falls; `fallen` contains it exactly once; `winner` is 0.
  - Side survives a fallen ally: in `A1 | B1 B2` with scores `[1, 0.1, 1]` (A1 strong, B1 weak, B2 strong), across seeds 1..20, at least one run has B1 in `fallen` before `winner` is set.
  - Transfer: right after B1 falls, no cell has `member === B1`; every former B1 cell has an alive side-0 member; `changed` contains the transferred cells.
  - `pA` recomputed: after B1 falls, `state.pA` equals `allianceShare([A1], [B2])`.
  - Capital off-map: with every member's capital at −1, the war still ends (wipeout or timeout ≤ `MAX_TICKS`).
  - Two falls in one step: on a battlefield built so that A1 and A2 each hold 1 cell, against a big B, some seed in 1..200 drops both in one step. `fallen` has both, and `winner` is 1.
  - The captured cell goes to the attacker's member: across seeds, the first flip at the A2/B1 border hands a cell to A2's index, never A1's.
  - Duration on real data: `TR+AZ vs IR+IQ` with real scores, seeds 1..20. The median end tick / `TICKS_PER_SEC` is 25–75 s, and every run ends with a winner.
- [ ] **Step 2: Run `npx vitest run tests/war-alliance-sim.test.ts`.** Expected: FAIL (`scores` and `fallen` are missing).
- [ ] **Step 3: Implement.**
  - Without `bf.alliance`, treat the sides as members `[0, 1]` and keep the existing code path's rng calls and judge order.
  - In `step()`, after the flip loop: check members in index order (wipeout before capital), mark the fallen, transfer their cells (through `flip`, so edges and `changed` update), recompute `pA` from the alive scores, then set `winner` when a side has no alive member.
  - The per-tick `p` uses the current `pA`.
- [ ] **Step 4: Run `npx vitest run tests/war-alliance-sim.test.ts tests/war-sim.test.ts tests/war-golden.test.ts`.** Expected: all PASS.
- [ ] **Step 5: Commit** `feat(war): alliance members in the war engine`.

### Task 4: Map paint for members

**Files:**
- Modify: `src/globe/overlay.ts`, `src/war/warScreen.ts` (the `WarOverlayLike` and `createOverlay` types), `src/main.ts`
- Test: `tests/war-overlay.test.ts`

**Interfaces:**
- Produces:
  - `export function isFrontCell(i: number, neighbors: Int32Array[], member: Uint8Array, sideOf: ArrayLike<number>): boolean`. It is true when a neighbour's member is on the other side.
  - `WarOverlay(scene, bf, flags: (HTMLImageElement | null)[])`: `flags[m]` per member; on 1v1 that is `[a, b]` as today.
  - `paint(member: Uint8Array, changed)`. `sideOf` comes from `bf.alliance?.side ?? [0, 1]`.
  - `createOverlay: (bf, flags: (HTMLImageElement | null)[]) => WarOverlayLike`.
- [ ] **Step 1: Write failing tests** for `isFrontCell`:
  - two allies side by side are not a front;
  - ally next to enemy is a front;
  - on 1v1 (`sideOf` `[0, 1]`) it matches the old owner comparison on a `chain(3, 3)`.
- [ ] **Step 2: Run `npx vitest run tests/war-overlay.test.ts`.** Expected: FAIL (not exported).
- [ ] **Step 3: Implement.** Fill colours without a flag cycle through `['#d33', '#e85', '#c5a']` for side 0 and `['#36c', '#3aa', '#66d']` for side 1, by member position within the side. The flag rect for every member is fitted to the whole canvas.
- [ ] **Step 4: Run `npx vitest run tests/war-overlay.test.ts && npx tsc --noEmit -p .`.** Expected: PASS, no type errors.
- [ ] **Step 5: Commit** `feat(globe): paint alliance members`.

### Task 5: HUD for alliances

**Files:**
- Modify: `src/war/hud.ts`, `src/i18n/*` (en/de/tr)
- Test: `tests/war-hud.test.ts`

**Interfaces:**
- Produces:
  - `HudState.allies?: [AllyChip[], AllyChip[]]`, with `AllyChip = { flag: HTMLImageElement | null; alive: boolean }`;
  - `HudState.banner?: { text: string; t: number }`, where `t` runs 0..1 over 2.5 s.
  - When `allies` is set, the top bar draws each side's chips (up to 3, 0.8 × today's flag size, 0.5 u apart) in place of the single flag. Fallen chips use `globalAlpha` 0.35 and a `rgba(120,120,120,0.6)` veil. The banner is drawn under the top bar, fading in for its first 10 % and out for its last 20 %.
  - i18n keys: `warModeAlliance`, `allyAdd`, `allyNeedThree`, `allyFell` ({name}), `allyWins` ({name}), `allyTeam` ({name}, {n}).
- [ ] **Step 1: Write failing tests** with a recording fake 2D context (a Proxy that logs `drawImage`, `fillText` and `globalAlpha` sets):
  - with `allies` of 2 and 1, `drawImage` is called with each of the three flag images;
  - a fallen chip's `drawImage` happens while `globalAlpha` is 0.35;
  - with `banner` at `t: 0.5`, `fillText` gets the banner text;
  - without `allies`, the call log equals the log of today's `drawHud` for the same state (snapshot the log in this test before changing the code).
  - i18n: every new key exists in en, de and tr.
- [ ] **Step 2: Run `npx vitest run tests/war-hud.test.ts`.** Expected: FAIL on the `allies` cases. The 1v1 snapshot passes, by design.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npx vitest run tests/war-hud.test.ts tests/recorder.test.ts tests/i18n.test.ts`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(war): alliance HUD`.

### Task 6: Player plays alliances

**Files:**
- Modify: `src/war/player.ts`, `src/record/recorder.ts`
- Test: `tests/war-player.test.ts`, `tests/recorder.test.ts`

**Interfaces:**
- Produces:
  - `PlayMatch.sides?: [string[], string[]]` and `PlayMatch.scores?: number[]`, both in member order. When `sides` is set, `a`/`b` are the first members.
  - The player:
    - loads all member flags;
    - passes `scores` to `createSim` and `runToEnd`;
    - paints with `state.member`;
    - fills `HudState.allies`;
    - shows `allyFell` banners, one at a time, queued, 2.5 s each;
    - uses `allyTeam` names and `allyWins`;
    - plays the anthem of the strongest alive member of the winning side.
  - `videoFileName(a: string | string[], b: string | string[], date, ext)`. Arrays are joined with `-`.
- [ ] **Step 1: Write failing tests:**
  - An alliance match ends exactly like `runToEnd(bf, pA, seed, scores)`, using `allianceChain`.
  - `sound.winner` is called with the strongest alive winning member's code.
  - When a member falls, the HUD state handed to the recorder has a `banner` with that member's name.
  - `videoFileName(['tr','az'], ['ir'], new Date(2026, 11, 21), 'mp4')` is `'can-we-world_tr-az-vs-ir_20261221.mp4'`.
  - Every existing player and recorder test is still green.
- [ ] **Step 2: Run `npx vitest run tests/war-player.test.ts tests/recorder.test.ts`.** Expected: FAIL on the new tests.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run `npx vitest run tests/war-player.test.ts tests/recorder.test.ts tests/war-golden.test.ts tests/tournament-screen.test.ts`.** Expected: all PASS.
- [ ] **Step 5: Commit** `feat(war): play alliance wars`.

### Task 7: Alliance selection screen

**Files:**
- Modify: `src/war/warScreen.ts`, `src/ui/styles.css`
- Test: `tests/alliance-screen.test.ts`; `tests/war-screen.test.ts` and `tests/fixes.test.ts` stay unchanged and green.

**Interfaces:**
- Produces:
  - `mountWarScreen(deps: WarDeps, opts: { maxPerSide: 1 | 3 } = { maxPerSide: 1 })`.
  - `WarDeps.buildAlliance?: (sides: [string[], string[]]) => Battlefield`, required when `maxPerSide` is 3.
  - `WarDeps.estimate: (bf, pA, scores?) => number`.
- **Alliance select UI** (`maxPerSide` 3):
  - Two `.ally-side[data-side]` cards; tapping one makes it active.
  - Each card lists `.ally-chip[data-code]`, with flag, name and an `×` that removes it, plus the side's strength sum and win chance.
  - Search results and globe taps add a country to the active side; when the active side is full, they go to the other side if that side has room.
  - A country already on either side cannot be added (the `warSameCountry` notice).
  - Start is enabled when both sides are non-empty and there are ≥ 3 countries in total; otherwise it shows `allyNeedThree` under it.
  - Single war (`maxPerSide` 1) keeps today's markup exactly.
- [ ] **Step 1: Write failing tests**, with a harness like `tests/fixes.test.ts` plus a fake `buildAlliance` that returns `allianceChain`:
  - add TR and AZ to side A and IR to side B, then Start enables after preparing;
  - a 4th country on a full side goes to the other side, and is refused when both are full;
  - adding TR to side B when it is on side A is refused;
  - `×` removes it;
  - with 1v1 Start stays disabled and `allyNeedThree` shows;
  - Start passes `sides` and `scores` to the player: the fight ends like `runToEnd` with those scores;
  - leave mid-fight → phase `select`, and the picks are kept.
- [ ] **Step 2: Run `npx vitest run tests/alliance-screen.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement.** The selection state becomes `sides: [string[], string[]]`. Single war uses `sides[s][0]` everywhere it used `slots[s]`.
- [ ] **Step 4: Measure preparing.** In a Node test (not committed as a test), time `buildAllianceBattlefield(TR+AZ vs IR+IQ)` plus `estimateWinChance` with 200 runs. If it is over 1.5 s, the alliance screen passes `runs = 100`. Record the timing and the choice in the ledger.
- [ ] **Step 5: Run `npx vitest run`.** Expected: all PASS.
- [ ] **Step 6: Commit** `feat(war): alliance selection screen`.

### Task 8: War tab, wiring and release

**Files:**
- Modify: `src/war/warTab.ts`, `src/main.ts`
- Test: `tests/war-tab.test.ts`

**Interfaces:**
- Produces: `mountWarTab(single, tournament, alliance, storage?)`, with modes `'single' | 'tournament' | 'alliance'`.
- Consumes: in `main.ts`, `buildAlliance` maps codes to `AllyInput` with `data.features`/`data.byCode`; `estimate` passes `scores` through.
- [ ] **Step 1: Write failing tests:**
  - three mode buttons;
  - picking Alliance mounts the third screen and leaves the previous one;
  - `'alliance'` is restored from storage;
  - an unknown stored value falls back to single.
- [ ] **Step 2: Run `npx vitest run tests/war-tab.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement and wire `main.ts`:** a second `mountWarScreen({...}, { maxPerSide: 3 })` and `window.__alliance` for debugging.
- [ ] **Step 4: Run `npx tsc --noEmit -p . && npx vitest run && npm run test:pwa`.** Expected: no errors, all PASS.
- [ ] **Step 5: Browser check** on the dev server (`preview_start`, pane shown), at 412×915 and at desktop width:
  - TR+AZ vs IR+IQ: preparing, chances shown, the fight starts;
  - flags per member;
  - no gold line between allies;
  - a fall banner appears and the fallen chip greys;
  - the result headline;
  - leave and return goes to select with the picks kept;
  - DE+FR vs PL shows whole countries;
  - single war and tournament still open.
- [ ] **Step 6: Commit** `feat(war): alliance mode in the War tab`.
- [ ] **Step 7: Final whole-branch review.** Then ask the user before merging, deploying (`npx -y netlify-cli deploy --build --prod`) and pushing (`git push origin main`, personal account, never `gh`).
- [ ] **Step 8: Give the user the tablet checklist:**
  - a 2v2 and a 3v1 war to the end;
  - a fall banner;
  - save and share a video;
  - leave mid-war;
  - single war and tournament still work.
