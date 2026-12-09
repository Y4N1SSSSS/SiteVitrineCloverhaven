// Serveur LOCAL du site vitrine (développement, ou hébergement sur un serveur classique) :
// sert les pages de `public/` et le formulaire, avec le même code que la fonction Vercel.
// Sans dépendance : `node dev-server.mjs` (PORT=8080 par défaut). Sur Vercel, ce fichier
// n'est pas utilisé (voir vercel.json et api/contact.mjs).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deliverMessage } from './lib/deliver.mjs';
import { createContactHandler } from './lib/handler.mjs';
import { SECURITY_HEADERS } from './lib/headers.mjs';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PUBLIC = resolve(ROOT, 'public');
const DEFAULT_MESSAGES = resolve(ROOT, 'data', 'messages.jsonl');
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

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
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
 * Crée le serveur local. Options (pour les tests) : fichier des messages, limite de débit,
 * environnement (canaux d'acheminement), confiance dans l'en-tête X-Forwarded-For.
 * Sans Discord ni e-mail configurés, les messages sont écrits dans `data/messages.jsonl`.
 */
export function createSiteServer({
  messagesFile = DEFAULT_MESSAGES,
  rateLimit,
  env = process.env,
  fetchImpl = fetch,
  trustProxy = process.env.TRUST_PROXY === '1',
  log = console.log,
} = {}) {
  const contact = createContactHandler({
    deliver: (message) => deliverMessage(message, { env, fetchImpl, file: messagesFile }),
    trustProxy,
    log,
    ...(rateLimit ? { rateLimit } : {}),
  });

  return createServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    try {
      if (pathname === '/api/contact') return await contact(req, res);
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
