import './ui/styles.css';
import { loadData } from './data/load';
import { Globe } from './globe/globe';
import { buildPickIndex, countryAt } from './globe/pick';
import { WorldTexture } from './globe/worldTexture';
import { loadVisited, toggleVisited } from './store/visited';

async function start() {
  const data = await loadData();
  const globe = new Globe(document.getElementById('globe') as HTMLCanvasElement);
  const tex = new WorldTexture(globe.maxTextureSize >= 8192 ? 8192 : 4096, data.features);
  await tex.redrawAll(await loadVisited());
  globe.setTexture(tex);
  const index = buildPickIndex(data.features, tex.tinyMarkers());
  globe.onTap(async (ll) => {
    const code = ll && countryAt(ll, index);
    if (!code) return;
    const on = await toggleVisited(code);
    await tex.redrawCountry(code, on);
  });
  Object.assign(window, { __globe: globe, __tex: tex });
}

void start();
