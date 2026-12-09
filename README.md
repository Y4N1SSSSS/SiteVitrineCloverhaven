# Site vitrine de Cloverhaven

Site de présentation du jeu, indépendant du jeu lui-même, **sans aucune dépendance** :

- `public/` : les pages, servies telles quelles (statique) ;
- `api/contact.mjs` : la fonction du formulaire sur Vercel ;
- `lib/` : validation, anti-spam, acheminement des messages (commun à Vercel et au local) ;
- `dev-server.mjs` : serveur local (développement, ou hébergement sur un serveur classique).

## Lancer en local

```sh
cd site-internet
node dev-server.mjs      # http://localhost:8080 (PORT=… pour changer de port)
node --test              # tests du formulaire, de l'acheminement et de la config Vercel
```

Node 22 ou plus récent. Rien à installer. En local, sans configuration, les messages sont écrits
dans `data/messages.jsonl` (non commité) : `node scripts/messages.mjs` pour les lire.

## Mettre en ligne sur Vercel

1. Le dépôt (ou le dossier choisi comme **Root Directory** dans Vercel) doit contenir ce dossier
   tel quel : `vercel.json`, `api/`, `lib/`, `public/`… Preset de framework : **Other**, sans
   commande de build. Vercel sert `public/` et crée la fonction `/api/contact`.
2. Dire où envoyer les messages (Vercel → projet → Settings → Environment Variables), puis
   redéployer. Au moins l'un des deux :
   - **Salon Discord** (le plus simple) : dans Discord, Paramètres du salon → Intégrations →
     Webhooks → Nouveau webhook → Copier l'URL du webhook ; la coller dans
     `CONTACT_DISCORD_WEBHOOK`. Chaque message arrive dans le salon.
   - **E-mail** avec [Resend](https://resend.com) (offre gratuite) : `RESEND_API_KEY` et
     `CONTACT_EMAIL` (l'adresse qui reçoit). Sans domaine vérifié chez Resend, l'expéditeur
     par défaut ne peut écrire qu'à l'adresse du compte Resend ; avec un domaine, régler
     `CONTACT_FROM` (ex. `Cloverhaven <contact@votre-domaine.fr>`). « Répondre » écrit au visiteur.
3. Tant que rien n'est configuré, le formulaire répond poliment qu'il n'est pas encore relié
   (rien n'est perdu en silence) ; l'erreur apparaît dans les journaux Vercel.

Modèle des variables : `.env.example`. Les en-têtes de sécurité (CSP stricte, aucun cookie, aucune
ressource tierce) sont dans `lib/headers.mjs` et recopiés dans `vercel.json` (un test vérifie
qu'ils restent identiques). `.vercelignore` écarte la vidéo, les tests et les outils.

Protections du formulaire : validation côté serveur, champ piège pour les robots, 5 envois par
adresse IP et par 10 minutes, corps limité à 16 Kio. L'adresse IP n'est jamais conservée. Le
formulaire fonctionne aussi sans JavaScript (envoi classique, puis page `merci.html`).

## Avant l'ouverture au public

1. **Compléter les mentions légales** (`public/mentions-legales.html`) : tout ce qui est
   surligné en jaune (`class="todo"`) — éditeur, contact, directeur de la publication,
   hébergeur (pour Vercel : Vercel Inc., 440 N Barranca Ave #4133, Covina, CA 91723, États-Unis)
   et transfert hors UE (Vercel, Discord et Resend sont des services américains : à indiquer
   dans la politique de confidentialité).
2. Licences des graphismes : les captures montrent des sprites de Kenmi (version gratuite :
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
