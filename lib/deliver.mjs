// Acheminement des messages du formulaire. En ligne (Vercel), aucun disque durable : le message
// est envoyé dans un salon Discord (webhook) et/ou par e-mail (Resend), selon les variables
// d'environnement. En local, sans configuration, il est écrit dans un fichier.
import { SUBJECTS, saveMessage } from './contact.mjs';

export class NotConfiguredError extends Error {
  constructor() {
    super(
      'Aucun moyen d’acheminer les messages : configurez CONTACT_DISCORD_WEBHOOK ou RESEND_API_KEY + CONTACT_EMAIL.',
    );
  }
}

const cut = (text, max) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Salon Discord : un encart par message. Aucune mention (@everyone…) n'est jamais déclenchée. */
async function toDiscord(url, entry, fetchImpl) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: 'Cloverhaven — site',
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: cut(`✉️ ${SUBJECTS[entry.subject] ?? entry.subject}`, 256),
          description: cut(entry.message, 4000),
          color: 0x6ea35a,
          fields: [
            { name: 'Nom', value: cut(entry.name, 1024), inline: true },
            { name: 'E-mail', value: cut(entry.email, 1024), inline: true },
          ],
          timestamp: entry.receivedAt,
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Discord a répondu ${res.status}`);
}

/** E-mail via l'API de Resend ; « Répondre » écrit directement au visiteur. */
async function toEmail(env, entry, fetchImpl) {
  const res = await fetchImpl('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: env.CONTACT_FROM || 'Cloverhaven <onboarding@resend.dev>',
      to: [env.CONTACT_EMAIL],
      reply_to: entry.email,
      subject: cut(
        `[Cloverhaven] ${SUBJECTS[entry.subject] ?? entry.subject} — ${entry.name}`,
        200,
      ),
      text: `${entry.message}\n\n—\n${entry.name} <${entry.email}>\nReçu le ${entry.receivedAt}`,
    }),
  });
  if (!res.ok) throw new Error(`Resend a répondu ${res.status}`);
}

/**
 * Achemine un message validé. Renvoie les canaux utilisés (« discord », « email », « fichier »).
 * Sans aucun canal configuré ni fichier (en ligne), lève NotConfiguredError.
 */
export async function deliverMessage(
  message,
  { env = process.env, fetchImpl = fetch, file, now = new Date() } = {},
) {
  const entry = { ...message, receivedAt: now.toISOString() };
  const channels = [];
  if (env.CONTACT_DISCORD_WEBHOOK) {
    await toDiscord(env.CONTACT_DISCORD_WEBHOOK, entry, fetchImpl);
    channels.push('discord');
  }
  if (env.RESEND_API_KEY && env.CONTACT_EMAIL) {
    await toEmail(env, entry, fetchImpl);
    channels.push('email');
  }
  if (channels.length === 0) {
    if (!file) throw new NotConfiguredError();
    await saveMessage(file, message, now);
    channels.push('fichier');
  }
  return channels;
}
