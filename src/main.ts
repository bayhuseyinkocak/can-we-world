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
import { buildBattlefield } from './war/cells';
import { estimateWinChance } from './war/estimate';
import { mountWarScreen } from './war/warScreen';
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
  const war = mountWarScreen({
    countries: data.countries,
    byCode: data.byCode,
    strength: data.strength,
    globe,
    hudCanvas: document.getElementById('hud') as HTMLCanvasElement,
    pickCountry: (ll) => countryAt(ll, index),
    build: (a, b) => buildBattlefield(data.features.get(a)!, data.features.get(b)!, data.byCode.get(a)!.capital, data.byCode.get(b)!.capital),
    estimate: (bf, pA) => estimateWinChance(bf, pA),
    createOverlay: (bf, flags) => new WarOverlay(globe.scene, bf, flags),
    loadFlag: (code) => getFlag(code).catch(() => null),
    startRecording: () => createRecorder(globe.canvas, sound.recordStream()),
    deliver: (blob, name) => deliver(blob, name),
    sound,
  });
  const shell = mountShell(document.getElementById('ui')!, {
    countries: data.countries,
    getVisited: () => visited,
    onToggle: (code) => void toggle(code),
    mountWar: (el) => war.mount(el),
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
      if (tab !== 'war') war.leave();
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
  Object.assign(window, { __globe: globe, __tex: tex, __shell: shell, __war: war });
}

watchHostBadge();
void start();
