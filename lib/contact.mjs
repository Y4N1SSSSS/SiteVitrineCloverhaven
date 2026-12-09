// Formulaire de contact : validation, anti-spam et enregistrement des messages.
// Aucune dépendance : seulement les modules de Node.
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';

export const SUBJECTS = {
  test: 'Je veux tester le jeu',
  news: 'Être prévenu·e de la sortie',
  presse: 'Presse ou partenariat',
  autre: 'Autre chose',
};

export const LIMITS = { name: 80, email: 254, message: 2000, minMessage: 10 };

/** Courriel plausible : une arobase, un domaine avec un point, pas d'espace. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Retire les caractères de contrôle (sauf retours à la ligne dans le message) et les espaces autour. */
function clean(value, keepNewlines = false) {
  if (typeof value !== 'string') return '';
  return value.replace(/\p{Cc}/gu, (c) => (keepNewlines && c === '\n' ? c : ' ')).trim();
}

/**
 * Valide un envoi du formulaire. Renvoie soit le message propre, soit les erreurs par champ
 * (textes affichés tels quels à côté des champs). `spam` : le piège à robots a été rempli.
 */
export function validateContact(input) {
  const data = {
    name: clean(input.name),
    email: clean(input.email).toLowerCase(),
    subject: clean(input.subject),
    message: clean(input.message, true),
  };
  const consent = input.consent === true || input.consent === 'on' || input.consent === 'true';
  // Champ invisible pour les humains : s'il est rempli, c'est un robot.
  if (clean(input.website)) return { ok: false, spam: true, errors: {} };

  const errors = {};
  if (!data.name) errors.name = 'Indiquez votre nom ou un pseudo.';
  else if (data.name.length > LIMITS.name) errors.name = `${LIMITS.name} caractères au plus.`;
  if (!EMAIL.test(data.email) || data.email.length > LIMITS.email)
    errors.email = 'Cette adresse e-mail ne semble pas valide.';
  if (!Object.hasOwn(SUBJECTS, data.subject)) errors.subject = 'Choisissez un sujet.';
  if (data.message.length < LIMITS.minMessage)
    errors.message = `Votre message est un peu court (${LIMITS.minMessage} caractères au moins).`;
  else if (data.message.length > LIMITS.message)
    errors.message = `${LIMITS.message} caractères au plus.`;
  if (!consent) errors.consent = 'Cochez la case pour que nous puissions vous répondre.';

  if (Object.keys(errors).length > 0) return { ok: false, spam: false, errors };
  return { ok: true, value: data };
}

/**
 * Limite de débit par adresse IP (en mémoire) : `max` envois par fenêtre de `windowMs`.
 * Suffisant pour un petit site sur un seul serveur.
 */
export function createRateLimiter({ max, windowMs }) {
  const hits = new Map();
  return {
    allow(key, now = Date.now()) {
      const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
      if (recent.length >= max) {
        hits.set(key, recent);
        return false;
      }
      recent.push(now);
      hits.set(key, recent);
      return true;
    },
  };
}

/** Ajoute le message au fichier (une ligne JSON par message). L'adresse IP n'est pas gardée. */
export async function saveMessage(file, message, now = new Date()) {
  const entry = { id: randomUUID(), receivedAt: now.toISOString(), ...message };
  await mkdir(dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(entry)}\n`, 'utf8');
  return entry;
}
