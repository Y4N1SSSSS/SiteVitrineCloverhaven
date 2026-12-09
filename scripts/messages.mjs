// Affiche les messages reçus par le formulaire de contact (data/messages.jsonl).
//   node site-internet/scripts/messages.mjs
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const file = fileURLToPath(new URL('../data/messages.jsonl', import.meta.url));
const raw = await readFile(file, 'utf8').catch(() => '');
const messages = raw
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));
if (messages.length === 0) console.log('Aucun message pour l’instant.');
for (const m of messages) {
  const date = new Date(m.receivedAt).toLocaleString('fr-FR');
  console.log(`\n— ${date} · ${m.name} <${m.email}> · ${m.subject}\n${m.message}`);
}
