import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createRateLimiter, validateContact } from '../lib/contact.mjs';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import vercelContact from '../api/contact.mjs';
import { createSiteServer } from '../dev-server.mjs';
import { NotConfiguredError, deliverMessage } from '../lib/deliver.mjs';
import { SECURITY_HEADERS } from '../lib/headers.mjs';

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
      env: {},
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

describe('acheminement des messages', () => {
  const message = {
    name: 'Camille',
    email: 'c@exemple.fr',
    subject: 'test',
    message: 'Bonjour @everyone !',
  };
  const fakeFetch =
    (calls, status = 200) =>
    async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
      return { ok: status < 300, status };
    };

  it('vers un salon Discord, sans jamais déclencher de mention', async () => {
    const calls = [];
    const channels = await deliverMessage(message, {
      env: { CONTACT_DISCORD_WEBHOOK: 'https://discord.example/webhook' },
      fetchImpl: fakeFetch(calls),
    });
    assert.deepEqual(channels, ['discord']);
    assert.equal(calls[0].url, 'https://discord.example/webhook');
    assert.deepEqual(calls[0].body.allowed_mentions, { parse: [] });
    assert.equal(calls[0].body.embeds[0].description, 'Bonjour @everyone !');
  });

  it('par e-mail (Resend), avec « Répondre » vers le visiteur', async () => {
    const calls = [];
    const channels = await deliverMessage(message, {
      env: { RESEND_API_KEY: 'cle', CONTACT_EMAIL: 'moi@exemple.fr' },
      fetchImpl: fakeFetch(calls),
    });
    assert.deepEqual(channels, ['email']);
    assert.equal(calls[0].url, 'https://api.resend.com/emails');
    assert.equal(calls[0].headers.Authorization, 'Bearer cle');
    assert.deepEqual(calls[0].body.to, ['moi@exemple.fr']);
    assert.equal(calls[0].body.reply_to, 'c@exemple.fr');
  });

  it('une erreur du service est remontée (le visiteur peut réessayer)', async () => {
    await assert.rejects(
      deliverMessage(message, {
        env: { CONTACT_DISCORD_WEBHOOK: 'https://x' },
        fetchImpl: fakeFetch([], 500),
      }),
      /500/,
    );
  });

  it('en ligne sans configuration : refus explicite, rien n’est perdu en silence', async () => {
    await assert.rejects(deliverMessage(message, { env: {} }), NotConfiguredError);
  });
});

describe('déploiement Vercel', () => {
  it('vercel.json sert public/ avec les mêmes en-têtes de sécurité', () => {
    const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
    assert.equal(config.outputDirectory, 'public');
    const headers = Object.fromEntries(config.headers[0].headers.map((h) => [h.key, h.value]));
    assert.deepEqual(headers, SECURITY_HEADERS);
  });

  it('la fonction api/contact répond, et signale clairement l’absence de configuration', async () => {
    const saved = { ...process.env };
    delete process.env.CONTACT_DISCORD_WEBHOOK;
    delete process.env.RESEND_API_KEY;
    try {
      const req = Readable.from([JSON.stringify({ ...good })]);
      Object.assign(req, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.9' },
        socket: {},
      });
      const res = {
        status: 0,
        body: '',
        writeHead(status) {
          this.status = status;
        },
        end(body) {
          this.body = body;
        },
      };
      await vercelContact(req, res);
      assert.equal(res.status, 503);
      assert.match(JSON.parse(res.body).error, /pas encore relié/);
    } finally {
      process.env = saved;
    }
  });
});
