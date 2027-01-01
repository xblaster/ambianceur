# Ambianceur

Cinq jeux de soirée en PWA, sur https://ambianceur.com. L'hôte crée une salle (code à 4 lettres, QR ou lien), choisit le jeu, et peut en changer entre deux parties sans que personne ne ressaisisse le code.

- **Ambianceur** (dès 3 joueurs) : « Qui de nous… ? » et « Est-ce que tu… ? », réponses secrètes, seuls les totaux sont révélés.
- **Blind test** (dès 2) : 1 362 morceaux, 13 thèmes. *À choix* (quatre propositions, points à la rapidité) ou *au buzzer* (l'hôte arbitre). Le son sort du téléphone de l'hôte ; les autres peuvent l'activer chez eux pour jouer à distance.
- **Undercover** (dès 3) : un mot secret par joueur, des Undercover et un Mister White (dès 5), indices, votes, points cumulés sur la soirée.
- **Longueur d'onde** (dès 3) : le guide voit une cible entre deux extrêmes et donne un indice ; les autres placent leur curseur.
- **Bluff** (dès 3) : une question insolite, chacun invente une réponse, puis cherche la vraie parmi les mensonges (règles : `shared/src/bluff.ts`, questions : `shared/src/bluff-cards.ts`).

`/blind/` garde le blind test sur **un seul téléphone**, sans salle (avec Spotify Premium en option).

Pas de compte (pseudo + emoji mémorisés sur l'appareil), pas de base de données : une partie vit en mémoire dans un Durable Object Cloudflare et disparaît quand tout le monde est parti.

Spécifications et choix techniques : `openspec/changes/bootstrap-ambianceur-game/` (proposal, specs, design).

## Structure

| Dossier   | Contenu                                                                                     |
| --------- | ------------------------------------------------------------------------------------------- |
| `shared/` | Protocole, validation, logique de jeu pure (`reduce`), 798 questions en 20 packs (`questions.json`), `blind.ts` + `blind/` (morceaux, tirage, thèmes), `undercover.ts` + `words.ts` (paires de mots) |
| `server/` | Worker Cloudflare : API de création de salle + Durable Object `Room` (PartyServer)           |
| `app/`    | PWA React + Vite ; `blind/` : page du blind test sur un seul téléphone |
| `e2e/`    | Tests de bout en bout Playwright (plusieurs « téléphones » simulés)                         |

## Prérequis

- Node.js 22+ et pnpm 11 (`corepack enable` ou `npm i -g pnpm`)
- Un compte Cloudflare (gratuit) pour déployer

## Lancer en local

```sh
pnpm install
pnpm dev
```

- App (Vite, rechargement à chaud) : http://localhost:5173
- Worker + salles : http://localhost:8787 (Vite y redirige `/api` et `/parties`)

`pnpm dev` construit d'abord l'app une fois, car le Worker sert `app/dist`.

Pour tester sur de vrais téléphones du même Wi-Fi : `pnpm --filter @ambianceur/app dev --host`, puis ouvrir `http://<ip-du-pc>:5173`. Le partage natif, le presse-papiers et le service worker exigent HTTPS hors `localhost` : pour un test complet, utiliser l'URL déployée.

## Tests

```sh
pnpm test        # Jest (shared, app) + Vitest dans le runtime Workers (server)
pnpm typecheck   # TypeScript strict sur les trois paquets
pnpm e2e         # Playwright : partie complète à 4 joueurs, reconnexion, PWA hors ligne
```

Pour jouer les mêmes tests contre un déploiement : `E2E_BASE_URL=https://ambianceur.com pnpm e2e`.

Avant le premier `pnpm e2e` : `pnpm exec playwright install chromium`.

## Déployer

```sh
pnpm --filter @ambianceur/server exec wrangler login   # une seule fois
pnpm run deploy               # build de l'app + wrangler deploy (`pnpm deploy` seul est une commande pnpm)
```

L'app est servie sur **https://ambianceur.com** (`www.ambianceur.com`, déployée sur Cloudflare Workers avec Durable Objects). Retour arrière : `pnpm --filter @ambianceur/server exec wrangler rollback`.

## Modifier les questions et les packs

Les questions sont dans `shared/src/questions.json` (`id`, `pack` parmi les 20 thèmes : `classique`, `profiler`, `survie`, `dilemmes`, `ego`, `travail`, `voyage`, `pop`, `secrets`, `couple`, `nocturne`, `piment`, `geek`, `gore`, `divas`, `complot`, `bouffe`, `animaux`, `beauf`, `moyenage`, `category` parmi `soft`, `fun`, `perso`, `coquin`, `type` parmi `vote`, `yesno`). `pnpm test` vérifie le format, l'unicité et le minimum de 30 questions par catégorie et par pack.

Les 3 premières manches servent d'échauffement (`soft` / `fun`), puis les joueurs votent en direct et l'hôte tranche le thème par blocs de 10 questions.

## Blind test et Undercover

- **Extraits** : seul l'appareil de l'hôte interroge l'API iTunes (environ 20 recherches/min par IP), lance le son, puis envoie l'adresse au serveur, qui n'accepte que les domaines audio d'Apple. Le chrono part avec la musique. Extrait introuvable : morceau remplacé ; 5 échecs de suite : la partie s'arrête.
- **Secret** : la bonne réponse n'est envoyée qu'à la révélation, sauf à l'appareil de l'hôte, qui en a besoin pour chercher l'extrait. À l'Undercover, un joueur ne reçoit que son mot, jamais son rôle ; `shared/src/party.test.ts` le vérifie.
- **Téléphone verrouillé** : place, rôle et points gardés jusqu'à la fin de la partie.
- **Ajouter un morceau** : `shared/src/blind/songs.js`. **Une paire de mots** : `shared/src/words.ts`.
- **Spotify** (`/blind/` seulement) : l'URI de redirection de l'appli Spotify est `https://ambianceur.com/blind/`.

## Test réel sur téléphones

À consigner après chaque campagne de test (tâche 5.2) : appareils, navigateurs, résultats.

_Pas encore réalisé._
