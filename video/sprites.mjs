// Extrait de l'atlas du jeu les sprites utilisés par la vidéo (taille native, à agrandir en
// pixel art dans la page). Depuis la racine du dépôt : node site-internet/video/sprites.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { PNG } = require('../../tools/sprites/node_modules/pngjs');
const GEN = fileURLToPath(new URL('../../apps/client/public/assets/gen/', import.meta.url));
const OUT = fileURLToPath(new URL('./assets/', import.meta.url));
const atlas = JSON.parse(readFileSync(`${GEN}atlas.json`, 'utf8'));
const sheet = PNG.sync.read(readFileSync(`${GEN}atlas.png`));

const wanted = [
  ...[0, 1, 2, 3].flatMap((s) => [
    `crop.carrot/s${s}/0`,
    `crop.potato/s${s}/0`,
    `crop.racinelle/s${s}/0`,
  ]),
  'item.seed.racinelle/icon/0',
  ...[0, 1, 2, 3].map((i) => `fx.sparkle/loop/${i}`),
  ...[0, 1, 2, 3, 4, 5].map((i) => `avatar/walk-right/${i}`),
  ...[0, 1, 2, 3, 4, 5].map((i) => `avatar/idle-down/${i}`),
  'decor.tree/v0/0',
  'decor.tree-small/v0/0',
  'decor.bush/v0/0',
  'decor.flowers-red/v0/0',
  'decor.lamp/v0/0',
  'decor.merchant-house/v0/0',
];
for (const key of wanted) {
  const { x, y, w, h } = atlas.frames[key].frame;
  const out = new PNG({ width: w, height: h });
  PNG.bitblt(sheet, out, x, y, w, h, 0, 0);
  writeFileSync(`${OUT}${key.replace(/[/.]/g, '_')}.png`, PNG.sync.write(out));
}
console.log(`${wanted.length} sprites extraits`);
