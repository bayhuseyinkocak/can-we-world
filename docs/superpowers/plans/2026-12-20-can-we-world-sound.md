# Can We World? — Sound (v1.1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The war gets synthesized battle effects and background music, plays the winner's national anthem (~12 s, online only) at the end, and all of it goes into the recorded video.

**Architecture:**
- **Audio engine.** One `AudioContext` with two buses: a speaker bus (mute and volume apply) and a recording bus (always full level), feeding a `MediaStreamAudioDestinationNode`.
- **Director.** A pure module turns each frame's war events into rate-limited cues. The war screen only talks to a `WarSound` interface, so it stays testable without Web Audio.
- **Effects and music.** Synthesized with Web Audio nodes; no files.
- **Anthems.** Trimmed AAC files built by a script from Wikidata and Wikimedia Commons, with a license check per file. They are served from `/anthems/` and cached at runtime (not precached).

**Tech Stack:** TypeScript, Web Audio API, MediaRecorder (audio+video), Workbox runtime caching (vite-plugin-pwa), ffmpeg (build script only), Vitest/jsdom.

**Spec:** docs/superpowers/specs/2026-12-20-ses-design.md

## Global Constraints
- Sound only in the War tab. Globe, list and stats stay silent.
- No sound before the user's first tap. The engine resumes inside the Start / Replay / Record tap handlers.
- Effects and music work offline. Anthems load only online; a played anthem stays cached. With no anthem (offline, missing, or fetch error), the victory fanfare plays instead.
- Every audio file used has a documented license. Allowed: Public domain, CC0, CC BY *, CC BY-SA *. Every non-PD file is credited in Settings → About.
- Anthem clips: ≤ 12.5 s, AAC (`.m4a`), mono 96 kbps, 1 s fade-out, loudness-normalised (`loudnorm=I=-16`).
- Settings persist in localStorage `cww.sound` as `{ on: boolean, volume: number }`. Default `{ on: true, volume: 0.8 }`.
- At 2× and 4× speed the effects get no denser than at 1×: at most 6 capture ticks per second and 1 boom per 1.5 s.
- User-supplied music tracks are not in this plan. When the user provides licensed files, a follow-up task makes them the music source in place of `startMusic`'s synth loop.
- UI strings in en/de/tr. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus
1. **Mute mid-war:** the 🔇 tap silences the speakers at once, but an ongoing recording still gets full sound.
2. **Leaving the War tab** during fight, result or recording, or starting a new war: music and anthem stop, with no sound leaking into the Globe tab.
3. **Anthem fetch fails or is slow** (offline, 404, slow network): the fanfare plays within 1.5 s, and a late anthem never plays over the next war.
4. **4× speed and long wars:** no runaway node count. Nodes are disconnected after they play, and there are no audible clicks or pile-up.
5. **The video has an audio track on Android Chrome** (MP4 with AAC, or WebM with Opus), and it stays in sync because the recording is the 1× replay.

---

### Task 1: Sound settings and audio engine

**Files:**
- Create: `src/audio/settings.ts`, `src/audio/engine.ts`
- Test: `tests/audio-engine.test.ts`

**Interfaces:**
- Produces:
  - `loadSoundSettings(): SoundSettings`, `saveSoundSettings(s: SoundSettings): void`, `type SoundSettings = { on: boolean; volume: number }`
  - `class AudioEngine { constructor(make?: () => AudioContext); unlock(): Promise<void>; get ctx(): AudioContext | null; get out(): AudioNode | null; recordStream(): MediaStream | null; setSettings(s: SoundSettings): void; settings: SoundSettings }`
- Graph: `out` (a GainNode that effects connect to) feeds two paths:
  - `speaker` gain = `on ? volume : 0` → `ctx.destination`
  - `recBus` gain = 1 → `MediaStreamAudioDestinationNode`
- `ctx` is created lazily in `unlock()`. Before `unlock`, `ctx`, `out` and `recordStream()` are null.

- [ ] **Step 1: Write the failing tests**
  - `loadSoundSettings()` returns `{on:true, volume:0.8}` when the storage is empty or holds bad JSON.
  - A save followed by a load round-trips. Volume is clamped to [0,1].
  - With a fake `make` (an object recording `createGain` / `createMediaStreamDestination` calls and gain values):
    - after `unlock()`, speaker gain is 0.8 and recBus gain is 1;
    - after `setSettings({on:false, volume:0.8})`, speaker gain is 0 and recBus gain is still 1;
    - `recordStream()` returns the fake destination's stream.
  - `unlock()` called twice creates one context.
- [ ] **Step 2: Run** `npx vitest run tests/audio-engine.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** both files. `unlock()` calls `ctx.resume()`. Speaker gain changes use `setTargetAtTime(v, now, 0.02)` to avoid clicks.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(audio): sound settings and two-bus audio engine`.

### Task 2: Sound director (pure cue logic)

**Files:**
- Create: `src/audio/director.ts`
- Test: `tests/audio-director.test.ts`

**Interfaces:**
- Consumes:
  - `Battlefield.capitalIdx`
  - `SimState` (`owner`, `changed`, `winner`)
- Produces:
  - `type Cue = { kind: 'tick' | 'boom' | 'bugle' | 'victory'; side?: 0 | 1 }`
  - `createDirector(bf: Battlefield): { frame(state: SimState, changedThisFrame: number, nowS: number): Cue[]; reset(): void }`
  - `nowS` is wall-clock seconds (not war time), so the rate limits hold at every speed.
- Rules:
  - **tick:** while `changedThisFrame > 0`, at most 6 per s.
  - **boom:** while the front changes, at most 1 per 1.5 s; the first one comes 0.5 s after the start.
  - **bugle:** once per side, on the frame that side's capital cell changes owner.
  - **victory:** once, on the first frame where `winner !== null`; `side` = winner.
  - `reset()` clears all state.

- [ ] **Step 1: Write the failing tests**
  - Frames at 60 fps for 1 s with changes every frame give exactly 6 ticks.
  - The same changes spread over 4 s give ≤ 24 ticks, the same as at 4× speed: limits follow `nowS`, not the tick count.
  - Booms in 10 s of constant change: 6 or 7.
  - Capital owner flip gives one bugle with the side; a second flip of the same side's capital gives none.
  - Winner set gives exactly one victory, even over repeated frames.
  - After `reset()`, the bugle and victory can fire again.
- [ ] **Step 2: Run** `npx vitest run tests/audio-director.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `director.ts`.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(audio): rate-limited sound director`.

### Task 3: Synthesized effects and background music

**Files:**
- Create: `src/audio/sfx.ts`, `src/audio/music.ts`
- Test: `tests/audio-synth.test.ts`

**Interfaces:**
- Consumes: `AudioEngine` from Task 1 (`ctx`, `out`)
- Produces:
  - `playCue(ctx: BaseAudioContext, out: AudioNode, cue: Cue, when?: number): void`
  - `startMusic(ctx: BaseAudioContext, out: AudioNode): { stop(fadeS?: number): void }`
- Sounds:
  - **tick:** a short filtered noise click, 30 ms.
  - **boom:** low noise burst through a lowpass at 120 Hz, 0.8 s decay.
  - **bugle:** 3-note brass-like sawtooth arpeggio through a lowpass, ~1.2 s.
  - **victory fanfare:** 5-note major arpeggio plus a chord, ~2.5 s.
  - **music:** a 100 BPM loop of kick, snare-noise and low bass line in a minor key, scheduled with a 0.1 s lookahead `setInterval` scheduler, at gain 0.25 relative to effects.
- Every source node disconnects itself `onended`.

- [ ] **Step 1: Write the failing tests** with a fake context that counts created and disconnected nodes:
  - every cue kind creates ≥ 1 source and connects to `out`;
  - after `onended` fires, every created node is disconnected;
  - `startMusic(...).stop()` clears its interval (fake timers) and schedules no more notes.
- [ ] **Step 2: Run** `npx vitest run tests/audio-synth.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** both files.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Browser check** on the dev server. In the console:
  - render each cue and 4 s of music through an `OfflineAudioContext(1, 44100*4, 44100)`;
  - assert each rendered buffer's peak is in (0.05, 1.0): audible and not clipping;
  - listen once in the pane.
- [ ] **Step 6: Commit** `feat(audio): synthesized battle effects and music`.

### Task 4: Anthem catalog and clips

**Files:**
- Create: `scripts/build-anthems.ts`, `scripts/anthem-overrides.ts`, `public/anthems/*.m4a`, `public/data/anthems.json`
- Modify: `package.json` (script `"anthems": "tsx scripts/build-anthems.ts"`)
- Test: `tests/anthems-data.test.ts`

**Interfaces:**
- Produces: `public/data/anthems.json`, shaped as `Record<code, { file: string; title: string; source: string; license: string; artist: string }>`, where:
  - `file` = `anthems/<code>.m4a`
  - `source` = the Commons file page URL
  - `title` = the anthem name
- Script:
  1. Query Wikidata SPARQL for `?c wdt:P297 ?iso; wdt:P85 ?anthem. ?anthem wdt:P51 ?audio`.
  2. Merge in `anthem-overrides.ts` (`Record<code, commonsFileName>`). Fill this file in this task by searching Commons (e.g. "Navy Band <anthem name>") for every UN code with no Wikidata audio. Known: es "Marcha Real-Royal March by US Navy Band.ogg", ua "Ukrainian National Anthem played by U.S. Navy Band.mp3", pt "A Portuguesa.ogg"; search gb, cn and the rest.
  3. Fetch Commons `imageinfo` `extmetadata` (LicenseShortName, Artist) and keep only allowed licenses. Prefer PD/CC0 over CC BY(-SA) when a country has several files.
  4. Download the file with User-Agent `CanWeWorld-build/1.0`.
  5. Run `ffmpeg -t 12.5` with `afade=t=out:st=11.5:d=1` and `loudnorm=I=-16`, encoding mono AAC 96k to `public/anthems/<code>.m4a`.
  6. Write the catalog. Skip-and-log any country whose fetch or encode fails.
  - Reruns skip already-built clips unless `--force`.

- [ ] **Step 1: Write the failing test** `tests/anthems-data.test.ts`:
  - the catalog exists;
  - every key is a UN code from `countries.json`;
  - every `license` is in the allowed set;
  - every `file` exists, is ≤ 220 KB and starts with an MP4 `ftyp` box;
  - coverage ≥ 180 of 195 countries;
  - `tr`, `de`, `fr`, `us`, `gr`, `es`, `ua`, `gb` are present.
- [ ] **Step 2: Run** `npx vitest run tests/anthems-data.test.ts`. Expected: FAIL (no catalog).
- [ ] **Step 3: Implement** the script and overrides, then run `npm run anthems`.
- [ ] **Step 4: Run** the test. Expected: PASS. If coverage is < 180, add overrides and rerun.
- [ ] **Step 5: Spot check:** `ffprobe` duration ≤ 12.5 s on 5 random clips; listen to tr, de and one override.
- [ ] **Step 6: Commit** `feat(audio): anthem catalog and trimmed public-domain clips`. This includes the clips: ~180 × ~150 KB.

### Task 5: Anthem player and runtime caching

**Files:**
- Create: `src/audio/anthem.ts`
- Modify: `vite.config.ts`
- Test: `tests/audio-anthem.test.ts`, extend `tests/pwa.test.ts`

**Interfaces:**
- Consumes: the catalog from Task 4; `playCue` from Task 3
- Produces: `playWinnerSound(deps: { ctx: BaseAudioContext; out: AudioNode; catalog: Record<string, {file: string}> | null; fetchAudio: (url: string) => Promise<ArrayBuffer>; timeoutMs?: number }, code: string): { done: Promise<number>; stop(): void }`
  - `done` resolves with the seconds of sound played: the anthem clip's duration, or 2.5 for the fanfare.
  - Fallback to the fanfare when: there is no catalog entry; the fetch or decode throws; or the fetch takes longer than `timeoutMs` (default 1500).
  - `stop()` silences the clip with a 0.2 s fade. After `stop()`, a late-arriving fetch never plays.
- Workbox `runtimeCaching`:
  - `/anthems/` uses `CacheFirst`, cache `anthems`, max 200 entries;
  - `/data/anthems.json` uses `StaleWhileRevalidate`;
  - `globPatterns` stays without `m4a`, so anthems are not precached.

- [ ] **Step 1: Write the failing tests**:
  - catalog hit: decoded buffer played, `done` = its duration;
  - no entry: fanfare, `done` = 2.5;
  - fetch rejects: fanfare;
  - fetch resolves after 2 s with `timeoutMs` 1500 (fake timers): fanfare, and the late buffer is not started;
  - `stop()` before resolve: nothing starts.
  - PWA test: `dist/sw.js` contains `anthems` runtime route and does not list any `.m4a` in the precache manifest.
- [ ] **Step 2: Run** `npx vitest run tests/audio-anthem.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `anthem.ts` and the workbox config.
- [ ] **Step 4: Run** the anthem test, then `npm run test:pwa`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(audio): winner anthem with fanfare fallback, runtime cached`.

### Task 6: War screen integration

**Files:**
- Create: `src/audio/warSound.ts`
- Modify: `src/war/warScreen.ts`, `src/main.ts`, `src/i18n/{en,de,tr}.ts`, `src/ui/styles.css`
- Test: `tests/war-sound.test.ts`; update the harnesses in `tests/war-screen.test.ts`, `tests/fixes.test.ts`, `tests/recorder.test.ts` (add a fake `sound`)

**Interfaces:**
- Consumes: Tasks 1–5
- Produces:
  - `interface WarSound { unlock(): Promise<void>; begin(bf: Battlefield): void; frame(state: SimState, changed: number, nowS: number): void; winner(code: string): Promise<number>; end(): void; muted(): boolean; toggleMute(): void; recordStream(): MediaStream | null }`
  - `createWarSound(engine, catalogLoader, fetchAudio): WarSound`
  - `WarDeps.sound: WarSound`
- War screen behaviour:
  - The Start, Replay and Record tap handlers call `sound.unlock()` first.
  - `start()` calls `sound.begin(bf)`, which resets the director and starts music.
  - `frame()` passes `changed.length` and `performance.now()/1000`.
  - On the first frame with a winner, `sound.winner(winnerCode)` stops the music, so the anthem plays alone.
  - `stop()`, `leave()`, a new war and cancelling a recording each call `sound.end()`.
  - **Recording tail:** the recording ends at `max(RESULT_ANIM_S, anthemSeconds + 0.5)` after the winner, capped at 13 s; it used to be a fixed `RESULT_ANIM_S`. The progress total uses `RESULT_ANIM_S` until the `winner()` promise resolves, then the real tail.
- A 🔇 / 🔊 button `.war-mute` sits in the fight and result controls; it calls `toggleMute()`, which persists via the settings.
- i18n: `soundOn`, `soundOff` (aria labels).

- [ ] **Step 1: Write the failing tests** (war-screen harness with a fake `WarSound` recording calls):
  - Start tap calls `unlock`, then `begin`;
  - `frame` is called during the fight;
  - `winner('tr')` is called once when Türkiye wins;
  - leaving the tab mid-fight calls `end`;
  - `.war-mute` toggles `muted()` and its label;
  - in recording, with `winner()` resolving to 12, the phase stays `recording` until 12.5 s after the win, then goes to `result`.
  - `warSound.ts` unit test with fakes: `end()` stops music and anthem.
- [ ] **Step 2: Run** `npx vitest run tests/war-sound.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the integration and wire `main.ts`: one `AudioEngine`, the catalog loaded lazily via `fetch('/data/anthems.json')`, and `fetchAudio` = fetch → arrayBuffer.
- [ ] **Step 4: Run** `npx vitest run`. Expected: all PASS.
- [ ] **Step 5: Commit** `feat(audio): sound in the war screen with mute and anthem tail`.

### Task 7: Sound in the recorded video

**Files:**
- Modify: `src/record/recorder.ts`, `src/main.ts`
- Test: `tests/recorder.test.ts`

**Interfaces:**
- Produces:
  - `createRecorder(source: HTMLCanvasElement, audio?: MediaStream | null): Recorder | null`
  - When `audio` is present, its tracks are added to the canvas stream.
  - `MIMES` gains audio-codec variants first: `video/mp4;codecs=avc1.640028,mp4a.40.2` and `video/webm;codecs=vp9,opus`. The video-only list is used when there is no audio.
  - `main.ts` passes `sound.recordStream()`.

- [ ] **Step 1: Write the failing tests**:
  - with audio, `pickMime` picks `video/mp4;codecs=avc1.640028,mp4a.40.2` when supported;
  - with a fake MediaRecorder / captureStream, the stream passed to MediaRecorder has the audio track added;
  - without audio, the behaviour is unchanged.
- [ ] **Step 2: Run** `npx vitest run tests/recorder.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Browser check:** record TR–GR and read the file in a `<video>`. Check:
  - `audioTracks` or `mozHasAudio` / `webkitAudioDecodedByteCount > 0` after playback;
  - duration ≈ war + anthem tail;
  - 1920×1080.
- [ ] **Step 6: Commit** `feat(record): include war sound in the video`.

### Task 8: Settings and credits

**Files:**
- Modify: `src/ui/settings.ts`, `src/i18n/{en,de,tr}.ts`, `src/ui/styles.css`
- Test: `tests/ui.test.ts`

**Interfaces:**
- Consumes: `loadSoundSettings` / `saveSoundSettings`, the engine's `setSettings`, and the anthem catalog.
- Produces:
  - `renderSettings(el, opts: { sound: { get(): SoundSettings; set(s: SoundSettings): void }; anthemCredits: () => Promise<Array<{ code: string; title: string; license: string; artist: string; source: string }>> })`
- Settings screen:
  - A sound checkbox `.sound-on` and a volume range `.sound-volume` (0–100).
  - Below About, a `<details class="anthem-credits">` titled with i18n `anthemCreditsTitle` ("Anthem recordings: Wikimedia Commons"). It lists every non-PD entry (title, artist, license, link) plus the line "Other recordings: public domain (US Navy Band and others)".
  - `aboutText` gains "Sound effects and music: generated in the app."
- i18n: `settingsSound`, `settingsVolume`, `anthemCreditsTitle`, `anthemCreditsPd`.

- [ ] **Step 1: Write the failing tests**:
  - toggling `.sound-on` calls `set({on:false, ...})`;
  - moving `.sound-volume` to 30 calls `set({volume:0.3, ...})`;
  - credits render one `li` per non-PD entry plus the PD line, in all three languages.
- [ ] **Step 2: Run** `npx vitest run tests/ui.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui): sound settings and anthem credits`.

### Task 9: Build, deploy, verify

**Files:** none new.

- [ ] **Step 1:** Run `npx tsc --noEmit -p . && npx vitest run && npm run test:pwa`. Expected: all pass, and the build shows no warnings.
- [ ] **Step 2: Browser check on the dev server, 1280×800:**
  - run a TR–GR war and hear effects, music and the Turkish anthem;
  - the mute button works;
  - switching to the Globe tab mid-war silences everything;
  - at 4× speed the sound is not dense.
- [ ] **Step 3:** Deploy with `npx -y netlify-cli deploy --build --prod`. Expected: "Deploy is live!".
- [ ] **Step 4: Live checks:**
  - `curl -sI https://can-we-world.netlify.app/anthems/tr.m4a` returns 200 `audio/mp4`;
  - a live war plays the anthem.
- [ ] **Step 5: Commit** any fixes. Then give the user the tablet checklist:
  - sound plays after the first tap;
  - the anthem plays online, and the fanfare plays in airplane mode;
  - the recorded video has sound;
  - the mute button and the settings volume work.
