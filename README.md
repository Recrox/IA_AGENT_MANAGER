# IA_AGENT_MANAGER

Un bureau 3D dans le navigateur pour gérer ses propres agents Claude Code, inspiré du bureau virtuel de xQc
([vidéo de référence](https://www.youtube.com/watch?v=nSFzKa_uxjo)).

![Le bullpen, avec les agents à leur poste](docs/bullpen.jpg)

![Une réunion avec quatre agents](docs/reunion.jpg)

## Démarrer

Il faut [Node.js](https://nodejs.org) 22 ou plus et [Claude Code](https://claude.com/claude-code) installé et connecté.

```sh
npm install
npm start
```

Ouvrez ensuite http://localhost:4317. La page demande quel bureau ouvrir : vos vrais agents, ou une démo avec de faux agents qui ne consomme rien.
Dans le vôtre, approchez-vous d'un poste libre et appuyez sur `E` pour recruter.
Tout est prérempli : les projets sont les dépôts Git rangés à côté de ce dossier, avec leur adresse de développement détectée, et le modèle est Opus 5.6 en effort élevé. Il ne reste qu'à écrire la consigne.
`Échap` met en pause et permet de changer de bureau.

| Touche | Action |
|---|---|
| `Z` `Q` `S` `D`, `Maj` | Marcher, courir |
| `E` | Inspecter un agent, recruter, prendre une arme, lancer un projet |
| `F` | Parler : progrès, blocages, revue de code, challenger, féliciter, autonomie, effort, consigne écrite |
| `V` maintenu | Pendant une conversation, dicter au micro ; relâcher envoie la consigne |
| `C` | Inviter en réunion, ou renvoyer à son poste |
| `Tab` | Annuaire : aller voir, rapports, interrompre, licencier |
| Clic, `0` | Frapper ou tirer, ranger l'arme |
| Clic maintenu, `R` | Avec le spray : peindre, changer de couleur |
| `N` | Changer de musique, quand elle joue |
| `M` | Couper le son |

## La salle Licence

![La salle Licence, avec des données de démonstration](docs/licence.jpg)

Derrière l'entrée, trois écrans : votre abonnement, l'utilisation de la session et de la semaine avec ce qu'il reste, et les tokens consommés par chaque agent.
Anthropic ne communique que des pourcentages, pas un nombre de tokens restants. La lecture est gratuite et votre adresse e-mail n'est jamais affichée.

Claude Code ne signale pas les offres temporaires. Pour en afficher une, créez `data/offer.json` ; elle disparaît après sa date :

```json
{ "label": "x2", "until": "2027-01-03" }
```

## La salle Bourse

![La salle Bourse](docs/bourse.jpg)

À côté de la salle Licence : le S&P 500, D-Wave, NVIDIA, Apple, Tesla, Anthropic et SpaceX, relus toutes les 15 secondes tant que vous êtes sur place.
`E` devant le grand écran ouvre l'explorateur : cherchez n'importe quelle action, indice, fonds ou cryptomonnaie, sur une séance ou jusqu'à 5 ans. `C` change la période, `L` remplace un des huit écrans.

Les cours viennent de Yahoo Finance, sans compte ni clé. Seuls les symboles et les mots cherchés lui sont envoyés. Ce service n'est pas officiel : il peut changer ou s'arrêter.

## Depuis Internet

Les agents restent sur votre PC : Claude Code et vos dossiers y sont. Un Worker Cloudflare (`cloud/`) sert la page de connexion et relaie le bureau. C'est le PC qui appelle le Worker (`relay.js`), donc aucun port n'est à ouvrir, mais il doit être allumé avec `npm start` lancé.

L'entrée demande un mot de passe, sans distinction entre majuscules et minuscules. Après 5 erreurs en une heure, l'adresse est bloquée. Une connexion dure 30 jours, sauf si vous cliquez sur « Se déconnecter » dans le menu `Échap`.

Quiconque connaît ce mot de passe peut faire travailler vos agents, donc lancer des programmes sur ce PC : choisissez-le long et gardez-le pour vous. Pour le changer, relancez la commande `PASSWORD` ci-dessous ; tout le monde est alors déconnecté.

Installation, une seule fois :

```sh
npx wrangler login
npm run deploy
npx wrangler secret put RELAY_KEY --config cloud/wrangler.toml   # une longue clé aléatoire
npx wrangler secret put PASSWORD --config cloud/wrangler.toml    # le mot de passe d'entrée
```

puis `data/online.json`, avec l'adresse affichée et la même clé :

```json
{ "url": "https://ia-agent-manager.<compte>.workers.dev", "key": "la clé" }
```

Supprimez ce fichier, ou lancez avec `ONLINE=0`, pour rester hors ligne. Après une modification de `cloud/`, relancez `npm run deploy`.

## Bon à savoir

- **Coût.** Une consigne, « Revue de code » et « Challenger » lancent un vrai tour de Claude. « Progrès », « Blocages » et « Féliciter » ne consomment rien.
- **Autonomie.** *Modifie les fichiers* : les commandes non autorisées sont refusées et l'agent lève la main. *Auto* : Claude Code décide lui-même des commandes sûres. *Lecture seule* : rien n'est modifié.
- **Effort.** De *Faible* à *Maximum* : plus il est haut, plus l'agent réfléchit, prend de temps et consomme de quota. Il se choisit au recrutement et se change en conversation avec `7`.
- **Micro.** Il fonctionne dans Chrome et Edge. La voix est reconnue sur votre machine quand le navigateur le permet, sinon par son service en ligne (Google ou Microsoft) ; l'écran indique lequel est utilisé.
- **Même dossier.** Deux agents du même projet travaillent dans le même dossier et peuvent se gêner. Donnez-leur des fichiers distincts, ou un projet par copie du dépôt.
- **Données.** L'équipe et ses rapports sont dans `data/`, qui n'est jamais envoyé sur Git.
- **Réglages.** `PORT` change le port, `CLAUDE_BIN` indique où se trouve Claude Code.

## Versions

À chaque push sur `main`, GitHub lance les tests, calcule la version, met à jour `CHANGELOG.md` et publie une release.
Le message de commit décide : `fix:` pour un correctif, `feat:` pour une nouveauté, `BREAKING CHANGE:` pour une rupture.
Faites `git pull` avant de reprendre le travail, car la release ajoute un commit.

## Le prompt

> Construis, dans le navigateur, un bureau virtuel 3D à la première personne pour gérer mes propres agents IA,
> le plus proche possible de celui de xQc. Ne t'arrête pas avant que tout fonctionne et soit vérifié dans un vrai navigateur.
>
> **De vrais agents.** Chaque employé est une vraie session Claude Code lancée en local : il a un nom, un rôle,
> un projet (un dossier) et un poste. Je peux recruter, donner une consigne, discuter, interrompre et licencier.
> Son écran, son statut et ses rapports viennent de son vrai travail, jamais de fausses données.
>
> **Les lieux.** Moquette bleue, murs blancs à panneaux, plafond sombre à dalles lumineuses, cloisons bleu nuit.
> - *Bullpen* : les postes, avec un panneau nom / rôle au-dessus de chaque cloison, écran, tour PC, plante.
> - *Salle de réunion* : un pupitre « Convoquer une réunion », une table, quatre places, un écran.
> - *Armurerie* : une batte, un pistolet, un bazooka et un spray de peinture, en plus des poings.
> - *Massage* : une masseuse, une table et des bougies, pour souffler pendant que les agents travaillent.
> - *Bourse* : les courbes en direct du S&P 500, de D-Wave, NVIDIA, Apple, Tesla, Anthropic et SpaceX, et un explorateur pour toutes les autres valeurs.
> - *Terrasse* : vue sur la mer au couchant, un bar qui sert des cocktails, des transats, une piste de danse et un juke-box (house, hardstyle, hardcore, lo-fi, synthwave) avec réglage du volume.
> - *Des chats* se promènent, s'assoient, dorment, miaulent, ronronnent quand on les caresse, et s'enfuient aux explosions.
> - *Studio* : un grand écran par projet pour lancer le jeu ou le site.
> - *Licence* : l'abonnement Claude, ce qu'il reste de chaque limite et les tokens consommés par l'équipe.
>
> **Les interactions.**
> - `E` inspecter : captures d'écran, date, statut, `←`/`→` pour parcourir les rapports.
> - `F` parler : 1 Progrès, 2 Blocages, 3 Revue de code, 4 Challenger, 5 Féliciter, ou une consigne libre.
> - `C` inviter en réunion : l'agent se lève et marche jusqu'à sa place.
> - `Tab` annuaire de tous les agents.
> - Frapper un agent le fait réagir (« Hé ! Arrête ! »), sans jamais toucher à son travail.
>
> **Performance.** 60 images par seconde avec 24 agents : géométries fusionnées et instanciées, un seul appel de
> rendu par personnage, ombres statiques, résolution adaptative. Un agent au repos ne consomme aucun processus.
>
> **Simplicité et sécurité.** Pas d'étape de build, une seule dépendance (three.js). Le serveur n'écoute que sur
> `127.0.0.1` et refuse les requêtes venant d'autres sites, puisqu'il peut lancer des agents.
