/** Renders public/icons/icon.svg to the PNG sizes the PWA manifest needs. Run with: npx tsx scripts/build-icons.ts */
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';

const svg = readFileSync('public/icons/icon.svg', 'utf8');
const render = (size: number, file: string, src = svg) =>
  writeFileSync(file, new Resvg(src, { fitTo: { mode: 'width', value: size } }).render().asPng());

render(192, 'public/icons/icon-192.png');
render(512, 'public/icons/icon-512.png');
render(180, 'public/icons/apple-touch-icon.png');
// Maskable: shrink the artwork into the 80 % safe zone on a full-bleed background.
const maskable = svg.replace('<rect width="512" height="512" fill="#06121f"/>', '<rect width="512" height="512" fill="#06121f"/><g transform="translate(51.2 51.2) scale(0.8)">').replace('</svg>', '</g></svg>');
render(512, 'public/icons/maskable-512.png', maskable);
console.log('icons written');
