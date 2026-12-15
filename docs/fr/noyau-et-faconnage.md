---
track: practice
audience: "équipes métier, intégration d'outils"
role: guide
next: "docs/fr/reference-cli.md, docs/fr/fondements.md"
---
# Noyau et façonnage

*English version: [docs/kernel-and-shaping.md](../kernel-and-shaping.md)*

BASE 2.0 sépare l'**état vérifié du dossier** des **courtes consignes opérationnelles** qu'une session IA lit pour travailler dans ce dossier. Ces consignes sont livrées comme fichiers immuables de la version, à côté du programme (`data/kernel.<lang>.md`, `data/kernel.pages.<lang>.md` et `data/kernel.server.<lang>.md`, chacun en `en`, `fr`, `de` et `it`). Elles nomment les trois portes d'un dossier: la Porte A (les fichiers lus tels quels par votre assistant), la Porte B (le programme `base`, en ligne de commande ou comme serveur MCP) et la Porte C (BASE Studio dans le navigateur).

## Les noyaux opérationnels

Chaque noyau se lit dans son fichier de la version, `data/<nom>`; `base version` liste les fichiers de noyaux avec leurs empreintes:

| Fichier noyau | Cas d'usage | Discipline clé |
| --- | --- | --- |
| `kernel.<lang>.md` | Dossier dont la racine ne déclare pas `Views:` (Porte A, ou Porte B en ligne de commande); `base start` l'écrit en tête du `AGENTS.md` racine. | Regarder les dossiers, ouvrir le `AGENTS.md` de la partie qui convient et descendre jusqu'à la façon de travailler; chercher à nouveau avec ses propres mots avant de dire que rien ne convient; suivre les règles qui lui sont livrées, de la partie jusqu'à la racine, en respectant `Replaces:` et `Adopts:`; avec `base`, utiliser `base find` et `base at <adresse>`; après une pause, voir ce qui a changé et rouvrir la façon de travailler en cours, avec `--brief` quand le budget est serré; n'écrire qu'avec `base change`, puis `base keep` et le témoin de l'aperçu montré, après le oui de la personne; n'ajouter `base allow --expect` ou `base run --expect` qu'après avoir dit à la personne ce que fait l'appel et reçu son oui. Texte complet: `data/kernel.fr.md`. |
| `kernel.pages.<lang>.md` | Dossier dont la racine déclare `Views:` (pages `INDEX.md` générées). | Le même texte, sauf le parcours: ouvrir `INDEX.md`, puis le `INDEX.md` de la partie qui convient, puis la façon de travailler, sans répondre depuis une page seule; remonter d'une page quand aucune ligne ne convient; ne jamais éditer un `INDEX.md`. Texte complet: `data/kernel.pages.fr.md`. |
| `kernel.server.<lang>.md` | Session reliée à `base serve` en MCP (Porte B). | Appeler l'outil MCP `find` avec ses propres mots, puis `at` sur la ou les façons de travailler qui conviennent (après une compaction, les deux mêmes appels, avec `brief: true` quand le budget est serré), afin que chaque texte passe par `at`; n'appeler `run` qu'après le oui de la personne, informée de ce que fait l'appel selon sa ligne `Effect:` et de ses valeurs, puis rapporter ce que disent `effect` et `output`; prévisualiser par `change`, attendre le oui de la personne, puis appeler `keep` avec le témoin de l'aperçu montré, et redemander le oui si le oui apporte un changement ou si le dossier a changé depuis. Le serveur l'envoie après une ligne qui nomme les dossiers qu'il sert. Texte complet: `data/kernel.server.fr.md`. |

Les trois finissent sur la façon de parler à la personne: de son travail, en commençant par la réponse ou par la question, avec des détails seulement s'ils servent la demande.

Lorsqu'un dossier démarré avec `["start","<titre>"]` (`kernel.<lang>.md`) ajoute ensuite `Views: pages-3.` à la ligne `BASE:` de sa racine, le changement qui ajoute la déclaration donne aussi au `AGENTS.md` racine la variante avec pages dans cette langue, `kernel.pages.<lang>.md` (et le changement qui la retire rend la première), afin que les sessions Porte A suivent `INDEX.md` et ne l'éditent jamais à la main.

## Ordre de lecture d'un assistant

1. **Situer sans tout charger.** Commencer par `find` (ou `AGENTS.md` racine) pour repérer la façon de travailler candidate.
2. **Chercher encore avant de renoncer.** Si `find` ne renvoie rien, relancer la recherche en reformulant dans ses propres termes. Si aucune façon de travailler ne convient et que la personne pose une question de fait, chercher le passage ou le tableau qui répond et citer son adresse. Sinon, dire que rien ici n'y répond, et demander.
3. **Charger avec les règles livrées.** Ouvrir la façon de travailler choisie via `at <façon de travailler>`, qui apporte ses règles livrées, les façons de travailler qu'elle suit et les tableaux et passages qu'elles citent, à un saut. Avec `--pack <budget>`, aucune règle livrée n'est écartée pour tenir dans le budget: si les règles n'y tiennent pas, l'appel est refusé, car les règles obligatoires demandent plus de tokens que le budget.
4. **Calculer avant de deviner.** Utiliser `at <table>[<clé>]` pour les tables vérifiées et `run` pour les outils déclarés, sans estimer depuis la prose.
5. **Proposer avant d'écrire.** Prévisualiser chaque modification avec `change`, dire ce qu'il imprime avec les mots du métier, et ne l'écrire avec `keep` et le témoin de cet aperçu qu'après le oui de la personne.

## Façonner un dossier par la conversation (le dossier du guide et `guide.edits`)

BASE livre avec chaque version un guide de façonnage, sous forme de dossier BASE que `base version` nomme sur sa ligne `guide: <dossier>`, réparti en quatre domaines (démarrer un dossier, le façonner, le vérifier, travailler d'une session à l'autre; décompte exact dans le [Registre de preuves](preuves.md)). Un assistant n'a **pas** besoin d'installer ces fichiers dans le dossier de la personne: il cherche dans le guide avec `base -C <guide> find <mots>` et lit la seule page utile avec `base -C <guide> at <page>`, ce qui garde les sessions légères:

- **Parler dans les mots du métier (`speaking-and-consent`, `reading-a-print`)**: commencer par la réponse ou par une seule question utile à la fois, énoncer les hypothèses restantes sous forme d'affirmations corrigeables, et traduire l'aperçu de `base change` en effets concrets sur les tâches sans jamais déclarer à la place de la personne qu'un changement est «bon».
- **Fiches de proposition et de décision avant écriture (`start/propose-adoption`, `work/create-a-decision-sheet`)**: partir de notes brutes pour trier les tâches en **Oui / Plus tard / Non** (avec `Due:` pour ce qui attend) ou générer hors ligne une fiche de décision présentant les options, leurs conséquences et une recommandation explicite avant toute modification.
- **Monter l'échelle des verrous (`kind-choice.md`, `shape/add-a-rule`, `shape/correct-a-mistake`)**: proportionner le garde-fou au coût d'une erreur, de la simple indication (niveau 1) et de la règle livrée (niveau 2) jusqu'au tableau vérifié ou à l'outil sans modèle (niveau 3) et au verrou extérieur au texte ou à la relecture humaine (niveau 4), en accompagnant chaque correctif terrain d'un exemple voisin témoin dans `examples.md`.
- **Continuité entre sessions (`work/keep-a-journal`, `work/run-a-work-ledger`)**: tenir la trace datée des décisions ou piloter un registre de travail déterministe multi-sessions (`prog.mjs`, fourni dans le dossier du guide en `work/run-a-work-ledger/prog.mjs` et installé avec `guide.edits`) qui met en attente les choix humains dans une fiche de décision sans bloquer les autres voies.

Si une équipe souhaite conserver une copie modifiable du guide complet dans son propre dépôt (après `["start","<titre>"]`), le fichier de lignes d'édition `guide.edits` de la version la propose comme partie `guide/`. Prévisualisez-la:

```bash
base -C <dossier> change --edits <guide.edits>
```

Relisez l'aperçu et son témoin; une fois que la personne a dit oui, écrivez:

```bash
base -C <dossier> keep <témoin>
```

Une fois le guide installé, une page se lit avec `base at guide/<page>`, et une version plus récente propose la différence de la même façon.

## La co-pensée humain-IA dans BASE Studio (`contrib/studio-cothinker/`)

En Porte C (`base serve --http`), on peut activer en option le tiroir **Compagnon** (`contrib/studio-cothinker/panel.html` et `backend.mjs`) via `studio_extensions` dans `--config` (page de guide `shape/configure-studio`), sur un serveur démarré avec `--run`, puisque son `backend` est un programme que le serveur lance. Il maintient l'IA dans la boucle de la personne au sein de l'atelier navigateur:

- **Frontière de données visible**: un bandeau affiche `{modèle} · {hôte}` (ou `sur cet ordinateur`) avant tout envoi, et une ligne sous chaque réponse liste les lectures effectuées ainsi que `Envoyé au modèle: le texte de <adresse>.`
- **Clarifier avant de proposer**: lorsqu'une demande laisse un choix ouvert, le tiroir affiche les questions à trancher et écarte toute édition prématurée tant que la personne n'a pas répondu.
- **Simple hypothèse, aucun droit d'écriture**: le tiroir tourne dans une `<iframe sandbox="allow-scripts">` sans origine partagée, ne peut appeler que `read` et `propose` (`fetch` refusé), dépose ses propositions dans `Modifications` derrière `Garder` / `Écarter`, et est retiré du DOM avant l'ouverture de toute fenêtre de confirmation d'écriture.

Contrat normatif des noyaux, des extensions Studio et des pages du guide: [specs/program.md](../../specs/program.md). Voir aussi [Co-pensée humain-IA](co-pensee.md) et [Fondements scientifiques](fondements.md).
