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

**Votre savoir-faire doit survivre à vos outils d'IA.**

**BASE** (Bâtir des Assistants avec une Structure d'Expertise) est un cadre libre et une proposition de standard ouvert développée en Suisse pour structurer, vérifier et transmettre vos méthodes avec l'IA. En solo ou en organisation, vous utilisez votre propre outil d'IA et gardez votre savoir-faire dans des fichiers Markdown qui vous appartiennent:

- **Le modèle** comprend, dialogue et rédige.
- **Le code** (`base`) vérifie structure, portée des règles, barèmes et actions déclarées.
- **Vous** définissez la méthode et conservez la responsabilité des décisions.

Pour démarrer en parlant, collez ceci à votre assistant:

```text
Lis START-HERE.fr.md sur https://github.com/ai-swiss/base et suis-le. Je te dirai quel est mon travail.
```

Pour installer le programme `base`:

```sh
npm install -g @ai-swiss/base
```

## Un exemple concret

Supposons que vous prépariez des offres commerciales ([démo en deux tours](docs/fr/demo-60-secondes.md)):

> **Vous:** Prépare un devis pour Dupont SA avec notre remise fidélité.
>
> **Assistant:** Votre politique exige trois années de contrat actif, et Dupont SA n'en compte qu'une. Je peux établir le devis sans remise (avec le taux de TVA du tableau vérifié) ou signaler une dérogation pour l'accord de la direction commerciale; l'outil d'envoi déclaré dans BASE exige une autorisation explicite.

Quelques semaines plus tard, votre politique évolue:

> **Vous:** Ramène l'ancienneté minimale de trois à deux ans pour les clients sans facture échue.
>
> **Assistant:** Voici la modification exacte proposée dans votre politique de remises et la tâche concernée. Souhaitez-vous l'enregistrer?

Ce changement intègre durablement votre méthode de travail, disponible pour vos collègues et vos assistants compatibles bien après la fin de la conversation.

## Au-delà des prompts, des agents et des Skills isolés

Un prompt formule une demande. Une Skill décrit l'exécution d'une tâche. Un agent poursuit un objectif. À mesure que ces éléments se multiplient, une question d'architecture se pose: comment organiser leurs connaissances communes, leurs règles transversales, leurs sources faisant autorité et leurs critères de décision? BASE propose un cadre ouvert pour organiser et vérifier cet ensemble ([vue d'ensemble](docs/fr/vue-d-ensemble.md)).

- **Associer la souplesse des modèles à la vérification déterministe.** Les modèles excellent pour dialoguer, synthétiser et rédiger, mais peuvent omettre une règle transversale, écarter une précaution implicite pour aller plus vite ou manquer un cas tarifaire. BASE permet de formuler la conduite attendue en texte clair tout en confiant les contrôles formels (portée des règles, barèmes prouvés sans trou ni contradiction, témoins d'aperçu et verrous d'actions) au code déterministe (`base` et vos scripts vérifiés) ([limites](docs/fr/limites.md)).
- **Découpler vos méthodes dès qu'un assistant accède aux fichiers et à un terminal.** Dès qu'un outil d'IA sait lire des fichiers texte locaux et lancer un programme (via un terminal ou un serveur local MCP), il permet de mobiliser les capacités de calcul déterministe de votre ordinateur indépendamment du modèle. Nul besoin d'attendre que chaque fournisseur intègre à sa plateforme fermée l'héritage des règles, la vérification des tableaux ou l'aperçu d'un changement: un petit programme autonome (`base`) exécute ces contrôles hors du modèle et hors de l'interface du fournisseur ([fondements scientifiques](docs/fr/fondements.md)).
- **Donner à chaque tâche le contexte utile, d'un usage individuel jusqu'à l'entreprise.** Laisser un assistant fouiller un dépôt entier gaspille du contexte et dilue l'attention. `base find` repère les procédures candidates, puis une fois la procédure identifiée, `base at` livre de manière déterministe ses seules étapes, ses règles permanentes applicables et les tables ou passages cités, recharge les règles après résumé (`--brief`) et soutient des projets sur plusieurs semaines grâce aux suivis d'avancement et fiches de décision HTML hors ligne ([à l'échelle](docs/fr/echelle-entreprise.md)).
- **Unifier vos outils d'IA tout en restant indépendants, y compris de BASE.** BASE s'appuie directement sur des fichiers `AGENTS.md` et `SKILL.md` standard avec Claude Code, Codex, Gemini CLI, Grok Build (anciennement Cursor), GitHub Copilot et les clients MCP, avec les modèles hébergés, locaux ou à poids ouverts compatibles, en complément du RAG sur vos archives non structurées. Comme votre dossier demeure du simple Markdown UTF-8, vous pouvez adopter BASE progressivement, l'étendre, le réimplémenter depuis sa spécification ouverte ou vous en détacher en conservant tout votre savoir-faire écrit (en reproduisant les contrôles automatisés que vous souhaitez garder) ([positionnement](docs/fr/positionnement.md)).

## Une compétence pour l'âge de l'IA: sciences de l'information, enseignement et bien commun

- **Les sciences de l'information à l'âge de l'IA, accessibles sans programmer.** La fiabilité d'un système d'IA dépend aussi de la manière dont les connaissances, les règles et les responsabilités qui entourent le modèle sont organisées. Au croisement des sciences de l'information, de l'ingénierie des connaissances, de l'interaction humain-machine et de la vérification logicielle ([fondements](docs/fr/fondements.md), [co-pensée humain-IA](docs/fr/co-pensee.md)), BASE rend accessible, par le dialogue guidé ou dans BASE Studio, une formalisation longtemps réservée aux spécialistes des systèmes d'information: chacune et chacun peut structurer son savoir métier sans programmer en distinguant les sources des consignes, en délimitant une règle et ses exceptions, et en séparant barèmes vérifiables et jugement humain.
- **Apprendre en construisant avec l'IA.** Dans les écoles, la formation professionnelle, les hautes écoles et la formation continue, bâtir un assistant peut devenir un exercice d'apprentissage à part entière. Pour construire un dossier accompagnant l'étude d'une discipline ou l'exercice d'un métier, il faut comprendre cette matière, organiser ses connaissances, choisir ses sources, expliciter ses critères et concevoir des vérifications, des compétences durables bien au-delà de la vie d'un modèle ou d'une interface.
- **Construire un bien commun de savoir-faire.** À l'image des logiciels libres, des données ouvertes et des ressources éducatives libres, des méthodes de travail structurées peuvent être conservées par chaque personne, transmises aux collègues lors d'un départ ou d'une retraite, et améliorées collectivement. Grâce aux paquets épinglés (`Mounts:`), des écoles, associations professionnelles, laboratoires de recherche et administrations publiques disposent d'une infrastructure ouverte pour explorer la publication de pratiques de référence auditables et adaptables aux réalités locales.

## Commencer en parlant

Transmettez [START-HERE.fr.md](START-HERE.fr.md) à votre assistant. Ce guide lui demande de vous interroger sur votre activité et vos règles permanentes, de préparer un premier dossier, d'afficher le texte exact et de soumettre toute modification à votre accord, tout en précisant quelles vérifications restent inactives tant que `base` n'est pas installé.

Pour voir un dossier concret d'abord, essayez la [découverte en dix minutes](docs/fr/decouverte.md) sur la cabane de montagne (sans installation) ou la [démo en deux tours](docs/fr/demo-60-secondes.md) sur Dupont SA.

## Commencer avec le programme

Le [démarrage rapide](docs/fr/demarrage-rapide.md) met en place une règle permanente, une façon de travailler, un tableau vérifié et un outil soumis à autorisation depuis un dossier vide; chaque commande et chaque sortie sont rejouées par les tests.

`base` nécessite Node.js 22 ou plus récent. Il tourne localement sans dépendance externe à l'exécution, sans télémétrie et sans appel réseau propre: seule une commande git vers un dépôt déclaré, ou un module facultatif configuré par vos soins, accède au réseau ([confiance](docs/fr/confiance-et-donnees.md)). Lancé seul, `base` affiche son aide.

Les mots-clés du format, messages et aides existent en français, anglais, allemand et italien (l'allemand et l'italien attendent une relecture native externe; [limites](docs/fr/limites.md)). Depuis la version majeure précédente, `base-from-1 <dossier> --out <nouveau-dossier>` prévisualise la conversion avec un témoin, n'écrit qu'après confirmation et laisse le dossier d'origine intact.

## Structure d'un dossier

- Une **partie** est un dossier doté d'un fichier `AGENTS.md` pour une équipe ou un domaine; les parties s'emboîtent comme les services d'une organisation.
- Une **règle** pose une condition permanente applicable à sa partie et ses sous-parties, sauf restriction de portée ou remplacement explicite.
- Une **façon de travailler** décrit une procédure récurrente, sous un titre ou dans un sous-dossier contenant un fichier `SKILL.md`.
- Une **information** est tout autre fichier: une source de référence à citer, jamais une consigne à exécuter. Un tableau vérifié placé dedans fournit une réponse déterministe selon ses lignes déclarées, prouvée sans trou ni chevauchement sur ses colonnes définies; l'exactitude métier des valeurs reste humaine.
- Un **outil** est un script ou connecteur déclaré avec entrées typées et niveau d'effet (`Effect:`), bloqué par `base` jusqu'à autorisation explicite.

Toute modification s'effectue en deux temps: `base change` affiche les différences, l'impact sur les tâches et un *témoin* (empreinte de l'aperçu), puis `base keep` l'enregistre avec ce témoin (par commit Git, ou sous `.base/` hors Git). Dès qu'un état convenu existe, une édition directe sur disque d'un fichier d'instructions, d'exemples ou de réglages d'un outil d'IA ne prend effet dans `base find`, `base at`, `base why` et `base run` qu'après `base keep`; un assistant lisant directement le disque voit le fichier enregistré ([limites](docs/fr/limites.md)).

## Studio

`base serve --http 8080` ouvre BASE Studio dans votre navigateur local pour que spécialistes métier et directions parcourent les méthodes, testent une demande et relisent visuellement un changement sans terminal, hors ligne et au clavier ([preuves](docs/fr/preuves.md)). Sans `--http`, `base serve` lance un serveur MCP local en lecture seule par défaut.

## Garanties du code et limites explicites

| Dimension | Garantie par `base` et frontière explicite |
| --- | --- |
| **Lisibilité et portabilité** | Fichiers Markdown UTF-8 sous votre contrôle, portables entre outils et hébergeurs Git; la portabilité conserve la méthode écrite, sans garantir des réponses identiques entre modèles différents. |
| **Structure, recherche et livraison des règles** | `base check` valide de façon déterministe la grammaire et les liens, et `base at` livre les règles exactes applicables une fois la procédure choisie; `base find` reste lexical sans module additionnel, et la justesse des sources reste humaine. |
| **Tableaux de décision vérifiés** | Prouvés sans cas manquant ni chevauchement sur leurs colonnes déclarées et résolus sans modèle; ne couvrent que les colonnes, unités et valeurs écrites dans le tableau. |
| **Témoins d'aperçu et blocage d'outils** | `base keep` vérifie la correspondance avec le témoin de `base change`, et `base run` bloque tout outil déclaré non autorisé; demander l'accord humain avant ces commandes dépend des permissions de votre outil d'IA (`base connect <harnais> --settings`) ou d'un `base serve` en lecture seule ([confiance](docs/fr/confiance-et-donnees.md)). |
| **Suivi de la prose et confidentialité** | L'interprétation du langage naturel dépend du modèle et reste exposée aux instructions cachées dans un texte externe cité; `base` n'envoie rien sur le réseau lui-même, tandis que tout fichier lu par un modèle distant suit le contrat et la juridiction de son fournisseur ([limites](docs/fr/limites.md)). |

## Documentation par lecteur

- **Découverte et pratique quotidienne:** [Vue d'ensemble](docs/fr/vue-d-ensemble.md), [sans le programme](docs/fr/sans-le-programme.md), [depuis une conversation sur le web](docs/fr/depuis-le-web.md) et [travailler en équipe](docs/fr/equipe.md)
- **Directions, DSI, DPO et institutions publiques:** [À l'échelle d'une organisation](docs/fr/echelle-entreprise.md), [positionnement](docs/fr/positionnement.md), [confiance et données](docs/fr/confiance-et-donnees.md) et [limites](docs/fr/limites.md)
- **Enseignement, recherche et spécialistes IA:** [Co-pensée humain-IA](docs/fr/co-pensee.md), [fondements scientifiques](docs/fr/fondements.md) et [registre de preuves](docs/fr/preuves.md)
- **Presse, décision publique et partenaires institutionnels:** [Manifeste](MANIFESTO.fr.md), [dossier de presse](docs/public/presse.md), [le standard en une page](docs/fr/le-standard.md) et [gouvernance](GOVERNANCE.fr.md)
- **Écriture de dossiers et ligne de commande:** [Guide du format](docs/format-guide.md) (en anglais), [glossaire](docs/fr/glossaire.md) et [référence des commandes](docs/fr/reference-cli.md)
- **Dossiers exécutables:** [Exemples](examples/README.fr.md), avec une cabane de montagne, un service de devis, un cabinet de physiothérapie en français et deux paquets de départ à monter

## Spécifications

BASE 2.0 est une proposition de standard ouvert (non ratifiée par un organisme externe), appuyée sur des spécifications normatives, une suite de conformité publique reproductible et un [registre de preuves](docs/fr/preuves.md) documentant les mécanismes, les résultats de conformité et les limites connues, ouverte aux implémentations indépendantes:

- [Le standard en une page](docs/fr/le-standard.md)
- [Format](specs/format.md) et [programme de référence](specs/program.md), normatifs, en anglais
- [Suite de conformité](docs/fr/conformite.md), [architecture](ARCHITECTURE.fr.md) et [développer BASE](DEVELOPING.fr.md)

## Projet et licences

- **Origine et gouvernance.** Créé par Charles-Édouard Bardyn au sein d'[AI Swiss](https://a-i.swiss), association suisse indépendante à but non lucratif gouvernant BASE comme un bien commun numérique ouvert (libre et gratuit, sans compte ni abonnement BASE; l'accès à un modèle d'IA reste le vôtre). Maintenu aujourd'hui principalement par une personne et ouvert aux contributions et à la co-maintenance; une revue de sécurité externe indépendante est prévue et n'a pas encore été menée ([dossier de presse](docs/public/presse.md)). [Innovaud](https://innovaud.ch) est partenaire sur les usages des PME.
- **Licences.** Apache License 2.0 pour le code ([LICENSE](LICENSE)), CC BY 4.0 pour la documentation et les exemples, Unicode-3.0 pour les tables Unicode embarquées et OFL-1.1 pour la police embarquée ([LICENSING.fr.md](LICENSING.fr.md)).
- **Changements.** [CHANGELOG.fr.md](CHANGELOG.fr.md) consigne chaque version.
- **Participer.** [GOVERNANCE.fr.md](GOVERNANCE.fr.md), [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md), [CODE_OF_CONDUCT.fr.md](CODE_OF_CONDUCT.fr.md) et [SECURITY.fr.md](SECURITY.fr.md).
