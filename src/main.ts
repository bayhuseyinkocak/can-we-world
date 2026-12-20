import './ui/styles.css';
import { loadData } from './data/load';
import { Globe } from './globe/globe';
import { buildPickIndex, countryAt } from './globe/pick';
import { WorldTexture } from './globe/worldTexture';
import { getLang } from './i18n/i18n';
import { loadVisited, onVisitedChange, toggleVisited } from './store/visited';
import { mountShell } from './ui/shell';

async function start() {
  document.documentElement.lang = getLang();
  const data = await loadData();
  let visited = await loadVisited();
  const globe = new Globe(document.getElementById('globe') as HTMLCanvasElement);
  const tex = new WorldTexture(globe.maxTextureSize >= 8192 ? 8192 : 4096, data.features);
  await tex.redrawAll(visited);
  globe.setTexture(tex);
  const index = buildPickIndex(data.features, tex.tinyMarkers());

  const toggle = async (code: string) => {
    const on = await toggleVisited(code);
    await tex.redrawCountry(code, on);
  };
  const shell = mountShell(document.getElementById('ui')!, {
    countries: data.countries,
    getVisited: () => visited,
    onToggle: (code) => void toggle(code),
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
  Object.assign(window, { __globe: globe, __tex: tex, __shell: shell });
}

void start();
