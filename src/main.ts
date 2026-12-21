import './ui/styles.css';
import { loadData } from './data/load';
import { Globe } from './globe/globe';
import { buildPickIndex, countryAt } from './globe/pick';
import { watchHostBadge } from './ui/hostBadge';
import { pickTextureSize, WorldTexture } from './globe/worldTexture';
import { getLang } from './i18n/i18n';
import { loadVisited, onVisitedChange, toggleVisited } from './store/visited';
import { mountShell } from './ui/shell';
import { getFlag } from './globe/flags';
import { WarOverlay } from './globe/overlay';
import { buildAllianceBattlefield, buildBattlefield } from './war/cells';
import { estimateWinChance } from './war/estimate';
import { mountWarScreen } from './war/warScreen';
import { mountWarTab } from './war/warTab';
import { createWarPlayer } from './war/player';
import { mountTournamentScreen } from './tournament/tournamentScreen';
import { createRecorder, deliver } from './record/recorder';
import { AudioEngine } from './audio/engine';
import { createWarSound } from './audio/warSound';
import { saveSoundSettings } from './audio/settings';

async function start() {
  document.documentElement.lang = getLang();
  const data = await loadData();
  let visited = await loadVisited();
  const globe = new Globe(document.getElementById('globe') as HTMLCanvasElement);
  const tex = new WorldTexture(pickTextureSize(globe.maxTextureSize, matchMedia('(pointer: coarse)').matches), data.features);
  await tex.redrawAll(visited);
  globe.setTexture(tex);
  const index = buildPickIndex(data.features, tex.tinyMarkers());

  const toggle = async (code: string) => {
    const on = await toggleVisited(code);
    await tex.redrawCountry(code, on);
  };
  const engine = new AudioEngine();
  const base = import.meta.env.BASE_URL;
  const loadAnthems = () => fetch(`${base}data/anthems.json`).then((r) => (r.ok ? r.json() : null));
  const sound = createWarSound(
    engine,
    loadAnthems,
    (url) => fetch(url).then((r) => {
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return r.arrayBuffer();
    }),
  );
  const hudCanvas = document.getElementById('hud') as HTMLCanvasElement;
  const build = (a: string, b: string) => buildBattlefield(data.features.get(a)!, data.features.get(b)!, data.byCode.get(a)!.capital, data.byCode.get(b)!.capital);
  const playerDeps = {
    byCode: data.byCode,
    globe,
    hudCanvas,
    createOverlay: (bf: ReturnType<typeof buildBattlefield>, flags: (HTMLImageElement | null)[]) => new WarOverlay(globe.scene, bf, flags),
    loadFlag: (code: string) => getFlag(code).catch(() => null),
    startRecording: () => createRecorder(globe.canvas, sound.recordStream()),
    sound,
  };
  const war = mountWarScreen({
    ...playerDeps,
    countries: data.countries,
    strength: data.strength,
    pickCountry: (ll) => countryAt(ll, index),
    build,
    estimate: (bf, pA, scores, runs, firstSeed) => estimateWinChance(bf, pA, runs, scores, firstSeed),
    deliver: (blob, name) => deliver(blob, name),
  });
  const ally = (code: string) => ({ code, feature: data.features.get(code)!, capital: data.byCode.get(code)!.capital });
  const alliance = mountWarScreen(
    {
      ...playerDeps,
      countries: data.countries,
      strength: data.strength,
      pickCountry: (ll) => countryAt(ll, index),
      build,
      buildAlliance: (sides) => buildAllianceBattlefield([sides[0].map(ally), sides[1].map(ally)]),
      estimate: (bf, pA, scores, runs, firstSeed) => estimateWinChance(bf, pA, runs, scores, firstSeed),
      deliver: (blob, name) => deliver(blob, name),
    },
    { maxPerSide: 3 },
  );
  const tournament = mountTournamentScreen({
    countries: data.countries,
    byCode: data.byCode,
    strength: data.strength,
    build,
    player: (on) => createWarPlayer(playerDeps, on),
    sound,
    deliver: (blob, name) => deliver(blob, name),
    loadFlag: playerDeps.loadFlag,
    hudCanvas,
  });
  const warTab = mountWarTab(war, tournament, alliance);
  const shell = mountShell(document.getElementById('ui')!, {
    countries: data.countries,
    getVisited: () => visited,
    onToggle: (code) => void toggle(code),
    mountWar: (el) => warTab.mount(el),
    settings: {
      sound: {
        get: () => engine.settings,
        set: (st) => {
          engine.setSettings(st);
          saveSoundSettings(st);
        },
      },
      anthemCredits: async () => {
        const cat: Record<string, { title: string; license: string; artist: string; source: string }> = (await loadAnthems()) ?? {};
        return Object.entries(cat).map(([code, e]) => ({ code, ...e }));
      },
    },
    onTabChange: (tab) => {
      if (tab !== 'war') warTab.leave();
    },
  });
  onVisitedChange((v) => {
    visited = v;
    shell.refresh();
  });
  globe.onTap((ll) => {
    if (shell.current() === 'war') return;
    const code = ll && countryAt(ll, index);
    if (code) void toggle(code);
  });
  Object.assign(window, { __globe: globe, __tex: tex, __shell: shell, __war: war, __tournament: tournament, __alliance: alliance, __warTab: warTab });
}

watchHostBadge();
void start();
