// Point d'entrée du formulaire (POST /api/contact), commun à la fonction Vercel et au serveur local.
// Fonctionne avec la requête Node brute : le corps est lu ici, sans dépendance.
import { NotConfiguredError } from './deliver.mjs';
import { createRateLimiter, validateContact } from './contact.mjs';
import { SECURITY_HEADERS } from './headers.mjs';

const MAX_BODY = 16 * 1024;

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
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
      chunks.push(Buffer.from(chunk));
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

/**
 * Crée le gestionnaire du formulaire.
 * - `deliver(message)` achemine un message valide (voir deliver.mjs) ;
 * - `trustProxy` : prendre l'adresse du visiteur dans X-Forwarded-For (Vercel, proxy) ;
 * - `rateLimit` : envois autorisés par adresse et par fenêtre.
 */
export function createContactHandler({
  deliver,
  trustProxy = false,
  rateLimit = { max: 5, windowMs: 10 * 60_000 },
  log = console.log,
}) {
  const limiter = createRateLimiter(rateLimit);

  return async function contact(req, res) {
    if (req.method !== 'POST') return send(res, 405, '', { Allow: 'POST' });
    const type = req.headers['content-type'] ?? '';
    // Sans JavaScript, le navigateur envoie un formulaire classique : on répond par une page.
    const wantsJson = type.includes('application/json');
    const ok = () =>
      wantsJson
        ? send(res, 200, JSON.stringify({ ok: true }), {
            'Content-Type': 'application/json; charset=utf-8',
          })
        : send(res, 303, '', { Location: '/merci.html' });
    const fail = (status, data) =>
      wantsJson
        ? send(res, status, JSON.stringify({ ok: false, ...data }), {
            'Content-Type': 'application/json; charset=utf-8',
          })
        : send(res, 303, '', { Location: '/?envoi=erreur#contact' });

    const ip =
      (trustProxy &&
        String(req.headers['x-forwarded-for'] ?? '')
          .split(',')[0]
          .trim()) ||
      req.socket?.remoteAddress ||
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
    if (result.spam) return ok();
    if (!result.ok) return fail(400, { errors: result.errors });

    try {
      const channels = await deliver(result.value);
      log(
        `[contact] message de ${result.value.name} (${result.value.subject}) → ${channels.join(', ')}`,
      );
    } catch (err) {
      console.error('[contact]', err instanceof Error ? err.message : err);
      const notReady = err instanceof NotConfiguredError;
      return fail(notReady ? 503 : 502, {
        error: notReady
          ? 'Le formulaire n’est pas encore relié à une boîte de réception. Réessayez bientôt.'
          : 'Le message n’a pas pu être transmis. Réessayez dans un instant.',
      });
    }
    return ok();
  };
}
