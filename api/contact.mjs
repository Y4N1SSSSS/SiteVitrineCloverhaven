// Fonction Vercel : POST /api/contact. Les pages, elles, sont servies telles quelles depuis public/.
// Variables d'environnement (réglages du projet Vercel) : CONTACT_DISCORD_WEBHOOK, et/ou
// RESEND_API_KEY + CONTACT_EMAIL (+ CONTACT_FROM facultatif). Voir README.md.
import { deliverMessage } from '../lib/deliver.mjs';
import { createContactHandler } from '../lib/handler.mjs';

export default createContactHandler({
  deliver: (message) => deliverMessage(message),
  // Derrière le réseau de Vercel : la vraie adresse du visiteur est dans X-Forwarded-For.
  trustProxy: true,
});
