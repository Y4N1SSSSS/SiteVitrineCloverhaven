// Site vitrine de Cloverhaven : sert les pages de `public/` et reçoit le formulaire de contact.
// Sans dépendance : `node server.mjs` (PORT=8080 par défaut).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRateLimiter, saveMessage, validateContact } from './lib/contact.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = resolve(ROOT, 'public');
const DEFAULT_MESSAGES = resolve(ROOT, 'data', 'messages.jsonl');
const MAX_BODY = 16 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

/** En-têtes de sécurité : rien d'extérieur n'est chargé, aucun cookie, pas d'intégration en iframe. */
const SECURITY = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY, ...headers });
  res.end(body);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), { 'Content-Type': 'application/json; charset=utf-8' });
}

/** Lit le corps de la requête (16 Kio au plus). */
function readBody(req) {
  return new Promise((ok, fail) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        fail(Object.assign(new Error('trop gros'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => ok(Buffer.concat(chunks).toString('utf8')));
    req.on('error', fail);
  });
}

function parseBody(raw, type) {
  if (type.includes('application/json')) {
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : {};
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

async function serveStatic(req, res, pathname) {
  let path = decodeURIComponent(pathname);
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(PUBLIC, path));
  if (!file.startsWith(PUBLIC)) return send(res, 403, 'Interdit');
  try {
    const info = await stat(file);
    if (!info.isFile()) throw new Error('pas un fichier');
    const type = TYPES[extname(file)] ?? 'application/octet-stream';
    const cache = type.startsWith('image/') ? 'public, max-age=604800' : 'no-cache';
    const body = req.method === 'HEAD' ? undefined : await readFile(file);
    return send(res, 200, body, { 'Content-Type': type, 'Cache-Control': cache });
  } catch {
    const page = await readFile(join(PUBLIC, '404.html')).catch(() => 'Page introuvable');
    return send(res, 404, page, { 'Content-Type': TYPES['.html'] });
  }
}

/**
 * Crée le serveur. Options (pour les tests) : fichier des messages, limite de débit,
 * confiance dans l'en-tête X-Forwarded-For (derrière un proxy).
 */
export function createSiteServer({
  messagesFile = DEFAULT_MESSAGES,
  rateLimit = { max: 5, windowMs: 10 * 60_000 },
  trustProxy = process.env.TRUST_PROXY === '1',
  log = console.log,
} = {}) {
  const limiter = createRateLimiter(rateLimit);

  async function contact(req, res) {
    const type = req.headers['content-type'] ?? '';
    // Sans JavaScript, le navigateur envoie un formulaire classique : on répond par une page.
    const wantsJson = type.includes('application/json');
    const fail = (status, data) =>
      wantsJson
        ? sendJson(res, status, { ok: false, ...data })
        : send(res, 303, '', { Location: '/?envoi=erreur#contact' });

    const ip =
      (trustProxy &&
        String(req.headers['x-forwarded-for'] ?? '')
          .split(',')[0]
          .trim()) ||
      req.socket.remoteAddress ||
      'inconnu';
    if (!limiter.allow(ip))
      return fail(429, { error: 'Trop de messages envoyés. Réessayez dans quelques minutes.' });

    let input;
    try {
      input = parseBody(await readBody(req), type);
    } catch (err) {
      return fail(err.status ?? 400, { error: 'Envoi illisible. Réessayez.' });
    }
    const result = validateContact(input);
    // Robot : on fait comme si tout allait bien, sans rien garder.
    if (result.spam)
      return wantsJson
        ? sendJson(res, 200, { ok: true })
        : send(res, 303, '', { Location: '/merci.html' });
    if (!result.ok) return fail(400, { errors: result.errors });

    try {
      const entry = await saveMessage(messagesFile, result.value);
      log(`[contact] message de ${entry.name} <${entry.email}> (${entry.subject})`);
    } catch (err) {
      console.error('[contact] enregistrement impossible', err);
      return fail(500, { error: 'Le message n’a pas pu être enregistré. Réessayez plus tard.' });
    }
    return wantsJson
      ? sendJson(res, 200, { ok: true })
      : send(res, 303, '', { Location: '/merci.html' });
  }

  return createServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (pathname === '/api/contact') {
        if (req.method !== 'POST') return send(res, 405, '', { Allow: 'POST' });
        return await contact(req, res);
      }
      if (req.method !== 'GET' && req.method !== 'HEAD')
        return send(res, 405, '', { Allow: 'GET, HEAD' });
      return await serveStatic(req, res, pathname);
    } catch (err) {
      console.error('[site]', err);
      if (!res.headersSent) send(res, 500, 'Erreur du serveur');
    }
  });
}

// Lancé directement : on écoute.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 8080);
  const host = process.env.HOST ?? '0.0.0.0';
  createSiteServer().listen(port, host, () => {
    console.log(`Site vitrine Cloverhaven : http://localhost:${port}`);
  });
}
