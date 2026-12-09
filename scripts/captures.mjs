// Captures du jeu pour le site vitrine. Depuis la racine du dépôt, jeu lancé (pnpm dev) :
//   node site-internet/scripts/captures.mjs site-internet/public/images
import { createHash, randomBytes } from 'node:crypto';
import { chromium, devices } from '@playwright/test';
import postgres from 'postgres';

process.loadEnvFile?.('.env');
const out = process.argv[2];
const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
const stamp = Date.now() % 100000;
async function link(pseudo) {
  const token = randomBytes(32).toString('base64url');
  await sql`insert into magic_link_tokens (token_hash, email, pseudo, expires_at)
    values (${createHash('sha256').update(token).digest('hex')}, ${`${pseudo.toLowerCase()}-${stamp}@cloverhaven.test`}, ${pseudo}, now() + interval '15 minutes')`;
  return `http://localhost:5173/?token=${token}`;
}
const browser = await chromium.launch();
async function player(pseudo, device) {
  const ctx = await browser.newContext({ ...device });
  await ctx.addInitScript(() => {
    localStorage.setItem('cloverhaven.helpSeen', '1');
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(pseudo, 'pageerror', e.message));
  await page.goto(await link(pseudo));
  await page.waitForSelector('canvas');
  await page.waitForFunction(() => window.__cloverhaven?.scene.isActive('Island'));
  await page.waitForTimeout(1500);
  // L'outil de dev « jour suivant » n'a pas sa place sur les images.
  await page.addStyleTag({ content: 'button[title*="Jour suivant"]{opacity:0}' });
  return page;
}
const pc = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 };
const scene = (page, key) => `window.__cloverhaven.scene.getScene('${key}')`;
async function walk(page, key, p) {
  await page.evaluate(([k, p]) => window.__cloverhaven.scene.getScene(k).walkTo(p), [key, p]);
  await page.waitForFunction(
    ([k, p]) => {
      const me = window.__cloverhaven.scene.getScene(k).me;
      return !me.moving && me.tile.x === p.x && me.tile.y === p.y;
    },
    [key, p],
    { timeout: 20000 },
  );
}
async function tap(page, key, x, y) {
  const p = await page.evaluate(
    ([k, x, y]) => {
      const cam = window.__cloverhaven.scene.getScene(k).cameras.main;
      const r = document.querySelector('canvas').getBoundingClientRect();
      return {
        x: r.left + ((x * 16 + 8 - cam.worldView.x) * cam.zoom) / devicePixelRatio,
        y: r.top + ((y * 16 + 8 - cam.worldView.y) * cam.zoom) / devicePixelRatio,
      };
    },
    [key, x, y],
  );
  await page.mouse.click(p.x, p.y);
}

// 1. La ferme : 8 cultures de 3 espèces, arrosées deux jours.
const a = await player('Capucine', pc);
const farm = await a.evaluate(
  (s) => {
    const l = eval(s).layout;
    const i = l.terrain.findIndex((t) => t === 3);
    return { x: i % l.width, y: Math.floor(i / l.width) };
  },
  scene(a, 'Island'),
);
const seeds = ['seed.carrot', 'seed.potato', 'seed.lettuce', 'seed.carrot'];
const plots = [];
for (let i = 0; i < 4; i++)
  for (const dy of [1, 3])
    plots.push({ x: farm.x + 1 + i, y: farm.y + dy, seed: seeds[(i + dy) % 4] });
for (const p of plots) {
  await walk(a, 'Island', { x: p.x, y: farm.y + 2 });
  await a.evaluate(
    ([s, p]) => {
      const sc = eval(s);
      sc.net.sendTile('till', { x: p.x, y: p.y });
      setTimeout(() => sc.net.sendSow({ x: p.x, y: p.y, seed: { itemId: p.seed } }), 300);
    },
    [scene(a, 'Island'), p],
  );
  await a.waitForTimeout(800);
}
for (let day = 0; day < 2; day++) {
  for (const p of plots) {
    await walk(a, 'Island', { x: p.x, y: farm.y + 2 });
    await a.evaluate(
      ([s, p]) => eval(s).net.sendTile('water', { x: p.x, y: p.y }),
      [scene(a, 'Island'), p],
    );
    await a.waitForTimeout(250);
  }
  await a.getByTitle(/Jour suivant/).click();
  await a.waitForTimeout(800);
}
// Arrosées le jour même : terre mouillée sur la photo.
for (const p of plots.slice(0, 4)) {
  await walk(a, 'Island', { x: p.x, y: farm.y + 2 });
  await a.evaluate(
    ([s, p]) => eval(s).net.sendTile('water', { x: p.x, y: p.y }),
    [scene(a, 'Island'), p],
  );
  await a.waitForTimeout(250);
}
await walk(a, 'Island', { x: farm.x + 5, y: farm.y + 2 });
await a.getByRole('button', { name: 'Zoomer', exact: true }).click();
await a.waitForFunction(() => window.__cloverhaven.scene.getScene('Island').cameras.main.zoom >= 3);
await a.waitForTimeout(3500);
await a.screenshot({ path: `${out}/ferme.png` });
// Gros plan sur la parcelle.
for (let i = 0; i < 2; i++) await a.getByRole('button', { name: 'Zoomer', exact: true }).click();
await a.waitForTimeout(800);
await a.screenshot({ path: `${out}/ferme-gros-plan.png` });
for (let i = 0; i < 2; i++) await a.getByRole('button', { name: 'Dézoomer' }).click();

// 2. La boutique de Margot.
await a.evaluate((s) => eval(s).enterHouse(), scene(a, 'Island'));
await a.waitForTimeout(1500);
await tap(a, 'Merchant', 5, 4);
await a.waitForTimeout(2500);
await a.screenshot({ path: `${out}/boutique.png` });

// 3. La Place : deux joueurs, une bulle et une emote.
const b = await player('Basile', devices['iPhone 13']);
const c = await player('Lou', pc);
for (const p of [b, c]) {
  const s = await p.evaluate((k) => eval(k).layout.spawn, scene(p, 'Island'));
  await walk(p, 'Island', s);
  await p.evaluate((k) => eval(k).onDock(), scene(p, 'Island'));
  await p.getByRole('button', { name: /Aller sur la Place/ }).click();
  await p.waitForFunction(() => window.__cloverhaven.scene.isActive('Archipel'));
  await p.waitForTimeout(1500);
}
const plaza = await c.evaluate(
  (k) => eval(k).layout.decor.find((d) => d.kind === 'sign-wheat'),
  scene(c, 'Archipel'),
);
await walk(c, 'Archipel', { x: plaza.x - 3, y: plaza.y + 5 });
await walk(b, 'Archipel', { x: plaza.x + 2, y: plaza.y + 4 });
await b.getByRole('textbox').fill('Bonjour ! Quelqu’un a des graines de Racinelle ?');
await b.getByRole('textbox').press('Enter');
await c.waitForTimeout(400);
await c.getByRole('button', { name: 'Saluer' }).click();
await c.waitForTimeout(700);
await c.screenshot({ path: `${out}/place.png` });
await b.screenshot({ path: `${out}/place-mobile.png` });
await browser.close();
await sql.end();
