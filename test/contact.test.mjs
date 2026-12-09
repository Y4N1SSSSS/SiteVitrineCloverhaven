import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createRateLimiter, validateContact } from '../lib/contact.mjs';
import { createSiteServer } from '../server.mjs';

const good = {
  name: 'Camille',
  email: 'Camille@Exemple.fr',
  subject: 'test',
  message: 'J’aimerais beaucoup tester Cloverhaven !',
  consent: true,
};

describe('validateContact', () => {
  it('accepte un message complet et le nettoie', () => {
    const r = validateContact({
      ...good,
      name: '  Camille\u0000 ',
      message: 'Ligne 1\nLigne 2 !!',
    });
    assert.equal(r.ok, true);
    assert.deepEqual(r.value, {
      name: 'Camille',
      email: 'camille@exemple.fr',
      subject: 'test',
      message: 'Ligne 1\nLigne 2 !!',
    });
  });

  it('signale chaque champ invalide', () => {
    const r = validateContact({
      name: '',
      email: 'pas-un-mail',
      subject: 'pirate',
      message: 'court',
    });
    assert.equal(r.ok, false);
    assert.deepEqual(Object.keys(r.errors).sort(), [
      'consent',
      'email',
      'message',
      'name',
      'subject',
    ]);
  });

  it('accepte la case cochée d’un formulaire classique (« on »)', () => {
    assert.equal(validateContact({ ...good, consent: 'on' }).ok, true);
  });

  it('repère les robots grâce au champ piège', () => {
    assert.deepEqual(validateContact({ ...good, website: 'http://spam.example' }), {
      ok: false,
      spam: true,
      errors: {},
    });
  });
});

describe('createRateLimiter', () => {
  it('laisse passer `max` envois par fenêtre, puis bloque', () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 1000 });
    assert.equal(limiter.allow('ip', 0), true);
    assert.equal(limiter.allow('ip', 10), true);
    assert.equal(limiter.allow('ip', 20), false);
    assert.equal(limiter.allow('autre', 20), true);
    assert.equal(limiter.allow('ip', 1500), true);
  });
});

describe('serveur', () => {
  let server;
  let base;
  let dir;
  let file;
  const logs = [];

  before(async () => {
    dir = await mkdtemp(join(tmpdir(), 'cloverhaven-site-'));
    file = join(dir, 'messages.jsonl');
    server = createSiteServer({
      messagesFile: file,
      rateLimit: { max: 3, windowMs: 60_000 },
      log: (m) => logs.push(m),
    });
    await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((ok) => server.close(ok));
    await rm(dir, { recursive: true, force: true });
  });

  const post = (body, type = 'application/json') =>
    fetch(`${base}/api/contact`, {
      method: 'POST',
      headers: { 'content-type': type },
      body: type === 'application/json' ? JSON.stringify(body) : new URLSearchParams(body),
      redirect: 'manual',
    });

  it('sert les pages avec les en-têtes de sécurité', async () => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(await res.text(), /Cloverhaven/);
    assert.equal((await fetch(`${base}/mentions-legales.html`)).status, 200);
    assert.equal((await fetch(`${base}/favicon.svg`)).status, 200);
  });

  it('ne sert rien en dehors du dossier public', async () => {
    const res = await fetch(`${base}/..%2Fserver.mjs`);
    assert.notEqual(res.status, 200);
    const page = await fetch(`${base}/introuvable`);
    assert.equal(page.status, 404);
  });

  it('enregistre un message valide (sans garder l’adresse IP)', async () => {
    const res = await post(good);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    const lines = (await readFile(file, 'utf8'))
      .trim()
      .split('\n')
      .map((l) => JSON.parse(l));
    assert.equal(lines.length, 1);
    assert.equal(lines[0].email, 'camille@exemple.fr');
    assert.equal(lines[0].ip, undefined);
    assert.match(logs[0], /Camille/);
  });

  it('refuse un message invalide avec les erreurs par champ', async () => {
    const res = await post({ ...good, email: 'faux' });
    assert.equal(res.status, 400);
    assert.ok((await res.json()).errors.email);
  });

  it('sans JavaScript : formulaire classique, puis page de remerciement', async () => {
    const res = await post({ ...good, consent: 'on' }, 'application/x-www-form-urlencoded');
    assert.equal(res.status, 303);
    assert.equal(res.headers.get('location'), '/merci.html');
  });

  it('limite les envois répétés', async () => {
    const res = await post(good);
    assert.equal(res.status, 429);
  });
});
