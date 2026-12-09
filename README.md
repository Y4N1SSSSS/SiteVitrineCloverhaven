# Site vitrine de Cloverhaven

Site de présentation du jeu, indépendant du jeu lui-même : pages statiques (`public/`) et un petit
serveur Node **sans aucune dépendance** (`server.mjs`) qui sert les pages et reçoit le formulaire
de contact.

## Lancer

```sh
cd site-internet
node server.mjs          # http://localhost:8080 (PORT=… pour changer de port)
node --test              # tests du formulaire et du serveur
```

Node 22 ou plus récent. Rien à installer.

## Messages reçus

Chaque message valide est ajouté à `data/messages.jsonl` (une ligne JSON par message) et signalé
dans la console du serveur. Pour les lire :

```sh
node scripts/messages.mjs
```

`data/` n'est **pas** commité : ce sont des données personnelles (voir la politique de
confidentialité). Supprimez les messages un an au plus après le dernier échange.

Le formulaire fonctionne aussi sans JavaScript (envoi classique, puis page `merci.html`).
Protections : validation côté serveur, champ piège pour les robots, 5 envois par adresse IP
et par 10 minutes, corps limité à 16 Kio. L'adresse IP n'est jamais enregistrée.

## Avant la mise en ligne

1. **Compléter les mentions légales** (`public/mentions-legales.html`) : tout ce qui est
   surligné en jaune (`class="todo"`) — éditeur, contact, directeur de la publication,
   hébergeur, transfert hors UE.
2. Servir le site en **HTTPS** (derrière un proxy, lancer avec `TRUST_PROXY=1` pour que la
   limite de débit utilise la vraie adresse du visiteur).
3. Licences des graphismes : les captures montrent des sprites de Kenmi (version gratuite :
   usage **non commercial**, crédit obligatoire) et d'Anokolisa. Le crédit est en pied de page
   et dans les mentions légales. Si le jeu devient payant, acheter la licence commerciale de
   Kenmi (voir `assets/vendor/README.md`) avant de garder ces images.

## Régénérer les images

- Favicon (trèfle en pixel art) : `node scripts/favicon.mjs`
- Captures du jeu : depuis la racine du dépôt, jeu lancé avec `pnpm dev` :
  `node site-internet/scripts/captures.mjs site-internet/public/images`

## Vidéo de présentation (motion design)

`video/cloverhaven-presentation.mp4` : 26 s, verticale 1080 × 1920 (TikTok, Reels, Shorts),
30 images/s, H.264, sans son (à ajouter dans l'application de publication : une musique douce
de leur bibliothèque). `video/cloverhaven-presentation.jpg` sert d'image de couverture.

Six scènes : le trèfle et le nom, « Cultivez votre île » (les vraies cultures du jeu poussent),
« Croisez des plantes rares » (carotte + pomme de terre → Racinelle), « Retrouvez vos amis »
(la Place), « Tout est sur le site » (le site défile dans un téléphone jusqu'au formulaire),
puis l'appel à l'action.

- L'animation est une page HTML pilotée image par image : `video/motion.html`
  (aperçu dans un navigateur, ou figé à un instant avec `?t=12`).
- Rendu (depuis la racine du dépôt, ffmpeg requis) : `node site-internet/video/render.mjs`
  ou `--apercu 2,8,14` pour quelques images de contrôle.
- Sprites extraits de l'atlas du jeu : `node site-internet/video/sprites.mjs`.
