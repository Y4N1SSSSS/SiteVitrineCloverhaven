// Rend motion.html en vidéo MP4 (1080 × 1920, 30 images/s, H.264) avec Chromium et ffmpeg.
// Depuis la racine du dépôt (Playwright y est installé) :
//   node site-internet/video/render.mjs              → site-internet/video/cloverhaven-presentation.mp4
//   node site-internet/video/render.mjs --apercu 2,6,10  → quelques images PNG pour vérifier
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from '@playwright/test';

const FPS = 30;
const HERE = fileURLToPath(new URL('.', import.meta.url));
const OUT = join(HERE, 'cloverhaven-presentation.mp4');
const POSTER = join(HERE, 'cloverhaven-presentation.jpg');

const previewArg = process.argv.indexOf('--apercu');
const preview = previewArg > 0 ? process.argv[previewArg + 1].split(',').map(Number) : null;

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 1080, height: 1920 },
  deviceScaleFactor: 1,
});
await page.addInitScript(() => {
  window.__RENDERING__ = true;
});
await page.goto(pathToFileURL(join(HERE, 'motion.html')).href);
await page.evaluate(() => window.ready);
const duration = await page.evaluate(() => window.DURATION);
const stage = page.locator('#stage');

const shoot = async (t, path, type = 'jpeg') => {
  await page.evaluate((time) => window.render(time), t);
  await stage.screenshot({ path, type, ...(type === 'jpeg' ? { quality: 95 } : {}) });
};

if (preview) {
  for (const t of preview) await shoot(t, join(HERE, `apercu-${t}s.png`), 'png');
  console.log(`Aperçus : ${preview.map((t) => `apercu-${t}s.png`).join(', ')}`);
} else {
  const dir = mkdtempSync(join(tmpdir(), 'cloverhaven-video-'));
  const frames = Math.round(duration * FPS);
  for (let i = 0; i < frames; i++) {
    await shoot(i / FPS, join(dir, `${String(i).padStart(5, '0')}.jpg`));
    if (i % 60 === 0) process.stdout.write(`\rimages : ${i}/${frames}`);
  }
  process.stdout.write(`\rimages : ${frames}/${frames}\n`);
  // H.264 + yuv420p : lu partout (TikTok, Instagram, navigateurs, téléphones).
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(FPS),
    '-i',
    join(dir, '%05d.jpg'),
    // Images JPEG en couleurs « pleine plage » → plage vidéo standard, sinon couleurs délavées.
    '-vf',
    'scale=in_range=full:out_range=limited,format=yuv420p',
    '-color_range',
    'tv',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '18',
    '-movflags',
    '+faststart',
    OUT,
  ]);
  // Image d'aperçu (affiche) : la carte de fin.
  await shoot(duration - 1, POSTER);
  rmSync(dir, { recursive: true, force: true });
  console.log(`Vidéo : ${OUT}`);
}
await browser.close();
