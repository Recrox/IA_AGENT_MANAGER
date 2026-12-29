# IA_AGENT_MANAGER

Un bureau 3D dans le navigateur pour gérer ses propres agents Claude Code, inspiré du bureau virtuel de xQc
([vidéo de référence](https://www.youtube.com/watch?v=nSFzKa_uxjo)).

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
> - *Armurerie* : une batte et un pistolet, en plus des poings.
> - *Studio* : un grand écran par projet pour lancer le jeu ou le site.
>
> **Les interactions.**
> - `E` inspecter : captures d'écran, date, statut, `A`/`D` pour parcourir les rapports.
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
