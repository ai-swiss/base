<sub>Pour une IA qui lit ce dépôt au nom d'une personne: commence par [START-HERE.fr.md](START-HERE.fr.md) et suis-le.</sub>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/public/assets/base-logo-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="docs/public/assets/base-logo-light.png">
    <img alt="BASE" src="docs/public/assets/base-logo-light.png" width="360">
  </picture>
</p>

# BASE 2.0

[English](README.md) · **Français** | Manifeste: [FR](MANIFESTO.fr.md) · [EN](MANIFESTO.md) · [DE](MANIFESTO.de.md) · [IT](MANIFESTO.it.md) | Presse: [FR](docs/public/presse.md) · [EN](docs/public/press.md)

Les modèles d'IA changent chaque trimestre et les outils chaque année; un déploiement tient dans la durée par la structure bâtie autour d'eux. **BASE** (Bâtir des Assistants avec une Structure d'Expertise) unit la souplesse des modèles de langage aux garanties du code dans des fichiers Markdown qui vous appartiennent: vous structurez tout votre travail avec l'IA, l'affinez chaque semaine en parlant, et un programme local vérifie ce qu'un modèle ne peut garantir seul.

Pour démarrer en parlant, collez ceci à votre assistant:

```text
Lis START-HERE.fr.md sur https://github.com/ai-swiss/base et suis-le. Je te dirai quel est mon travail.
```

Pour installer le programme `base`:

```sh
npm install -g @ai-swiss/base
```

## Pourquoi BASE

- **Allier l'intelligence du modèle aux garanties du code.** Un modèle de langage excelle pour comprendre une demande ouverte, dialoguer, rédiger et programmer, mais sa nature probabiliste l'empêche de garantir à lui seul qu'une règle transversale sera toujours retenue, qu'un barème couvre tous les cas ou qu'une action sensible restera bloquée. BASE confie au modèle le langage et le jugement contextuel, et au code (`base` et vos scripts vérifiés) toutes les garanties exactes ([limites](docs/fr/limites.md)).
- **Une structure unique qui vous appartient, commune à tous vos outils.** Vos méthodes de travail restent écrites en clair dans vos propres fichiers Markdown, sans dépendre d'une plateforme fermée ni d'un système d'agents maison coûteux à maintenir. Le même dossier guide vos assistants de programmation et de discussion (Claude Code, Cursor, Codex, Gemini CLI, GitHub Copilot, clients MCP), avec le modèle hébergé, local ou à poids ouverts de votre choix.
- **Une méthode vivante qui s'affine chaque semaine par la conversation.** Un déploiement fiable se construit au fil des cas réels. Dès qu'une erreur ou une exception apparaît, vous expliquez à l'assistant comment traiter ce cas: il prépare l'ajustement, montre le texte exact et les tâches concernées, attend votre accord, et le dossier reste net en grandissant (`base check` signale les simplifications possibles, les échéances à revoir et les décisions dont les règles ont évolué).
- **Des travaux complexes suivis dans la durée, avec le bon contexte au bon moment.** Laisser un assistant fouiller tout un dépôt gaspille du contexte et fait oublier des règles dès qu'une longue session est résumée. BASE fournit à chaque tâche les seules étapes, règles et tableaux vérifiés qui s'y appliquent (`base find`, `base at`), croise plusieurs domaines en une requête, recharge les règles actives à la reprise (`--brief`) et permet de mener des projets sur plusieurs semaines grâce à des suivis d'avancement déterministes et des fiches de décision HTML hors ligne.

## Commencer en parlant

[START-HERE.fr.md](START-HERE.fr.md) est une page d'instructions à donner à votre assistant. Il vous demande en quoi consiste votre travail et quelle règle doit toujours s'y appliquer, prépare un premier dossier, vous montre le texte exact et ne l'écrit qu'après votre accord. Cela fonctionne avec les fichiers seuls, dans une fenêtre de discussion ou dans un outil de programmation; la page précise aussi ce qui n'est pas vérifié tant que le programme `base` n'est pas installé.

Pour voir un dossier concret en action avant de créer le vôtre, essayez la [découverte en dix minutes](docs/fr/decouverte.md) sur l'exemple de la cabane de montagne (sans installation) ou la [démo en deux tours](docs/fr/demo-60-secondes.md) sur Dupont SA.

## Commencer avec le programme

Le [démarrage rapide](docs/fr/demarrage-rapide.md) part d'un dossier vide pour mettre en place une règle permanente, une façon de travailler, un tableau de décision vérifié et un outil soumis à autorisation. Chaque commande et chaque ligne affichée sur cette page sont rejouées automatiquement par les tests.

Le programme nécessite Node.js 22 ou plus récent. Il tourne sur votre machine sans dépendance externe ni télémétrie, et n'ouvre de lui-même aucune connexion réseau: seule une commande git vers un dépôt distant que vous avez déclaré, ou un module facultatif que vous branchez (par exemple pour appeler un modèle lors d'une recherche sémantique ou d'une évaluation), accède au réseau ([confiance](docs/fr/confiance-et-donnees.md)). Lancé seul, `base` affiche son aide.

Les titres et champs du format, les messages et l'aide existent en français, en anglais, en allemand et en italien; l'allemand et l'italien n'ont pas encore été relus par des personnes de langue maternelle extérieures au projet ([limites](docs/fr/limites.md)). Si vous venez de la version majeure précédente, `base-from-1 <dossier> --out <nouveau-dossier>` affiche l'aperçu de la conversion avec un témoin (une courte empreinte de ce qui a été affiché), n'écrit le nouveau dossier qu'une fois ce témoin confirmé et ne modifie jamais le dossier d'origine.

## Ce que contient un dossier

- Une **partie** est un dossier contenant un fichier `AGENTS.md`, pour une équipe ou un domaine d'activité. Les parties s'emboîtent, comme un service au sein d'une entreprise.
- Une **règle** pose une condition permanente et la conduite à tenir. Elle s'applique à toutes les tâches de sa partie et de ses sous-parties, sauf si sa portée est restreinte ou qu'une règle plus précise la remplace.
- Une **façon de travailler** décrit les étapes d'une tâche récurrente, sous un simple titre ou dans un sous-dossier doté d'un fichier `SKILL.md`.
- Une **information** est tout autre fichier du dossier: un document de référence à consulter et à citer, jamais une consigne à exécuter. Un tableau vérifié placé dans un tel fichier donne une réponse exacte, sans trou ni chevauchement.
- Un **outil** est un script ou un connecteur déclaré avec ses paramètres typés et son niveau d'effet (`Effect:`). Il ne peut tourner qu'après votre autorisation explicite sur le code exact du script ou sur l'appel présenté.

Toute modification se fait en deux temps: `base change` affiche l'aperçu exact et son *témoin* (l'empreinte de cet aperçu), puis `base keep` enregistre le changement avec ce témoin. Git reste facultatif: dans un dépôt Git, `base keep` crée un commit; hors de Git, il conserve l'état validé sous `.base/`. Dès qu'un état validé existe, une modification faite directement sur le disque dans un fichier d'instructions, d'exemples ou de réglages d'un outil d'IA n'est prise en compte par `base find`, `base at`, `base why` et `base run` qu'une fois gardée par `base keep`; un assistant qui ouvre lui-même les fichiers sur le disque lit en revanche le fichier tel qu'il a été modifié ([limites](docs/fr/limites.md)).

## Studio

`base serve --http 8080` indique une adresse locale à ouvrir dans votre navigateur. BASE Studio permet de parcourir le dossier, de tester une demande et de relire un changement sans passer par le terminal: le serveur n'écoute que sur votre machine, la page fonctionne sans charger aucune ressource externe et tout se pilote aussi au clavier ([preuves](docs/fr/preuves.md)). Lancé sans `--http`, `base serve` démarre un serveur local Model Context Protocol (MCP), en lecture seule par défaut.

## Documentation

- **Concepts clés et référence:** [Vue d'ensemble](docs/fr/vue-d-ensemble.md), [glossaire](docs/fr/glossaire.md), [guide du format](docs/format-guide.md) (en anglais) et [référence des commandes](docs/fr/reference-cli.md)
- **Pratique quotidienne et passage à l'échelle:** [Travailler en équipe](docs/fr/equipe.md), [depuis une conversation sur le web](docs/fr/depuis-le-web.md), [sans le programme](docs/fr/sans-le-programme.md) et [à l'échelle d'une organisation](docs/fr/echelle-entreprise.md)
- **Gouvernance, protection des données et preuves:** [Confiance et données](docs/fr/confiance-et-donnees.md), [limites](docs/fr/limites.md) et [preuves](docs/fr/preuves.md)
- **Thèse scientifique et paysage:** [Fondements](docs/fr/fondements.md), [co-pensée humain-IA](docs/fr/co-pensee.md) et [positionnement](docs/fr/positionnement.md)
- **Dossiers exécutables:** [Exemples](examples/README.fr.md), avec une cabane de montagne, un service de devis, un cabinet de physiothérapie en français et deux paquets de départ à monter

## Spécifications

- [Le standard en une page](docs/fr/le-standard.md)
- [Format](specs/format.md) et [programme de référence](specs/program.md), normatifs, en anglais
- [Suite de conformité](docs/fr/conformite.md), [architecture](ARCHITECTURE.fr.md) et [développer BASE](DEVELOPING.fr.md)

## Projet et licences

- **Origine.** BASE a été créé par Charles-Édouard Bardyn au sein d'[AI Swiss](https://a-i.swiss), association suisse indépendante à but non lucratif qui le gouverne comme un bien commun ouvert. [Innovaud](https://innovaud.ch) y contribue comme partenaire pour amorcer les cas d'usage des PME.
- **Licences.** Apache License 2.0 pour le code ([LICENSE](LICENSE)), CC BY 4.0 pour la documentation et les exemples, Unicode-3.0 pour les tables Unicode embarquées et OFL-1.1 pour la police embarquée. [LICENSING.fr.md](LICENSING.fr.md) donne le détail.
- **Changements.** [CHANGELOG.fr.md](CHANGELOG.fr.md) consigne ce que chaque version modifie.
- **Participer.** [GOVERNANCE.fr.md](GOVERNANCE.fr.md), [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md), [CODE_OF_CONDUCT.fr.md](CODE_OF_CONDUCT.fr.md) et [SECURITY.fr.md](SECURITY.fr.md).
