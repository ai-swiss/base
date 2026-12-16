# Licences

[English](LICENSING.md) · **Français**
<!-- REUSE-IgnoreStart: les étiquettes et les mentions de cette page décrivent d'autres fichiers; REUSE.toml donne la licence de celui-ci. -->

BASE: Bâtir des Assistants avec une Structure d'Expertise

Copyright 2026 Charles-Edouard Bardyn and contributors. Publié par AI Suisse (AI Swiss), https://a-i.swiss

Cas d'usage en partenariat avec Innovaud (https://innovaud.ch)

BASE a été créé par Charles-Edouard Bardyn, qui en est l'auteur et en garde le droit d'auteur. BASE est publié par AI Suisse (AI Swiss), association au sens des articles 60 et suivants du Code civil suisse, Neuchâtel, IDE CHE-338.248.751, en vertu d'une licence écrite de l'auteur: l'association peut publier BASE sous les licences de cette page et édite la norme. Chaque personne qui contribue garde le droit d'auteur sur sa contribution et la concède aux conditions de [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md).

BASE repose sur quatre licences, qui séparent le code exécutable et les suites de tests, le texte de la norme avec la documentation, les données Unicode et la police de caractères. Les tests contiennent aussi des fichiers d'un autre projet, sous Apache-2.0 et MIT. Cette page est un résumé. La licence de chaque fichier est celle que `REUSE.toml` lui donne, et les conditions sont celles des textes légaux sous `LICENSES/`: si cette page et l'un d'eux diffèrent, le texte légal l'emporte.

## Code et les deux suites

Les fichiers de code, scripts, tests, les deux suites de conformité de la norme, outils de construction, configurations de paquet et modules d'intégration optionnels sont publiés sous la licence Apache License 2.0.

Cela comprend notamment:

- `src/`
- `ui/` (hors police de caractères sous `ui/tokens/fonts/`, sous `OFL-1.1`)
- `scripts/`
- `test/` (hors schémas du protocole des outils sous `test/fixtures/mcp-schema/`, voir [Schémas du protocole des outils](#schémas-du-protocole-des-outils), les noyaux gardés sous `test/oracle/draft-2/`, sous CC-BY-4.0, et deux tables Unicode sous `Unicode-3.0`)
- `suite/` (hors ses tables Unicode, sous `Unicode-3.0`)
- `suite-interface/`
- les tables de `data/` que la construction copie octet pour octet depuis une suite (`data/MANIFEST`, `data/codes.tsv`, `data/conflict-names.tsv`, `data/effects.tsv`, `data/harness-files.tsv`, `data/harness-keys.tsv`, `data/kinds.tsv`, `data/lines.tsv`, `data/names-refused.tsv`, `data/next.tsv`, `data/operations.tsv`, `data/options.tsv`, `data/page-text.tsv`, `data/refusals.tsv`, `data/sfold.tsv`, `data/trust-differences.tsv`, `data/words.tsv`) ainsi que six fichiers de données d'exécution du programme (`data/harnesses.tsv`, `data/refusal-doors.tsv`, `data/finders.tsv`, `data/function-words.tsv`, `data/find-constants.tsv`, `data/checks.json`)
- `dist/` (les deux programmes relèvent aussi des licences de ce qu'ils embarquent, voir [Fichiers construits](#fichiers-construits))
- `contrib/`
- `simulations/`
- `data/studio.html` et `data/messages-studio.*.tsv` (la page de Studio et ses quatre tables de messages, copies de celles de `ui/studio/`)
- les trois fichiers que livre le dossier du guide (`assets/guide/pages/**/*.mjs` et `assets/guide/pages/**/*.html`)
- les scripts de démonstration des exemples (`examples/**/*.mjs`)
- `.github/`
- `package.json`, `NOTICE`

SPDX-License-Identifier: Apache-2.0

Texte légal complet, distribué avec ce dépôt et le paquet: `LICENSES/Apache-2.0.txt` (copie verbatim de https://www.apache.org/licenses/LICENSE-2.0). `LICENSE`, à la racine, est le même fichier. `NOTICE`, à la racine, porte les mentions d'attribution que la section 4(d) de cette licence demande de conserver à qui redistribue.

## Texte de la norme, documentation, exemples et contenus pédagogiques

Les spécifications normatives, fichiers Markdown, noyaux, messages, exemples, guides et visuels sont publiés sous la licence Creative Commons Attribution 4.0 International (CC BY 4.0), sauf mention contraire dans un fichier donné.

Cela comprend notamment:

- `specs/` (le texte de la norme, voir [La norme](#la-norme))
- `README.md`, `README.fr.md`, `START-HERE.md`, `START-HERE.fr.md`
- `MANIFESTO.md`, `MANIFESTO.fr.md`, `MANIFESTO.de.md`, `MANIFESTO.it.md`
- `GOVERNANCE.md`, `GOVERNANCE.fr.md`, `CODE_OF_CONDUCT.md`, `CODE_OF_CONDUCT.fr.md` (adaptés du Contributor Covenant 2.1, lui-même sous CC BY 4.0)
- `CONTRIBUTING.md`, `CONTRIBUTING.fr.md`
- `SECURITY.md`, `SECURITY.fr.md`
- `LICENSING.md`, `LICENSING.fr.md`, `TRADEMARKS.md`, `TRADEMARKS.fr.md`
- `ARCHITECTURE.md`, `ARCHITECTURE.fr.md`, `DEVELOPING.md`, `DEVELOPING.fr.md`, `TRANSLATING.md`, `TRANSLATING.fr.md`
- `CHANGELOG.md`, `CHANGELOG.fr.md`, `RELEASING.md`, `AGENTS.md`, `CLAUDE.md`
- `docs/` (hors les deux pages construites `docs/mechanisms.html` et `docs/simulations.html`, voir [Fichiers construits](#fichiers-construits))
- `examples/` (hors scripts de démonstration `*.mjs`, sous Apache-2.0)
- `data/` pour les noyaux, les cartes, les messages, `statements.tsv`, `readings.tsv`, `platforms.tsv`, `protocols.tsv`, `harness-names.tsv`, `agent-skills-limits.tsv` et les textes d'aide (les tables copiées depuis une suite, les six fichiers de données d'exécution listés ci-dessus et la page de Studio sont sous Apache-2.0, les tables Unicode sous `Unicode-3.0`, et `data/guide.edits` est un fichier construit, voir [Fichiers construits](#fichiers-construits))

Vous êtes libre de partager, de copier, de redistribuer, d'adapter et de transformer ces contenus, y compris à des fins commerciales, à condition d'en attribuer la source, de donner un lien vers la licence et d'indiquer si vous avez fait des changements (section 3(a) de la licence).

Attribution recommandée:

BASE, Bâtir des Assistants avec une Structure d'Expertise, par AI Swiss, https://a-i.swiss, sous CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/deed.fr)

Les fichiers de `docs/public/assets/` qui montrent les logos de BASE et d'AI Swiss relèvent de cette licence pour leur droit d'auteur seulement. La section 2(b)(2) de la licence ne concède aucun droit de marque: [TRADEMARKS.fr.md](TRADEMARKS.fr.md) dit à quoi ces logos et ces noms peuvent servir.

Texte légal complet, distribué avec ce dépôt et le paquet: `LICENSES/CC-BY-4.0.txt` (copie verbatim de https://creativecommons.org/licenses/by/4.0/legalcode)

SPDX-License-Identifier: CC-BY-4.0

## La norme

La norme BASE 2.0 a deux parties normatives, et chacune a une licence.

- **Son texte** (`specs/format.md` et `specs/program.md`) est sous CC BY 4.0 seule. AI Swiss ne l'offre sous aucune seconde licence. Vous pouvez le copier, le traduire, le citer et l'adapter en l'attribuant; un texte modifié n'est pas une édition de BASE et prend un autre nom ([GOVERNANCE.fr.md](GOVERNANCE.fr.md), [TRADEMARKS.fr.md](TRADEMARKS.fr.md)).
- **Ses deux suites** (`suite/` et `suite-interface/`) sont sous Apache-2.0, la licence du code: un programme peut les jouer, les embarquer et les livrer avec ses propres tests sans question de licence.

Un contenu présent dans les deux parties, comme la grammaire de l'annexe A, le registre des codes ou une phrase qu'un vecteur cite, est disponible sous la licence du fichier où vous le prenez.

## Brevets

**Le texte de la norme ne s'accompagne d'aucune licence de brevet.** CC BY 4.0 ne concède que le droit d'auteur et les droits connexes: sa section 2(b)(2) dit que les droits de brevet et de marque ne sont pas concédés. Qui écrit un programme depuis le texte de `specs/` reçoit le droit de copier et d'adapter ce texte, et ne reçoit de l'auteur ou d'AI Swiss ni licence ni promesse au titre d'un brevet sur ce que le texte décrit. Aucune promesse de brevet n'a été signée pour la norme (ni accord de l'Open Web Foundation, ni seconde licence portant une clause de brevet).

La licence Apache 2.0 contient une clause de brevet (section 3). Elle couvre les fichiers placés sous cette licence, soit le programme, ses tests et les deux suites: chaque personne ou organisation qui contribue concède une licence sur les revendications de brevet dont elle dispose et que sa contribution, seule ou combinée à l'œuvre à laquelle elle a été apportée, enfreint nécessairement. Cette licence prend fin pour qui engage une action en contrefaçon de brevet au sujet de l'œuvre. Elle porte sur les fichiers tels que publiés et sur ce qui en est dérivé, et ne vaut pas promesse pour un programme écrit à part depuis le texte.

À la date de cette édition, ni l'auteur ni AI Swiss n'ont déposé de demande de brevet sur ce que la norme décrit. Aucune phrase de cette page n'est une assurance sur les brevets détenus par d'autres.

## Données Unicode

Les tables `casefold.txt`, `ccc.txt`, `chars.txt`, `compose.txt`, `decomp.txt` et `ignorable.txt` (sous `data/` et `suite/`), deux tables gardées sous `test/oracle/draft-1/data/`, et les programmes `dist/base.mjs` et `dist/base-from-1.mjs` qui les embarquent, contiennent des données tirées de la base de données des caractères Unicode (la version de chaque table figure dans `suite/MANIFEST`). Ces données relèvent de l'Unicode License v3, Copyright (c) 1991-2026 Unicode, Inc.

Texte légal complet, distribué avec ce dépôt et le paquet: `LICENSES/Unicode-3.0.txt` (copie verbatim de https://www.unicode.org/license.txt)

SPDX-License-Identifier: Unicode-3.0

## Police de caractères

Le fichier `ui/tokens/fonts/Inter-latin.var.woff2` est un sous-ensemble latin de la police Inter, Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter), publiée sous la SIL Open Font License, version 1.1. Un fichier qui embarque cette police garde sa propre licence et relève en plus de l'OFL-1.1 pour la police qu'il contient: `REUSE.toml` nomme chacun de ces fichiers.

Texte légal complet, distribué avec ce dépôt et le paquet: `LICENSES/OFL-1.1.txt` (copie verbatim du fichier de licence d'Inter, https://github.com/rsms/inter/blob/master/LICENSE.txt)

SPDX-License-Identifier: OFL-1.1

## Schémas du protocole des outils

Les fichiers `test/fixtures/mcp-schema/*/schema.json` sont les schémas JSON officiels du Model Context Protocol, un par révision que le serveur annonce, copiés sans modification depuis https://github.com/modelcontextprotocol/modelcontextprotocol au commit `e1effa02221f6406a7ae04940df16801c9e16351` (`test/fixtures/mcp-schema/SOURCES.tsv` nomme chaque fichier et son empreinte). Copyright (c) 2024-2025 Model Context Protocol a Series of LF Projects, LLC. Ce projet passe de la licence MIT à Apache-2.0 contribution par contribution et ne dit pas quelles lignes relèvent de laquelle: ces fichiers relèvent donc des deux. Ils servent aux tests seulement: le paquet ne les contient pas.

Texte légal complet, distribué avec ce dépôt: `test/fixtures/mcp-schema/LICENSE` (le fichier de licence de ce dépôt au même commit, octet pour octet), `LICENSES/MIT.txt` et `LICENSES/Apache-2.0.txt`. Ce dépôt ne contient aucun fichier NOTICE à ce commit.

SPDX-License-Identifier: Apache-2.0 AND MIT

## Fichiers construits

Un fichier construit relève des licences de tout ce qu'il contient: sa déclaration est la réunion de ces licences.

- `dist/base.mjs`: `Apache-2.0 AND CC-BY-4.0 AND OFL-1.1 AND Unicode-3.0`. Il contient le code du programme, les textes et les tables de `data/` (noyaux, messages, tables, pages du guide), la police Inter présente dans `data/studio.html` et `data/guide.edits`, et les tables Unicode.
- `dist/base-from-1.mjs`: `Apache-2.0 AND CC-BY-4.0 AND Unicode-3.0`. Il contient le code du convertisseur, les douze fichiers de noyaux et les messages dans quatre langues (`en`, `fr`, `de`, `it`), ainsi que les tables Unicode, sans police.
- `data/guide.edits`: `Apache-2.0 AND CC-BY-4.0 AND OFL-1.1`. Ses lignes avant les trois dernières sont les pages du guide (CC-BY-4.0). Ses trois dernières lignes portent les fichiers que livre le guide, `assets/guide/pages/start/propose-adoption/proposition.html`, `assets/guide/pages/work/create-a-decision-sheet/render-decision-sheet.mjs` et `assets/guide/pages/work/run-a-work-ledger/prog.mjs` (Apache-2.0, avec la police dans les deux premiers).
- `docs/mechanisms.html`: `Apache-2.0 AND CC-BY-4.0 AND OFL-1.1`. Il contient le code du portail et les jetons de style, les documents et catalogues qu'il permet de lire, et la police.
- `docs/simulations.html`: `Apache-2.0`. Son script de construction écrit toute la page, qui renvoie au portail.

Les deux programmes indiquent dans leurs premières lignes leur expression de licence SPDX, leurs mentions de droits d'auteur, les fichiers qui apportent chaque licence et les renvois vers les textes complets de `LICENSES/`. `scripts/bundle.mjs` écrit ces lignes. Si un fichier programme est redistribué seul hors du paquet ou de l'archive, joignez-y les textes correspondants de `LICENSES/`.

## Par fichier

`REUSE.toml`, à la racine, applique cette règle à chaque chemin suivi du dépôt selon la spécification REUSE: un outil lit la licence d'un fichier sans interpréter ce texte. Deux sortes de fichiers indiquent aussi leur licence dans leurs premières lignes, parce qu'ils voyagent seuls: les deux programmes sous `dist/` et les deux textes de la norme sous `specs/`. `npm run test:docs` lance `reuse lint`, vérifie que chaque chemin est couvert une fois, et vérifie que la déclaration de chaque fichier construit est la réunion des licences de ce qu'il contient. `node scripts/check-legal.mjs` vérifie, sans outil à installer, que les textes de licence sous `LICENSES/` sont ceux qui sont publiés, que le texte de la norme et les deux suites portent les licences de cette page, et que cette page énonce toujours la limite sur les brevets.

## Contributions

Une contribution est concédée par la personne qui l'apporte, sous la licence du fichier qu'elle modifie, et attestée par une ligne `Signed-off-by` selon le Developer Certificate of Origin 1.1. Une contribution à la norme (`specs/`, `suite/`, `suite-interface/` et les tables qu'elles partagent avec `data/`) est concédée à la fois sous Apache-2.0 et sous CC BY 4.0. Aucune cession de droit d'auteur n'est demandée. Les conditions figurent dans [CONTRIBUTING.fr.md](CONTRIBUTING.fr.md#les-conditions-dune-contribution).

## Sans garantie

Ces licences couvrent le code et les contenus **sans aucune garantie** et **sans responsabilité** de l'auteur, d'AI Swiss ni des personnes qui y contribuent, dans les limites permises par la loi. Les clauses complètes figurent dans les textes légaux: `LICENSES/Apache-2.0.txt` (sections 7 «Disclaimer of Warranty» et 8 «Limitation of Liability»), `LICENSES/CC-BY-4.0.txt` (section 5), `LICENSES/Unicode-3.0.txt` et `LICENSES/OFL-1.1.txt` (section «Disclaimer»).

Ces clauses valent dans la mesure où le droit applicable le permet, ce que disent leurs propres termes («unless required by applicable law», «to the extent possible»). Lorsque le droit suisse s'applique, la responsabilité pour dol ou faute grave ne peut pas être exclue d'avance (Code des obligations, art. 100 al. 1), et les clauses se lisent dans cette limite. BASE est remis gratuitement: c'est un outil pour des personnes qui vérifient ce qu'elles en font, et aucun texte de ce dépôt ne vaut conseil pour une situation particulière.

## Nom et intendance

Les licences Apache-2.0 et CC-BY-4.0 ne confèrent aucun droit de marque (Apache-2.0, section 6; CC BY 4.0, section 2(b)(2)). AI Swiss porte les noms «BASE», «BASE 2.0» et «BASE Studio» pour ce projet et sa norme, ainsi que les logos de BASE et d'AI Swiss. Les copies indépendantes (forks) sont explicitement permises par ces licences, à condition de prendre un autre nom et de ne pas suggérer une approbation officielle d'AI Swiss. [TRADEMARKS.fr.md](TRADEMARKS.fr.md) dit à quoi peuvent servir les noms et les mots «conforme» et «compatible».

## Droit applicable

Les quatre textes de licence ne désignent ni droit applicable ni tribunal, et AI Swiss n'y ajoute rien: ils sont employés tels que publiés, sans modification.

## En cas d'ambiguïté

`REUSE.toml` tranche. Pour un fichier qu'il ne couvrirait pas: un fichier exécutable ou destiné à être importé par une machine relève de la licence Apache-2.0; un fichier destiné avant tout à être lu comme documentation, spécification, méthode, exemple ou instruction d'agent relève de CC-BY-4.0.

Entre cette page et sa version anglaise, cette page l'emporte. Entre l'une de ces pages et un texte légal sous `LICENSES/`, le texte légal l'emporte, dans la langue où il est publié.

<!-- REUSE-IgnoreEnd -->
