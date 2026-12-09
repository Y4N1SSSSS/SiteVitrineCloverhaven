// Génère le favicon (trèfle à quatre feuilles en pixel art, couleurs du jeu) :
// favicon.svg, favicon-32.png, apple-touch-icon.png (180 px) et icon-512.png.
//   node site-internet/scripts/favicon.mjs
import { writeFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../public/', import.meta.url));
const SIZE = 16;
const COLORS = {
  o: [46, 90, 54], // contour vert sombre
  g: [110, 163, 90], // feuille (--leaf)
  l: [168, 214, 120], // reflet
  c: [76, 122, 76], // cœur (--leaf-dark)
  s: [107, 74, 51], // tige (--wood-dark)
};
const PARCHMENT = [255, 246, 227];

/**
 * Grille 16 × 16 : quatre feuilles rondes séparées par une croix sombre, un cœur foncé,
 * une tige qui descend entre les deux feuilles du bas, puis un contour sombre.
 */
function clover() {
  const grid = Array.from({ length: SIZE }, () => Array(SIZE).fill('.'));
  const R = 2.75;
  for (const [cx, cy] of [
    [4.5, 4.5],
    [11.5, 4.5],
    [4.5, 10.5],
    [11.5, 10.5],
  ])
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        if (dx * dx + dy * dy > R * R) continue;
        // Reflet en haut à gauche de chaque feuille (lumière venant d'en haut à gauche).
        grid[y][x] = dx < -0.4 && dy < -0.4 && dx + dy < -1.6 ? 'l' : 'g';
      }
  // Cœur : là où les quatre feuilles se rejoignent.
  for (const [x, y] of [
    [7, 7],
    [8, 7],
    [7, 8],
    [8, 8],
  ])
    grid[y][x] = 'c';
  // Tige : descend du cœur entre les feuilles du bas, puis part un peu à droite.
  for (const [x, y] of [
    [8, 9],
    [8, 10],
    [8, 11],
    [8, 12],
    [8, 13],
    [9, 14],
  ])
    grid[y][x] = 's';
  // Contour : toute case vide qui touche le trèfle.
  const filled = (x, y) => grid[y]?.[x] !== undefined && grid[y][x] !== '.' && grid[y][x] !== 'o';
  const outline = [];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++)
      if (
        grid[y][x] === '.' &&
        (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))
      )
        outline.push([x, y]);
  for (const [x, y] of outline) grid[y][x] = 'o';
  return grid;
}

function svg(grid) {
  const rects = [];
  grid.forEach((row, y) =>
    row.forEach((k, x) => {
      if (k === '.') return;
      const [r, g, b] = COLORS[k];
      rects.push(`<rect x="${x}" y="${y}" width="1" height="1" fill="rgb(${r},${g},${b})"/>`);
    }),
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${rects.join('')}</svg>\n`;
}

/** PNG RGBA minimal (zlib de Node), agrandi au plus proche voisin, fond facultatif. */
function png(grid, size, background, padding = 0) {
  const inner = size - 2 * padding;
  const scale = inner / SIZE;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - padding) / scale);
      const gy = Math.floor((y - padding) / scale);
      const k = grid[gy]?.[gx];
      const i = y * (size * 4 + 1) + 1 + x * 4;
      const color =
        k && k !== '.' ? [...COLORS[k], 255] : background ? [...background, 255] : [0, 0, 0, 0];
      raw.set(color, i);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // 8 bits par canal
  header[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const grid = clover();
writeFileSync(`${OUT}favicon.svg`, svg(grid));
writeFileSync(`${OUT}favicon-32.png`, png(grid, 32));
// iPhone : fond parchemin (les icônes transparentes y deviennent noires), marge autour.
writeFileSync(`${OUT}apple-touch-icon.png`, png(grid, 180, PARCHMENT, 26));
writeFileSync(`${OUT}icon-512.png`, png(grid, 512, PARCHMENT, 64));
console.log(grid.map((r) => r.join('')).join('\n'));
