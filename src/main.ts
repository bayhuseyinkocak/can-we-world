import './ui/styles.css';
import { loadData } from './data/load';
import { WorldTexture } from './globe/worldTexture';

async function debugTexture() {
  const data = await loadData();
  const tex = new WorldTexture(4096, data.features);
  await tex.redrawAll(new Set(['tr', 'cl', 'id', 'ru', 'fj', 'va', 'fr', 'us', 'br', 'de']));
  tex.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:auto;';
  document.getElementById('app')!.replaceChildren(tex.canvas);
  (window as any).__tex = tex;
}

if (new URLSearchParams(location.search).get('debug') === 'texture') void debugTexture();
